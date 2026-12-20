"""Mail bags with a dispatch list: many registered letters to the same next office, sent and received with one scan.

Registered letters normally travel in a closed bag with a list of the articles inside; the receiving office checks
the bag against the list. Here a bag is a list (``mail_bags``) with its own number and barcode. Closing a bag
dispatches every letter on it to the bag's office, and receiving the bag receives every letter on it. Each letter
still gets its own events and handling references, so its history is the same as if it had been scanned alone.

If the receiving office also scans the letters it finds, the contents are checked against the list:
letters on the list but not found are reported as missing (and not received), letters found but not on the list
are received individually and flagged.
"""
from __future__ import annotations

from pymongo import ReturnDocument

from ...timeutil import utcnow
from ..tracking_id import normalize_tracking_id
from . import handling as h


def _next_bag_id(db, office: dict) -> str:
    seq = db.counters.find_one_and_update({"_id": f"bag:{office['_id']}"}, {"$inc": {"seq": 1}}, upsert=True,
                                          return_document=ReturnDocument.AFTER)["seq"]
    code = (office.get("office_code") or office["_id"]).replace("PA-", "")
    return f"BAG-{code}-{seq:05d}"


def _bag_view(db, bag: dict) -> dict:
    items = {i["_id"]: i for i in db.items.find({"_id": {"$in": bag["tracking_ids"]}}, {"status": 1, "custody": 1})}
    names = {o["_id"]: o.get("name") for o in db.offices.find({"_id": {"$in": [bag["from_office_id"], bag["to_office_id"]]}},
                                                             {"name": 1})}
    return {**{k: bag.get(k) for k in ("_id", "status", "from_office_id", "to_office_id", "created_by", "created_at",
                                       "received_by", "received_at", "missing", "extra", "failed")},
            "from_office_name": names.get(bag["from_office_id"]), "to_office_name": names.get(bag["to_office_id"]),
            "count": len(bag["tracking_ids"]),
            "letters": [{"tracking_id": t, "status": (items.get(t) or {}).get("status"),
                         "custody": ((items.get(t) or {}).get("custody") or {}).get("state")} for t in bag["tracking_ids"]]}


def close_bag(db, user: dict, *, event_id: str, to_office_id: str, tracking_ids: list[str]) -> dict:
    """Dispatch every letter on the list to `to_office_id` and record the bag. Repeating the request is harmless."""
    office_id = h._require_office_user(user)
    existing = db.mail_bags.find_one({"dispatch_event_id": event_id})
    if existing:
        return {"decision": "duplicate", "bag": _bag_view(db, existing)}
    office = h._office(db, office_id)
    h.check_next_office(db, to_office_id, office_id)
    ids = list(dict.fromkeys(normalize_tracking_id(t) for t in tracking_ids if t.strip()))
    sent, failed = [], []
    for n, tid in enumerate(ids):
        try:
            r = h.dispatch(db, user, tracking_id=tid, event_id=f"{event_id}-{n:03d}", to_office_id=to_office_id)
            if r["decision"] in ("dispatched", "duplicate"):
                sent.append(tid)
            else:
                failed.append({"tracking_id": tid, "code": r["decision"].upper(), "message": r.get("message", "")})
        except h.HandlingError as exc:
            failed.append({"tracking_id": tid, "code": exc.code, "message": exc.message})
    if not sent:
        raise h.HandlingError("BAG_EMPTY", "none of the letters could be dispatched from this office", 409, failed=failed)
    now = utcnow()
    bag = {"_id": _next_bag_id(db, office), "status": "DISPATCHED", "from_office_id": office_id,
           "to_office_id": to_office_id, "tracking_ids": sent, "failed": failed, "dispatch_event_id": event_id,
           "created_by": user["username"], "created_at": now, "missing": [], "extra": []}
    db.mail_bags.insert_one(bag)
    db.items.update_many({"_id": {"$in": sent}}, {"$set": {"bag_id": bag["_id"]},
                                                  "$push": {"journal": {"type": "bagged", "at": now, "by": user["username"],
                                                                        "bag_id": bag["_id"], "to_office_id": to_office_id}}})
    return {"decision": "bag_dispatched", "bag": _bag_view(db, bag)}


def get_bag(db, bag_id: str) -> dict:
    bag = db.mail_bags.find_one({"_id": bag_id.strip().upper()})
    if bag is None:
        raise h.HandlingError("UNKNOWN_BAG", "no bag with this number", 404)
    return _bag_view(db, bag)


def receive_bag(db, user: dict, bag_id: str, *, event_id: str, scanned: list[str] | None = None) -> dict:
    """Receive every letter on the bag's list at this office; optionally check the contents against the list."""
    office_id = h._require_office_user(user)
    bag = db.mail_bags.find_one({"_id": bag_id.strip().upper()})
    if bag is None:
        raise h.HandlingError("UNKNOWN_BAG", "no bag with this number", 404)
    if bag["to_office_id"] != office_id:
        raise h.HandlingError("WRONG_OFFICE", f"this bag was sent to {bag['to_office_id']}, not to your office; "
                              "receive the letters one by one if they really arrived here", 409)
    if bag["status"] == "RECEIVED":
        return {"decision": "already_received", "bag": _bag_view(db, bag)}
    on_list = list(bag["tracking_ids"])
    found = None if scanned is None else list(dict.fromkeys(normalize_tracking_id(t) for t in scanned if t.strip()))
    missing = [] if found is None else [t for t in on_list if t not in found]
    extra = [] if found is None else [t for t in found if t not in on_list]
    received, problems = [], []
    for n, tid in enumerate([t for t in on_list if t not in missing] + extra):
        try:
            r = h.receive(db, user, tracking_id=tid, event_id=f"{event_id}-{n:03d}")
            received.append({"tracking_id": tid, "decision": r["decision"], "handling_ref": r.get("handling_ref")})
        except h.HandlingError as exc:
            problems.append({"tracking_id": tid, "code": exc.code, "message": exc.message})
    for tid in missing:
        try:
            h.raise_exception(db, user, tid, code="MISSING_FROM_BAG", message=f"on the list of bag {bag['_id']} but not found in it")
        except h.HandlingError:
            pass
    for tid in extra:
        try:
            h.raise_exception(db, user, tid, code="NOT_ON_BAG_LIST", message=f"found in bag {bag['_id']} but not on its list")
        except h.HandlingError:
            pass
    now = utcnow()
    db.mail_bags.update_one({"_id": bag["_id"]}, {"$set": {"status": "RECEIVED", "received_by": user["username"],
                                                          "received_at": now, "receive_event_id": event_id,
                                                          "missing": missing, "extra": extra, "receive_problems": problems}})
    return {"decision": "bag_received", "received": received, "missing": missing, "extra": extra, "problems": problems,
            "bag": _bag_view(db, db.mail_bags.find_one({"_id": bag["_id"]}))}


def bags_for_office(db, office_id: str, limit: int = 50) -> dict:
    outgoing = list(db.mail_bags.find({"from_office_id": office_id}).sort("created_at", -1).limit(limit))
    incoming = list(db.mail_bags.find({"to_office_id": office_id, "status": "DISPATCHED"}).sort("created_at", -1).limit(limit))
    return {"outgoing": [_bag_view(db, b) for b in outgoing], "incoming": [_bag_view(db, b) for b in incoming]}
