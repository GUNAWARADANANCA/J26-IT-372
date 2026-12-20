import math
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pymongo import ReturnDocument

from ..audit import audit
from ..config import get_settings
from ..db import get_db
from ..schemas import LoginIn
from ..security import create_token, get_current_user, public_user, verify_password
from ..timeutil import utcnow

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _locked_for(db, key: str) -> int:
    """Minutes left on a lock after too many wrong passwords (0 = not locked)."""
    rec = db.login_failures.find_one({"_id": key}, {"locked_until": 1})
    until = (rec or {}).get("locked_until")
    now = utcnow()
    return math.ceil((until - now).total_seconds() / 60) if until and until > now else 0


@router.post("/login")
def login(body: LoginIn, request: Request):
    db, s = get_db(), get_settings()
    username = body.username.strip().lower()[:40]
    key = f"user:{username}"
    client_ip = request.client.host if request.client else None
    minutes = _locked_for(db, key)
    if minutes:
        audit(username, "auth.login_locked", "user", {"client": client_ip}, severity="security")
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                            f"too many wrong passwords - try again in {minutes} minute(s) or ask the administrator")
    user = db.users.find_one({"username": username})
    if not user or not user.get("active", True) or not verify_password(body.password, user["password_hash"]):
        now = utcnow()
        window = timedelta(minutes=s.login_lock_minutes)
        rec = db.login_failures.find_one_and_update(
            {"_id": key}, {"$inc": {"count": 1}, "$set": {"last_at": now, "expires_at": now + window},
                           "$setOnInsert": {"first_at": now}},
            upsert=True, return_document=ReturnDocument.AFTER)
        if rec["count"] >= s.login_max_failures:
            db.login_failures.update_one({"_id": key}, {"$set": {"locked_until": now + window, "expires_at": now + window,
                                                                 "count": 0}})
            audit(username, "auth.account_locked", "user", {"client": client_ip, "minutes": s.login_lock_minutes},
                  severity="security")
        audit(username, "auth.login_failed", "user", {"client": client_ip}, severity="security")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "wrong username or password")
    db.login_failures.delete_one({"_id": key})
    audit(user["username"], "auth.login", "user")
    return {"token": create_token(user), "user": public_user(user)}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    office = get_db().offices.find_one({"_id": user.get("office_id")}, {"name": 1})
    return {**public_user(user), "office_name": office["name"] if office else None}
