"""MongoDB connection and index definitions.

Design note (proposal section 3.11, "transactional outbox"): a registered item
is stored as one document that embeds its event history and its notification
outbox. MongoDB updates a single document atomically, so a status change, the
event that caused it and the notification it triggers are committed together
(or not at all) without needing a replica set for multi-document
transactions. Optimistic concurrency uses the item's ``revision`` field.
"""
from __future__ import annotations

import logging
import time
from datetime import timezone
from functools import lru_cache

from pymongo import ASCENDING, DESCENDING, IndexModel, MongoClient
from pymongo.errors import ConfigurationError, PyMongoError
from pymongo.database import Database

from .config import get_settings

log = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_client() -> MongoClient:
    """The shared client. The mongodb+srv:// address is looked up in DNS when the client is made; on a mobile
    hotspot that lookup sometimes fails for a moment, so it is retried. Errors never show the address."""
    s = get_settings()
    last = None
    for attempt in range(4):
        try:
            return MongoClient(s.mongodb_uri, tz_aware=True, tzinfo=timezone.utc, serverSelectionTimeoutMS=10000,
                               retryWrites=True, appname="postassist-registered-mail")
        except ConfigurationError as exc:      # DNS (SRV) lookup failed
            last = exc
            time.sleep(1 + attempt)
    raise RuntimeError(f"cannot reach the database: {_redact(str(last), s.mongodb_uri)[:300]} - check the internet "
                       "connection and MONGODB_URI in backend/.env") from None


def get_db() -> Database:
    return get_client()[get_settings().mongodb_db]


def _redact(text: str, uri: str) -> str:
    """Never echo the connection string, its credentials or its cluster address (all are confidential)."""
    out = text.replace(uri, "<MONGODB_URI>")
    rest = uri.split("://", 1)[-1]
    if "@" in rest:
        creds, rest = rest.split("@", 1)
        out = out.replace(creds, "<credentials>")
    host = rest.split("/", 1)[0].split("?", 1)[0]
    if host:
        for h in [host, *host.split(",")]:
            if h:
                out = out.replace(h, "<cluster>")
                if h.count(".") >= 2:          # shard host names share the cluster's domain
                    out = out.replace(h.split(".", 1)[1], "<cluster-domain>")
    return out


def check_connection(attempts: int = 3) -> None:
    """Fail early with a readable message when the database (MongoDB Atlas) cannot be reached.

    There is deliberately no local fallback any more: every part of the system (API, KPI desk,
    phone app through the API) uses the one database in MONGODB_URI.
    """
    s = get_settings()
    last = None
    for attempt in range(attempts):
        try:
            MongoClient(s.mongodb_uri, serverSelectionTimeoutMS=10000).admin.command("ping")
            return
        except (PyMongoError, ConfigurationError) as exc:   # ConfigurationError: SRV/DNS lookup failed
            last = exc
            time.sleep(1 + attempt)
    hint = ("check the internet connection, that MONGODB_URI in backend/.env is right, and that this computer's "
            "IP address is allowed in MongoDB Atlas (Network Access)")
    raise RuntimeError(f"cannot reach the database: {_redact(str(last), s.mongodb_uri)[:300]} - {hint}")


INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("username", ASCENDING)], unique=True)],
    "devices": [IndexModel([("office_id", ASCENDING)])],
    "device_readings": [
        IndexModel([("device_id", ASCENDING), ("received_at", DESCENDING)]),
        # Raw readings are diagnostic only; paired readings are copied into the draft/item.
        IndexModel([("received_at", ASCENDING)], expireAfterSeconds=3 * 24 * 3600),
    ],
    "device_commands": [IndexModel([("device_id", ASCENDING), ("status", ASCENDING), ("created_at", ASCENDING)])],
    "captures": [IndexModel([("device_id", ASCENDING), ("status", ASCENDING)])],
    "images": [IndexModel([("draft_id", ASCENDING)])],
    "drafts": [
        IndexModel([("status", ASCENDING), ("office_id", ASCENDING), ("updated_at", DESCENDING)]),
        # One scale placement can only be paired to one open draft (test T03).
        IndexModel([("weight.placement_key", ASCENDING)], unique=True,
                   partialFilterExpression={"weight.placement_key": {"$exists": True}}),
    ],
    "items": [
        IndexModel([("draft_id", ASCENDING)], unique=True),  # repeated acceptance -> same item (T05)
        IndexModel([("weight.placement_key", ASCENDING)], unique=True,
                   partialFilterExpression={"weight.placement_key": {"$exists": True}}),
        IndexModel([("status", ASCENDING), ("destination_office_id", ASCENDING)]),
        IndexModel([("events.event_id", ASCENDING)], unique=True, sparse=True),
        IndexModel([("events.review.status", ASCENDING)]),
        IndexModel([("outbox.status", ASCENDING), ("outbox.next_attempt_at", ASCENDING)]),
        IndexModel([("accepted_at", DESCENDING)]),
    ],
    "tariffs": [IndexModel([("tariff_version", ASCENDING)], unique=True)],
    "weighing_trials": [IndexModel([("device_id", ASCENDING), ("created_at", ASCENDING)])],
    "audit_log": [IndexModel([("at", DESCENDING)]), IndexModel([("target", ASCENDING), ("at", DESCENDING)]),
                  IndexModel([("action", ASCENDING)])],
    # --- postal directory, routing and office handling
    "offices": [
        IndexModel([("office_code", ASCENDING)], unique=True, partialFilterExpression={"office_code": {"$type": "string"}}),
        IndexModel([("postcode", ASCENDING)]), IndexModel([("name_keys", ASCENDING)]),
        IndexModel([("controlling_office_id", ASCENDING)]), IndexModel([("staffed", ASCENDING)]),
        IndexModel([("district_code", ASCENDING), ("office_class", ASCENDING)]),
    ],
    "locality_mappings": [IndexModel([("name_keys", ASCENDING)]), IndexModel([("named_office_id", ASCENDING)]),
                          IndexModel([("delivery_office_id", ASCENDING)]), IndexModel([("status", ASCENDING)])],
    "postal_connections": [IndexModel([("from_office_id", ASCENDING), ("to_office_id", ASCENDING)]),
                           IndexModel([("dataset", ASCENDING), ("active", ASCENDING)]),
                           # one staff-confirmed connection per leg and service, even when two offices confirm at once
                           IndexModel([("pair_key", ASCENDING)], unique=True, name="one_staff_confirmed_leg",
                                      partialFilterExpression={"verification_method": "staff_confirmed"})],
    "routing_rules": [IndexModel([("dataset", ASCENDING), ("type", ASCENDING)])],
    # wrong-password counters remove themselves when the lock window has passed
    "login_failures": [IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0)],
    # a closing request is recorded once even if the counter presses the button twice
    "mail_bags": [IndexModel([("dispatch_event_id", ASCENDING)], unique=True, name="one_bag_per_close_request"),
                  IndexModel([("to_office_id", ASCENDING), ("status", ASCENDING)]),
                  IndexModel([("from_office_id", ASCENDING), ("created_at", DESCENDING)])],
    "next_office_stats": [IndexModel([("from_office_id", ASCENDING), ("level", ASCENDING), ("key", ASCENDING),
                                      ("count", DESCENDING)])],
    "item_routes": [IndexModel([("item_id", ASCENDING), ("version", ASCENDING)], unique=True)],
    "office_visits": [
        IndexModel([("item_id", ASCENDING), ("office_id", ASCENDING), ("visit_no", ASCENDING)], unique=True),
        # at most one office holds a letter at a time
        IndexModel([("item_id", ASCENDING)], unique=True, name="one_active_custody",
                   partialFilterExpression={"status": "ACTIVE"}),
        IndexModel([("office_id", ASCENDING), ("status", ASCENDING)]),
        IndexModel([("receipt_event_id", ASCENDING)], unique=True, partialFilterExpression={"receipt_event_id": {"$type": "string"}}),
    ],
    "label_snapshots": [IndexModel([("item_id", ASCENDING), ("print_no", ASCENDING)], unique=True)],
    "postal_imports": [IndexModel([("loaded_at", DESCENDING)])],
}

# items: queries by any office that handles the letter, and by custody
INDEXES["items"] += [IndexModel([("offices_involved", ASCENDING), ("accepted_at", DESCENDING)]),
                     IndexModel([("custody.to_office_id", ASCENDING), ("custody.state", ASCENDING)]),
                     IndexModel([("exceptions.status", ASCENDING)])]


def ensure_indexes(db: Database | None = None) -> None:
    db = db if db is not None else get_db()
    for name, models in INDEXES.items():
        db[name].create_indexes(models)
