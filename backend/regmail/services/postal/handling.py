"""Office handling: routes, handling references, receipt, dispatch, reroute, corrections and returns.

Identifiers
* Tracking ID (``items._id``) - permanent; printed once on the label (text, barcode, QR). Never changes on
  forwarding, rerouting, address correction or return.
* Office code (``offices.office_code``) - PostAssist internal, permanent, independent of the postcode.
* Handling reference (``office_visits._id``, e.g. ``HR-KC6A-000042``) - one per handling *visit* of a letter
  at an office. Created on confirmed receipt (the origin's at registration). A destination reference may be
  *reserved* at registration (status EXPECTED); it becomes ACTIVE only when the office really receives the
  letter, so a reservation is never an arrival. A repeated scan returns the existing reference; a later
  genuine revisit (after the letter left) gets a new visit and reference.

Concurrency and idempotency
* ``office_visits`` has unique indexes on (item, office, visit_no) and on item for status ACTIVE (one
  custody at a time); references come from an atomic per-office counter.
* The item document is updated with the existing optimistic ``revision`` guard; events carry client
  ``event_id``s (unique), so scanner retries return the first answer instead of a second event.
* On a replica set (MongoDB Atlas) visit + item writes run in one multi-document transaction; on a
  standalone development server they run in a retry-safe order instead.

Planned vs actual: the planned route lives in ``item_routes`` (append-only versions) and ``items.route``
(the current version). Actual movement is the append-only ``items.events`` list plus ``office_visits``.
Non-movement facts (reroutes, corrections, exceptions, reservations) go to ``items.journal``.
"""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, OperationFailure

from ...config import get_settings
from ...timeutil import utcnow
from .. import state_machine as sm
from ..tracking_id import normalize_tracking_id
from .directory import BRIEF_PROJECTION, office_brief
from .network import OBJECTIVES, RouteConfirmError, confirm_route_connections, plan_route
from .next_office import forget_decision, record_decision, suggest_next_office
from .resolver import resolve_address

log = logging.getLogger(__name__)

HANDLING_ROLES = ("counter_officer", "hub_officer", "postmaster", "admin")
SUPERVISOR_ROLES = ("postmaster", "admin")
# Physical facts the strict status machine does not list. They are accepted from authenticated
# receive/dispatch scans and flagged with an exception where they mean something was missed.
EXTRA_TRANSITIONS = {
    ("accepted", "in_transit"): "MISSING_DISPATCH_SCAN",
    ("accepted", "at_destination_office"): None,          # same-office item, or flagged below
    ("at_destination_office", "in_transit"): None,        # onward after a destination change
    ("out_for_delivery", "at_destination_office"): None,  # brought back from the round
    ("delivery_attempted", "in_transit"): None,
}


class HandlingError(Exception):
    def __init__(self, code: str, message: str, http: int = 409, **extra):
        super().__init__(message)
        self.code, self.message, self.http, self.extra = code, message, http, extra

    def detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.extra}


class _Retry(Exception):
    pass


# --------------------------------------------------------------------------- infrastructure
_TXN: dict[int, bool] = {}


def supports_transactions(db) -> bool:
    """Replica sets (MongoDB Atlas) and sharded clusters support multi-document transactions."""
    key = id(db.client)
    if key not in _TXN:
        try:
            hello = db.client.admin.command("hello")
            _TXN[key] = bool(hello.get("setName")) or hello.get("msg") == "isdbgrid"
        except Exception:  # noqa: BLE001
            _TXN[key] = False
    return _TXN[key]


def atomic(db, fn):
    """Run ``fn(session)`` in a transaction when the deployment supports it, else ``fn(None)``."""
    if supports_transactions(db):
        with db.client.start_session() as s:
            return s.with_transaction(fn)
    return fn(None)


def next_handling_ref(db, office: dict, session=None) -> str:
    counter = db.counters.find_one_and_update({"_id": f"handling:{office['_id']}"}, {"$inc": {"seq": 1}},
                                              upsert=True, return_document=ReturnDocument.AFTER, session=session)
    code = (office.get("office_code") or office["_id"]).replace("PA-", "")
    return f"{get_settings().handling_ref_prefix}-{code}-{counter['seq']:06d}"


def _office(db, office_id: str | None, session=None) -> dict | None:
    if not office_id:
        return None
    return db.offices.find_one({"_id": office_id}, BRIEF_PROJECTION, session=session)


def _office_label(office: dict | None) -> dict | None:
    if not office:
        return None
    return {"office_id": office["_id"], "office_code": office.get("office_code"), "name": office.get("name")}


# --------------------------------------------------------------------------- routes
def route_doc(item_id: str, version: int, plan: dict, *, reason: str, actor: str, start_office_id: str,
              supersedes: str | None) -> dict:
    return {"_id": f"RT-{item_id}-{version:02d}", "item_id": item_id, "version": version, "reason": reason,
            "calculated_by": actor, "start_office_id": start_office_id, "supersedes": supersedes, **plan}


def route_snapshot(route: dict, position: int = 0) -> dict:
    keep = ("version", "status", "objective", "objective_label", "network", "network_version", "service",
            "origin_office_id", "destination_office_id", "calculated_at", "stops", "missing", "total_distance_km",
            "transfers", "explanation", "reason", "objective_fallback", "requested_objective", "start_office_id",
            "origin_office", "destination_office")
    return {"route_id": route["_id"], **{k: route.get(k) for k in keep}, "position": position}


def next_stop(route: dict | None) -> dict | None:
    if not route or route.get("status") != "PLANNED":
        return None
    stops, pos = route.get("stops") or [], route.get("position", 0)
    return stops[pos + 1] if pos + 1 < len(stops) else None


def _plan(db, origin_id: str, destination_id: str, objective: str | None = None) -> dict:
    s = get_settings()
    if objective not in OBJECTIVES:   # e.g. "staff_next_office": plan with the configured objective instead
        objective = None
    return plan_route(db, origin_id, destination_id, objective=objective or s.routing_objective,
                      network=s.routing_network, distance_fallback=s.routing_distance_fallback)


def _route_exception(route: dict, office_id: str, now: datetime) -> dict:
    return _exception("ROUTE_REVIEW_REQUIRED", "no verified route: " + "; ".join(m["message"] for m in route.get("missing", [])),
                      office_id, now, "system")


def _exception(code: str, message: str, office_id: str | None, now: datetime, actor: str, event_id: str | None = None) -> dict:
    return {"exception_id": "EX-" + secrets.token_hex(4).upper(), "code": code, "message": message[:400],
            "office_id": office_id, "raised_at": now, "raised_by": actor, "event_id": event_id, "status": "open"}


# --------------------------------------------------------------------------- next office chosen by staff
CLOSED = ("temporarily_closed", "closed")


def staff_next_office_plan(db, current_id: str, next_id: str, final_id: str, *, now: datetime, session=None) -> dict:
    """A route made of one decision: from here to the next office staff chose. If that is not the final office,
    the next office decides again when the letter arrives (the last stop is marked ``decided_later``)."""
    ids = [current_id, next_id] + ([final_id] if next_id != final_id else [])
    offices = {o["_id"]: o for o in db.offices.find({"_id": {"$in": ids}}, BRIEF_PROJECTION, session=session)}

    def brief(oid: str) -> dict:
        o = offices.get(oid) or {}
        return {"office_id": oid, "office_code": o.get("office_code"), "name": o.get("name", oid)}

    def stop(seq: int, oid: str, role: str, **extra) -> dict:
        return {"seq": seq, **brief(oid), "role": role, "via_connection_id": None, "leg_distance_km": None,
                "mandatory_hub": False, **extra}

    stops = [stop(0, current_id, "origin")]
    if next_id == final_id:
        stops.append(stop(1, final_id, "destination"))
        then = "It goes straight to the delivery office."
    else:
        stops += [stop(1, next_id, "intermediate"), stop(2, final_id, "destination", decided_later=True)]
        then = f"{brief(next_id)['name']} decides where it goes after that."
    return {"status": "PLANNED", "objective": "staff_next_office", "objective_label": "Next office chosen by staff",
            "network": "staff", "network_version": None, "service": "registered_letter",
            "origin_office_id": current_id, "destination_office_id": final_id, "calculated_at": now,
            "rules_applied": [], "missing": [], "stops": stops, "total_distance_km": None, "transfers": len(stops) - 1,
            "origin_office": brief(current_id), "destination_office": brief(final_id),
            "explanation": [f"Next office chosen by staff at {brief(current_id)['name']}: {brief(next_id)['name']}.", then]}


