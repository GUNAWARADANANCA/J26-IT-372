"""PostAssist LK - Smart Registered Mail Intake and Tracking (J26-IT-372, IT23324138).

Run (from the repository root):  ./start-backend.ps1     (or, from backend/:
      .venv/Scripts/python -m uvicorn regmail.main:app --reload --host 0.0.0.0 --port 8000)
API docs:             http://localhost:8000/docs
"""
from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from pymongo.errors import AutoReconnect, NetworkTimeout, ServerSelectionTimeoutError

from .config import get_settings
from .db import _redact, check_connection, ensure_indexes, get_client, get_db
from .routers import (admin, auth, devices, handling, integration, intake, iot, items, notifications, postal, public,
                      reports, review, scans)
from .schemas import LoginIn
from .security import _bearer, get_current_user, verify_password
from .seed import seed
from .services.notifications.outbox import OutboxWorker
from .services.postal.directory import ensure_directory, mark_staffed_offices
from .services.postal.network import ensure_simulation

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("postassist")
API_VERSION = "1.1.0"


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    check_connection()   # the one database in MONGODB_URI (MongoDB Atlas); no local server is started
    ensure_indexes()
    if s.demo_seed:
        seed()
    integration.ensure_clients(get_db())   # the three other components' contract clients (no keys until issued)
    from .services.address.lexicon import get_lexicon
    get_lexicon()   # build the address lexicon once now, not in parallel on the first busy requests
    if s.postal_autoload:
        db = get_db()
        loaded = ensure_directory(db)   # sourced Sri Lanka Post office directory, once per dataset version
        if loaded:
            log.info("postal directory loaded: %s", loaded)
        ensure_simulation(db)           # demonstration links, dataset "simulation" (never used operationally)
        mark_staffed_offices(db)
    worker = OutboxWorker(s) if s.outbox_worker_enabled else None
    if worker:
        worker.start()
    app.state.outbox_worker = worker
    yield
    if worker:
        worker.stop()
    get_client().close()


app = FastAPI(
    title="PostAssist LK - Smart Registered Mail Intake and Tracking",
    version=API_VERSION,
    description="Counter acceptance with assisted OCR and IoT weighing, versioned tariffs, barcode/QR labels, "
                "office-level custody tracking with handling references, offline sync and an outbox for sender "
                "notifications.",
    lifespan=lifespan,
)
@app.exception_handler(ServerSelectionTimeoutError)
@app.exception_handler(AutoReconnect)
@app.exception_handler(NetworkTimeout)
async def database_unreachable(request: Request, exc: Exception):
    """A short network/DNS drop on the way to MongoDB Atlas: a clear 503 instead of a bare 500. The message never
    contains the connection string or cluster address."""
    log.warning("database not reachable for %s %s: %s", request.method, request.url.path,
                _redact(str(exc), get_settings().mongodb_uri)[:200])
    return JSONResponse(status_code=503, content={"detail": {
        "code": "DATABASE_UNAVAILABLE",
        "message": "The database could not be reached just now (network problem). Please try again in a moment."}})


app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])

# --- Shared sign-in paths -----------------------------------------------------------------------------
# Registered mail (routers/auth.py, bearer token) and the Postal KPI desk (backend/routes.py, session cookie) both
# use POST /api/auth/login and GET /api/auth/me. In this combined server the first route would always win and the
# desk could never sign in, so these two dispatchers - registered before both routers - send each request to the
# app it belongs to. Neither app's own sign-in code changes, and each keeps its own wrong-password lockout.
def _desk_routes():
    """The KPI desk's routes module once it is loaded (see the end of this file), otherwise None."""
    mod = sys.modules.get("routes")
    return mod if mod is not None and hasattr(mod, "sign_in") and hasattr(mod, "who_am_i") else None


def _registered_mail_user(username: str) -> dict | None:
    return get_db().users.find_one({"username": username.strip().lower()[:40]})


def _registered_mail_password_ok(username: str, password: str) -> bool:
    user = _registered_mail_user(username)
    return bool(user and user.get("active", True) and verify_password(password, user["password_hash"]))


@app.post("/api/auth/login", include_in_schema=False)
async def login_dispatch(request: Request):
    try:
        body = await request.json()
    except ValueError:
        body = None
    desk = _desk_routes()
    if desk is not None and isinstance(body, dict):
        username, password = str(body.get("username") or ""), str(body.get("password") or "")
        if not await run_in_threadpool(_registered_mail_password_ok, username, password):
            holder = Response()
            try:
                data = await run_in_threadpool(desk.sign_in, body, holder)
            except HTTPException:
                if await run_in_threadpool(_registered_mail_user, username) is None:
                    raise  # a desk account with a wrong password: the desk's own answer
            else:
                out = JSONResponse(jsonable_encoder(data))
                out.raw_headers.extend(h for h in holder.raw_headers if h[0] == b"set-cookie")
                return out
    try:
        creds = LoginIn.model_validate(body)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from None
    return await run_in_threadpool(auth.login, creds, request)  # registered mail (records wrong passwords)


@app.get("/api/auth/me", include_in_schema=False)
async def me_dispatch(request: Request):
    desk = _desk_routes()
    if desk is not None and not request.headers.get("authorization"):
        return await run_in_threadpool(desk.who_am_i, request)  # the desk signs in with a cookie, not a token
    user = await run_in_threadpool(get_current_user, await _bearer(request))
    return await run_in_threadpool(auth.me, user)


for r in (auth, intake, items, scans, review, notifications, devices, iot, public, admin, reports, postal, handling,
          integration):
    app.include_router(r.router)

@app.get("/api/health", tags=["meta"])
def health():
    get_client().admin.command("ping")
    return {"status": "ok", "api_version": API_VERSION, "component": "smart-registered-mail"}


# Postal KPI desk (employees, daily KPI, attendance, entitlements, payroll, productivity:
# backend/routes.py). Served by this app as well, so one server on port 8000 answers both web
# apps. Registered last (after every route above), so registered-mail paths always take precedence.
# It can still run on its own: `python main.py` in backend/.
try:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from db import get_db as kpi_db  # noqa: E402
    from routes import router as kpi_router  # noqa: E402
except Exception as exc:  # noqa: BLE001 - registered mail must start even without the desk's packages
    log.warning("Postal KPI desk API not loaded (%s); install backend/requirements.txt to enable it", exc)
else:
    app.include_router(kpi_router, tags=["kpi desk"])

    @app.get("/health", tags=["kpi desk"])
    def kpi_health():
        return {"ok": True, "database": kpi_db().name}
