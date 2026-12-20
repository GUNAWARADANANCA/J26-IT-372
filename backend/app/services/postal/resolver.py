"""Recipient address -> final delivery office.

Evidence is combined, never guessed:

1. postcode (5-digit string)            -> offices carrying that postcode
2. postal town (the address's last line) -> offices / locality mappings with that exact name key
   (English, Sinhala or Tamil; "Colombo 03" -> postcode 00300)
3. locality / junction                   -> verified locality mappings, or a delivery SPO of the named office
4. named postal office -> delivery office: itself if it delivers; a non-delivery office only through a
   locality mapping (an ``inferred`` mapping needs staff confirmation)

Fuzzy similarity only proposes candidates (status AMBIGUOUS); it never selects one. Contradictions
(postcode of one office, town of another) give CONFLICT. Only RESOLVED may be used without a staff
selection; every other status requires the officer to choose an office and give a reason.
"""
from __future__ import annotations

from ..address.lexicon import colombo_zone_postcode
from .directory import BRIEF_PROJECTION, dataset_version, office_brief
from .names import core_key, name_key, normalize_postcode, similarity

RESOLVER_VERSION = "resolver-1.0"
AUTO_MAPPING = {"verified", "source_derived"}
FIELDS = ("name", "house_number", "street", "locality", "city", "postcode", "region", "raw_text")


def _issue(code: str, message: str, severity: str = "warning") -> dict:
    return {"code": code, "message": message, "severity": severity}


def _offices_by_key(db, text: str) -> list[dict]:
    k = name_key(text)
    if not k:
        return []
    return list(db.offices.find({"name_keys": k, "active": {"$ne": False}}, BRIEF_PROJECTION).limit(20))


def _mappings_by_key(db, text: str) -> list[dict]:
    k = name_key(text)
    if not k:
        return []
    return list(db.locality_mappings.find({"name_keys": k, "active": True, "status": {"$ne": "rejected"}}).limit(20))


def _fuzzy(db, text: str, limit: int = 6) -> list[tuple[float, dict]]:
    """Candidates only. Compares against names sharing the first letter to keep the scan small."""
    k = name_key(text)
    if len(k) < 3:
        return []
    core = core_key(text)
    scored = []
    for o in db.offices.find({"name_keys": {"$regex": f"^{k[0]}"}, "active": {"$ne": False}},
                             {**BRIEF_PROJECTION, "name_keys": 1}).limit(3000):
        best = max([similarity(text, nk) for nk in o.get("name_keys", [])] +
                   ([1.0 if core and core in o.get("name_keys", []) else 0.0]))
        if best >= 0.78:
            scored.append((round(best, 3), o))
    scored.sort(key=lambda x: (-x[0], x[1]["_id"]))
    return scored[:limit]


def _candidate(office: dict, score: float, reasons: list[str], named: dict | None = None) -> dict:
    out = {**office_brief(office), "score": score, "reasons": reasons, "district": office.get("district"),
           "mail_closing_division": office.get("mail_closing_division")}
    if named and named["_id"] != office["_id"]:
        out["named_postal_office_id"] = named["_id"]
    return out


def delivery_office_for(db, named: dict) -> tuple[dict | None, str, list[dict]]:
    """(delivery office, how it was decided, issues) for the office an address names."""
    issues = []
    if named.get("operational_status") in ("temporarily_closed", "closed"):
        issues.append(_issue("OFFICE_CLOSED", f"{named['name']} is marked temporarily closed in the directory"))
    cap = named.get("delivery_capability", "unknown")
    if cap == "delivery":
        return named, "named office delivers (" + (named.get("delivery_basis") or "directory") + ")", issues
    mapping = db.locality_mappings.find_one({"named_office_id": named["_id"], "active": True,
                                             "status": {"$ne": "rejected"}, "delivery_office_id": {"$ne": None}})
    if cap == "non_delivery":
        if mapping:
            target = db.offices.find_one({"_id": mapping["delivery_office_id"]}, BRIEF_PROJECTION)
            if mapping["status"] not in AUTO_MAPPING:
                issues.append(_issue("MAPPING_NOT_VERIFIED",
                                     f"{named['name']} does not deliver; delivery by {target['name'] if target else '?'} "
                                     f"is {mapping['status']} ({mapping['basis'][:140]}) - confirm before routing"))
            return target, f"locality mapping {mapping['_id']} ({mapping['status']})", issues
        issues.append(_issue("NO_DELIVERY_MAPPING", f"{named['name']} is a non-delivery office and no delivery "
                                                    "office is mapped for its area"))
        return None, "", issues
    issues.append(_issue("DELIVERY_CAPABILITY_UNKNOWN",
                         f"the directory does not establish whether {named['name']} delivers ({cap})"))
    return named, "named office (delivery capability not established)", issues


