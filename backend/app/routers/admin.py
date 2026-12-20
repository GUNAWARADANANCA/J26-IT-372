"""Administration: staffed offices, tariffs, users. (Tracking is at post-office level: no GPS zones or policies.)"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ..audit import audit
from ..db import get_db
from ..schemas import ReasonIn, UserCreateIn
from ..security import get_current_user, hash_password, public_user, require_roles
from ..timeutil import utcnow
from .common import get_or_404, problem

router = APIRouter(prefix="/api/admin", tags=["admin"])
admin = require_roles()
postmaster = require_roles("postmaster")


@router.get("/offices")
def offices(all: bool = False, user: dict = Depends(get_current_user)):  # noqa: A002 - query name
    """Offices with staff (the full sourced directory is /api/postal/offices)."""
    query = {} if all else {"$or": [{"staffed": True}, {"identity_key": {"$exists": False}}]}
    projection = {"name_keys": 0, "sources": 0, "history": 0}
    cursor = get_db().offices.find(query, projection).sort("name", 1)
    return list(cursor.limit(500) if all else cursor)


@router.get("/tariffs")
def tariffs(user: dict = Depends(get_current_user)):
    return list(get_db().tariffs.find({}, {"_id": 0}).sort("effective_from", -1))


@router.post("/tariffs/{version}/approve")
def approve_tariff(version: str, body: ReasonIn, user: dict = Depends(admin)):
    res = get_db().tariffs.update_one({"tariff_version": version}, {"$set": {
        "approval_status": "approved", "approved_by": user["username"], "approved_at": utcnow(), "approval_note": body.reason}})
    if not res.matched_count:
        raise problem("NOT_FOUND", "tariff not found", 404)
    audit(user["username"], "tariff.approved", version, {"reason": body.reason}, severity="warning")
    return {"ok": True}


@router.get("/policy")
def policy(user: dict = Depends(get_current_user)):
    """The evidence rules scans are judged by (office check, acknowledgement, clock tolerance)."""
    from ..services.scan_events import evidence_rules
    return evidence_rules()


@router.get("/users")
def users(user: dict = Depends(postmaster)):
    q = {} if user["role"] == "admin" else {"office_id": user.get("office_id")}
    return [public_user(u) for u in get_db().users.find(q)]


@router.post("/users")
def create_user(body: UserCreateIn, user: dict = Depends(admin)):
    if get_db().users.find_one({"username": body.username}):
        raise problem("EXISTS", "username already exists")
    get_or_404("offices", body.office_id, "office")
    doc = {**body.model_dump(exclude={"password"}), "password_hash": hash_password(body.password), "active": True,
           "created_at": utcnow()}
    get_db().users.insert_one(doc)
    audit(user["username"], "user.created", body.username, {"role": body.role, "office": body.office_id})
    return public_user(doc)
