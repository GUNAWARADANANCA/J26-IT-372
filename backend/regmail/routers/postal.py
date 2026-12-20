"""Postal directory, locality mappings, verified transfer network and route planning (admin + staff)."""
from __future__ import annotations

import re
import secrets

from fastapi import APIRouter, Depends, Query

from ..audit import audit
from ..config import get_settings
from ..db import get_db
from ..schemas import (ConnectionIn, ConnectionUpdate, DirectoryOfficeUpdate, DispatchOfficeIn, LocalityMappingIn,
                       LocalityMappingUpdate, ResolveIn, RouteConfirmIn, RoutePlanIn, RuleIn, RuleUpdate)
from ..security import get_current_user, require_roles
from ..services.postal.directory import BRIEF_PROJECTION, dataset_version, summary
from ..services.postal.names import name_key
from ..services.postal.network import (NETWORKS, OBJECTIVES, RouteConfirmError, RouteError, confirm_route_connections,
                                       load_network, plan_route, suggest_route)
from ..services.postal.next_office import suggest_next_office
from ..services.postal.resolver import resolve_address
from ..timeutil import utcnow
from .common import get_or_404, problem

router = APIRouter(prefix="/api/postal", tags=["postal directory and routing"])
staff = get_current_user
admin = require_roles("admin")
supervisor = require_roles("postmaster")
office_staff = require_roles("counter_officer", "hub_officer", "postmaster")


def _office_or_422(office_id: str | None, what: str) -> dict:
    if not office_id:
        raise problem("OFFICE_REQUIRED", f"{what} is required", 422)
    office = get_db().offices.find_one({"_id": office_id}, BRIEF_PROJECTION)
    if office is None:
        raise problem("UNKNOWN_OFFICE", f"{what} '{office_id}' is not in the directory", 422)
    return office


# --------------------------------------------------------------------------- directory
@router.get("/summary")
def directory_summary(user: dict = Depends(staff)):
    db, s = get_db(), get_settings()
    net = {n: load_network(db, n)["version"] for n in NETWORKS}
    return {"dataset_version": dataset_version(), "import": summary().get("counts", {}),
            "sources": summary().get("sources", {}),
            "offices_in_database": db.offices.estimated_document_count(),
            "locality_mappings": {st: db.locality_mappings.count_documents({"status": st})
                                  for st in ("verified", "source_derived", "inferred", "unresolved", "rejected")},
            "connections": {ds: {"total": db.postal_connections.count_documents({"dataset": ds}),
                                 "verified_active": db.postal_connections.count_documents(
                                     {"dataset": ds, "active": True, "verification_status": "verified"})}
                            for ds in NETWORKS},
            "rules": db.routing_rules.count_documents({}),
            "routing": {"network": s.routing_network, "objective": s.routing_objective, "objectives": OBJECTIVES,
                        "network_versions": net, "reserve_destination_reference": s.reserve_destination_reference},
            "code_notice": "Office codes (PA-xxxx) and handling references (HR-...) are PostAssist internal "
                           "prototype references, not Sri Lanka Post identifiers."}


@router.get("/offices")
def search_offices(q: str = "", postcode: str = "", district_code: str = "", office_class: str = "",
                   delivery_capability: str = "", staffed: bool | None = None, skip: int = Query(0, ge=0),
                   limit: int = Query(25, ge=1, le=100), user: dict = Depends(staff)):
    query: dict = {}
    if q.strip():
        k = name_key(q)
        query["$or"] = [{"name_keys": {"$regex": "^" + re.escape(k)}}, {"office_code": q.strip().upper()},
                        {"_id": q.strip().upper()}]
    if postcode.strip():
        query["postcode"] = postcode.strip()
    if district_code:
        query["district_code"] = district_code
    if office_class:
        query["office_class"] = office_class
    if delivery_capability:
        query["delivery_capability"] = delivery_capability
    if staffed is not None:
        query["staffed"] = True if staffed else {"$ne": True}
    db = get_db()
    total = db.offices.count_documents(query)
    rows = list(db.offices.find(query, {**BRIEF_PROJECTION, "staffed": 1, "district_code": 1, "aliases": 1})
                .sort([("name", 1), ("_id", 1)]).skip(skip).limit(limit))
    return {"total": total, "skip": skip, "limit": limit, "rows": rows}