def resolve_address(db, recipient: dict) -> dict:
    a = {f: (recipient.get(f) or "").strip() for f in FIELDS}
    issues: list[dict] = []
    candidates: dict[str, dict] = {}
    postcode, pc_problem = normalize_postcode(a["postcode"])
    if pc_problem:
        issues.append(_issue("POSTCODE_INVALID", pc_problem))
    town = a["city"]
    zone = colombo_zone_postcode(town) if town else None
    if zone and postcode and zone != postcode:
        issues.append(_issue("POSTCODE_TOWN_CONFLICT", f"'{town}' is postal zone {zone} but the postcode is {postcode}",
                             "conflict"))
    pc_offices = list(db.offices.find({"postcode": postcode or zone, "active": {"$ne": False}}, BRIEF_PROJECTION)) \
        if (postcode or zone) else []
    town_offices = _offices_by_key(db, town) if town and not zone else []
    town_maps = _mappings_by_key(db, town) if town and not zone else []
    if postcode and not pc_offices:
        issues.append(_issue("POSTCODE_UNKNOWN", f"postcode {postcode} is not in the postal directory"))

    named: dict | None = None
    named_how = ""
    if zone:
        named = pc_offices[0] if len(pc_offices) == 1 else None
        named_how = f"Colombo postal zone {zone}"
        for o in pc_offices:
            candidates[o["_id"]] = _candidate(o, 0.9, [f"postal zone {zone}"])
    elif town_offices:
        agree = [o for o in town_offices if postcode and o.get("postcode") == postcode]
        related = [o for o in town_offices if postcode and not o.get("postcode") and
                   any(p["_id"] == o.get("controlling_office_id") for p in pc_offices)]
        for o in town_offices:
            candidates[o["_id"]] = _candidate(o, 0.8, [f"postal town '{town}' matches the office name"])
        if agree:
            named, named_how = (agree[0], "postal town and postcode agree") if len(agree) == 1 else (None, "")
        elif related:
            named = related[0] if len(related) == 1 else None
            named_how = "postal town matches; the postcode is that of its controlling office"
            if named:
                issues.append(_issue("POSTCODE_OF_CONTROLLING_OFFICE",
                                     f"{postcode} is the postcode of the controlling office of {named['name']}", "info"))
        elif postcode and pc_offices:
            pc_names = ", ".join(f"{o['name']}" for o in pc_offices[:3])
            issues.append(_issue("POSTCODE_TOWN_CONFLICT", f"postcode {postcode} belongs to {pc_names}, "
                                                          f"but the postal town is '{town}'", "conflict"))
            for o in pc_offices:
                candidates[o["_id"]] = _candidate(o, 0.6, [f"postcode {postcode}"])
        elif len(town_offices) == 1:
            named, named_how = town_offices[0], "postal town matches the office name" + (
                "" if postcode else " (no postcode given)")
            if not postcode:
                issues.append(_issue("POSTCODE_MISSING", "the address has no postcode; confirm the delivery office"))
        else:
            issues.append(_issue("TOWN_AMBIGUOUS", f"several offices are called '{town}'", "warning"))
    elif town_maps:
        for m in town_maps:
            if m.get("delivery_office_id"):
                o = db.offices.find_one({"_id": m["delivery_office_id"]}, BRIEF_PROJECTION)
                if o:
                    candidates[o["_id"]] = _candidate(o, 0.7 if m["status"] in AUTO_MAPPING else 0.5,
                                                      [f"'{town}' is a {m['kind']} mapped to this office ({m['status']})"])
            else:
                issues.append(_issue("LOCALITY_UNRESOLVED", f"'{town}' is a known {m['kind']} whose delivery office "
                                                            f"has not been established: {m['basis'][:160]}", "warning"))
        mapped = [m for m in town_maps if m.get("delivery_office_id")]
        if len(mapped) == 1 and mapped[0]["status"] in AUTO_MAPPING:
            named = db.offices.find_one({"_id": mapped[0]["delivery_office_id"]}, BRIEF_PROJECTION)
            named_how = f"verified locality mapping {mapped[0]['_id']}"
    elif postcode and pc_offices:
        for o in pc_offices:
            candidates[o["_id"]] = _candidate(o, 0.7, [f"postcode {postcode}"])
        if len(pc_offices) == 1:
            named, named_how = pc_offices[0], "postcode only"
            issues.append(_issue("TOWN_MISSING" if not town else "TOWN_UNKNOWN",
                                 "no postal town given" if not town else f"'{town}' is not a known office or locality"))
    if town and not town_offices and not town_maps and not zone:
        fuzzy = _fuzzy(db, town)
        for score, o in fuzzy:
            candidates.setdefault(o["_id"], _candidate(o, score * 0.6, [f"spelling similar to '{town}' ({score})"]))
        if fuzzy and not named:
            issues.append(_issue("FUZZY_ONLY", f"'{town}' is not an exact office or locality name; similar names are "
                                               "listed as candidates only", "warning"))
    if not town and not postcode:
        issues.append(_issue("TOWN_AND_POSTCODE_MISSING", "the address has neither a postal town nor a postcode", "conflict"))

    # locality line: verified mappings, or a delivery SPO controlled by the named office
    delivery, delivery_how = None, ""
    if named:
        delivery, delivery_how, more = delivery_office_for(db, named)
        issues += more
        if delivery:
            candidates[delivery["_id"]] = {**_candidate(delivery, 0.95, [delivery_how], named),
                                           **candidates.get(delivery["_id"], {}), "score": 0.95}
    loc = a["locality"]
    if loc and name_key(loc) != name_key(town):
        for m in _mappings_by_key(db, loc):
            if not m.get("delivery_office_id"):
                issues.append(_issue("LOCALITY_UNRESOLVED", f"locality '{loc}' is a known {m['kind']} with no established "
                                                            "delivery office; it is not treated as a post office", "info"))
            elif delivery and m["delivery_office_id"] != delivery["_id"] and m["status"] in AUTO_MAPPING:
                other = db.offices.find_one({"_id": m["delivery_office_id"]}, BRIEF_PROJECTION)
                issues.append(_issue("LOCALITY_MAPPED_ELSEWHERE", f"locality '{loc}' is mapped to {other['name'] if other else '?'}, "
                                                                  f"not {delivery['name']}", "conflict"))
                if other:
                    candidates[other["_id"]] = _candidate(other, 0.6, [f"locality '{loc}' mapping {m['_id']}"])
        if named:
            for o in _offices_by_key(db, loc):
                if o.get("controlling_office_id") == named["_id"] and o.get("delivery_capability") == "delivery":
                    candidates[o["_id"]] = _candidate(o, 0.9, [f"locality '{loc}' is a delivery SPO controlled by "
                                                               f"{named['name']}"], named)
                    issues.append(_issue("LOCALITY_HAS_OWN_DELIVERY_OFFICE",
                                         f"'{loc}' has its own delivery SPO under {named['name']}; confirm which office "
                                         "delivers this address", "warning"))
                    delivery, delivery_how = o, f"locality '{loc}' has a delivery SPO controlled by the postal town office"

    severities = {i["severity"] for i in issues}
    ranked = sorted(candidates.values(), key=lambda c: (-c["score"], c["office_id"]))[:10]
    if "conflict" in severities:
        status = "CONFLICT"
    elif delivery and "warning" not in severities:
        status = "RESOLVED"
    elif delivery:
        status = "NEEDS_CONFIRMATION"
    elif ranked:
        status = "AMBIGUOUS"
    else:
        status = "UNRESOLVED"
    return {
        "status": status, "requires_staff_selection": status != "RESOLVED",
        "suggested": {**office_brief(delivery), "basis": delivery_how} if delivery and status != "CONFLICT" else None,
        "named_postal_office": {**office_brief(named), "basis": named_how} if named else None,
        "named_differs_from_delivery": bool(named and delivery and named["_id"] != delivery["_id"]),
        "candidates": ranked, "issues": issues,
        "extracted": {k: v for k, v in a.items() if k != "raw_text"},
        "postcode_normalized": postcode or zone or "",
        "resolver_version": RESOLVER_VERSION, "directory_version": dataset_version(),
    }
