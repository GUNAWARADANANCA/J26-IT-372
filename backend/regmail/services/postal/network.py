"""Routing over the verified postal transfer network.

Nodes are offices (post offices, sub offices, sorting centres, mail exchanges). Edges are documents in
``postal_connections``: a *permitted, verified* transfer from one office to another for given services.
Administrative relationships (controlling office) are never edges.

Datasets
* ``operational`` - edges/rules with ``verification_status == "verified"`` (evidence + staff verifier).
* ``simulation``  - demonstration data (e.g. Kaduwela -> Central Mail Exchange -> Hokandara). Used only when
  the caller asks for the simulation network; every route built from it is labelled ``network: simulation``.

Objectives
* ``shortest_distance`` - Dijkstra over verified distances. Edges without a verified distance are left out;
  if only such edges connect the offices the answer is ROUTE_REVIEW_REQUIRED / DISTANCE_UNKNOWN - an unknown
  distance is never treated as zero and a route is never called "shortest" without distances.
* ``fewest_transfers`` - a different objective (every verified edge costs 1), labelled as such.
  With ``distance_fallback`` (setting ROUTING_DISTANCE_FALLBACK) a shortest-distance request whose only
  problem is unrecorded distances is answered with the fewest-transfers route, clearly labelled as that
  different objective (``objective_fallback``); it is never called the shortest distance.

Staff-confirmed connections
* Offices know where they send their own mail. When no verified route exists, ``suggest_route`` proposes
  stops from the directory (controlling offices, mail-closing divisions, required hubs) - only a suggestion.
* ``confirm_route_connections`` records the legs a staff member confirms, from their own office, as verified
  operational connections with ``verification_method = "staff_confirmed"`` and the evidence (who, office,
  reason, letter). Later letters on the same path are then routed automatically. Administrators can review,
  edit or switch off these connections; a switched-off or prohibited connection is never re-created.

Rules are applied before the search: inactive or closed offices, service restrictions, prohibited directions
and mandatory hubs (the route is split into legs origin -> hub(s) -> destination, so a shorter path that
skips a required hub is never chosen). Ties are broken deterministically (cost, transfers, office IDs).
Fastest-arrival routing on dispatch schedules is not implemented: it would need waiting/closing times.
"""
from __future__ import annotations

import hashlib
import heapq
import json
import secrets
from datetime import datetime
from pathlib import Path

from pymongo.errors import DuplicateKeyError

from ...timeutil import utcnow

OBJECTIVES = {
    "shortest_distance": "Shortest total distance over verified connections",
    "fewest_transfers": "Fewest verified transfers (distance not considered)",
}
NETWORKS = ("operational", "simulation")
DEFAULT_SERVICE = "registered_letter"
UNAVAILABLE = ("temporarily_closed", "closed")


class RouteError(ValueError):
    pass


class RouteConfirmError(RouteError):
    def __init__(self, code: str, message: str, http: int = 422):
        super().__init__(message)
        self.code, self.message, self.http = code, message, http


def _effective(doc: dict, at: datetime) -> bool:
    start, end = doc.get("effective_from"), doc.get("effective_to")
    return (start is None or start <= at) and (end is None or at < end)


def _usable(doc: dict, network: str) -> bool:
    if not doc.get("active", True):
        return False
    if doc.get("dataset", "operational") == "simulation":
        return network == "simulation"
    return doc.get("verification_status") == "verified"


def load_network(db, network: str = "operational", at: datetime | None = None) -> dict:
    """Snapshot of usable connections and rules plus a reproducible network version."""
    if network not in NETWORKS:
        raise RouteError(f"unknown network '{network}'")
    at = at or utcnow()
    datasets = ["operational"] if network == "operational" else ["operational", "simulation"]
    conns = list(db.postal_connections.find({"dataset": {"$in": datasets}}))
    rules = list(db.routing_rules.find({"dataset": {"$in": datasets}}))
    usable_c = [c for c in conns if _usable(c, network) and _effective(c, at)]
    usable_r = [r for r in rules if _usable(r, network) and _effective(r, at)]
    fingerprint = json.dumps(sorted([["c", c["_id"], c.get("revision", 1)] for c in usable_c] +
                                    [["r", r["_id"], r.get("revision", 1)] for r in usable_r]))
    version = f"{network[:3]}-" + hashlib.sha256(fingerprint.encode()).hexdigest()[:12]
    return {"network": network, "at": at, "connections": usable_c, "rules": usable_r, "version": version,
            "ignored_connections": len(conns) - len(usable_c)}