def check_next_office(db, next_id: str | None, current_id: str, session=None) -> dict:
    if not next_id:
        raise HandlingError("NEXT_OFFICE_REQUIRED", "choose the next office", 422)
    if next_id == current_id:
        raise HandlingError("SAME_OFFICE", "the next office must be a different office", 422)
    office = _office(db, next_id, session)
    if office is None:
        raise HandlingError("UNKNOWN_OFFICE", f"office '{next_id}' is not in the directory", 422)
    if office.get("operational_status") in CLOSED or office.get("active") is False:
        raise HandlingError("NEXT_OFFICE_UNAVAILABLE", f"{office['name']} is closed or inactive; choose another office", 409)
    return office


# --------------------------------------------------------------------------- registration
def prepare_registration(db, draft: dict, *, now: datetime) -> dict:
    """Route + handling references for a new item (no writes except reference counters)."""
    s = get_settings()
    origin = _office(db, draft["office_id"])
    destination = _office(db, draft["destination_office_id"])
    if origin is None or destination is None:
        raise HandlingError("UNKNOWN_OFFICE", "origin or destination office not found", 422)
    chosen = draft.get("next_office_id")
    if chosen and origin["_id"] != destination["_id"]:
        check_next_office(db, chosen, origin["_id"])
        plan = staff_next_office_plan(db, origin["_id"], chosen, destination["_id"], now=now)
    else:
        plan = _plan(db, origin["_id"], destination["_id"])
    origin_ref = next_handling_ref(db, origin)
    reserved = next_handling_ref(db, destination) if s.reserve_destination_reference and destination["_id"] != origin["_id"] else None
    return {"plan": plan, "origin": origin, "destination": destination, "origin_ref": origin_ref,
            "reserved_ref": reserved, "now": now}


def registration_fields(item_id: str, prep: dict, *, actor: str, event_id: str) -> dict:
    plan, now = prep["plan"], prep["now"]
    route = route_doc(item_id, 1, plan, reason="registration", actor=actor, start_office_id=prep["origin"]["_id"],
                      supersedes=None)
    exceptions = [] if plan["status"] == "PLANNED" else [_route_exception(plan, prep["origin"]["_id"], now)]
    involved = {prep["origin"]["_id"], prep["destination"]["_id"]} | {st["office_id"] for st in plan.get("stops", [])}
    return {
        "origin_office_code": prep["origin"].get("office_code"),
        "destination_office_code": prep["destination"].get("office_code"),
        "route": route_snapshot(route, 0),
        "custody": {"state": "at_office", "office_id": prep["origin"]["_id"], "since": now,
                    "handling_ref": prep["origin_ref"], "to_office_id": None},
        "handling": {"origin_ref": prep["origin_ref"], "reserved_destination_ref": prep["reserved_ref"],
                     "acceptance_event_id": event_id},
        "offices_involved": sorted(involved), "exceptions": exceptions,
        "journal": [{"type": "route_planned", "at": now, "by": actor, "route_id": route["_id"], "version": 1,
                     "status": plan["status"], "network": plan["network"], "network_version": plan["network_version"]}]
                   + ([{"type": "destination_reference_reserved", "at": now, "by": actor, "handling_ref": prep["reserved_ref"],
                        "office_id": prep["destination"]["_id"], "note": "reservation only - not an arrival"}]
                      if prep["reserved_ref"] else []),
    }


def write_registration_records(db, item: dict) -> None:
    """Idempotent: route v1, the origin visit (ACTIVE) and the destination reservation (EXPECTED)."""
    route = item.get("route") or {}
    if route.get("route_id"):
        full = route_doc(item["_id"], 1, {k: v for k, v in route.items() if k not in ("route_id", "position", "version", "reason")},
                         reason="registration", actor=item["accepted_by"], start_office_id=item["origin_office_id"],
                         supersedes=None)
        db.item_routes.update_one({"_id": full["_id"]}, {"$setOnInsert": full}, upsert=True)
    h = item.get("handling") or {}
    now = item["accepted_at"]
    if h.get("origin_ref"):
        origin = _office(db, item["origin_office_id"])
        db.office_visits.update_one({"_id": h["origin_ref"]}, {"$setOnInsert": {
            "item_id": item["_id"], "office_id": item["origin_office_id"], **_names(origin), "visit_no": 1,
            "status": "ACTIVE", "role": "origin_and_destination" if item["origin_office_id"] == item["destination_office_id"] else "origin",
            "expected": True, "received_at": now, "receipt_event_id": h.get("acceptance_event_id"), "created_at": now,
            "route_version": 1}}, upsert=True)
    if h.get("reserved_destination_ref"):
        dest = _office(db, item["destination_office_id"])
        db.office_visits.update_one({"_id": h["reserved_destination_ref"]}, {"$setOnInsert": {
            "item_id": item["_id"], "office_id": item["destination_office_id"], **_names(dest), "visit_no": 1,
            "status": "EXPECTED", "role": "destination", "expected": True, "reserved_at": now, "received_at": None,
            "created_at": now, "route_version": 1}}, upsert=True)


def _names(office: dict | None) -> dict:
    return {"office_code": (office or {}).get("office_code"), "office_name": (office or {}).get("name")}


# --------------------------------------------------------------------------- shared checks
def _item(db, tracking_id: str, session=None) -> dict:
    item = db.items.find_one({"_id": normalize_tracking_id(tracking_id)}, session=session)
    if item is None:
        raise HandlingError("UNKNOWN_ITEM", "no registered item with this identifier", 404)
    return item


def _require_office_user(user: dict) -> str:
    if user["role"] not in HANDLING_ROLES:
        raise HandlingError("NOT_AUTHORISED", f"role '{user['role']}' cannot record receipt or dispatch", 403)
    if not user.get("office_id"):
        raise HandlingError("NOT_AUTHORISED", "your account is not attached to an office", 403)
    return user["office_id"]


def _final_office_id(item: dict) -> str:
    return item.get("return_office_id") if item.get("direction") == "return" else item.get("destination_office_id")


def _transition_ok(current: str, target: str, direction: str) -> tuple[bool, str | None]:
    if current == target == "in_transit":
        return True, None
    if sm.is_valid_transition(current, target, direction):
        return True, None
    if (current, target) in EXTRA_TRANSITIONS:
        return True, EXTRA_TRANSITIONS[(current, target)]
    return False, None


def _office_assessment(office: dict) -> dict:
    """Office-level evidence: the scan was made by a signed-in officer of this office (no GPS is used).
    Whether the letter was expected here is recorded separately (expected_office_id, UNEXPECTED_OFFICE)."""
    from ..custody_check import RULES
    return {"method": "office", "result": "consistent", "rules_version": RULES["rules_version"],
            "scanned_at_office_id": office["_id"], "reasons": [],
            "reference": {"type": "office", "id": office["_id"], "label": office.get("name", office["_id"])}}


