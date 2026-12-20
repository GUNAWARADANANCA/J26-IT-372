"""Office handling: receive / dispatch scanning, live next office, reroute, corrections, returns, exceptions.

A lookup never changes anything. Only an authenticated Receive or Dispatch request records that action,
for the office of the signed-in officer (taken from the token, never from the request body).
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from pymongo import DESCENDING

from ..audit import audit
from ..db import get_db
from ..schemas import (AddressCorrectionIn, BagIn, BagReceiveIn, CollectIn, ExceptionIn, HandlingScanIn, RerouteIn,
                       ResolveExceptionIn, ReturnIn, RouteConfirmIn)
from ..services.labels import code128_svg
from ..services.postal import bags as mail_bags
from ..security import get_current_user, require_roles
from ..services.postal import handling as h
from ..services.tracking_id import is_valid_tracking_id, normalize_tracking_id
from .common import problem

router = APIRouter(prefix="/api/handling", tags=["office handling"])
staff = get_current_user
office_staff = require_roles("counter_officer", "hub_officer", "postmaster")
supervisor = require_roles("postmaster")


def _run(fn, *args, **kwargs):
    try:
        return jsonable_encoder(fn(*args, **kwargs))
    except h.HandlingError as exc:
        raise problem(exc.code, exc.message, exc.http, **exc.extra) from None


def _visible(item: dict, user: dict) -> bool:
    if user["role"] in ("admin", "hub_officer"):
        return True
    return user.get("office_id") in set(item.get("offices_involved") or []) | {item["origin_office_id"], item.get("destination_office_id")}


@router.get("/lookup/{tracking_id}")
def lookup(tracking_id: str, user: dict = Depends(staff)):
    """Read-only: what this letter is, where it was last confirmed and where it goes next."""
    tid = normalize_tracking_id(tracking_id)
    db = get_db()
    item = db.items.find_one({"_id": tid}, {"outbox": 0, "public_access": 0, "payment": 0, "quote": 0})
    if item is None:
        raise problem("UNKNOWN_ITEM", "no registered item with this identifier" +
                      ("" if is_valid_tracking_id(tid) else " (the check character does not match - rescan)"), 404)
    view = h.handling_view(db, item, user)
    if not _visible(item, user):
        # an office that is not on the route may still physically hold it: show routing data only
        view = {k: view[k] for k in ("tracking_id", "status", "status_label", "final_delivery_office", "next_office",
                                     "custody", "for_your_office", "destination_town", "destination_postcode")}
    return jsonable_encoder(view)


@router.post("/receive")
def receive(body: HandlingScanIn, user: dict = Depends(office_staff)):
    result = _run(h.receive, get_db(), user, tracking_id=body.tracking_id, event_id=body.event_id,
                  captured_at=body.captured_at, notes=body.notes, device_id=body.device_id)
    audit(user["username"], f"handling.{result['decision']}", normalize_tracking_id(body.tracking_id),
          {"event_id": body.event_id, "handling_ref": result.get("handling_ref"), "exceptions": result.get("exceptions")})
    return result


@router.post("/dispatch")
def dispatch(body: HandlingScanIn, user: dict = Depends(office_staff)):
    result = _run(h.dispatch, get_db(), user, tracking_id=body.tracking_id, event_id=body.event_id,
                  to_office_id=body.to_office_id, captured_at=body.captured_at, notes=body.notes,
                  device_id=body.device_id)
    audit(user["username"], f"handling.{result['decision']}", normalize_tracking_id(body.tracking_id),
          {"event_id": body.event_id, "to": (result.get("to_office") or {}).get("office_id")})
    return result


# --------------------------------------------------------------------------- bags with a dispatch list
@router.post("/bags", status_code=201)
def close_bag(body: BagIn, user: dict = Depends(office_staff)):
    """Close a bag: dispatch every listed letter to the same next office under one bag number."""
    result = _run(mail_bags.close_bag, get_db(), user, event_id=body.event_id, to_office_id=body.to_office_id,
                  tracking_ids=body.tracking_ids)
    audit(user["username"], "handling.bag_closed", result["bag"]["_id"],
          {"to": body.to_office_id, "letters": result["bag"]["count"], "failed": len(result["bag"].get("failed") or [])})
    return result


@router.get("/bags")
def office_bags(user: dict = Depends(office_staff)):
    return jsonable_encoder(mail_bags.bags_for_office(get_db(), user.get("office_id")))


@router.get("/bags/{bag_id}")
def bag(bag_id: str, user: dict = Depends(staff)):
    return _run(mail_bags.get_bag, get_db(), bag_id)


@router.get("/bags/{bag_id}/list")
def bag_list(bag_id: str, user: dict = Depends(staff)):
    """The printable dispatch list: the bag number as a barcode and every letter on it."""
    view = _run(mail_bags.get_bag, get_db(), bag_id)
    return {**view, "barcode_svg": code128_svg(view["_id"])}


@router.post("/bags/{bag_id}/receive")
def receive_bag(bag_id: str, body: BagReceiveIn, user: dict = Depends(office_staff)):
    """Receive every letter on the bag's list here; if the letters are also scanned, check them against it."""
    result = _run(mail_bags.receive_bag, get_db(), user, bag_id, event_id=body.event_id, scanned=body.scanned_tracking_ids)
    audit(user["username"], "handling.bag_received", bag_id.upper(),
          {"missing": result.get("missing"), "extra": result.get("extra")})
    return result


