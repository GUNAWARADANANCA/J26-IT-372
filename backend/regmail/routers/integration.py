"""Integration contract (v1): the only way the other PostAssist LK components exchange data with this one.

This component (registered-mail intake and tracking) owns the letter from the counter to delivery: the address
capture, weight and charge, label, custody scans, delivery evidence and sender messages. The other components
are separate pieces of research with their own code and data. They never import this code or read its
collections; they call these endpoints, and this component works the same whether or not they are connected.

| Client       | Component                                            | Scopes                          |
|--------------|------------------------------------------------------|---------------------------------|
| component2   | Postal delivery operations and relief assignment     | delivery:read, delivery:write   |
| component3   | Daily accounts reconciliation and postal KPI desk    | accounts:read, kpi:read         |
| component4   | Postal address city extraction                       | intake:hint                     |

A client authenticates with ``X-Integration-Client`` and ``X-Integration-Key`` (only the SHA-256 of the key is
stored; an administrator issues and rotates keys). Administrators and postmasters may also call the read
endpoints with their normal sign-in, which is how the contracts are demonstrated in the web app.

Every call is checked against the client's scopes and written to the audit log.
"""
from __future__ import annotations

import hmac
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field

from ..audit import audit
from ..db import get_db
from ..security import _bearer, get_current_user, hash_secret, require_roles
from ..timeutil import SRI_LANKA, utcnow
from .common import problem

router = APIRouter(prefix="/api/integration/v1", tags=["integration contract v1"])
admin = require_roles("admin")

CONTRACT_VERSION = "1.0"

CLIENTS = {
    "component2": {"name": "Postal delivery operations and relief assignment", "scopes": ["delivery:read", "delivery:write"]},
    "component3": {"name": "Daily accounts reconciliation and postal KPI desk", "scopes": ["accounts:read", "kpi:read"]},
    "component4": {"name": "Postal address city extraction", "scopes": ["intake:hint"]},
}

# What each side owns. Shown on the Integrations page and returned by /contracts.
BOUNDARY = {
    "this_component": {
        "name": "Smart registered mail intake and tracking (component 1)",
        "owns": ["counter intake and address capture (OCR, parsing, officer confirmation)",
                 "weighing, tariff and payment record for each letter",
                 "tracking ID, label and sender receipt",
                 "custody: receive, dispatch, next office, handling references",
                 "delivery evidence (office-checked status scans, recipient acknowledgement)",
                 "sender notifications and public tracking"],
        "does_not_own": ["which postman covers which delivery area (component 2)",
                         "cash reconciliation, ledgers, staff KPIs and payroll (component 3)",
                         "city extraction model for sorting photos (component 4)"],
    },
    "contracts": [
        {"client": "component2", "direction": "reads", "endpoint": "GET /api/integration/v1/delivery-queue",
         "purpose": "letters waiting for delivery at an office, with the delivery address"},
        {"client": "component2", "direction": "writes", "endpoint": "POST /api/integration/v1/delivery-assignments",
         "purpose": "postman (and delivery area) chosen by the delivery-area model"},
        {"client": "component3", "direction": "reads", "endpoint": "GET /api/integration/v1/counter-takings",
         "purpose": "charges and payments taken at a counter on a day, for reconciliation"},
        {"client": "component3", "direction": "reads", "endpoint": "GET /api/integration/v1/staff-activity",
         "purpose": "letters registered, received, dispatched and delivered per staff member per day"},
        {"client": "component4", "direction": "writes", "endpoint": "POST /api/integration/v1/drafts/{draft_id}/city-hint",
         "purpose": "a city read from the envelope photo; stored as a suggestion, never as a confirmed field"},
    ],
}


# --------------------------------------------------------------------------- authentication
class Caller(dict):
    """Who is calling: an integration client or a signed-in staff member."""