def _matches(selector: dict | None, office: dict) -> bool:
    """A rule selector matches when every given criterion matches (an empty selector matches all)."""
    if not selector:
        return True
    checks = (("office_ids", "_id"), ("divisions", "mail_closing_division"), ("district_codes", "district_code"))
    for field, attr in checks:
        values = selector.get(field)
        if values and office.get(attr) not in values:
            return False
    return True


def _applies(rule: dict, origin: dict, destination: dict, service: str) -> bool:
    if rule.get("services") and service not in rule["services"]:
        return False
    return _matches(rule.get("origin"), origin) and _matches(rule.get("destination"), destination)


def _dijkstra(adj: dict, start: str, goal: str, weight) -> tuple[float, list[tuple[str, dict]]] | None:
    """Deterministic shortest path; returns (cost, [(office_id, edge_in)]) or None."""
    by_id = {e["_id"]: e for edges in adj.values() for e in edges}
    heap = [(0.0, 0, (start,), ())]
    settled: set[str] = set()
    while heap:
        cost, hops, path, edge_ids = heapq.heappop(heap)   # ties: fewer hops, then office/edge IDs
        node = path[-1]
        if node in settled:
            continue
        settled.add(node)
        if node == goal:
            return cost, [(path[0], None)] + [(path[i + 1], by_id[edge_ids[i]]) for i in range(len(edge_ids))]
        for edge in sorted(adj.get(node, ()), key=lambda e: (e["to_office_id"], e["_id"])):
            w = weight(edge)
            if w is None or w < 0 or edge["to_office_id"] in settled:
                continue
            heapq.heappush(heap, (cost + w, hops + 1, path + (edge["to_office_id"],), edge_ids + (edge["_id"],)))
    return None


def _brief(o: dict | None, oid: str) -> dict:
    o = o or {}
    return {"office_id": oid, "office_code": o.get("office_code"), "name": o.get("name", oid)}


def plan_route(db, origin_id: str, destination_id: str, *, objective: str = "shortest_distance",
               network: str = "operational", service: str = DEFAULT_SERVICE, at: datetime | None = None,
               exclude_offices: tuple[str, ...] = (), distance_fallback: bool = False) -> dict:
    plan = _plan_once(db, origin_id, destination_id, objective=objective, network=network, service=service, at=at,
                      exclude_offices=exclude_offices)
    if (distance_fallback and objective == "shortest_distance" and plan["status"] != "PLANNED" and plan["missing"]
            and all(m.get("code") == "DISTANCE_UNKNOWN" for m in plan["missing"])):
        alt = _plan_once(db, origin_id, destination_id, objective="fewest_transfers", network=network, service=service,
                         at=plan["calculated_at"], exclude_offices=exclude_offices)
        if alt["status"] == "PLANNED":
            alt["requested_objective"] = objective
            alt["objective_fallback"] = True
            alt["objective_label"] = OBJECTIVES["fewest_transfers"] + " - distances not recorded"
            alt["explanation"] = ["No verified distances are recorded for these connections, so the route with the "
                                  "fewest verified transfers is used. It is not claimed to be the shortest distance."
                                  ] + [e for e in alt["explanation"] if not e.startswith("Distances are not verified")]
            return alt
    return plan