def _captured(captured_at: datetime | None, now: datetime) -> datetime:
    """A phone clock set in the future must not reorder the history: such times are replaced by server time."""
    return captured_at if captured_at and captured_at <= now + timedelta(minutes=5) else now


def _event(*, event_id: str, action: str, status: str, user: dict, office: dict, now: datetime, captured: datetime,
           assessment: dict, applied: bool, handling_ref: str | None, route_version: int | None, **extra) -> dict:
    return {
        "event_id": event_id, "action": action, "requested_status": status, "captured_at": captured,
        "received_at": now, "sync_delay_s": round((now - captured).total_seconds(), 1), "offline": False,
        "worker": user["username"], "worker_role": user["role"], "worker_office_id": office["_id"],
        "office_id": office["_id"], "office_code": office.get("office_code"), "office_name": office.get("name"),
        "device_id": extra.pop("device_id", "")[:64], "assessment": assessment,
        "decision": "accepted", "decision_reasons": [], "flagged": assessment.get("result") in ("mismatch",),
        "late": False, "applied_to_state": applied, "policy_version": assessment.get("rules_version"),
        "acknowledgement": None, "reason": extra.pop("reason", ""), "notes": extra.pop("notes", "")[:500],
        "handling_ref": handling_ref, "route_version": route_version, **extra,
    }


def _commit_item(db, item: dict, update: dict, session) -> None:
    update.setdefault("$inc", {})["revision"] = 1
    update.setdefault("$set", {})["updated_at"] = utcnow()
    res = db.items.update_one({"_id": item["_id"], "revision": item["revision"]}, update, session=session)
    if res.modified_count != 1:
        raise _Retry()


def _with_retries(db, fn, attempts: int = 6):
    last = None
    for _ in range(attempts):
        try:
            return atomic(db, fn)
        except (_Retry, DuplicateKeyError) as exc:
            last = exc
            continue
        except OperationFailure as exc:  # write conflict inside a transaction
            if exc.has_error_label("TransientTransactionError"):
                last = exc
                continue
            raise
    raise HandlingError("CONFLICT", f"the item is being updated concurrently; retry ({type(last).__name__})", 409)


def _push_event_update(event: dict, exceptions: list[dict], journal: list[dict] | None = None) -> dict:
    push: dict = {"events": event}
    if exceptions:
        push["exceptions"] = {"$each": exceptions}
    if journal:
        push["journal"] = {"$each": journal}
    return {"$push": push}


def _notify(db, item: dict, event: dict, now: datetime, update: dict) -> None:
    from ..scan_events import notification_entries
    entries = notification_entries(db, item, event, now)
    if entries:
        update["$push"]["outbox"] = {"$each": entries}


# --------------------------------------------------------------------------- receive
def receive(db, user: dict, *, tracking_id: str, event_id: str, captured_at: datetime | None = None,
            notes: str = "", device_id: str = "") -> dict:
    office_id = _require_office_user(user)
    office = _office(db, office_id)
    if office is None:
        raise HandlingError("UNKNOWN_OFFICE", "your office is not in the directory", 422)

    def once(session):
        item = _item(db, tracking_id, session)
        now = utcnow()
        captured = _captured(captured_at, now)
        prior = next((e for e in item.get("events", []) if e["event_id"] == event_id), None)
        if prior is not None:
            if prior.get("worker") != user["username"]:
                raise HandlingError("EVENT_ID_CONFLICT", "event id already used by another worker", 409)
            return {"decision": "duplicate", "event_id": event_id, "handling_ref": prior.get("handling_ref"),
                    "item": handling_view(db, item, user)}
        if item["status"] in sm.TERMINAL:
            raise HandlingError("ITEM_CLOSED", f"item is already '{item['status']}'", 409)
        visits = list(db.office_visits.find({"item_id": item["_id"]}, session=session))
        active = [v for v in visits if v["status"] == "ACTIVE"]
        here = next((v for v in active if v["office_id"] == office_id), None)
        final_id = _final_office_id(item)
        is_final = office_id == final_id
        direction = item.get("direction", "forward")
        same_office_handover = here is not None and is_final and item["status"] == "accepted" and direction == "forward"
        if here is not None and not same_office_handover and item["status"] not in ("out_for_delivery",):
            return {"decision": "already_received", "event_id": event_id, "handling_ref": here["_id"],
                    "message": "this office already holds the letter; no new event was recorded",
                    "item": handling_view(db, item, user)}

        target = "in_transit"
        if direction == "forward" and is_final:
            target = "at_destination_office"
        ok, flag = _transition_ok(item["status"], target, direction)
        if not ok:
            raise HandlingError("INVALID_TRANSITION", f"cannot record receipt while the item is '{item['status']}'", 409)
        if item["status"] == "accepted" and not same_office_handover:
            flag = "MISSING_DISPATCH_SCAN"

        exceptions: list[dict] = []
        journal: list[dict] = []
        custody = item.get("custody") or {}
        expected = custody.get("to_office_id") if custody.get("state") == "in_transit" else None
        if flag and not same_office_handover:
            exceptions.append(_exception(flag, "received here before any dispatch scan was recorded", office_id, now,
                                         user["username"], event_id))
        if expected and expected != office_id:
            exceptions.append(_exception("UNEXPECTED_OFFICE",
                                         f"received at {office['name']} but it was dispatched to "
                                         f"{(_office(db, expected, session) or {}).get('name', expected)}",
                                         office_id, now, user["username"], event_id))
        for v in active:
            if v["office_id"] != office_id:
                db.office_visits.update_one({"_id": v["_id"], "status": "ACTIVE"}, {"$set": {
                    "status": "CLOSED", "closed_at": now, "close_reason": "custody moved without a dispatch scan"}},
                    session=session)
                exceptions.append(_exception("MISSING_DISPATCH_SCAN", f"{v.get('office_name')} did not record dispatch "
                                             "before the letter was received elsewhere", v["office_id"], now,
                                             user["username"], event_id))

        # route position; unexpected offices get a corrected route through verified links only
        route = dict(item.get("route") or {})
        stops = route.get("stops") or []
        pos = route.get("position", 0)
        idx = next((i for i in range(pos, len(stops)) if stops[i]["office_id"] == office_id), None)
        new_route_doc = None
        if idx is not None:
            if idx > pos + 1:
                exceptions.append(_exception("ROUTE_STOP_SKIPPED", "skipped planned stop(s): " +
                                             ", ".join(s["name"] for s in stops[pos + 1:idx]), office_id, now,
                                             user["username"], event_id))
            route["position"] = idx
        elif not same_office_handover:
            if not any(e["code"] == "UNEXPECTED_OFFICE" for e in exceptions):
                exceptions.append(_exception("OFF_ROUTE", f"{office['name']} is not on the planned route",
                                             office_id, now, user["username"], event_id))
            plan = _plan(db, office_id, final_id, route.get("objective"))
            version = int(route.get("version") or 0) + 1
            new_route_doc = route_doc(item["_id"], version, plan, reason="received at an office not on the route",
                                      actor=user["username"], start_office_id=office_id, supersedes=route.get("route_id"))
            route = route_snapshot(new_route_doc, 0)
            journal.append({"type": "rerouted", "at": now, "by": user["username"], "route_id": new_route_doc["_id"],
                            "version": version, "status": plan["status"], "reason": new_route_doc["reason"]})
            if plan["status"] != "PLANNED":
                exceptions.append(_route_exception(plan, office_id, now))

        # handling visit: reuse (same office), activate a reservation, or create a new one
        if here is not None:
            ref = here["_id"]
        else:
            reservation = next((v for v in visits if v["office_id"] == office_id and v["status"] == "EXPECTED"), None)
            if reservation is not None:
                res = db.office_visits.update_one({"_id": reservation["_id"], "status": "EXPECTED"}, {"$set": {
                    "status": "ACTIVE", "received_at": now, "receipt_event_id": event_id, "expected": True,
                    "route_version": route.get("version")}}, session=session)
                if res.modified_count != 1:
                    raise _Retry()
                ref = reservation["_id"]
            else:
                visit_no = 1 + sum(1 for v in visits if v["office_id"] == office_id)
                ref = next_handling_ref(db, office, session)
                db.office_visits.insert_one({
                    "_id": ref, "item_id": item["_id"], "office_id": office_id, **_names(office), "visit_no": visit_no,
                    "status": "ACTIVE", "role": "destination" if is_final else ("unexpected" if exceptions else "intermediate"),
                    "expected": expected == office_id or idx is not None, "received_at": now, "receipt_event_id": event_id,
                    "created_at": now, "route_version": route.get("version")}, session=session)

        applied = item["status"] != target or target == "in_transit"
        event = _event(event_id=event_id, action="receive", status=target, user=user, office=office, now=now,
                       captured=captured, assessment=_office_assessment(office), applied=applied,
                       handling_ref=ref, route_version=route.get("version"), expected_office_id=expected,
                       exceptions=[e["code"] for e in exceptions], notes=notes, device_id=device_id)
        update = _push_event_update(event, exceptions, journal)
        update["$set"] = {"route": route, "custody": {"state": "at_office", "office_id": office_id, "since": now,
                                                      "handling_ref": ref, "to_office_id": None,
                                                      "at_final_office": is_final}}
        update["$addToSet"] = {"offices_involved": {"$each": [office_id] + [s["office_id"] for s in route.get("stops") or []]}}
        if applied:
            update["$set"].update({"status": target, "status_captured_at": captured, "status_event_id": event_id,
                                   "status_office_id": office_id})
            _notify(db, item, event, now, update)
        if new_route_doc:
            db.item_routes.insert_one(new_route_doc, session=session)
        _commit_item(db, item, update, session)
        fresh = db.items.find_one({"_id": item["_id"]}, session=session)
        return {"decision": "received", "event_id": event_id, "handling_ref": ref,
                "exceptions": [e["code"] for e in exceptions], "item": handling_view(db, fresh, user, session=session)}

    result = _with_retries(db, once)
    if "UNEXPECTED_OFFICE" in (result.get("exceptions") or []):
        _forget_misrouted_dispatch(db, tracking_id, office_id)
    return result


