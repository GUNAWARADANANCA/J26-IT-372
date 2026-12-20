"""Component boundary: the integration contract (v1) with components 2, 3 and 4.

The other components only talk to this one through /api/integration/v1, with their own key and scopes, and this
component's code never imports theirs (except app/main.py mounting the KPI desk router in the same process).
"""
from __future__ import annotations

import ast
from datetime import datetime
from pathlib import Path

import pytest

from conftest import requires_mongo
from test_postal_routing import CMX, HOK, HOKANDARA, KDW, dispatch, receive, register

APP = Path(__file__).resolve().parents[1]   # backend/regmail
TEAM_MODULES = {"routes", "db", "payroll", "attendance", "productivity", "excel_io", "main"}


def test_this_component_never_imports_other_components():
    offenders = []
    for path in APP.rglob("*.py"):
        if path.name == "main.py" and path.parent == APP:
            continue   # the only place the KPI desk router is mounted
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            names = []
            if isinstance(node, ast.Import):
                names = [a.name.split(".")[0] for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                names = [node.module.split(".")[0]]
            offenders += [f"{path.relative_to(APP)}: {n}" for n in names if n in TEAM_MODULES]
    assert offenders == []


@pytest.fixture
def db(client):
    from regmail.db import get_db
    return get_db()


@pytest.fixture
def keys(client, tokens):
    out = {}
    for cid in ("component2", "component3", "component4"):
        r = client.post(f"/api/integration/v1/clients/{cid}/rotate-key", headers=tokens["admin"])
        assert r.status_code == 200, r.text
        out[cid] = {"X-Integration-Client": cid, "X-Integration-Key": r.json()["key"]}
    return out


@requires_mongo
def test_contract_lists_the_boundary_and_clients(client, tokens):
    c = client.get("/api/integration/v1/contracts", headers=tokens["counter1"]).json()
    assert c["version"] == "1.0" and {x["_id"] for x in c["clients"]} == {"component2", "component3", "component4"}
    assert any("delivery area" in s for s in c["this_component"]["does_not_own"])
    assert len(c["contracts"]) == 5


@requires_mongo
def test_clients_need_a_key_and_the_right_scope(client, tokens, keys):
    r = client.get(f"/api/integration/v1/delivery-queue?office_id={HOK}",
                   headers={"X-Integration-Client": "component2", "X-Integration-Key": "wrong"})
    assert r.status_code == 401
    r = client.get(f"/api/integration/v1/delivery-queue?office_id={HOK}", headers=keys["component4"])
    assert r.status_code == 403                                    # component 4 may only send city hints
    assert client.get(f"/api/integration/v1/delivery-queue?office_id={HOK}", headers=tokens["counter1"]).status_code == 403
    assert client.post("/api/integration/v1/clients/component2/rotate-key", headers=tokens["pm2"]).status_code == 403
    r = client.get(f"/api/integration/v1/delivery-queue?office_id={KDW}", headers=tokens["pmhok"])
    assert r.status_code == 403                                    # a postmaster reads their own office only


@requires_mongo
def test_component2_reads_the_delivery_queue_and_assigns_postmen(client, tokens, keys, db):
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    assert dispatch(client, tokens["counter1"], tid, to=HOK).status_code == 200
    assert receive(client, tokens["hubhok"], tid).status_code == 200
    q = client.get(f"/api/integration/v1/delivery-queue?office_id={HOK}", headers=keys["component2"]).json()
    row = next(r for r in q["letters"] if r["tracking_id"] == tid)
    assert row["address"]["city"] == "Hokandara" and "name" not in row["address"]    # only what is needed
    body = {"office_id": HOK, "model_version": "area-model-test",
            "assignments": [{"tracking_id": tid, "postman_username": "postmanhok", "delivery_area": "HOKANDARA_NORTH"},
                            {"tracking_id": tid, "postman_username": "postman1"},
                            {"tracking_id": "PA-DEMO-NOTREAL1", "postman_username": "postmanhok"}]}
    res = client.post("/api/integration/v1/delivery-assignments", headers=keys["component2"], json=body).json()["results"]
    assert [r["result"] for r in res] == ["assigned", "postman_not_at_this_office", "unknown_item"]
    item = db.items.find_one({"_id": tid})
    assert item["assigned_postman"] == "postmanhok" and item["assignment"]["source"] == "component2"
    again = client.post("/api/integration/v1/delivery-assignments", headers=keys["component2"], json=body).json()
    assert again["results"][0]["result"] == "unchanged"


@requires_mongo
def test_component3_reads_counter_takings_and_staff_activity(client, tokens, keys):
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK, next_office=CMX)
    dispatch(client, tokens["counter1"], tid)
    from regmail.timeutil import SRI_LANKA
    today = datetime.now(SRI_LANKA).strftime("%Y-%m-%d")
    t = client.get(f"/api/integration/v1/counter-takings?office_id={KDW}&date={today}", headers=keys["component3"]).json()
    row = next(r for r in t["letters"] if r["tracking_id"] == tid)
    assert row["method"] == "cash" and row["charge_lkr"] > 0 and row["counter_officer"] == "counter1"
    assert t["totals_by_method_lkr"]["cash"] >= row["paid_lkr"]
    a = client.get(f"/api/integration/v1/staff-activity?date={today}&office_id={KDW}", headers=keys["component3"]).json()
    me = next(s for s in a["staff"] if s["username"] == "counter1")
    assert me["registered"] >= 1 and me["dispatched"] >= 1
    assert client.get(f"/api/integration/v1/counter-takings?office_id={KDW}&date=19-12-2026",
                      headers=keys["component3"]).status_code == 422


@requires_mongo
def test_component4_city_hint_is_only_a_suggestion(client, tokens, keys, db):
    h = tokens["counter1"]
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    client.patch(f"/api/intake/drafts/{d}", headers=h, json={"recipient": {"name": "W. A. Perera", "city": ""}})
    r = client.post(f"/api/integration/v1/drafts/{d}/city-hint", headers=keys["component4"],
                    json={"city": "Hokandara", "confidence": 0.82, "model_version": "city-notebook-1"})
    assert r.status_code == 200 and r.json()["stored_as"] == "suggestion"
    draft = db.drafts.find_one({"_id": d})
    assert draft["suggestions"]["external_city"]["city"] == "Hokandara"
    assert draft["recipient"].get("city", "") == ""                      # the officer still decides
    client.post(f"/api/intake/drafts/{d}/cancel", headers=h)
    assert client.post(f"/api/integration/v1/drafts/{d}/city-hint", headers=keys["component4"],
                       json={"city": "Hokandara", "confidence": 0.8}).status_code == 409