def _plan_once(db, origin_id: str, destination_id: str, *, objective: str, network: str, service: str,
               at: datetime | None, exclude_offices: tuple[str, ...]) -> dict:
    if objective not in OBJECTIVES:
        raise RouteError(f"unknown objective '{objective}'")
    net = load_network(db, network, at)
    offices = {o["_id"]: o for o in db.offices.find(
        {"_id": {"$in": list({origin_id, destination_id} | {c["from_office_id"] for c in net["connections"]}
                             | {c["to_office_id"] for c in net["connections"]}
                             | {r.get("hub_office_id") for r in net["rules"] if r.get("hub_office_id")})}},
        {"name": 1, "office_code": 1, "mail_closing_division": 1, "district_code": 1, "operational_status": 1,
         "active": 1, "delivery_capability": 1})}
    base = {"objective": objective, "objective_label": OBJECTIVES[objective], "network": network,
            "network_version": net["version"], "service": service, "origin_office_id": origin_id,
            "destination_office_id": destination_id, "calculated_at": net["at"], "rules_applied": [],
            "explanation": [], "missing": [], "stops": [], "total_distance_km": None, "transfers": None}
    origin, destination = offices.get(origin_id), offices.get(destination_id)
    base["origin_office"], base["destination_office"] = _brief(origin, origin_id), _brief(destination, destination_id)
    if origin is None or destination is None:
        return {**base, "status": "ROUTE_REVIEW_REQUIRED",
                "missing": [{"code": "UNKNOWN_OFFICE", "message": "origin or destination office is not in the directory"}]}
    if network == "simulation":
        base["explanation"].append("SIMULATION network: demonstration connections, not verified postal operations.")

    if origin_id == destination_id:
        return {**base, "status": "PLANNED", "transfers": 0, "total_distance_km": 0.0 if objective == "shortest_distance" else None,
                "stops": [{"seq": 0, **_brief(origin, origin_id), "role": "origin_and_destination", "via_connection_id": None,
                           "leg_distance_km": None, "mandatory_hub": False}],
                "explanation": base["explanation"] + ["Accepted at the final delivery office: no office transfer is required."]}

    unavailable = {oid for oid, o in offices.items()
                   if o.get("operational_status") in UNAVAILABLE or o.get("active") is False} | set(exclude_offices)
    blocked_edges: set[tuple[str, str]] = set()
    hubs: list[tuple[int, str, dict]] = []
    for rule in sorted(net["rules"], key=lambda r: (r.get("sequence", 0), r["_id"])):
        rtype = rule.get("type")
        if rtype == "office_closed":
            unavailable.add(rule["office_id"])
            base["rules_applied"].append(rule["_id"])
        elif rtype == "service_restriction":
            if service not in rule.get("allowed_services", []):
                unavailable.add(rule["office_id"])
                base["rules_applied"].append(rule["_id"])
        elif rtype == "direction_restriction":
            blocked_edges.add((rule["from_office_id"], rule["to_office_id"]))
            base["rules_applied"].append(rule["_id"])
        elif rtype == "mandatory_hub" and _applies(rule, origin, destination, service):
            if rule["hub_office_id"] not in (origin_id, destination_id):
                hubs.append((rule.get("sequence", 0), rule["hub_office_id"], rule))
            base["rules_applied"].append(rule["_id"])
    for oid in (origin_id, destination_id):
        if oid in unavailable:
            return {**base, "status": "ROUTE_REVIEW_REQUIRED", "missing": [{
                "code": "OFFICE_UNAVAILABLE", "office_id": oid,
                "message": f"{_brief(offices.get(oid), oid)['name']} is closed, inactive or excluded"}]}

    adj: dict[str, list[dict]] = {}
    for c in net["connections"]:
        if c.get("services") and service not in c["services"]:
            continue
        if (c["from_office_id"], c["to_office_id"]) in blocked_edges:
            continue
        if c["from_office_id"] in unavailable or c["to_office_id"] in unavailable:
            continue
        adj.setdefault(c["from_office_id"], []).append(c)

    waypoints = [origin_id] + [h for _, h, _ in sorted(hubs, key=lambda x: (x[0], x[1]))] + [destination_id]
    for _, h, rule in hubs:
        base["explanation"].append(f"Rule {rule['_id']}: mail matching this rule must pass through "
                                   f"{_brief(offices.get(h), h)['name']}.")
        if h in unavailable:
            return {**base, "status": "ROUTE_REVIEW_REQUIRED", "missing": [{
                "code": "REQUIRED_HUB_UNAVAILABLE", "office_id": h, "rule_id": rule["_id"],
                "message": f"required hub {_brief(offices.get(h), h)['name']} is unavailable"}]}

    weight = (lambda e: e.get("distance_km")) if objective == "shortest_distance" else (lambda e: 1)
    stops: list[dict] = []
    total = 0.0
    for leg_from, leg_to in zip(waypoints, waypoints[1:]):
        found = _dijkstra(adj, leg_from, leg_to, weight)
        if found is None:
            return {**base, "status": "ROUTE_REVIEW_REQUIRED", "missing": diagnose(adj, offices, leg_from, leg_to, objective)}
        cost, path = found
        total += cost
        for i, (oid, edge) in enumerate(path):
            if stops and i == 0:
                continue  # leg start == previous leg end
            stops.append({"seq": len(stops), **_brief(offices.get(oid), oid), "role": "intermediate",
                          "via_connection_id": edge["_id"] if edge else None,
                          "leg_distance_km": edge.get("distance_km") if edge else None,
                          "mandatory_hub": oid in {h for _, h, _ in hubs}})
    stops[0]["role"], stops[-1]["role"] = "origin", "destination"
    for s in stops:
        if s["mandatory_hub"] and s["role"] == "intermediate":
            s["role"] = "hub"
    dist_known = all(s["leg_distance_km"] is not None for s in stops[1:])
    explanation = base["explanation"] + [
        f"Objective: {OBJECTIVES[objective]}.",
        f"{len(stops) - 1} transfer(s): " + " -> ".join(s["name"] for s in stops) + ".",
    ]
    if objective == "shortest_distance":
        explanation.append(f"Total verified distance {round(total, 1)} km.")
    elif not dist_known:
        explanation.append("Distances are not verified for every connection, so this is not claimed to be the "
                           "geographically shortest route.")
    return {**base, "status": "PLANNED", "stops": stops, "transfers": len(stops) - 1,
            "total_distance_km": round(total, 1) if objective == "shortest_distance" else
            (round(sum(s["leg_distance_km"] for s in stops[1:]), 1) if dist_known else None),
            "explanation": explanation}