def _forget_misrouted_dispatch(db, tracking_id: str, received_at_office: str) -> None:
    """The letter turned up somewhere else, so the last dispatch choice was wrong: take it out of the learned counts."""
    try:
        item = db.items.find_one({"_id": normalize_tracking_id(tracking_id)}, {"events": 1})
        last = next((e for e in reversed((item or {}).get("events", [])) if e.get("action") == "dispatch"), None)
        if last and last.get("final_office_id") and last.get("to_office_id") != received_at_office:
            forget_decision(db, last["worker_office_id"], last["final_office_id"], last["to_office_id"])
    except Exception:  # noqa: BLE001 - learning must never undo a recorded receipt
        log.exception("could not unlearn a misrouted dispatch")


# --------------------------------------------------------------------------- dispatch
def dispatch(db, user: dict, *, tracking_id: str, event_id: str, to_office_id: str | None = None,
             captured_at: datetime | None = None, notes: str = "", device_id: str = "") -> dict:
    office_id = _require_office_user(user)
    office = _office(db, office_id)

    def once(session):
        item = _item(db, tracking_id, session)
        now = utcnow()
        captured = _captured(captured_at, now)
        prior = next((e for e in item.get("events", []) if e["event_id"] == event_id), None)
        if prior is not None:
            return {"decision": "duplicate", "event_id": event_id, "handling_ref": prior.get("handling_ref"),
                    "item": handling_view(db, item, user)}
        if item["status"] in sm.TERMINAL:
            raise HandlingError("ITEM_CLOSED", f"item is already '{item['status']}'", 409)
        here = db.office_visits.find_one({"item_id": item["_id"], "office_id": office_id, "status": "ACTIVE"}, session=session)
        custody = item.get("custody") or {}
        if here is None:
            if custody.get("state") == "in_transit" and custody.get("from_office_id") == office_id:
                return {"decision": "already_dispatched", "event_id": event_id,
                        "handling_ref": custody.get("from_handling_ref"),
                        "message": "already dispatched from this office; no new event was recorded",
                        "item": handling_view(db, item, user)}
            where = (_office(db, custody.get("office_id"), session) or {}).get("name") if custody.get("office_id") else None
            raise HandlingError("NOT_IN_CUSTODY_HERE", "this office has no confirmed receipt of the letter"
                                + (f"; last confirmed at {where}" if where else "") + ". Receive it first.", 409)
        if item["status"] == "out_for_delivery":
            raise HandlingError("OUT_FOR_DELIVERY", "the letter is with a postman; record the delivery outcome first", 409)
        route = dict(item.get("route") or {})
        final_id = _final_office_id(item)
        if office_id == final_id:
            raise HandlingError("NO_TRANSFER_REQUIRED", "this is the final office: hand the letter to delivery "
                                "(or return) instead of dispatching it", 409)
        stops, pos = route.get("stops") or [], route.get("position", 0)
        planned = None
        if (route.get("status") == "PLANNED" and pos + 1 < len(stops) and stops[pos]["office_id"] == office_id):
            planned = stops[pos + 1]
        suggestion = suggest_next_office(db, office_id, final_id,
                                         planned_next_id=None if not planned or planned.get("decided_later") else planned["office_id"])
        top = (suggestion["suggestions"] or [{}])[0].get("office_id")
        choice = to_office_id or (planned or {}).get("office_id")
        if not choice:
            raise HandlingError("NEXT_OFFICE_REQUIRED", "choose the next office for this letter", 409,
                                suggestions=suggestion["suggestions"])
        check_next_office(db, choice, office_id, session)
        new_route = None
        if planned is None or choice != planned["office_id"]:   # staff decided where it goes next
            plan = staff_next_office_plan(db, office_id, choice, final_id, now=now, session=session)
            new_route = route_doc(item["_id"], int(route.get("version") or 0) + 1, plan,
                                  reason=f"next office chosen at dispatch by {user['username']}", actor=user["username"],
                                  start_office_id=office_id, supersedes=route.get("route_id"))
            db.item_routes.insert_one(new_route, session=session)
            route = route_snapshot(new_route, 0)
            stops, pos = route["stops"], 0
        nxt = stops[pos + 1]
        source = ("route" if planned and choice == planned["office_id"] and not new_route
                  else "suggested" if choice == top else "manual")
        direction = item.get("direction", "forward")
        target = "dispatched" if item["status"] == "accepted" else "in_transit"
        ok, _ = _transition_ok(item["status"], target, direction)
        if not ok:
            raise HandlingError("INVALID_TRANSITION", f"cannot dispatch while the item is '{item['status']}'", 409)
        res = db.office_visits.update_one({"_id": here["_id"], "status": "ACTIVE"}, {"$set": {
            "status": "DISPATCHED", "dispatched_at": now, "dispatch_event_id": event_id,
            "dispatched_to_office_id": nxt["office_id"]}}, session=session)
        if res.modified_count != 1:
            raise _Retry()
        event = _event(event_id=event_id, action="dispatch", status=target, user=user, office=office, now=now,
                       captured=captured, assessment=_office_assessment(office), applied=True,
                       handling_ref=here["_id"], route_version=route.get("version"), to_office_id=nxt["office_id"],
                       to_office_code=nxt.get("office_code"), to_office_name=nxt["name"], exceptions=[],
                       notes=notes, device_id=device_id, final_office_id=final_id,
                       suggested_next_office_id=top, next_office_source=source)
        journal = [{"type": "next_office_selected", "at": now, "by": user["username"], "office_id": office_id,
                    "next_office_id": nxt["office_id"], "source": source, "suggested_next_office_id": top,
                    "route_id": new_route["_id"], "version": new_route["version"]}] if new_route else None
        update = _push_event_update(event, [], journal)
        update["$set"] = {"custody": {"state": "in_transit", "office_id": office_id, "from_office_id": office_id,
                                      "from_handling_ref": here["_id"], "to_office_id": nxt["office_id"], "since": now,
                                      "handling_ref": None},
                          "status": target, "status_captured_at": captured, "status_event_id": event_id,
                          "status_office_id": office_id}
        kwargs = {}
        if new_route:
            route["position"] = 0
            update["$set"]["route"] = route
            update.setdefault("$addToSet", {})["offices_involved"] = nxt["office_id"]
            if any(e.get("code") == "ROUTE_REVIEW_REQUIRED" and e.get("status") == "open" for e in item.get("exceptions", [])):
                update["$set"].update({"exceptions.$[x].status": "resolved", "exceptions.$[x].resolved_at": now,
                                       "exceptions.$[x].resolved_by": user["username"],
                                       "exceptions.$[x].resolution": f"next office chosen: {nxt['name']}"})
                kwargs["array_filters"] = [{"x.code": "ROUTE_REVIEW_REQUIRED", "x.status": "open"}]
        _notify(db, item, event, now, update)
        update.setdefault("$inc", {})["revision"] = 1
        update["$set"]["updated_at"] = now
        res = db.items.update_one({"_id": item["_id"], "revision": item["revision"]}, update, session=session, **kwargs)
        if res.modified_count != 1:
            raise _Retry()
        fresh = db.items.find_one({"_id": item["_id"]}, session=session)
        return {"decision": "dispatched", "event_id": event_id, "handling_ref": here["_id"], "to_office": nxt,
                "final_office_id": final_id, "next_office_source": source,
                "item": handling_view(db, fresh, user, session=session)}

    result = _with_retries(db, once)
    if result.get("decision") == "dispatched":
        try:   # every confirmed dispatch is a training example for the next-office suggestion
            record_decision(db, office_id, result["final_office_id"], result["to_office"]["office_id"])
        except Exception:   # noqa: BLE001 - learning must never undo a recorded dispatch
            log.exception("could not record the next-office decision")
    return result


