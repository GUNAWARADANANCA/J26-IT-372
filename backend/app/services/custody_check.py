"""Office-level custody evidence for status scans (replaces the earlier GPS location policy).

Tracking in this component is done at post-office level. A scan is trusted because of *who* recorded it and *at which
office*: the worker signs in, their account belongs to one office, and that office (taken from the token, never from
the request) is compared with where the letter is supposed to be according to its recorded custody.

    consistent   the scanning office is where the letter is, or where it was sent
    mismatch     the scanning office does not match the letter's custody -> held for a postmaster's review
    not_checked  nothing to compare (administrator, or no custody recorded yet)

Phones send no GPS position. Delivery to the recipient is still proven by the acknowledgement (signature, name or
reference), never by a location.
"""
from __future__ import annotations

RULES = {
    "rules_version": "OFFICE-2026.12",
    "delivered_requires_acknowledgement": True,   # the receiver's signature on the postman's phone
    "acknowledgement": "receiver_signature",
    "future_tolerance_s": 300,   # capture times further in the future than this are held (wrong phone clock)
}


def _final_office(item: dict) -> str | None:
    return item.get("return_office_id") if item.get("direction") == "return" else item.get("destination_office_id")


def expected_office(item: dict, status: str) -> str | None:
    """Where a scan of `status` should come from, judged from the letter's custody."""
    custody = item.get("custody") or {}
    state = custody.get("state")
    if status == "dispatched":
        return custody.get("office_id") if state == "at_office" else item.get("origin_office_id")
    if status in ("in_transit", "at_destination_office"):
        if state == "in_transit" and custody.get("to_office_id"):
            return custody["to_office_id"]
        return _final_office(item) if status == "at_destination_office" else None
    if status in ("out_for_delivery", "delivery_attempted", "delivered", "return_started"):
        return _final_office(item)
    if status == "returned_to_sender":
        return item.get("return_office_id")
    return None


def office_check(item: dict, status: str, user: dict, office_names: dict[str, str] | None = None) -> dict:
    office_names = office_names or {}
    here = user.get("office_id")
    expected = expected_office(item, status)
    out = {"method": "office", "rules_version": RULES["rules_version"], "scanned_at_office_id": here,
           "expected_office_id": expected, "reasons": [], "reference": None}
    if user.get("role") == "admin" or not here or not expected:
        out["result"] = "not_checked"
        return out
    if here == expected:
        out["result"] = "consistent"
        out["reference"] = {"type": "office", "id": here, "label": office_names.get(here, here)}
        return out
    out["result"] = "mismatch"
    out["reasons"].append(f"scanned at {office_names.get(here, here)}, but the letter's custody points to "
                          f"{office_names.get(expected, expected)}")
    return out
