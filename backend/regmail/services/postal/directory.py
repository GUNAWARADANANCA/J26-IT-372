"""Load the sourced postal directory into MongoDB and look offices up.

The data files are produced by ``tools/import_postal_directory.py`` from the official Sri Lanka Post
publications (see ``app/reference/postal/IMPORT_REPORT.md``). Loading is idempotent:

* office ``_id`` and ``office_code`` come from the append-only registry and never change;
* seeded/staffed offices keep their own name, coordinates and zones - directory fields are added;
* a change of name, controlling office, class or delivery capability is appended to ``history``
  instead of overwriting silently;
* locality mappings that staff edited are never overwritten by a re-import.
"""
from __future__ import annotations

import csv
import json
import logging
from functools import lru_cache
from pathlib import Path

from pymongo import UpdateOne

from ...timeutil import utcnow
from .names import name_key

log = logging.getLogger(__name__)
DATA_DIR = Path(__file__).resolve().parents[2] / "reference" / "postal"
TRACKED = ("name_en", "controlling_office_id", "office_class", "delivery_capability", "operational_status", "postcode")
# Fields the directory owns. Seeded offices keep name/type/postcode/coordinates of their own.
STAFFED_KEEP = ("name", "type", "postcode", "city",
                "provenance", "name_ta")


@lru_cache(maxsize=1)
def summary(data_dir: Path = DATA_DIR) -> dict:
    path = data_dir / "import_summary.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def dataset_version(data_dir: Path = DATA_DIR) -> str:
    s = summary(data_dir)
    return f"{s.get('parser_version', 'none')}@{s.get('imported_at', 'never')}"


def _read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def office_doc(row: dict) -> dict:
    names = [row["name_en"], row["name_source"], row["name_si"], row["name_ta"], *filter(None, row["aliases"].split("|"))]
    return {
        "office_code": row["office_code"], "name_en": row["name_en"], "name_si": row["name_si"],
        "name_ta": row["name_ta"], "names_si_ta_source": row["names_si_ta_source"], "name_source": row["name_source"],
        "aliases": [a for a in row["aliases"].split("|") if a],
        "name_keys": sorted({name_key(n) for n in names if n and name_key(n)}),
        "office_class": row["office_class"], "delivery_capability": row["delivery_capability"],
        "delivery_basis": row["delivery_basis"], "operational_status": row["operational_status"],
        "postcode_source": row["postcode_source"], "controlling_office_id": row["controlling_office_id"] or None,
        "controlling_basis": row["controlling_basis"], "mail_closing_division": row["mail_closing_division"],
        "district_code": row["district_code"], "district": row["district"],
        "verification_status": row["verification_status"], "directory_notes": row["notes"],
        "sources": json.loads(row["sources"] or "[]"), "identity_key": row["identity_key"],
        "official_ids": {},   # neither publication assigns office numbers; kept apart from our codes
        "code_notice": "PostAssist internal office code - not a Sri Lanka Post code",
    }


def load_directory(db, data_dir: Path = DATA_DIR, actor: str = "directory-import") -> dict:
    rows = _read_csv(data_dir / "postal_offices.csv")
    registry = {r["office_id"]: r for r in _read_csv(data_dir / "office_registry.csv")}
    version = dataset_version(data_dir)
    now = utcnow()
    existing = {o["_id"]: o for o in db.offices.find({}, {**{k: 1 for k in TRACKED}, "staffed": 1, "name": 1,
                                                         "postcode": 1, "type": 1, "office_code": 1})}
    ops, counts = [], {"inserted": 0, "updated": 0, "history_entries": 0, "unchanged": 0}
    for row in rows:
        doc = office_doc(row)
        oid = row["office_id"]
        doc["directory"] = {"dataset_version": version, "loaded_at": now}
        old = existing.get(oid)
        if old is None:
            doc.update(_id=oid, name=row["name_en"], type=row["office_type"], postcode=row["postcode"] or None,
                       staffed=False, active=True, created_at=now, history=[])
            ops.append(UpdateOne({"_id": oid}, {"$setOnInsert": doc}, upsert=True))
            counts["inserted"] += 1
            continue
        sets = dict(doc)
        if not old.get("staffed"):
            sets.update(name=row["name_en"], type=row["office_type"], postcode=row["postcode"] or None)
        elif row["postcode"] and old.get("postcode") and row["postcode"] != old.get("postcode"):
            sets["postcode_conflict"] = {"office_record": old.get("postcode"), "directory": row["postcode"]}
        changes = {f: [old.get(f), doc.get(f) if f != "postcode" else (row["postcode"] or None)]
                   for f in TRACKED if f in old and old.get(f) != (doc.get(f) if f != "postcode" else row["postcode"] or None)}
        if old.get("staffed"):
            changes.pop("postcode", None)
        update = {"$set": sets}
        if changes and any(old.get(f) is not None for f in changes):
            update["$push"] = {"history": {"at": now, "by": actor, "dataset_version": version, "changes": changes}}
            counts["history_entries"] += 1
        ops.append(UpdateOne({"_id": oid}, update))
        counts["updated"] += 1
    # offices that only exist as seed records (e.g. the Central Mail Exchange)
    for oid, reg in registry.items():
        if oid in existing and not any(r["office_id"] == oid for r in rows):
            ops.append(UpdateOne({"_id": oid}, {"$set": {
                "office_code": reg["office_code"], "office_class": existing[oid].get("type", "sorting_centre"),
                "delivery_capability": "unknown", "verification_status": "seed_reference",
                "code_notice": "PostAssist internal office code - not a Sri Lanka Post code",
                "directory_notes": reg["note"], "name_keys": [name_key(existing[oid].get("name", ""))]}}))
    for i in range(0, len(ops), 1000):
        db.offices.bulk_write(ops[i:i + 1000], ordered=False)

    mappings = load_mappings(db, data_dir)
    sources = json.loads((data_dir / "sources.json").read_text(encoding="utf-8"))
    for sid, src in sources.items():
        db.postal_sources.update_one({"_id": sid}, {"$set": {**src, "seen_in": version, "updated_at": now}}, upsert=True)
    db.postal_imports.update_one({"_id": version}, {"$set": {
        "dataset_version": version, "loaded_at": now, "loaded_by": actor, "counts": summary(data_dir).get("counts", {}),
        "result": {**counts, "mappings": mappings}}}, upsert=True)
    log.info("postal directory %s loaded: %s, mappings %s", version, counts, mappings)
    return {"dataset_version": version, "offices": counts, "mappings": mappings}