# --------------------------------------------------------------------------- supervisor actions
def _supervisor(user: dict, item: dict) -> None:
    if user["role"] == "admin":
        return
    if user["role"] not in SUPERVISOR_ROLES:
        raise HandlingError("NOT_AUTHORISED", "only a postmaster can do this", 403)
    custody_office = (item.get("custody") or {}).get("office_id")
    involved = {item["origin_office_id"], item.get("destination_office_id"), custody_office,
                (item.get("custody") or {}).get("to_office_id")}
    if user.get("office_id") not in involved:
        raise HandlingError("NOT_AUTHORISED", "the letter is not at, or bound for, your office", 403)


def _route_start(item: dict) -> str:
    c = item.get("custody") or {}
    return c.get("to_office_id") if c.get("state") == "in_transit" and c.get("to_office_id") else c.get("office_id") or item["origin_office_id"]


def _new_route_version(db, item: dict, *, final_office_id: str, reason: str, actor: str, objective: str | None,
                       session) -> tuple[dict, dict]:
    route = item.get("route") or {}
    start = _route_start(item)
    plan = _plan(db, start, final_office_id, objective or route.get("objective"))
    version = int(route.get("version") or 0) + 1
    doc = route_doc(item["_id"], version, plan, reason=reason, actor=actor, start_office_id=start,
                    supersedes=route.get("route_id"))
    db.item_routes.insert_one(doc, session=session)
    return doc, route_snapshot(doc, 0)


def reroute(db, user: dict, tracking_id: str, *, reason: str, objective: str | None = None) -> dict:
    def once(session):
        item = _item(db, tracking_id, session)
        _supervisor(user, item)
        if item["status"] in sm.TERMINAL:
            raise HandlingError("ITEM_CLOSED", f"item is already '{item['status']}'", 409)
        now = utcnow()
        doc, snap = _new_route_version(db, item, final_office_id=_final_office_id(item), reason=reason,
                                       actor=user["username"], objective=objective, session=session)
        exceptions = [] if doc["status"] == "PLANNED" else [_route_exception(doc, doc["start_office_id"], now)]
        update = {"$set": {"route": snap}, "$push": {"journal": {"type": "rerouted", "at": now, "by": user["username"],
                                                                 "route_id": doc["_id"], "version": doc["version"],
                                                                 "status": doc["status"], "reason": reason}},
                  "$addToSet": {"offices_involved": {"$each": [s["office_id"] for s in doc.get("stops", [])]}}}
        if exceptions:
            update["$push"]["exceptions"] = {"$each": exceptions}
        _commit_item(db, item, update, session)
        return {"route": snap, "item": handling_view(db, db.items.find_one({"_id": item["_id"]}, session=session), user, session=session)}

    return _with_retries(db, once)


def confirm_route(db, user: dict, tracking_id: str, *, stop_office_ids: list[str], reason: str) -> dict:
    """Staff at the office holding the letter confirm its route. The legs become staff-confirmed connections
    (also used for later letters), a new route version is planned, and open route-review exceptions close."""
    if user["role"] not in HANDLING_ROLES:
        raise HandlingError("NOT_AUTHORISED", "your role cannot confirm routes", 403)
    item = _item(db, tracking_id)
    if item["status"] in sm.TERMINAL:
        raise HandlingError("ITEM_CLOSED", f"item is already '{item['status']}'", 409)
    start, final = _route_start(item), _final_office_id(item)
    names = {o["_id"]: o.get("name") for o in db.offices.find({"_id": {"$in": [start, final]}}, {"name": 1})}
    if stop_office_ids[0] != start:
        raise HandlingError("ROUTE_START_MISMATCH", f"the route must start at {names.get(start, start)}, where the "
                                                    "letter is now", 422)
    if stop_office_ids[-1] != final:
        raise HandlingError("ROUTE_END_MISMATCH", f"the route must end at {names.get(final, final)}, the final office", 422)
    if user["role"] != "admin" and user.get("office_id") != start:
        raise HandlingError("NOT_AUTHORISED", "only the office that holds the letter can confirm its route", 403)
    try:
        conns = confirm_route_connections(db, user, stop_office_ids, reason=reason, context={"tracking_id": item["_id"]})
    except RouteConfirmError as exc:
        raise HandlingError(exc.code, exc.message, exc.http) from None

    def once(session):
        current = _item(db, tracking_id, session)
        now = utcnow()
        doc, snap = _new_route_version(db, current, final_office_id=final, reason=f"route confirmed by staff: {reason}",
                                       actor=user["username"], objective=None, session=session)
        update: dict = {"$set": {"route": snap},
                        "$push": {"journal": {"type": "route_confirmed", "at": now, "by": user["username"],
                                              "route_id": doc["_id"], "version": doc["version"], "status": doc["status"],
                                              "stops": stop_office_ids, "connections_created": conns["created"],
                                              "reason": reason}},
                        "$addToSet": {"offices_involved": {"$each": [s["office_id"] for s in doc.get("stops", [])]}}}
        kwargs = {}
        open_reviews = [e for e in current.get("exceptions", [])
                        if e.get("code") == "ROUTE_REVIEW_REQUIRED" and e.get("status") == "open"]
        if doc["status"] == "PLANNED" and open_reviews:
            update["$set"].update({"exceptions.$[x].status": "resolved", "exceptions.$[x].resolved_at": now,
                                   "exceptions.$[x].resolved_by": user["username"],
                                   "exceptions.$[x].resolution": f"route confirmed (version {doc['version']})"})
            kwargs["array_filters"] = [{"x.code": "ROUTE_REVIEW_REQUIRED", "x.status": "open"}]
        elif doc["status"] != "PLANNED" and not open_reviews:
            update["$push"]["exceptions"] = _route_exception(doc, doc["start_office_id"], now)
        update.setdefault("$inc", {})["revision"] = 1
        update["$set"]["updated_at"] = now
        res = db.items.update_one({"_id": current["_id"], "revision": current["revision"]}, update, session=session, **kwargs)
        if res.modified_count != 1:
            raise _Retry()
        return {"route": snap, "connections": conns,
                "item": handling_view(db, db.items.find_one({"_id": current["_id"]}, session=session), user, session=session)}

    return _with_retries(db, once)