def diagnose(adj: dict, offices: dict, start: str, goal: str, objective: str) -> list[dict]:
    """Name what is missing when no route was found."""
    name = lambda oid: _brief(offices.get(oid), oid)["name"]  # noqa: E731
    if objective == "shortest_distance":
        unweighted = _dijkstra(adj, start, goal, lambda e: 1)
        if unweighted:
            unknown = [e for _, e in unweighted[1] if e and e.get("distance_km") is None]
            return [{"code": "DISTANCE_UNKNOWN", "from_office_id": e["from_office_id"], "to_office_id": e["to_office_id"],
                     "connection_id": e["_id"],
                     "message": f"verified connection {name(e['from_office_id'])} -> {name(e['to_office_id'])} has no "
                                "verified distance; add it, or plan with the 'fewest_transfers' objective"}
                    for e in unknown]
    reach, frontier = {start}, [start]
    while frontier:
        node = frontier.pop()
        for e in adj.get(node, ()):
            if e["to_office_id"] not in reach:
                reach.add(e["to_office_id"])
                frontier.append(e["to_office_id"])
    incoming = sorted({e["from_office_id"] for edges in adj.values() for e in edges if e["to_office_id"] == goal})
    out = [{"code": "NO_VERIFIED_CONNECTION", "from_office_id": start, "to_office_id": goal,
            "message": f"no verified connection path from {name(start)} to {name(goal)}"}]
    if not adj.get(start):
        out.append({"code": "NO_OUTGOING_CONNECTION", "office_id": start,
                    "message": f"{name(start)} has no verified outgoing connection for this service"})
    if not incoming:
        out.append({"code": "NO_INCOMING_CONNECTION", "office_id": goal,
                    "message": f"{name(goal)} has no verified incoming connection for this service"})
    else:
        out.append({"code": "UNREACHABLE_FEEDERS", "office_id": goal, "feeder_office_ids": incoming,
                    "message": f"{name(goal)} is fed from {', '.join(name(i) for i in incoming)}, which cannot be "
                               f"reached from {name(start)}"})
    return out


# --------------------------------------------------------------------------- suggested and staff-confirmed routes
STAFF_CONFIRMED = "staff_confirmed"
_SUGGEST_FIELDS = {"name": 1, "office_code": 1, "postcode": 1, "controlling_office_id": 1, "mail_closing_division": 1,
                   "district_code": 1, "operational_status": 1, "active": 1, "office_class": 1, "delivery_capability": 1}
MAX_ROUTE_STOPS = 12


def _usable_operational(c: dict, at: datetime, service: str) -> bool:
    return (c.get("dataset", "operational") == "operational" and c.get("active", True)
            and c.get("verification_status") == "verified" and _effective(c, at)
            and (not c.get("services") or service in c["services"]))


def _sorting_centre(db) -> dict | None:
    return (db.offices.find_one({"_id": "COL-CMX", "active": {"$ne": False}}, _SUGGEST_FIELDS)
            or db.offices.find_one({"office_class": "sorting_centre", "active": {"$ne": False}}, _SUGGEST_FIELDS,
                                   sort=[("_id", 1)]))