@router.get("/offices/{office_id}")
def office_detail(office_id: str, user: dict = Depends(staff)):
    db = get_db()
    office = get_or_404("offices", office_id, "office")
    office.pop("name_keys", None)
    office["controlling_office"] = db.offices.find_one({"_id": office.get("controlling_office_id")}, BRIEF_PROJECTION) \
        if office.get("controlling_office_id") else None
    office["controlled_offices"] = list(db.offices.find({"controlling_office_id": office_id}, BRIEF_PROJECTION).limit(200))
    office["connections_out"] = list(db.postal_connections.find({"from_office_id": office_id}))
    office["connections_in"] = list(db.postal_connections.find({"to_office_id": office_id}))
    office["locality_mappings"] = list(db.locality_mappings.find(
        {"$or": [{"delivery_office_id": office_id}, {"named_office_id": office_id}]}).limit(100))
    office["default_dispatch_office"] = db.offices.find_one({"_id": office.get("default_dispatch_office_id")},
                                                            BRIEF_PROJECTION) if office.get("default_dispatch_office_id") else None
    return office


@router.put("/offices/{office_id}/dispatch-office")
def set_dispatch_office(office_id: str, body: DispatchOfficeIn, user: dict = Depends(staff)):
    """Set the office's usual dispatch office (for example its sorting office). The postmaster of the office or an
    administrator decides it; the next-office suggestion uses it when nothing better has been learned."""
    if not (user["role"] == "admin" or (user["role"] == "postmaster" and user.get("office_id") == office_id)):
        raise problem("NOT_AUTHORISED", "only this office's postmaster or an administrator can set it", 403)
    db = get_db()
    old = get_or_404("offices", office_id, "office")
    target = (body.office_id or "").strip() or None
    if target:
        if target == office_id:
            raise problem("SAME_OFFICE", "an office cannot dispatch to itself", 422)
        _office_or_422(target, "dispatch office")
    now = utcnow()
    db.offices.update_one({"_id": office_id}, {"$set": {"default_dispatch_office_id": target, "updated_at": now},
                                               "$push": {"history": {"at": now, "by": user["username"], "evidence": body.evidence,
                                                                     "changes": {"default_dispatch_office_id":
                                                                                 [old.get("default_dispatch_office_id"), target]}}}})
    audit(user["username"], "postal.dispatch_office_set", office_id, {"to": target, "evidence": body.evidence})
    return {"office_id": office_id, "default_dispatch_office_id": target}


@router.patch("/offices/{office_id}")
def update_directory_office(office_id: str, body: DirectoryOfficeUpdate, user: dict = Depends(admin)):
    db = get_db()
    old = get_or_404("offices", office_id, "office")
    sets = {k: v for k, v in body.model_dump(exclude={"evidence"}).items() if v is not None}
    if not sets:
        raise problem("NOTHING_TO_CHANGE", "no field to change", 422)
    if "aliases" in sets or "name_si" in sets or "name_ta" in sets:
        names = [old.get("name"), old.get("name_en"), sets.get("name_si", old.get("name_si")),
                 sets.get("name_ta", old.get("name_ta")), *(sets.get("aliases", old.get("aliases") or []))]
        sets["name_keys"] = sorted({name_key(n) for n in names if n and name_key(n)})
    now = utcnow()
    changes = {k: [old.get(k), v] for k, v in sets.items() if k != "name_keys" and old.get(k) != v}
    sets.update(verification_status="staff_verified", updated_at=now)
    db.offices.update_one({"_id": office_id}, {"$set": sets, "$push": {"history": {
        "at": now, "by": user["username"], "evidence": body.evidence, "changes": changes}}})
    audit(user["username"], "postal.office_updated", office_id, {"changes": list(changes), "evidence": body.evidence})
    return db.offices.find_one({"_id": office_id}, {"name_keys": 0})