def correct_address(db, user: dict, tracking_id: str, *, recipient: dict, destination_office_id: str, reason: str) -> dict:
    s = get_settings()

    def once(session):
        item = _item(db, tracking_id, session)
        _supervisor(user, item)
        if item["status"] in sm.TERMINAL or item.get("direction") == "return":
            raise HandlingError("ITEM_CLOSED", "the address can no longer be corrected", 409)
        new_office = _office(db, destination_office_id, session)
        if new_office is None:
            raise HandlingError("UNKNOWN_OFFICE", "destination office not found", 422)
        now = utcnow()
        merged = {**item["recipient"], **{k: v for k, v in recipient.items() if v is not None}}
        resolution = resolve_address(db, merged)
        old_dest = item["destination_office_id"]
        journal = [{"type": "address_corrected", "at": now, "by": user["username"], "reason": reason,
                    "old_destination_office_id": old_dest, "new_destination_office_id": destination_office_id,
                    "resolution_status": resolution["status"]}]
        sets = {"recipient": merged, "destination_office_id": destination_office_id,
                "destination_office_code": new_office.get("office_code"),
                "destination_confirmation": {"office_id": destination_office_id, "method": "address_correction",
                                             "by": user["username"], "at": now, "reason": reason,
                                             "resolution_status": resolution["status"]},
                "address_resolution": resolution}
        if old_dest != destination_office_id:
            db.office_visits.update_many({"item_id": item["_id"], "office_id": old_dest, "status": "EXPECTED"},
                                         {"$set": {"status": "CANCELLED", "cancelled_at": now,
                                                   "cancel_reason": "address corrected"}}, session=session)
            if s.reserve_destination_reference:
                ref = next_handling_ref(db, new_office, session)
                visits_here = db.office_visits.count_documents({"item_id": item["_id"], "office_id": destination_office_id},
                                                               session=session)
                db.office_visits.insert_one({"_id": ref, "item_id": item["_id"], "office_id": destination_office_id,
                                             **_names(new_office), "visit_no": visits_here + 1, "status": "EXPECTED",
                                             "role": "destination", "expected": True, "reserved_at": now,
                                             "received_at": None, "created_at": now}, session=session)
                sets["handling.reserved_destination_ref"] = ref
                journal.append({"type": "destination_reference_reserved", "at": now, "by": user["username"],
                                "handling_ref": ref, "office_id": destination_office_id,
                                "note": "reservation only - not an arrival"})
        item_for_route = {**item, "destination_office_id": destination_office_id}
        doc, snap = _new_route_version(db, item_for_route, final_office_id=destination_office_id,
                                       reason=f"address correction: {reason}", actor=user["username"], objective=None,
                                       session=session)
        sets["route"] = snap
        journal.append({"type": "rerouted", "at": now, "by": user["username"], "route_id": doc["_id"],
                        "version": doc["version"], "status": doc["status"], "reason": "address correction"})
        update = {"$set": sets, "$push": {"journal": {"$each": journal},
                                          "recipient_history": {"at": now, "by": user["username"], "reason": reason,
                                                                "previous": item["recipient"]}},
                  "$addToSet": {"offices_involved": {"$each": [destination_office_id] + [s["office_id"] for s in doc.get("stops", [])]}}}
        if doc["status"] != "PLANNED":
            update["$push"]["exceptions"] = {"$each": [_route_exception(doc, doc["start_office_id"], now)]}
        _commit_item(db, item, update, session)
        return {"route": snap, "resolution": resolution,
                "item": handling_view(db, db.items.find_one({"_id": item["_id"]}, session=session), user, session=session)}

    return _with_retries(db, once)


def start_return(db, user: dict, tracking_id: str, *, event_id: str, reason: str, return_office_id: str | None = None,
                 return_reason_detail: str = "", early_return: bool = False) -> dict:
    """Return to sender: route to the delivery office of the sender's *validated* return address."""
    def once(session):
        item = _item(db, tracking_id, session)
        _supervisor(user, item)
        prior = next((e for e in item.get("events", []) if e["event_id"] == event_id), None)
        if prior is not None:
            return {"decision": "duplicate", "item": handling_view(db, item, user)}
        if item.get("direction") == "return":
            raise HandlingError("ALREADY_RETURNING", "a return has already started", 409)
        if not sm.is_valid_transition(item["status"], "return_started", "forward"):
            raise HandlingError("INVALID_TRANSITION", f"a return can start only at the delivery office after a failed "
                                f"delivery (item is '{item['status']}')", 409)
        until = (item.get("hold") or {}).get("until")
        if until and until > utcnow() and not early_return:
            raise HandlingError("HOLD_NOT_OVER", f"the letter is held for collection until {until:%Y-%m-%d}; "
                                "tick 'return early' and give the reason to return it before then", 409,
                                hold_until=until.isoformat())
        resolution = resolve_address(db, item.get("sender") or {})
        target_id = return_office_id
        if not target_id:
            if resolution["status"] != "RESOLVED":
                raise HandlingError("RETURN_ADDRESS_UNCONFIRMED", "the sender's address does not resolve to one "
                                    "delivery office; choose the return office", 409, resolution=resolution)
            target_id = resolution["suggested"]["office_id"]
        elif not return_reason_detail and (resolution["status"] != "RESOLVED" or
                                           (resolution.get("suggested") or {}).get("office_id") != target_id):
            raise HandlingError("REASON_REQUIRED", "explain why this return office was chosen", 422, resolution=resolution)
        target = _office(db, target_id, session)
        if target is None:
            raise HandlingError("UNKNOWN_OFFICE", "return office not found", 422)
        office = _office(db, user["office_id"], session) or {"_id": user["office_id"]}
        now = utcnow()
        item_r = {**item, "direction": "return"}
        doc, snap = _new_route_version(db, item_r, final_office_id=target_id, reason=f"return to sender: {reason}",
                                       actor=user["username"], objective=None, session=session)
        event = _event(event_id=event_id, action="return_started", status="return_started", user=user, office=office,
                       now=now, captured=now, assessment={"result": "not_assessed", "reasons": ["supervisor action"],
                                                          "reference": None},
                       applied=True, handling_ref=(item.get("custody") or {}).get("handling_ref"),
                       route_version=doc["version"], reason=reason, exceptions=[])
        update = _push_event_update(event, [] if doc["status"] == "PLANNED" else [_route_exception(doc, doc["start_office_id"], now)],
                                    [{"type": "return_started", "at": now, "by": user["username"], "reason": reason,
                                      "return_office_id": target_id, "resolution_status": resolution["status"],
                                      "selection_reason": return_reason_detail}])
        if until and until > now:
            update["$push"]["journal"]["$each"].append({"type": "early_return", "at": now, "by": user["username"],
                                                        "hold_until": until, "reason": reason})
        update["$set"] = {"direction": "return", "return_office_id": target_id, "return_office_code": target.get("office_code"),
                          "return_resolution": resolution, "route": snap, "status": "return_started",
                          "status_captured_at": now, "status_event_id": event_id, "status_office_id": office["_id"]}
        update["$addToSet"] = {"offices_involved": {"$each": [target_id] + [s["office_id"] for s in doc.get("stops", [])]}}
        _notify(db, item, event, now, update)
        _commit_item(db, item, update, session)
        return {"decision": "return_started", "route": snap,
                "item": handling_view(db, db.items.find_one({"_id": item["_id"]}, session=session), user, session=session)}

    return _with_retries(db, once)


