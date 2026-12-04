"""PostAssist LK - Smart Registered Mail Intake and Tracking (J26-IT-372, IT23324138).

Run (from the repository root):  ./start-backend.ps1     (or, from backend/:
      .venv/Scripts/python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000)
API docs:             http://localhost:8000/docs
"""
from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import AutoReconnect, NetworkTimeout, ServerSelectionTimeoutError

from .config import get_settings
from .db import _redact, check_connection, ensure_indexes, get_client, get_db
from .routers import (admin, auth, devices, handling, integration, intake, iot, items, notifications, postal, public,
                      reports, review, scans)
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
