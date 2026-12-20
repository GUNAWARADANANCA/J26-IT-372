"""MongoDB connection for the PostAssist KPI desk (main.py / routes.py).

The desk uses the same single connection string as registered mail: MONGODB_URI in backend/.env
(MongoDB Atlas). Its collections (employee, daily_kpi_log, attendance_log, ...) live in the database
named in that URI, next to the registered-mail collections; no names overlap.
"""

import os

from pymongo import MongoClient
from pymongo.database import Database

_client: MongoClient | None = None


def _uri() -> str:
    uri = os.environ.get("MONGODB_URI", "").strip()
    if not uri or "<db_password>" in uri:
        raise RuntimeError("Set MONGODB_URI in backend/.env (the MongoDB Atlas connection string).")
    return uri


def connect() -> MongoClient:
    """Open the shared client and confirm the database is reachable."""
    global _client
    if _client is None:
        _client = MongoClient(_uri(), serverSelectionTimeoutMS=10000)
        _client.admin.command("ping")
        print("You successfully connected to MongoDB!")
    return _client


def disconnect() -> None:
    """Close the client. Call this when the process exits."""
    global _client
    if _client is not None:
        _client.close()
        _client = None


def database_name() -> str:
    explicit = os.environ.get("KPI_MONGODB_DB", "").strip() or os.environ.get("MONGODB_DB", "").strip()
    if explicit:
        return explicit
    hosts_and_path = _uri().split("://", 1)[-1].split("@", 1)[-1]
    path = hosts_and_path.split("/", 1)[1] if "/" in hosts_and_path else ""
    return path.split("?", 1)[0].strip() or "postassist"


def get_db() -> Database:
    return connect()[database_name()]