def suggest_route(db, origin_id: str, destination_id: str, *, service: str = DEFAULT_SERVICE,
                  at: datetime | None = None) -> dict:
    """Stops a route would probably take, from the directory - a suggestion for staff to check, never a route."""
    at = at or utcnow()

    def get(oid):
        return db.offices.find_one({"_id": oid}, _SUGGEST_FIELDS) if oid else None

    origin, dest = get(origin_id), get(destination_id)
    if origin is None or dest is None:
        raise RouteConfirmError("UNKNOWN_OFFICE", "origin or destination office is not in the directory")
    seq: list[tuple[dict, str]] = [(origin, "where the letter is now")]
    if origin_id != destination_id:
        head = origin
        oc = get(origin.get("controlling_office_id"))
        if oc and oc["_id"] != destination_id:
            seq.append((oc, f"controlling post office of {origin['name']} in the 2026 directory"))
            head = oc
        tail: list[tuple[dict, str]] = []
        dc = get(dest.get("controlling_office_id"))
        if dc and dc["_id"] not in (origin_id, head["_id"]):
            tail.append((dc, f"controlling post office of {dest['name']} in the 2026 directory"))
        tail.append((dest, "final delivery office"))
        middle: list[tuple[dict, str]] = []
        net = load_network(db, "operational", at)
        for rule in sorted(net["rules"], key=lambda r: (r.get("sequence", 0), r["_id"])):
            if (rule.get("type") == "mandatory_hub" and _applies(rule, origin, dest, service)
                    and rule["hub_office_id"] not in (origin_id, destination_id)):
                hub = get(rule["hub_office_id"])
                if hub:
                    middle.append((hub, f"required by routing rule {rule['_id']}"))
        if not middle:
            a, b = head.get("mail_closing_division"), tail[0][0].get("mail_closing_division")
            if not a or not b or a != b:
                cmx = _sorting_centre(db)
                if cmx and cmx["_id"] not in (head["_id"], tail[0][0]["_id"]):
                    why = "sorts mail between mail-closing divisions"
                    middle.append((cmx, why + (f" ({a} to {b})" if a and b else "")))
        seq += middle + tail
    seen: set[str] = set()
    clean = []
    for office, why in seq:
        if office["_id"] not in seen:
            seen.add(office["_id"])
            clean.append((office, why))
    ids = [o["_id"] for o, _ in clean]
    conns = list(db.postal_connections.find({"dataset": "operational", "from_office_id": {"$in": ids}}))
    legs = []
    for (a, _), (b, _) in zip(clean, clean[1:]):
        known = next((c for c in conns if c["from_office_id"] == a["_id"] and c["to_office_id"] == b["_id"]
                      and _usable_operational(c, at, service)), None)
        legs.append({"from_office_id": a["_id"], "to_office_id": b["_id"], "confirmed": known is not None,
                     "connection_id": known["_id"] if known else None})
    return {"origin_office_id": origin_id, "destination_office_id": destination_id, "service": service,
            "stops": [{**_brief(o, o["_id"]), "postcode": o.get("postcode"), "why": why} for o, why in clean],
            "legs": legs,
            "note": "A suggestion from the office directory (controlling offices and mail-closing divisions), not a "
                    "verified transport route. Check it, change the stops if needed, then confirm."}