def caller(scope: str):
    def dependency(request: Request,
                   x_integration_client: str = Header(default=""),
                   x_integration_key: str = Header(default=""),
                   creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> Caller:
        db = get_db()
        if x_integration_client:
            client = db.integration_clients.find_one({"_id": x_integration_client})
            ok = (client is not None and client.get("active", True) and client.get("key_hash") and x_integration_key
                  and hmac.compare_digest(client["key_hash"], hash_secret(x_integration_key)))
            if not ok:
                audit("integration", "integration.auth_failed", x_integration_client[:40],
                      {"client_ip": request.client.host if request.client else None}, severity="security")
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, "unknown integration client or wrong key")
            if scope not in client.get("scopes", []):
                audit(x_integration_client, "integration.scope_denied", scope, {}, severity="security")
                raise HTTPException(status.HTTP_403_FORBIDDEN, f"client '{x_integration_client}' has no '{scope}' scope")
            db.integration_clients.update_one({"_id": client["_id"]}, {"$set": {"last_used_at": utcnow(),
                                                                               "last_scope": scope}})
            return Caller(kind="client", id=client["_id"], scopes=client["scopes"], user=None)
        user = get_current_user(creds)
        read_only = scope.endswith(":read")
        if user["role"] == "admin" or (read_only and user["role"] == "postmaster"):
            return Caller(kind="staff", id=user["username"], scopes=[scope], user=user)
        raise HTTPException(status.HTTP_403_FORBIDDEN, "integration endpoints are for the other components' clients")
    return dependency


def ensure_clients(db) -> None:
    """Create the three client records (without keys) if they do not exist yet."""
    for cid, meta in CLIENTS.items():
        db.integration_clients.update_one({"_id": cid}, {"$setOnInsert": {
            **meta, "active": True, "key_hash": None, "created_at": utcnow(), "last_used_at": None}}, upsert=True)


# --------------------------------------------------------------------------- contract and client admin
@router.get("/contracts")
def contracts(user: dict = Depends(get_current_user)):
    """The component boundary and the contract endpoints (read by the Integrations page)."""
    db = get_db()
    clients = [{**{k: c.get(k) for k in ("_id", "name", "scopes", "active", "last_used_at", "last_scope")},
                "has_key": bool(c.get("key_hash"))} for c in db.integration_clients.find().sort("_id", 1)]
    return jsonable_encoder({"version": CONTRACT_VERSION, **BOUNDARY, "clients": clients})


@router.post("/clients/{client_id}/rotate-key")
def rotate_key(client_id: str, user: dict = Depends(admin)):
    """Issue a new key for a client. It is shown once; only its hash is stored."""
    db = get_db()
    if db.integration_clients.find_one({"_id": client_id}) is None:
        raise problem("UNKNOWN_CLIENT", f"no integration client '{client_id}'", 404)
    key = "pa-int-" + secrets.token_urlsafe(24)
    db.integration_clients.update_one({"_id": client_id}, {"$set": {"key_hash": hash_secret(key), "key_issued_at": utcnow(),
                                                                    "key_issued_by": user["username"], "active": True}})
    audit(user["username"], "integration.key_rotated", client_id, {})
    return {"client": client_id, "key": key, "note": "Store this key now; it is not shown again."}


@router.post("/clients/{client_id}/disable")
def disable_client(client_id: str, user: dict = Depends(admin)):
    res = get_db().integration_clients.update_one({"_id": client_id}, {"$set": {"active": False}})
    if res.matched_count == 0:
        raise problem("UNKNOWN_CLIENT", f"no integration client '{client_id}'", 404)
    audit(user["username"], "integration.client_disabled", client_id, {})
    return {"client": client_id, "active": False}


# --------------------------------------------------------------------------- component 2: delivery
AWAITING_DELIVERY = ("at_destination_office", "delivery_attempted")


def _final_office(item: dict) -> str | None:
    return item.get("return_office_id") if item.get("direction") == "return" else item.get("destination_office_id")


@router.get("/delivery-queue")
def delivery_queue(office_id: str = Query(min_length=2), who: Caller = Depends(caller("delivery:read"))):
    """Letters held at `office_id` and waiting for delivery, with only the fields needed to pick a delivery area."""
    db = get_db()
    if who["kind"] == "staff" and who["user"]["role"] != "admin" and who["user"].get("office_id") != office_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "postmasters can read their own office only")
    rows = []
    for it in db.items.find({"status": {"$in": list(AWAITING_DELIVERY)}, "custody.office_id": office_id,
                             "custody.state": "at_office"},
                            {"recipient": 1, "status": 1, "assigned_postman": 1, "assignment": 1, "events": 1,
                             "destination_office_id": 1, "return_office_id": 1, "direction": 1}).limit(1000):
        if _final_office(it) != office_id:
            continue
        r = it.get("recipient") or {}
        rows.append({"tracking_id": it["_id"], "status": it["status"],
                     "address": {k: r.get(k, "") for k in ("house_number", "street", "locality", "city", "postcode")},
                     "attempts": sum(1 for e in it.get("events", []) if e.get("requested_status") == "delivery_attempted"
                                     and e.get("applied_to_state")),
                     "assigned_postman": it.get("assigned_postman"),
                     "assignment_source": (it.get("assignment") or {}).get("source")})
    audit(who["id"], "integration.delivery_queue_read", office_id, {"rows": len(rows)})
    return {"contract": CONTRACT_VERSION, "office_id": office_id, "count": len(rows), "letters": rows}


