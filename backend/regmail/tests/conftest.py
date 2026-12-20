"""Test configuration.

Tests never use the shared MongoDB Atlas database in backend/.env. They run against a local MongoDB:

* TEST_MONGODB_URI, when it is set (it must point at localhost unless TEST_ALLOW_REMOTE_DB=1), else
* a throw-away single-node replica set that this file starts from the portable MongoDB
  (MONGOD_PATH or %USERPROFILE%/PostAssist/mongodb/bin/mongod.exe) on port 27018 and stops afterwards.
  A replica set is used so the multi-document transactions of the handling workflow are exercised.

Each test session uses a throw-away database that is dropped afterwards.
"""
from __future__ import annotations

import atexit
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND))

TEST_DB = f"postassist_test_{secrets.token_hex(4)}"
TEST_PORT = int(os.environ.get("TEST_MONGODB_PORT", "27018"))
_STARTED: dict = {}


def _ping(uri: str, timeout_ms: int = 1500) -> bool:
    try:
        from pymongo import MongoClient
        MongoClient(uri, serverSelectionTimeoutMS=timeout_ms).admin.command("ping")
        return True
    except Exception:  # noqa: BLE001
        return False


def _is_local(uri: str) -> bool:
    hosts = uri.split("://", 1)[-1].split("@", 1)[-1].split("/", 1)[0]
    return uri.startswith("mongodb://") and all(
        h.split(":")[0] in ("127.0.0.1", "localhost", "[::1]") for h in hosts.split(","))


def _stop_test_mongod() -> None:
    proc = _STARTED.pop("proc", None)
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            proc.kill()
    folder = _STARTED.pop("dbpath", None)
    if folder:
        shutil.rmtree(folder, ignore_errors=True)


def _start_test_mongod() -> str | None:
    uri = f"mongodb://127.0.0.1:{TEST_PORT}/?replicaSet=rs-test&directConnection=true"
    if _ping(uri, 800):
        return uri
    exe = Path(os.environ.get("MONGOD_PATH") or Path.home() / "PostAssist" / "mongodb" / "bin" / "mongod.exe")
    if not exe.exists():
        return None
    dbpath = tempfile.mkdtemp(prefix="postassist-test-mongo-")
    proc = subprocess.Popen(
        [str(exe), "--dbpath", dbpath, "--port", str(TEST_PORT), "--bind_ip", "127.0.0.1",
         "--replSet", "rs-test", "--quiet", "--logpath", os.path.join(dbpath, "mongod.log")],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    _STARTED.update(proc=proc, dbpath=dbpath)
    atexit.register(_stop_test_mongod)
    from pymongo import MongoClient
    direct = MongoClient(f"mongodb://127.0.0.1:{TEST_PORT}/?directConnection=true", serverSelectionTimeoutMS=1000)
    for _ in range(60):
        try:
            direct.admin.command("ping")
            break
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    else:
        return None
    try:
        direct.admin.command("replSetInitiate", {"_id": "rs-test", "members": [{"_id": 0, "host": f"127.0.0.1:{TEST_PORT}"}]})
    except Exception:  # noqa: BLE001  (already initiated)
        pass
    for _ in range(60):
        try:
            if direct.admin.command("hello").get("isWritablePrimary"):
                return uri
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.5)
    return None


def _test_uri() -> str | None:
    explicit = os.environ.get("TEST_MONGODB_URI", "").strip()
    if explicit:
        if not _is_local(explicit) and os.environ.get("TEST_ALLOW_REMOTE_DB") != "1":
            raise pytest.UsageError("TEST_MONGODB_URI must point at a local MongoDB (set TEST_ALLOW_REMOTE_DB=1 to override)")
        return explicit if _ping(explicit) else None
    return _start_test_mongod()


TEST_URI = _test_uri()
# Set before the app is imported: real environment variables win over backend/.env, so the app never sees Atlas.
os.environ.update({
    "MONGODB_URI": TEST_URI or "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500",
    "MONGODB_DB": TEST_DB,
    "KPI_MONGODB_DB": TEST_DB + "_kpi",
    "OUTBOX_WORKER_ENABLED": "false",
    "DEMO_SEED": "true",
    "DEMO_PASSWORD": "Test#Password1",
    "SEED_DEVICE_ID": "SCALECAM-T1",
    "SEED_DEVICE_KEY": "test-device-key-123",
    "JWT_SECRET": "test-secret-" + secrets.token_hex(24),
    "NOTIFY_EMAIL_ADAPTER": "file",
    "STORAGE_DIR": str(BACKEND / "storage" / "test_runs" / TEST_DB),
    "PUBLIC_BASE_URL": "http://test.local",
    "ROUTING_NETWORK": "operational",
    "ROUTING_OBJECTIVE": "shortest_distance",
    "RESERVE_DESTINATION_REFERENCE": "true",
    "POSTAL_AUTOLOAD": "true",
    # the KPI desk (backend/db.py) runs on its in-memory database in tests, with a known postmaster sign-in
    "USE_IN_MEMORY_DB": "1",
    "KPI_MONGODB_URI": "",
    "POSTMASTER_USERNAME": "postmaster",
    "POSTMASTER_PASSWORD": "Desk#Password1",
})

DEVICE_HEADERS = {"X-Device-Id": "SCALECAM-T1", "X-Device-Key": "test-device-key-123"}
PASSWORD = "Test#Password1"


def _mongo_available() -> bool:
    return bool(TEST_URI)


MONGO = _mongo_available()
requires_mongo = pytest.mark.skipif(not MONGO, reason="MongoDB is not running")


@pytest.fixture(scope="session")
def client():
    if not MONGO:
        pytest.skip("MongoDB is not running")
    from fastapi.testclient import TestClient

    from pymongo import MongoClient

    from regmail.main import app
    with TestClient(app) as c:
        yield c
    mc = MongoClient(TEST_URI)
    mc.drop_database(TEST_DB)
    mc.drop_database(TEST_DB + "_kpi")
    shutil.rmtree(os.environ["STORAGE_DIR"], ignore_errors=True)


@pytest.fixture(scope="session")
def tokens(client):
    out = {}
    for user in ("counter2", "counter1", "hub2", "hub1", "hubjaf", "postman1", "postman2", "pm1", "pm2", "admin",
                 "hubhok", "pmhok", "postmanhok"):
        r = client.post("/api/auth/login", json={"username": user, "password": PASSWORD})
        assert r.status_code == 200, r.text
        out[user] = {"Authorization": f"Bearer {r.json()['token']}"}
    return out
