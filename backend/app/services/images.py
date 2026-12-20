"""Storage of envelope images.

The photos are stored in the shared database (GridFS bucket ``envelope_images``), so every office and every API
server sees the same files and nothing is lost with one computer's disk. Images stored on disk by earlier versions
(``path`` in the ``images`` collection) can still be read.

Images may contain personal data: access is restricted to staff of the same office, old photos are removed by
``tools/purge_personal_data.py``, and real customer envelopes must not be photographed without the approvals
described in the proposal (3.2).
"""
from __future__ import annotations

import secrets
from pathlib import Path

from gridfs import GridFSBucket

from ..db import get_db

BUCKET = "envelope_images"


def _bucket(db=None) -> GridFSBucket:
    return GridFSBucket(db if db is not None else get_db(), bucket_name=BUCKET)


def load_image_bytes(doc: dict) -> bytes:
    """The stored photo, from the database or (older images) from disk."""
    if doc.get("gridfs_id") is not None:
        return _bucket().open_download_stream(doc["gridfs_id"]).read()
    return Path(doc["path"]).read_bytes()


def delete_image(doc: dict, db=None) -> None:
    db = db if db is not None else get_db()
    if doc.get("gridfs_id") is not None:
        try:
            _bucket(db).delete(doc["gridfs_id"])
        except Exception:  # noqa: BLE001 - already gone
            pass
    elif doc.get("path"):
        Path(doc["path"]).unlink(missing_ok=True)
    db.images.delete_one({"_id": doc["_id"]})
from ..timeutil import utcnow
from .ocr.pipeline import decode_image
from .ocr.quality import assess_quality


def store_image(data: bytes, *, office_id: str, draft_id: str | None, source: str, actor: str) -> dict:
    img = decode_image(data)  # raises ValueError for non-images
    image_id = "IMG-" + secrets.token_hex(6).upper()
    now = utcnow()
    db = get_db()
    gridfs_id = _bucket(db).upload_from_stream(f"{image_id}.jpg", data, metadata={
        "image_id": image_id, "office_id": office_id, "draft_id": draft_id, "created_at": now})
    doc = {"_id": image_id, "draft_id": draft_id, "office_id": office_id, "source": source, "storage": "database",
           "gridfs_id": gridfs_id, "bytes": len(data), "width": int(img.shape[1]), "height": int(img.shape[0]),
           "quality": assess_quality(img), "created_at": now, "created_by": actor}
    db.images.insert_one(doc)
    if draft_id:
        draft = db.drafts.find_one({"_id": draft_id}, {"timings": 1})
        sets = {"current_image_id": image_id, "updated_at": now}
        if not (draft or {}).get("timings", {}).get("first_image_at"):
            sets["timings.first_image_at"] = now
        db.drafts.update_one({"_id": draft_id}, {"$push": {"images": image_id}, "$set": sets})
    return doc