# --------------------------------------------------------------------------- locality mappings
@router.get("/localities")
def list_localities(q: str = "", status: str = "", office_id: str = "", skip: int = Query(0, ge=0),
                    limit: int = Query(25, ge=1, le=100), user: dict = Depends(staff)):
    query: dict = {}
    if q.strip():
        query["name_keys"] = {"$regex": "^" + re.escape(name_key(q))}
    if status:
        query["status"] = status
    if office_id:
        query["$or"] = [{"delivery_office_id": office_id}, {"named_office_id": office_id}]
    db = get_db()
    rows = list(db.locality_mappings.find(query, {"name_keys": 0}).sort([("name_en", 1)]).skip(skip).limit(limit))
    ids = {r.get("delivery_office_id") for r in rows} | {r.get("named_office_id") for r in rows}
    names = {o["_id"]: o for o in db.offices.find({"_id": {"$in": list(ids - {None})}}, {"name": 1, "office_code": 1})}
    for r in rows:
        r["delivery_office"] = names.get(r.get("delivery_office_id"))
        r["named_office"] = names.get(r.get("named_office_id"))
    return {"total": db.locality_mappings.count_documents(query), "rows": rows}


@router.post("/localities", status_code=201)
def create_locality(body: LocalityMappingIn, user: dict = Depends(supervisor)):
    if body.status == "verified" and not body.delivery_office_id:
        raise problem("OFFICE_REQUIRED", "a verified mapping needs its delivery office", 422)
    if body.delivery_office_id:
        _office_or_422(body.delivery_office_id, "delivery office")
    now = utcnow()
    doc = {"_id": "LM-" + secrets.token_hex(5).upper(), **body.model_dump(exclude={"evidence"}),
           "postcode": body.postcode or None, "basis": body.evidence, "source_id": "staff",
           "name_keys": sorted({name_key(n) for n in (body.name_en, body.name_si, body.name_ta) if n}),
           "active": True, "staff_edited": True, "created_at": now, "updated_at": now, "created_by": user["username"],
           "history": [{"at": now, "by": user["username"], "evidence": body.evidence, "status": body.status,
                        "delivery_office_id": body.delivery_office_id}]}
    if body.status == "verified":
        doc.update(verified_by=user["username"], verified_at=now)
    get_db().locality_mappings.insert_one(doc)
    audit(user["username"], "postal.locality_created", doc["_id"], {"status": body.status})
    return doc


@router.patch("/localities/{mapping_id}")
def update_locality(mapping_id: str, body: LocalityMappingUpdate, user: dict = Depends(supervisor)):
    db = get_db()
    old = get_or_404("locality_mappings", mapping_id, "locality mapping")
    sets = {k: v for k, v in body.model_dump(exclude={"evidence"}).items() if v is not None}
    target = sets.get("delivery_office_id", old.get("delivery_office_id"))
    if sets.get("status") == "verified" and not target:
        raise problem("OFFICE_REQUIRED", "a verified mapping needs its delivery office", 422)
    if sets.get("delivery_office_id"):
        _office_or_422(sets["delivery_office_id"], "delivery office")
    now = utcnow()
    names = [old.get("name_en"), sets.get("name_si", old.get("name_si")), sets.get("name_ta", old.get("name_ta"))]
    sets.update(name_keys=sorted({name_key(n) for n in names if n}), staff_edited=True, updated_at=now, basis=body.evidence)
    if sets.get("status") == "verified":
        sets.update(verified_by=user["username"], verified_at=now)
    db.locality_mappings.update_one({"_id": mapping_id}, {"$set": sets, "$push": {"history": {
        "at": now, "by": user["username"], "evidence": body.evidence,
        "previous": {k: old.get(k) for k in ("status", "delivery_office_id", "basis")}}}})
    audit(user["username"], "postal.locality_updated", mapping_id, {"status": sets.get("status"), "evidence": body.evidence})
    return db.locality_mappings.find_one({"_id": mapping_id}, {"name_keys": 0})


# --------------------------------------------------------------------------- connections and rules
@router.get("/connections")
def list_connections(office_id: str = "", dataset: str = "", user: dict = Depends(staff)):
    query: dict = {}
    if office_id:
        query["$or"] = [{"from_office_id": office_id}, {"to_office_id": office_id}]
    if dataset:
        query["dataset"] = dataset
    db = get_db()
    rows = list(db.postal_connections.find(query).sort([("from_office_id", 1), ("to_office_id", 1)]).limit(500))
    ids = {r["from_office_id"] for r in rows} | {r["to_office_id"] for r in rows}
    names = {o["_id"]: o for o in db.offices.find({"_id": {"$in": list(ids)}}, {"name": 1, "office_code": 1})}
    for r in rows:
        r["from_office"], r["to_office"] = names.get(r["from_office_id"]), names.get(r["to_office_id"])
    return rows


