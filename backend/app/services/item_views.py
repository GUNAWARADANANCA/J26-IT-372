"""How a registered item is presented to staff and to the public (privacy, FR15/NFR06)."""
from __future__ import annotations

from ..timeutil import local_str
from . import state_machine as sm
from .scan_events import tracking_link

DELAY_NOTE_SECONDS = 600


def staff_view(item: dict, *, include_outbox: bool = True) -> dict:
    view = {k: v for k, v in item.items() if k not in ("public_access", "outbox")}
    view["tracking_id"] = item["_id"]
    view["status_label"] = sm.LABELS.get(item["status"], item["status"])
    view["tracking_link"] = tracking_link(item)
    view["allowed_next"] = sorted(sm.allowed_next(item["status"], item.get("direction", "forward")))
    if include_outbox:
        view["outbox"] = [{k: v for k, v in e.items() if k != "variables"} for e in item.get("outbox", [])]
    return view


def public_timeline(item: dict, offices: dict[str, str]) -> dict:
    """Sender view: accepted events only, coarse place labels, no coordinates,
    no worker identities, no acknowledgement details (proposal 4.5)."""
    events = []
    for e in item.get("events", []):
        if e.get("decision") not in ("accepted", "accepted_after_review"):
            continue
        ref = (e.get("assessment") or {}).get("reference") or {}
        place = offices.get(e.get("worker_office_id") or "", "")
        if ref.get("type", "").startswith("office") and e["assessment"].get("result") == "consistent":
            place = ref.get("label") or place
        delay = e.get("sync_delay_s") or 0
        events.append({
            "status": e["requested_status"], "status_label": sm.LABELS.get(e["requested_status"], e["requested_status"]),
            "captured_at": e["captured_at"], "captured_local": local_str(e["captured_at"]),
            "place": place, "history_only": not e.get("applied_to_state", True),
            "synchronised_later": delay > DELAY_NOTE_SECONDS,
            "received_local": local_str(e.get("received_at")) if delay > DELAY_NOTE_SECONDS else None,
        })
    events.sort(key=lambda x: x["captured_at"])
    recipient = item.get("recipient", {})
    # the post offices the letter has passed through, in order (office names only)
    journey: list[dict] = []
    for e in events:
        if e["history_only"] or not e["place"]:
            continue
        if journey and journey[-1]["office"] == e["place"]:
            journey[-1]["last_label"] = e["status_label"]
            continue
        journey.append({"office": e["place"], "first_local": e["captured_local"], "last_label": e["status_label"]})
    return {
        "tracking_id": item["_id"],
        "status": item["status"], "status_label": sm.LABELS.get(item["status"], item["status"]),
        "accepted_local": local_str(item.get("accepted_at")),
        "origin_office": offices.get(item["origin_office_id"], ""),
        "destination_town": recipient.get("city", ""),
        "now": _now_line(item, offices),
        "journey": journey,
        "events": events,
        "notice": "Updates are recorded when authorised post office staff scan the letter's label at each office. "
                  "Places are shown as post office names only.",
    }


def _now_line(item: dict, offices: dict[str, str]) -> dict:
    """One plain sentence for the sender: where the letter is now."""
    status, custody = item["status"], item.get("custody") or {}
    final_id = item.get("return_office_id") if item.get("direction") == "return" else item.get("destination_office_id")
    final = offices.get(final_id or "", "the delivery office")
    if status == "delivered":
        text = "Delivered"
    elif status == "returned_to_sender":
        text = "Returned to the sender"
    elif status == "out_for_delivery":
        text = f"Out for delivery from {final}"
    elif status == "delivery_attempted":
        text = f"Delivery was attempted - the letter is waiting at {final}"
    elif custody.get("state") == "in_transit" and custody.get("to_office_id"):
        text = f"On the way to {offices.get(custody['to_office_id'], 'the next post office')}"
    elif custody.get("state") == "at_office" and custody.get("office_id"):
        text = f"At {offices.get(custody['office_id'], 'a post office')}"
    else:
        text = sm.LABELS.get(status, status)
    return {"text": text, "since_local": local_str(custody.get("since") or item.get("status_captured_at"))}