class AssignmentIn(BaseModel):
    tracking_id: str = Field(min_length=4, max_length=40)
    postman_username: str = Field(min_length=2, max_length=40)
    delivery_area: str = Field(default="", max_length=80)


class AssignmentsIn(BaseModel):
    office_id: str
    model_version: str = Field(default="", max_length=60)
    assignments: list[AssignmentIn] = Field(min_length=1, max_length=500)


@router.post("/delivery-assignments")
def delivery_assignments(body: AssignmentsIn, who: Caller = Depends(caller("delivery:write"))):
    """Apply postman assignments chosen by component 2. Each letter is checked; nothing else is changed."""
    db = get_db()
    postmen = {u["username"]: u for u in db.users.find({"role": "postman", "office_id": body.office_id,
                                                         "active": {"$ne": False}}, {"username": 1, "office_id": 1})}
    results = []
    now = utcnow()
    for a in body.assignments:
        item = db.items.find_one({"_id": a.tracking_id.strip().upper()},
                                 {"status": 1, "custody": 1, "assigned_postman": 1, "destination_office_id": 1,
                                  "return_office_id": 1, "direction": 1})
        if item is None:
            results.append({"tracking_id": a.tracking_id, "result": "unknown_item"})
            continue
        if _final_office(item) != body.office_id or (item.get("custody") or {}).get("office_id") != body.office_id \
                or item["status"] not in AWAITING_DELIVERY:
            results.append({"tracking_id": item["_id"], "result": "not_waiting_for_delivery_here", "status": item["status"]})
            continue
        if a.postman_username not in postmen:
            results.append({"tracking_id": item["_id"], "result": "postman_not_at_this_office"})
            continue
        if item.get("assigned_postman") == a.postman_username:
            results.append({"tracking_id": item["_id"], "result": "unchanged", "postman": a.postman_username})
            continue
        db.items.update_one({"_id": item["_id"]}, {"$set": {
            "assigned_postman": a.postman_username,
            "assignment": {"source": who["id"], "delivery_area": a.delivery_area, "model_version": body.model_version,
                           "at": now, "previous": item.get("assigned_postman")}},
            "$push": {"journal": {"type": "postman_assigned", "at": now, "by": who["id"], "postman": a.postman_username,
                                  "delivery_area": a.delivery_area, "source": who["id"]}}})
        results.append({"tracking_id": item["_id"], "result": "assigned", "postman": a.postman_username})
    audit(who["id"], "integration.assignments_applied", body.office_id,
          {"count": len(body.assignments), "assigned": sum(r["result"] == "assigned" for r in results)})
    return {"contract": CONTRACT_VERSION, "office_id": body.office_id, "results": results}


# --------------------------------------------------------------------------- component 3: accounts and KPIs
def _day_bounds(day: str) -> tuple[datetime, datetime]:
    try:
        d = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=SRI_LANKA)
    except ValueError:
        raise problem("BAD_DATE", "date must be YYYY-MM-DD", 422) from None
    return d, d + timedelta(days=1)