@router.post("/connections", status_code=201)
def create_connection(body: ConnectionIn, user: dict = Depends(admin)):
    if body.from_office_id == body.to_office_id:
        raise problem("SAME_OFFICE", "a connection joins two different offices", 422)
    _office_or_422(body.from_office_id, "from office")
    _office_or_422(body.to_office_id, "to office")
    if body.dataset == "operational" and body.verification_status == "simulation":
        raise problem("BAD_DATASET", "simulation connections belong to the simulation dataset", 422)
    if body.dataset == "simulation":
        body.verification_status = "simulation"
    if body.distance_km is not None and not body.distance_basis.strip():
        raise problem("DISTANCE_BASIS_REQUIRED", "say how the distance was verified", 422)
    now = utcnow()
    doc = {"_id": "PC-" + secrets.token_hex(5).upper(), **body.model_dump(exclude={"evidence"}), "revision": 1,
           "evidence": {"text": body.evidence, "recorded_by": user["username"], "recorded_at": now},
           "created_at": now, "updated_at": now, "history": []}
    if body.verification_status == "verified":
        doc.update(verified_by=user["username"], verified_at=now)
    get_db().postal_connections.insert_one(doc)
    audit(user["username"], "postal.connection_created", doc["_id"], {"from": body.from_office_id, "to": body.to_office_id,
                                                                       "status": body.verification_status})
    return doc


@router.patch("/connections/{connection_id}")
def update_connection(connection_id: str, body: ConnectionUpdate, user: dict = Depends(admin)):
    db = get_db()
    old = get_or_404("postal_connections", connection_id, "connection")
    sets = {k: v for k, v in body.model_dump(exclude={"evidence"}, exclude_unset=True).items()}
    if old.get("dataset") == "simulation" and sets.get("verification_status") == "verified":
        raise problem("BAD_DATASET", "simulation connections cannot be marked verified; create an operational one", 422)
    if sets.get("distance_km") is not None and not (sets.get("distance_basis") or old.get("distance_basis") or "").strip():
        raise problem("DISTANCE_BASIS_REQUIRED", "say how the distance was verified", 422)
    now = utcnow()
    if sets.get("verification_status") == "verified":
        sets.update(verified_by=user["username"], verified_at=now)
    sets["updated_at"] = now
    db.postal_connections.update_one({"_id": connection_id}, {"$set": sets, "$inc": {"revision": 1}, "$push": {"history": {
        "at": now, "by": user["username"], "evidence": body.evidence,
        "previous": {k: old.get(k) for k in sets if k not in ("updated_at", "verified_at", "verified_by")}}}})
    audit(user["username"], "postal.connection_updated", connection_id, {"fields": list(sets), "evidence": body.evidence})
    return db.postal_connections.find_one({"_id": connection_id})


@router.get("/rules")
def list_rules(user: dict = Depends(staff)):
    return list(get_db().routing_rules.find().sort([("dataset", 1), ("sequence", 1)]))


@router.post("/rules", status_code=201)
def create_rule(body: RuleIn, user: dict = Depends(admin)):
    need = {"mandatory_hub": ["hub_office_id"], "service_restriction": ["office_id"], "office_closed": ["office_id"],
            "direction_restriction": ["from_office_id", "to_office_id"]}[body.type]
    for f in need:
        _office_or_422(getattr(body, f), f)
    if body.dataset == "simulation":
        body.verification_status = "simulation"
    now = utcnow()
    doc = {"_id": "RR-" + secrets.token_hex(4).upper(), **body.model_dump(exclude={"evidence"}), "revision": 1,
           "evidence": {"text": body.evidence, "recorded_by": user["username"], "recorded_at": now},
           "created_at": now, "history": []}
    get_db().routing_rules.insert_one(doc)
    audit(user["username"], "postal.rule_created", doc["_id"], {"type": body.type, "status": body.verification_status})
    return doc