def confirm_route_connections(db, user: dict, stop_office_ids: list[str], *, reason: str,
                              service: str = DEFAULT_SERVICE, context: dict | None = None,
                              at: datetime | None = None) -> dict:
    """Record the legs of a route confirmed by a staff member as verified operational connections."""
    at = at or utcnow()
    reason = (reason or "").strip()
    stops = [s.strip() for s in stop_office_ids]
    if len(reason) < 5:
        raise RouteConfirmError("REASON_REQUIRED", "say how you know this route (at least 5 characters)")
    if len(stops) < 2:
        raise RouteConfirmError("ROUTE_TOO_SHORT", "a route needs at least two offices")
    if len(stops) > MAX_ROUTE_STOPS:
        raise RouteConfirmError("ROUTE_TOO_LONG", f"a route can have at most {MAX_ROUTE_STOPS} offices")
    if len(set(stops)) != len(stops):
        raise RouteConfirmError("ROUTE_LOOP", "an office appears twice in the route")
    if user.get("role") != "admin" and stops[0] != user.get("office_id"):
        raise RouteConfirmError("NOT_YOUR_OFFICE", "a route can only be confirmed from your own office", 403)
    offices = {o["_id"]: o for o in db.offices.find({"_id": {"$in": stops}}, _SUGGEST_FIELDS)}
    for oid in stops:
        office = offices.get(oid)
        if office is None:
            raise RouteConfirmError("UNKNOWN_OFFICE", f"office '{oid}' is not in the directory")
        if office.get("operational_status") in UNAVAILABLE or office.get("active") is False:
            raise RouteConfirmError("OFFICE_UNAVAILABLE", f"{office['name']} is closed or inactive")
    net = load_network(db, "operational", at)
    blocked = {(r["from_office_id"], r["to_office_id"]) for r in net["rules"] if r.get("type") == "direction_restriction"}
    existing = list(db.postal_connections.find({"dataset": "operational", "from_office_id": {"$in": stops[:-1]}}))
    created, reused = [], []
    for a, b in zip(stops, stops[1:]):
        an, bn = offices[a]["name"], offices[b]["name"]
        if (a, b) in blocked:
            raise RouteConfirmError("CONNECTION_NOT_ALLOWED", f"a routing rule prohibits {an} -> {bn}", 409)
        pair = [c for c in existing if c["from_office_id"] == a and c["to_office_id"] == b]
        usable = next((c for c in pair if _usable_operational(c, at, service)), None)
        if usable:
            reused.append(usable["_id"])
            continue
        if any(c.get("active", True) is False for c in pair):
            raise RouteConfirmError("CONNECTION_SWITCHED_OFF", f"the connection {an} -> {bn} was switched off by an "
                                                               "administrator; ask them before using it", 409)
        doc = {"_id": "PC-" + secrets.token_hex(5).upper(), "from_office_id": a, "to_office_id": b,
               "services": [service], "active": True, "effective_from": None, "effective_to": None,
               "distance_km": None, "distance_basis": "", "travel_minutes": None, "processing_minutes": None,
               "dispatch_schedule": [], "dataset": "operational", "verification_status": "verified",
               "verification_method": STAFF_CONFIRMED, "pair_key": f"{a}>{b}>{service}",
               "verified_by": user["username"], "verified_at": at, "verified_office_id": user.get("office_id"),
               "evidence": {"text": reason[:400], "recorded_by": user["username"], "office_id": user.get("office_id"),
                            "recorded_at": at, "context": context or {}},
               "revision": 1, "created_at": at, "updated_at": at, "history": []}
        try:
            db.postal_connections.insert_one(doc)
            created.append(doc["_id"])
        except DuplicateKeyError:   # the same leg confirmed at the same moment by someone else
            other = db.postal_connections.find_one({"pair_key": doc["pair_key"], "verification_method": STAFF_CONFIRMED})
            reused.append(other["_id"] if other else None)
    return {"created": created, "reused": [r for r in reused if r], "stops": stops}


SIMULATION_FILE = Path(__file__).resolve().parents[2] / "reference" / "postal" / "network_simulation.json"


def ensure_simulation(db, path=SIMULATION_FILE) -> dict:
    """Insert the demonstration links (dataset 'simulation') if missing. Admin edits are kept."""
    if not path.exists():
        return {"loaded": 0}
    data = json.loads(path.read_text(encoding="utf-8"))
    now = utcnow()
    known = {o["_id"] for o in db.offices.find(
        {"_id": {"$in": [c[k] for c in data["connections"] for k in ("from_office_id", "to_office_id")]}}, {"_id": 1})}
    loaded = skipped = 0
    for c in data["connections"]:
        if c["from_office_id"] not in known or c["to_office_id"] not in known:
            skipped += 1
            continue
        fields = {k: v for k, v in c.items() if k != "_id"}
        doc = {"services": ["registered_letter"], "active": True, "effective_from": None, "effective_to": None,
               "distance_km": None, "distance_basis": "", "travel_minutes": None, "processing_minutes": None,
               "dispatch_schedule": [], **fields, "dataset": "simulation", "verification_status": "simulation",
               "evidence": {"text": data["_readme"][:200], "recorded_by": "simulation-file", "recorded_at": now},
               "simulation_version": data.get("version"), "revision": 1, "created_at": now, "history": []}
        res = db.postal_connections.update_one({"_id": c["_id"]}, {"$setOnInsert": doc}, upsert=True)
        loaded += res.upserted_id is not None
    for r in data.get("rules", []):
        db.routing_rules.update_one({"_id": r["_id"]}, {"$setOnInsert": {**{k: v for k, v in r.items() if k != "_id"},
                                                                         "dataset": "simulation",
                                                                         "verification_status": "simulation",
                                                                         "revision": 1, "created_at": now}}, upsert=True)
    return {"loaded": loaded, "skipped_unknown_office": skipped}
