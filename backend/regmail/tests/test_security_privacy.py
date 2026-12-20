"""Login lock, shared photo storage, data retention and the printed-OCR regression."""
from __future__ import annotations

import io
import sys
from datetime import timedelta
from pathlib import Path

import pytest

from conftest import PASSWORD, requires_mongo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))


@pytest.fixture
def db(client):
    from regmail.db import get_db
    return get_db()


def _png(lines=("S. Kumar", "12 Hospital Road", "Jaffna 40000")) -> bytes:
    import cv2
    import numpy as np
    img = np.full((420, 900, 3), 255, np.uint8)
    for i, line in enumerate(lines):
        cv2.putText(img, line, (40, 110 + i * 100), cv2.FONT_HERSHEY_SIMPLEX, 2.0, (20, 20, 20), 4, cv2.LINE_AA)
    return cv2.imencode(".png", img)[1].tobytes()


@requires_mongo
def test_account_is_locked_after_repeated_wrong_passwords(client, db):
    from regmail.config import get_settings
    n = get_settings().login_max_failures
    for _ in range(n):
        assert client.post("/api/auth/login", json={"username": "hubjaf", "password": "nope"}).status_code == 401
    r = client.post("/api/auth/login", json={"username": "hubjaf", "password": PASSWORD})
    assert r.status_code == 429 and "minute" in r.json()["detail"]          # even the right password waits
    db.login_failures.delete_many({"_id": "user:hubjaf"})
    assert client.post("/api/auth/login", json={"username": "hubjaf", "password": PASSWORD}).status_code == 200


@requires_mongo
def test_photos_live_in_the_shared_database_and_old_ones_are_purged(client, tokens, db):
    h = tokens["counter2"]
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    r = client.post(f"/api/intake/drafts/{d}/image", headers=h, files={"file": ("e.png", io.BytesIO(_png()), "image/png")})
    assert r.status_code in (200, 201), r.text
    img = db.images.find_one({"draft_id": d})
    assert img["storage"] == "database" and "path" not in img
    assert client.get(f"/api/intake/images/{img['_id']}", headers=h).content == _png()
    assert client.get(f"/api/intake/images/{img['_id']}", headers=tokens["counter1"]).status_code == 403
    client.post(f"/api/intake/drafts/{d}/cancel", headers=h)
    from purge_personal_data import purge
    from regmail.timeutil import utcnow
    later = utcnow() + timedelta(days=120)
    report = purge(db, apply=False, now=later)
    assert report["images"] >= 1 and db.images.find_one({"_id": img["_id"]})          # report only
    purge(db, apply=True, now=later)
    assert db.images.find_one({"_id": img["_id"]}) is None
    assert db["envelope_images.files"].count_documents({"metadata.image_id": img["_id"]}) == 0


@requires_mongo
def test_printed_envelope_ocr_runs_end_to_end(client, tokens):
    caps = client.get("/api/intake/capabilities", headers=tokens["counter2"]).json()
    if not caps["ocr"].get("available"):
        pytest.skip("Tesseract is not installed")
    h = tokens["counter2"]
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    client.post(f"/api/intake/drafts/{d}/image", headers=h, files={"file": ("e.png", io.BytesIO(_png()), "image/png")})
    r = client.post(f"/api/intake/drafts/{d}/ocr", headers=h, json={"mode": "P1", "target": "recipient", "writing": "printed"})
    assert r.status_code == 200, r.text                 # line boxes used to be numpy integers -> server error
    assert all(isinstance(v, int) for box in r.json().get("line_boxes", []) for v in box)
    client.post(f"/api/intake/drafts/{d}/cancel", headers=h)