@router.patch("/rules/{rule_id}")
def update_rule(rule_id: str, body: RuleUpdate, user: dict = Depends(admin)):
    db = get_db()
    old = get_or_404("routing_rules", rule_id, "rule")
    sets = body.model_dump(exclude={"evidence"}, exclude_unset=True)
    if old.get("dataset") == "simulation" and sets.get("verification_status") == "verified":
        raise problem("BAD_DATASET", "simulation rules cannot be marked verified", 422)
    now = utcnow()
    db.routing_rules.update_one({"_id": rule_id}, {"$set": {**sets, "updated_at": now}, "$inc": {"revision": 1},
                                                   "$push": {"history": {"at": now, "by": user["username"],
                                                                         "evidence": body.evidence,
                                                                         "previous": {k: old.get(k) for k in sets}}}})
    audit(user["username"], "postal.rule_updated", rule_id, {"fields": list(sets)})
    return db.routing_rules.find_one({"_id": rule_id})


# --------------------------------------------------------------------------- resolution and planning
@router.post("/resolve")
def resolve(body: ResolveIn, user: dict = Depends(staff)):
    return resolve_address(get_db(), body.recipient.model_dump())


@router.post("/route")
def route(body: RoutePlanIn, user: dict = Depends(staff)):
    s = get_settings()
    _office_or_422(body.origin_office_id, "origin office")
    _office_or_422(body.destination_office_id, "destination office")
    try:
        return plan_route(get_db(), body.origin_office_id, body.destination_office_id,
                          objective=body.objective or s.routing_objective, network=body.network or s.routing_network,
                          distance_fallback=s.routing_distance_fallback if not body.objective else False)
    except RouteError as exc:
        raise problem("BAD_ROUTE_REQUEST", str(exc), 422) from None


def _plan_default(origin_id: str, destination_id: str) -> dict:
    s = get_settings()
    return plan_route(get_db(), origin_id, destination_id, objective=s.routing_objective, network=s.routing_network,
                      distance_fallback=s.routing_distance_fallback)


@router.get("/next-office")
def next_office(from_office_id: str, final_office_id: str, planned_next_office_id: str = "",
                user: dict = Depends(staff)):
    """Suggested next offices for a letter at `from_office_id` going to `final_office_id` (first = default).
    Learned from earlier staff dispatches; otherwise straight to the delivery office. Read-only."""
    _office_or_422(from_office_id, "from office")
    _office_or_422(final_office_id, "final office")
    return suggest_next_office(get_db(), from_office_id, final_office_id,
                               planned_next_id=planned_next_office_id or None)


@router.get("/route-suggestion")
def route_suggestion(origin_office_id: str, destination_office_id: str, user: dict = Depends(staff)):
    """Stops a route would probably take (directory hierarchy) - for staff to check; nothing is saved."""
    try:
        return suggest_route(get_db(), origin_office_id, destination_office_id)
    except RouteConfirmError as exc:
        raise problem(exc.code, exc.message, exc.http) from None


@router.post("/route-confirmations", status_code=201)
def confirm_route(body: RouteConfirmIn, user: dict = Depends(office_staff)):
    """Staff confirm how mail travels from their office: each leg becomes a verified operational connection
    (verification_method staff_confirmed, with the evidence). Returns the route the planner now finds."""
    db = get_db()
    context: dict = {}
    if body.draft_id:
        draft = get_or_404("drafts", body.draft_id, "draft")
        if user["role"] != "admin" and draft.get("office_id") != user.get("office_id"):
            raise problem("NOT_YOUR_OFFICE", "this draft belongs to another office", 403)
        if body.stop_office_ids[0] != draft.get("office_id") or body.stop_office_ids[-1] != draft.get("destination_office_id"):
            raise problem("ROUTE_ENDS_MISMATCH", "the route must run from this counter's office to the confirmed "
                                                 "delivery office", 422)
        context = {"draft_id": body.draft_id}
    try:
        result = confirm_route_connections(db, user, body.stop_office_ids, reason=body.reason, context=context)
    except RouteConfirmError as exc:
        raise problem(exc.code, exc.message, exc.http) from None
    audit(user["username"], "postal.route_confirmed", "->".join(body.stop_office_ids),
          {"created": result["created"], "reused": result["reused"], "reason": body.reason, **context})
    return {**result, "route": _plan_default(body.stop_office_ids[0], body.stop_office_ids[-1])}


@router.get("/sources")
def sources(user: dict = Depends(staff)):
    db = get_db()
    return {"sources": list(db.postal_sources.find()), "imports": list(db.postal_imports.find().sort("loaded_at", -1).limit(10))}