def load_mappings(db, data_dir: Path = DATA_DIR) -> dict:
    now = utcnow()
    edited = {m["_id"] for m in db.locality_mappings.find({"staff_edited": True}, {"_id": 1})}
    ops, counts = [], {"loaded": 0, "kept_staff_edits": 0}
    for row in _read_csv(data_dir / "locality_mappings.csv"):
        mid = row["mapping_id"]
        if mid in edited:
            counts["kept_staff_edits"] += 1
            continue
        names = [row["name_en"], row["name_si"], row["name_ta"]]
        doc = {"name_en": row["name_en"], "name_si": row["name_si"], "name_ta": row["name_ta"],
               "name_keys": sorted({name_key(n) for n in names if n}), "kind": row["kind"],
               "postcode": row["postcode"] or None, "district_code": row["district_code"],
               "named_office_id": row["named_office_id"] or None, "delivery_office_id": row["delivery_office_id"] or None,
               "status": row["status"], "basis": row["basis"], "source_id": row["source_id"], "active": True,
               "updated_at": now}
        ops.append(UpdateOne({"_id": mid}, {"$set": doc, "$setOnInsert": {"created_at": now, "history": []}}, upsert=True))
        counts["loaded"] += 1
    for i in range(0, len(ops), 1000):
        db.locality_mappings.bulk_write(ops[i:i + 1000], ordered=False)
    return counts


def ensure_directory(db) -> dict | None:
    """Load the directory when this dataset version has not been loaded into this database yet."""
    version = dataset_version()
    if version.endswith("@never"):
        log.warning("postal directory data files are missing; run tools/import_postal_directory.py")
        return None
    if db.postal_imports.find_one({"_id": version}, {"_id": 1}):
        return None
    return load_directory(db)


def office_brief(office: dict | None) -> dict | None:
    if not office:
        return None
    return {"office_id": office["_id"], "office_code": office.get("office_code"), "name": office.get("name"),
            "postcode": office.get("postcode"), "office_class": office.get("office_class") or office.get("type"),
            "delivery_capability": office.get("delivery_capability", "unknown"),
            "operational_status": office.get("operational_status", "open"),
            "controlling_office_id": office.get("controlling_office_id"),
            "verification_status": office.get("verification_status")}


BRIEF_PROJECTION = {"name": 1, "office_code": 1, "postcode": 1, "office_class": 1, "type": 1, "delivery_capability": 1,
                    "operational_status": 1, "controlling_office_id": 1, "verification_status": 1, "name_si": 1,
                    "name_ta": 1, "district": 1, "mail_closing_division": 1, "active": 1, "delivery_basis": 1}


def get_office(db, office_id: str | None) -> dict | None:
    if not office_id:
        return None
    return db.offices.find_one({"_id": office_id}, BRIEF_PROJECTION)


def mark_staffed_offices(db) -> int:
    """Offices with staff accounts keep their own name and zones on later directory imports."""
    ids = [i for i in db.users.distinct("office_id") if i]
    return db.offices.update_many({"_id": {"$in": ids}, "staffed": {"$ne": True}}, {"$set": {"staffed": True}}).modified_count
