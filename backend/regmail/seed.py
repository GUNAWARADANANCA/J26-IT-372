"""Demo reference data for a clean, standalone demonstration (FR18, NFR10).

Creates (only if missing): the demo offices, one staff account per role, the transcribed 2026 tariff and the IoT
scale/camera device. Tracking is at post-office level, so offices carry no GPS reference points. Run automatically
at start-up when DEMO_SEED=true, or manually:  python -m app.seed
"""
from __future__ import annotations

import json
import logging
import secrets

from .config import get_settings
from .db import ensure_indexes, get_db
from .security import hash_password, hash_secret
from .services.address.lexicon import REFERENCE_DIR
from .timeutil import utcnow

log = logging.getLogger(__name__)

OFFICES = [
    {"_id": "MLB-PO", "name": "Malabe Post Office", "type": "post_office", "postcode": "10115", "city": "Malabe"},
    {"_id": "KDW-PO", "name": "Kaduwela Post Office", "type": "post_office", "postcode": "10640", "city": "Kaduwela"},
    {"_id": "COL-CMX", "name": "Central Mail Exchange, Colombo", "type": "sorting_centre", "postcode": "01000",
     "city": "Colombo 10"},
    {"_id": "COL-GPO", "name": "General Post Office, Colombo", "type": "post_office", "postcode": "00100",
     "city": "Colombo 01"},
    {"_id": "KDY-PC", "name": "Kandy Postal Complex", "type": "post_office", "postcode": "20000", "city": "Kandy"},
    {"_id": "JAF-HPO", "name": "Jaffna Main Post Office", "name_ta": "பிரதான அஞ்சல் அலுவலகம் யாழ்ப்பாணம்",
     "type": "post_office", "postcode": "40000", "city": "Jaffna"},
]

USERS = [
    ("admin", "System Administrator", "admin", "COL-GPO", []),
    ("counter1", "Counter Officer (Kaduwela)", "counter_officer", "KDW-PO", []),
    ("counter2", "Counter Officer (Malabe)", "counter_officer", "MLB-PO", []),
    ("hub1", "Hub Officer (Central Mail Exchange)", "hub_officer", "COL-CMX", []),
    ("hubjaf", "Hub Officer (Jaffna)", "hub_officer", "JAF-HPO", []),
    ("hub2", "Hub Officer (Malabe)", "hub_officer", "MLB-PO", []),
    ("postman1", "Postman (Jaffna)", "postman", "JAF-HPO", ["40000"]),
    ("postman2", "Postman (Malabe)", "postman", "MLB-PO", []),
    ("pm1", "Postmaster (Jaffna)", "postmaster", "JAF-HPO", []),
    ("pm2", "Postmaster (Malabe)", "postmaster", "MLB-PO", []),
    # Hokandara (directory office, ID from app/reference/postal/office_registry.csv) for the
    # Kaduwela -> Hokandara demonstration
    ("hubhok", "Hub Officer (Hokandara)", "hub_officer", "OF-00628", []),
    ("pmhok", "Postmaster (Hokandara)", "postmaster", "OF-00628", []),
    ("postmanhok", "Postman (Hokandara)", "postman", "OF-00628", ["10118"]),
]


def seed(db=None) -> dict:
    s = get_settings()
    db = db if db is not None else get_db()
    ensure_indexes(db)
    now = utcnow()
    created = {"offices": 0, "users": 0, "tariffs": 0, "policies": 0, "devices": 0}

    for office in OFFICES:
        res = db.offices.update_one({"_id": office["_id"]}, {"$setOnInsert": {**office, "created_at": now},
                                                             "$set": {"staffed": True}}, upsert=True)
        created["offices"] += res.upserted_id is not None

    for username, full_name, role, office_id, beat in USERS:
        res = db.users.update_one({"username": username}, {"$setOnInsert": {
            "username": username, "full_name": full_name, "role": role, "office_id": office_id,
            "beat_postcodes": beat, "active": True, "password_hash": hash_password(s.demo_password),
            "created_at": now}}, upsert=True)
        created["users"] += res.upserted_id is not None

    tariff = json.loads((REFERENCE_DIR / "tariff_slpost_domestic_2026-02-09.json").read_text(encoding="utf-8"))
    tariff.pop("consistency_check", None)
    res = db.tariffs.update_one({"tariff_version": tariff["tariff_version"]},
                                {"$setOnInsert": {**tariff, "loaded_at": now}}, upsert=True)
    created["tariffs"] += res.upserted_id is not None


    key = s.seed_device_key or secrets.token_urlsafe(24)
    res = db.devices.update_one({"_id": s.seed_device_id}, {"$setOnInsert": {
        "type": "scale_camera", "description": "ESP32-CAM (OV3660) + HX711 + 1 kg load cell", "office_id": "MLB-PO",
        "key_hash": hash_secret(key), "active": True, "created_at": now,
        "calibration": {"status": "uncalibrated", "expanded_uncertainty_g": None}}}, upsert=True)
    if res.upserted_id is not None:
        created["devices"] += 1
        if not s.seed_device_key:
            key_file = s.storage_dir / "seed_device_key.txt"
            key_file.write_text(f"{s.seed_device_id}\n{key}\n", encoding="utf-8")
            log.warning("generated a key for device %s; it is in %s (copy it into the firmware config.h)",
                        s.seed_device_id, key_file)
    # every office with staff accounts keeps its own name when the directory is re-imported
    db.offices.update_many({"_id": {"$in": db.users.distinct("office_id")}}, {"$set": {"staffed": True}})
    if any(created.values()):
        log.info("demo seed: %s", created)
    return created


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(seed())