@router.get("/queue")
def queue(user: dict = Depends(office_staff)):
    """Letters held by, or on their way to, the officer's office, and open exceptions there."""
    db, office = get_db(), user.get("office_id")
    projection = {"status": 1, "custody": 1, "route.status": 1, "route.stops": 1, "route.position": 1,
                  "destination_office_id": 1, "recipient.city": 1, "recipient.postcode": 1, "exceptions": 1, "accepted_at": 1}
    held_ids = [v["item_id"] for v in db.office_visits.find({"office_id": office, "status": "ACTIVE"}, {"item_id": 1}).limit(300)]
    held = list(db.items.find({"_id": {"$in": held_ids}}, projection).sort("accepted_at", DESCENDING))
    expected = list(db.items.find({"custody.state": "in_transit", "custody.to_office_id": office}, projection).limit(300))
    attention = list(db.items.find({"offices_involved": office, "exceptions.status": "open"}, projection).limit(100))

    def row(i):
        route = i.get("route") or {}
        stops, pos = route.get("stops") or [], route.get("position", 0)
        nxt = stops[pos + 1] if route.get("status") == "PLANNED" and pos + 1 < len(stops) else None
        return {"tracking_id": i["_id"], "status": i["status"], "custody": i.get("custody"), "route_status": route.get("status"),
                "next_office": nxt, "destination_office_id": i.get("destination_office_id"),
                "town": (i.get("recipient") or {}).get("city"), "postcode": (i.get("recipient") or {}).get("postcode"),
                "open_exceptions": sum(1 for e in i.get("exceptions", []) if e.get("status") == "open")}
    return jsonable_encoder({"office_id": office, "held": [row(i) for i in held], "expected": [row(i) for i in expected],
                             "attention": [row(i) for i in attention]})


@router.get("/{tracking_id}/routes")
def route_versions(tracking_id: str, user: dict = Depends(staff)):
    db = get_db()
    tid = normalize_tracking_id(tracking_id)
    item = db.items.find_one({"_id": tid}, {"origin_office_id": 1, "destination_office_id": 1, "offices_involved": 1})
    if item is None or not _visible(item, user):
        raise problem("UNKNOWN_ITEM", "no registered item with this identifier that your office handles", 404)
    return jsonable_encoder(list(db.item_routes.find({"item_id": tid}).sort("version", 1)))


@router.post("/{tracking_id}/reroute")
def reroute(tracking_id: str, body: RerouteIn, user: dict = Depends(supervisor)):
    result = _run(h.reroute, get_db(), user, tracking_id, reason=body.reason, objective=body.objective)
    audit(user["username"], "handling.rerouted", normalize_tracking_id(tracking_id), {"reason": body.reason,
                                                                                       "status": result["route"]["status"]})
    return result


@router.post("/{tracking_id}/route-confirmation")
def route_confirmation(tracking_id: str, body: RouteConfirmIn, user: dict = Depends(office_staff)):
    """The office holding the letter confirms its route; the legs are saved for later letters too."""
    result = _run(h.confirm_route, get_db(), user, tracking_id, stop_office_ids=body.stop_office_ids, reason=body.reason)
    audit(user["username"], "handling.route_confirmed", normalize_tracking_id(tracking_id),
          {"stops": body.stop_office_ids, "created": result["connections"]["created"], "status": result["route"]["status"]})
    return result


@router.post("/{tracking_id}/address-correction")
def address_correction(tracking_id: str, body: AddressCorrectionIn, user: dict = Depends(supervisor)):
    result = _run(h.correct_address, get_db(), user, tracking_id, recipient=body.recipient.model_dump(exclude_unset=True),
                  destination_office_id=body.destination_office_id, reason=body.reason)
    audit(user["username"], "handling.address_corrected", normalize_tracking_id(tracking_id),
          {"destination": body.destination_office_id, "reason": body.reason})
    return result


@router.post("/{tracking_id}/return")
def return_to_sender(tracking_id: str, body: ReturnIn, user: dict = Depends(supervisor)):
    result = _run(h.start_return, get_db(), user, tracking_id, event_id=body.event_id, reason=body.reason,
                  return_office_id=body.return_office_id, return_reason_detail=body.selection_reason,
                  early_return=body.early_return)
    audit(user["username"], "handling.return_started", normalize_tracking_id(tracking_id), {"reason": body.reason})
    return result


@router.post("/{tracking_id}/collected")
def collected(tracking_id: str, body: CollectIn, user: dict = Depends(office_staff)):
    """The addressee collects the letter at the delivery office counter (after a failed delivery, for example)."""
    result = _run(h.collect_at_counter, get_db(), user, tracking_id, event_id=body.event_id,
                  acknowledgement=body.acknowledgement.model_dump())
    audit(user["username"], "handling.collected", normalize_tracking_id(tracking_id),
          {"collector": body.acknowledgement.recipient_name, "id_checked": body.acknowledgement.id_checked})
    return result


@router.post("/{tracking_id}/exceptions", status_code=201)
def add_exception(tracking_id: str, body: ExceptionIn, user: dict = Depends(office_staff)):
    result = _run(h.raise_exception, get_db(), user, tracking_id, code=body.code, message=body.message)
    audit(user["username"], "handling.exception_raised", normalize_tracking_id(tracking_id), {"code": body.code})
    return result


@router.post("/{tracking_id}/exceptions/{exception_id}/resolve")
def resolve_exception(tracking_id: str, exception_id: str, body: ResolveExceptionIn, user: dict = Depends(supervisor)):
    result = _run(h.resolve_exception, get_db(), user, tracking_id, exception_id, resolution=body.resolution)
    audit(user["username"], "handling.exception_resolved", normalize_tracking_id(tracking_id), {"exception": exception_id})
    return result