COLLECT_ROLES = ("counter_officer", "postmaster", "admin")


def collect_at_counter(db, user: dict, tracking_id: str, *, event_id: str, acknowledgement: dict) -> dict:
    """The addressee (or an authorised agent) collects a letter held at the delivery office.

    Registered mail is handed over only against a signed receipt, so this needs the recipient's name and either a
    signature or a checked identity document. It ends the journey as 'delivered', with the collection recorded.
    """
    office_id = _require_office_user(user)
    if user["role"] not in COLLECT_ROLES:
        raise HandlingError("NOT_AUTHORISED", "only counter staff or the postmaster hand letters over at the counter", 403)
    ack = acknowledgement or {}
    if not (ack.get("recipient_name") or "").strip() or not (ack.get("signature_svg") or ack.get("id_checked")):
        raise HandlingError("ACK_REQUIRED", "write the collector's name and take a signature or check their identity "
                            "document", 422)
    office = _office(db, office_id)

    def once(session):
        item = _item(db, tracking_id, session)
        prior = next((e for e in item.get("events", []) if e["event_id"] == event_id), None)
        if prior is not None:
            return {"decision": "duplicate", "item": handling_view(db, item, user)}
        custody = item.get("custody") or {}
        if item.get("direction") == "return" or item["status"] not in ("at_destination_office", "delivery_attempted"):
            raise HandlingError("NOT_WAITING_FOR_COLLECTION", f"the letter is '{item['status']}'; only a letter waiting at "
                                "its delivery office can be collected", 409)
        if _final_office_id(item) != office_id or custody.get("office_id") != office_id or custody.get("state") != "at_office":
            raise HandlingError("NOT_HELD_HERE", "this office is not holding the letter for delivery", 409)
        now = utcnow()
        event = _event(event_id=event_id, action="collect", status="delivered", user=user, office=office, now=now,
                       captured=now, assessment={"result": "not_assessed", "reasons": ["counter collection"],
                                                 "reference": None},
                       applied=True, handling_ref=custody.get("handling_ref"),
                       route_version=(item.get("route") or {}).get("version"), exceptions=[], collected_at_counter=True)
        event["acknowledgement"] = {k: ack.get(k) for k in ("type", "recipient_name", "relationship", "reference",
                                                            "signature_svg", "id_checked", "id_last4")}
        db.office_visits.update_many({"item_id": item["_id"], "status": "ACTIVE"}, {"$set": {
            "status": "CLOSED", "closed_at": now, "close_reason": "collected at the counter"}}, session=session)
        update = _push_event_update(event, [], [{"type": "collected_at_counter", "at": now, "by": user["username"],
                                                 "office_id": office_id, "collector": ack.get("recipient_name")}])
        update["$set"] = {"status": "delivered", "status_captured_at": now, "status_event_id": event_id,
                          "status_office_id": office_id, "custody": {**custody, "state": "delivered", "since": now}}
        update["$unset"] = {"hold": ""}
        _notify(db, item, event, now, update)
        _commit_item(db, item, update, session)
        return {"decision": "collected", "item": handling_view(db, db.items.find_one({"_id": item["_id"]}, session=session),
                                                               user, session=session)}

    return _with_retries(db, once)


def raise_exception(db, user: dict, tracking_id: str, *, code: str, message: str) -> dict:
    def once(session):
        item = _item(db, tracking_id, session)
        if user["role"] not in HANDLING_ROLES:
            raise HandlingError("NOT_AUTHORISED", "your role cannot raise handling exceptions", 403)
        ex = _exception(code, message, user.get("office_id"), utcnow(), user["username"])
        _commit_item(db, item, {"$push": {"exceptions": ex}}, session)
        return ex

    return _with_retries(db, once)


def resolve_exception(db, user: dict, tracking_id: str, exception_id: str, *, resolution: str) -> dict:
    def once(session):
        item = _item(db, tracking_id, session)
        _supervisor(user, item)
        ex = next((e for e in item.get("exceptions", []) if e["exception_id"] == exception_id), None)
        if ex is None or ex["status"] != "open":
            raise HandlingError("NOT_OPEN", "exception is not open", 409)
        now = utcnow()
        res = db.items.update_one({"_id": item["_id"], "revision": item["revision"]},
                                  {"$set": {"exceptions.$[x].status": "resolved", "exceptions.$[x].resolved_at": now,
                                            "exceptions.$[x].resolved_by": user["username"],
                                            "exceptions.$[x].resolution": resolution[:300], "updated_at": now},
                                   "$inc": {"revision": 1}},
                                  array_filters=[{"x.exception_id": exception_id}], session=session)
        if res.modified_count != 1:
            raise _Retry()
        return {"exception_id": exception_id, "status": "resolved"}

    return _with_retries(db, once)