@router.get("/counter-takings")
def counter_takings(office_id: str = Query(min_length=2), date: str = Query(min_length=10, max_length=10),
                    who: Caller = Depends(caller("accounts:read"))):
    """Every letter accepted at an office on a Sri Lanka calendar day, with its charge and payment."""
    db = get_db()
    if who["kind"] == "staff" and who["user"]["role"] != "admin" and who["user"].get("office_id") != office_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "postmasters can read their own office only")
    start, end = _day_bounds(date)
    rows, totals = [], {}
    for it in db.items.find({"origin_office_id": office_id, "accepted_at": {"$gte": start, "$lt": end}},
                            {"accepted_at": 1, "accepted_by": 1, "quote": 1, "payment": 1, "tariff_version": 1,
                             "weight": 1}).sort("accepted_at", 1):
        pay = it.get("payment") or {}
        charge = float((it.get("quote") or {}).get("total_lkr") or 0)
        method = pay.get("method", "unknown")
        totals[method] = round(totals.get(method, 0.0) + float(pay.get("amount_lkr") or 0), 2)
        rows.append({"tracking_id": it["_id"], "accepted_at": it["accepted_at"], "counter_officer": it.get("accepted_by"),
                     "charge_lkr": charge, "paid_lkr": float(pay.get("amount_lkr") or 0), "method": method,
                     "tariff_version": it.get("tariff_version"),
                     "weight_g": (it.get("weight") or {}).get("grams")})
    audit(who["id"], "integration.counter_takings_read", office_id, {"date": date, "rows": len(rows)})
    return jsonable_encoder({"contract": CONTRACT_VERSION, "office_id": office_id, "date": date, "count": len(rows),
                             "total_charge_lkr": round(sum(r["charge_lkr"] for r in rows), 2),
                             "totals_by_method_lkr": totals, "letters": rows})


# Handling events carry an action; older status scans only a requested status.
ACTION = {"accept": "registered", "receive": "received", "dispatch": "dispatched"}
STATUS = {"accepted": "registered", "dispatched": "dispatched", "in_transit": "received", "at_destination_office": "received",
          "out_for_delivery": "out_for_delivery", "delivered": "delivered", "delivery_attempted": "attempted"}
COLUMNS = ("registered", "received", "dispatched", "out_for_delivery", "delivered", "attempted")


@router.get("/staff-activity")
def staff_activity(date: str = Query(min_length=10, max_length=10), office_id: str = "",
                   who: Caller = Depends(caller("kpi:read"))):
    """Counts of what each staff member recorded on a day (for the KPI desk). Counts only, no letter details."""
    db = get_db()
    if who["kind"] == "staff" and who["user"]["role"] != "admin":
        office_id = who["user"].get("office_id") or office_id
    start, end = _day_bounds(date)
    match: dict = {"events.received_at": {"$gte": start, "$lt": end}}
    if office_id:
        match["offices_involved"] = office_id
    counts: dict = {}
    for it in db.items.find(match, {"events": 1}):
        for e in it.get("events", []):
            at = e.get("received_at")
            if not at or not (start <= at < end) or not e.get("applied_to_state", True):
                continue
            if office_id and e.get("worker_office_id") != office_id:
                continue
            key = ACTION.get(e["action"]) if e.get("action") else STATUS.get(e.get("requested_status"))
            if not key:
                continue
            row = counts.setdefault(e.get("worker"), {"username": e.get("worker"), "office_id": e.get("worker_office_id"),
                                                      **{c: 0 for c in COLUMNS}})
            row[key] += 1
    audit(who["id"], "integration.staff_activity_read", office_id or "all", {"date": date, "staff": len(counts)})
    return {"contract": CONTRACT_VERSION, "date": date, "office_id": office_id or None,
            "staff": sorted(counts.values(), key=lambda r: (r["office_id"] or "", r["username"] or ""))}


# --------------------------------------------------------------------------- component 4: city hint
class CityHintIn(BaseModel):
    city: str = Field(min_length=2, max_length=80)
    postcode: str = Field(default="", max_length=10)
    confidence: float = Field(ge=0, le=1)
    model_version: str = Field(default="", max_length=60)


@router.post("/drafts/{draft_id}/city-hint")
def city_hint(draft_id: str, body: CityHintIn, who: Caller = Depends(caller("intake:hint"))):
    """Store a city read by component 4 as a suggestion on an open draft. It never fills a confirmed field."""
    db = get_db()
    draft = db.drafts.find_one({"_id": draft_id}, {"status": 1})
    if draft is None:
        raise problem("UNKNOWN_DRAFT", "no draft with this ID", 404)
    if draft.get("status", "draft") != "draft":
        raise problem("DRAFT_CLOSED", "the draft is no longer open", 409)
    hint = {"source": who["id"], "city": body.city.strip(), "postcode": body.postcode.strip(),
            "confidence": body.confidence, "model_version": body.model_version, "at": utcnow()}
    db.drafts.update_one({"_id": draft_id}, {"$set": {"suggestions.external_city": hint}})
    audit(who["id"], "integration.city_hint", draft_id, {"city": hint["city"], "confidence": body.confidence})
    return jsonable_encoder({"contract": CONTRACT_VERSION, "draft_id": draft_id, "stored_as": "suggestion", "hint": hint})
