from fastapi import APIRouter, Depends, HTTPException, Request, status

from ..audit import audit
from ..db import get_db
from ..schemas import LoginIn
from ..security import create_token, get_current_user, public_user, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, request: Request):
    user = get_db().users.find_one({"username": body.username.strip().lower()})
    if not user or not user.get("active", True) or not verify_password(body.password, user["password_hash"]):
        audit(body.username[:40], "auth.login_failed", "user", {"client": request.client.host if request.client else None},
              severity="security")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "wrong username or password")
    audit(user["username"], "auth.login", "user")
    
    # Also create/update the user in the KPI desk database for session-based auth
    try:
        from ..db import get_db as kpi_get_db
        from ..auth import ROLE_POSTMASTER, ROLE_CLERK, hash_password as kpi_hash_password
        
        kpi_db = kpi_get_db()
        # Map FastAPI roles to KPI desk roles
        kpi_role = ROLE_POSTMASTER if user["role"] in ("admin", "postmaster") else ROLE_CLERK
        
        kpi_user = {
            "_id": user["username"],
            "username": user["username"],
            "password_hash": kpi_hash_password(body.password),
            "hashed_password": kpi_hash_password(body.password),
            "role": kpi_role,
            "full_name": user.get("full_name", user["username"]),
            "office_id": user.get("office_id", "PO-COLOMBO-CENTRAL"),
            "employee_id": user.get("employee_id"),
        }
        kpi_db["app_user"].replace_one({"_id": user["username"]}, kpi_user, upsert=True)
    except Exception as e:
        # Log but don't fail if KPI desk sync fails
        import logging
        logging.warning(f"Failed to sync user to KPI desk: {e}")
    
    return {"token": create_token(user), "user": public_user(user)}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    office = get_db().offices.find_one({"_id": user.get("office_id")}, {"name": 1})
    return {**public_user(user), "office_name": office["name"] if office else None}