# --------------------------------------------------------------------------- legacy status scans
def sync_after_status_scan(db, tracking_id: str, event: dict, user: dict) -> None:
    """Keep custody and handling visits in step with the older status-scan endpoint (/api/scans).

    Best effort: it never rejects a scan that the status pipeline accepted.
    """
    status, office_id = event["requested_status"], user.get("office_id")
    try:
        item = db.items.find_one({"_id": tracking_id})
        if item is None or not office_id:
            return
        now = utcnow()
        active = list(db.office_visits.find({"item_id": tracking_id, "status": "ACTIVE"}))
        sets: dict = {}
        if status == "dispatched":
            route = item.get("route") or {}
            nxt = next_stop(route)
            for v in active:
                db.office_visits.update_one({"_id": v["_id"], "status": "ACTIVE"}, {"$set": {
                    "status": "DISPATCHED", "dispatched_at": now, "dispatch_event_id": event["event_id"],
                    "dispatched_to_office_id": nxt["office_id"] if nxt else None}})
            sets["custody"] = {"state": "in_transit", "office_id": office_id, "from_office_id": office_id,
                               "from_handling_ref": active[0]["_id"] if active else None,
                               "to_office_id": nxt["office_id"] if nxt else None, "since": now, "handling_ref": None}
        elif status in ("in_transit", "at_destination_office"):
            if not any(v["office_id"] == office_id for v in active):
                for v in active:
                    db.office_visits.update_one({"_id": v["_id"], "status": "ACTIVE"}, {"$set": {
                        "status": "CLOSED", "closed_at": now, "close_reason": "status scan at another office"}})
                office = _office(db, office_id)
                reservation = db.office_visits.find_one_and_update(
                    {"item_id": tracking_id, "office_id": office_id, "status": "EXPECTED"},
                    {"$set": {"status": "ACTIVE", "received_at": now, "receipt_event_id": event["event_id"]}})
                if reservation:
                    ref = reservation["_id"]
                else:
                    ref = next_handling_ref(db, office or {"_id": office_id})
                    visit_no = 1 + db.office_visits.count_documents({"item_id": tracking_id, "office_id": office_id})
                    try:
                        db.office_visits.insert_one({"_id": ref, "item_id": tracking_id, "office_id": office_id,
                                                     **_names(office), "visit_no": visit_no, "status": "ACTIVE",
                                                     "role": "destination" if status == "at_destination_office" else "intermediate",
                                                     "expected": False, "received_at": now,
                                                     "receipt_event_id": event["event_id"], "created_at": now,
                                                     "source": "status_scan"})
                    except DuplicateKeyError:
                        return
            else:
                ref = next(v["_id"] for v in active if v["office_id"] == office_id)
            route = dict(item.get("route") or {})
            stops = route.get("stops") or []
            idx = next((i for i in range(route.get("position", 0), len(stops)) if stops[i]["office_id"] == office_id), None)
            if idx is not None:
                sets["route.position"] = idx
            sets["custody"] = {"state": "at_office", "office_id": office_id, "since": now, "handling_ref": ref,
                               "to_office_id": None, "at_final_office": office_id == _final_office_id(item)}
        elif status in ("delivered", "returned_to_sender"):
            for v in active:
                db.office_visits.update_one({"_id": v["_id"], "status": "ACTIVE"}, {"$set": {
                    "status": "CLOSED", "closed_at": now, "close_reason": status}})
            sets["custody"] = {**(item.get("custody") or {}), "state": status, "since": now}
        elif status == "out_for_delivery":
            sets["custody"] = {**(item.get("custody") or {}), "state": "out_for_delivery", "since": now}
        elif status == "delivery_attempted":
            sets["custody"] = {**(item.get("custody") or {}), "state": "at_office", "since": now}
            # the letter waits at the office for collection before any return (notice left at the address)
            attempts = 1 + sum(1 for e in item.get("events", []) if e.get("requested_status") == "delivery_attempted"
                               and e.get("event_id") != event["event_id"] and e.get("applied_to_state"))
            days = get_settings().failed_delivery_hold_days
            sets["hold"] = {"since": now, "until": now + timedelta(days=days), "days": days, "office_id": office_id,
                            "notice_ref": f"N-{tracking_id[-6:]}-{attempts}", "attempts": attempts}
        if sets:
            db.items.update_one({"_id": tracking_id}, {"$set": sets, "$addToSet": {"offices_involved": office_id}})
    except Exception:  # noqa: BLE001 - never break the status pipeline
        log.exception("custody sync failed for %s", tracking_id)


# --------------------------------------------------------------------------- views
def handling_view(db, item: dict, user: dict | None = None, session=None) -> dict:
    route = item.get("route") or {}
    stops = route.get("stops") or []
    pos = route.get("position", 0)
    custody = item.get("custody") or {}
    final_id = _final_office_id(item)
    offices = {o["_id"]: o for o in db.offices.find(
        {"_id": {"$in": list({item["origin_office_id"], item.get("destination_office_id"), final_id,
                              custody.get("office_id"), custody.get("to_office_id")} - {None})}},
        BRIEF_PROJECTION, session=session)}
    visits = list(db.office_visits.find({"item_id": item["_id"]}, session=session).sort("created_at", 1))
    active = next((v for v in visits if v["status"] == "ACTIVE"), None)
    receipts = [e for e in item.get("events", []) if e.get("action") == "receive" or
                (e.get("requested_status") in ("accepted", "in_transit", "at_destination_office") and e.get("applied_to_state"))]
    last = receipts[-1] if receipts else None
    nxt = None
    provisional = False
    if custody.get("state") == "in_transit":
        nxt = _office_label(offices.get(custody.get("to_office_id")))
    elif route.get("status") == "PLANNED" and pos + 1 < len(stops) and custody.get("state") == "at_office":
        nxt = {k: stops[pos + 1].get(k) for k in ("office_id", "office_code", "name")}
        provisional = bool(stops[pos + 1].get("decided_later"))
    stop_rows = []
    for i, s in enumerate(stops):
        state = "completed" if i < pos else ("current" if i == pos else "remaining")
        if custody.get("state") == "in_transit" and i == pos:
            state = "completed"
        stop_rows.append({**s, "state": state})
    label = item.get("label") or {}
    printed = (label.get("snapshot") or {})
    view = {
        "tracking_id": item["_id"], "status": item["status"], "status_label": sm.LABELS.get(item["status"], item["status"]),
        "direction": item.get("direction", "forward"),
        "origin_office": _office_label(offices.get(item["origin_office_id"])),
        "final_delivery_office": _office_label(offices.get(item.get("destination_office_id"))),
        "return_office": _office_label(offices.get(item.get("return_office_id"))) if item.get("return_office_id") else None,
        "current_handling_ref": active["_id"] if active else None,
        "reserved_destination_ref": (item.get("handling") or {}).get("reserved_destination_ref"),
        "custody": {**custody, "office": _office_label(offices.get(custody.get("office_id"))),
                    "to_office": _office_label(offices.get(custody.get("to_office_id")))},
        "last_confirmed": {"office": _office_label(offices.get(last.get("worker_office_id"))) or
                           {"office_id": last.get("worker_office_id"), "name": last.get("office_name")},
                           "status": last.get("requested_status"), "at": last.get("captured_at"),
                           "handling_ref": last.get("handling_ref")} if last else None,
        "next_office": nxt,
        "next_office_provisional": provisional,
        "no_transfer_required": custody.get("state") == "at_office" and custody.get("office_id") == final_id,
        "route": {**{k: route.get(k) for k in ("route_id", "version", "status", "objective", "objective_label", "network",
                                                "network_version", "missing", "explanation", "total_distance_km",
                                                "transfers", "reason", "calculated_at", "objective_fallback",
                                                "requested_objective", "start_office_id", "destination_office_id",
                                                "origin_office", "destination_office")},
                  "stops": stop_rows},
        "label_snapshot": {"printed": bool(printed), "initial_next_office": printed.get("initial_next_office"),
                           "route_version": printed.get("route_version"),
                           "route_changed_since_print": bool(printed) and printed.get("route_version") != route.get("version")},
        "exceptions_open": [e for e in item.get("exceptions", []) if e.get("status") == "open"],
        "visits": [{k: v.get(k) for k in ("_id", "office_id", "office_code", "office_name", "visit_no", "status", "role",
                                           "received_at", "dispatched_at", "dispatched_to_office_id", "reserved_at",
                                           "closed_at", "close_reason")} for v in visits],
        "journal": item.get("journal", [])[-20:],
        "hold": {k: (item.get("hold") or {}).get(k) for k in ("since", "until", "days", "notice_ref", "attempts")}
                if item.get("hold") else None,
        "destination_town": (item.get("recipient") or {}).get("city"),
        "destination_postcode": (item.get("recipient") or {}).get("postcode"),
    }
    if user:
        here = user.get("office_id")
        can_receive = user["role"] in HANDLING_ROLES and item["status"] not in sm.TERMINAL and not (active and active["office_id"] == here and
                                                                                                    item["status"] != "accepted")
        can_dispatch = (user["role"] in HANDLING_ROLES and bool(active) and active["office_id"] == here and
                        custody.get("state") == "at_office" and here != final_id and item["status"] not in sm.TERMINAL
                        and item["status"] != "out_for_delivery")
        view["for_your_office"] = {
            "office_id": here, "can_receive": can_receive, "can_dispatch": can_dispatch,
            "expected_here": custody.get("state") == "in_transit" and custody.get("to_office_id") == here,
            "holds_letter": bool(active and active["office_id"] == here),
            "is_final_office": here == final_id,
            "route_start_office_id": _route_start(item),
            "can_confirm_route": (user["role"] in HANDLING_ROLES and item["status"] not in sm.TERMINAL
                                  and route.get("status") != "PLANNED" and here == _route_start(item)),
        }
    return view
