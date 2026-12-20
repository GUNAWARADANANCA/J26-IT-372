"""Postal directory, address resolution, routing and office handling (receive / dispatch / references).

The worked example is Kaduwela (10640) -> Hokandara (10118). No verified operational connection is known
for it, so operational routing must answer ROUTE_REVIEW_REQUIRED; the Kaduwela -> Central Mail Exchange ->
Hokandara path exists only as SIMULATION data and is used here only with the simulation network switched on.

Routing-rule tests build their own small network of test offices (T-*) in the throw-away test database.
"""
from __future__ import annotations

import threading
import uuid

import pytest

from conftest import requires_mongo
from test_workflow import SIGNED, confirm, reading, scan

KDW, CMX, HOK, MLB = "KDW-PO", "COL-CMX", "OF-00628", "MLB-PO"
HOKANDARA = {"name": "W. A. Perera", "house_number": "45", "street": "Temple Road", "locality": "",
             "city": "Hokandara", "postcode": "10118"}
_placement = iter(range(9100, 99999))
SCALE_COUNTER: dict = {"h": None}


# ------------------------------------------------------------------------------------- unit tests
def test_postcodes_stay_five_digit_strings():
    from regmail.services.postal.names import normalize_postcode
    assert normalize_postcode("00300") == ("00300", None)          # leading zeros kept
    assert normalize_postcode(" 10 118 ") == ("10118", None)
    assert normalize_postcode("300")[0] == "" and "5" in normalize_postcode("300")[1]
    assert normalize_postcode("") == ("", None)


def test_name_keys_fold_spelling_and_scripts():
    from regmail.services.postal.names import core_key, name_key
    assert name_key("HOKANDARA") == name_key("  Hokandara ")
    assert name_key("කඩුවෙල") and name_key("கடுவெல")               # Sinhala / Tamil names give keys
    assert core_key("Vidyala Junction") != name_key("Vidyala Junction")   # generic words only drop for candidates


def test_dijkstra_is_deterministic_on_ties():
    from regmail.services.postal.network import _dijkstra
    adj = {"A": [{"_id": "e2", "from_office_id": "A", "to_office_id": "C", "distance_km": 5},
                 {"_id": "e1", "from_office_id": "A", "to_office_id": "B", "distance_km": 5}],
           "B": [{"_id": "e3", "from_office_id": "B", "to_office_id": "D", "distance_km": 5}],
           "C": [{"_id": "e4", "from_office_id": "C", "to_office_id": "D", "distance_km": 5}]}
    runs = {tuple(o for o, _ in _dijkstra(adj, "A", "D", lambda e: e["distance_km"])[1]) for _ in range(20)}
    assert runs == {("A", "B", "D")}   # same cost and hops: lower office ID wins, every time


def test_directory_files_and_report_exist():
    from regmail.services.postal.directory import DATA_DIR, summary
    s = summary()
    assert s["counts"]["offices_total"] > 4000 and (DATA_DIR / "IMPORT_REPORT.md").exists()
    registry = (DATA_DIR / "office_registry.csv").read_text(encoding="utf-8")
    assert "OF-00628,PA-4RKP," in registry and "KDW-PO,PA-KC6A," in registry


# ------------------------------------------------------------------------------------- fixtures
@pytest.fixture(autouse=True)
def _scale_counter(request):
    if "tokens" in request.fixturenames:
        SCALE_COUNTER["h"] = request.getfixturevalue("tokens")["counter2"]


@pytest.fixture
def db(client):
    from regmail.db import get_db
    return get_db()


@pytest.fixture
def simulation_routing(client):
    """Switch registration/handling to the SIMULATION network with the fewest-transfers objective."""
    from regmail.config import get_settings
    s = get_settings()
    old = (s.routing_network, s.routing_objective)
    s.routing_network, s.routing_objective = "simulation", "fewest_transfers"
    yield
    s.routing_network, s.routing_objective = old


@pytest.fixture
def test_network(db):
    """A private network of test offices: A -> C direct (5 km), A -> HUB -> C (10 + 10 km), B isolated."""
    from regmail.timeutil import utcnow
    ids = ["T-A", "T-B", "T-C", "T-HUB", "T-X"]
    for oid in ids:
        db.offices.update_one({"_id": oid}, {"$set": {"name": f"Test {oid[2:]}", "office_code": f"PA-T{oid[2:]}",
                                                      "delivery_capability": "delivery", "active": True,
                                                      "operational_status": "open"}}, upsert=True)
    now = utcnow()

    def edge(cid, a, b, km, **extra):
        db.postal_connections.replace_one({"_id": cid}, {
            "_id": cid, "from_office_id": a, "to_office_id": b, "services": ["registered_letter"], "active": True,
            "effective_from": None, "effective_to": None, "distance_km": km, "distance_basis": "test fixture",
            "dataset": "operational", "verification_status": "verified", "revision": 1, "created_at": now,
            "evidence": {"text": "test fixture", "verified_by": "pytest"}, **extra}, upsert=True)
    edge("TC-A-C", "T-A", "T-C", 5)
    edge("TC-A-HUB", "T-A", "T-HUB", 10)
    edge("TC-HUB-C", "T-HUB", "T-C", 10)
    edge("TC-A-X", "T-A", "T-X", None)              # verified link, distance unknown
    edge("TC-X-B", "T-X", "T-B", None)
    edge("TC-C-B-UNVERIFIED", "T-C", "T-B", 1, verification_status="unverified")
    yield edge
    db.postal_connections.delete_many({"_id": {"$regex": "^TC-"}})
    db.routing_rules.delete_many({"_id": {"$regex": "^TR-"}})


def plan(db, a, b, **kw):
    from regmail.services.postal.network import plan_route
    return plan_route(db, a, b, **kw)


def path(route):
    return [s["office_id"] for s in route["stops"]]


def codes(route):
    return {m["code"] for m in route["missing"]}


# ------------------------------------------------------------------------------------- address resolution
@requires_mongo
def test_kaduwela_to_hokandara_address_resolves(db):
    from regmail.services.postal.resolver import resolve_address
    r = resolve_address(db, HOKANDARA)
    assert r["status"] == "RESOLVED" and not r["requires_staff_selection"]
    assert r["suggested"]["office_id"] == HOK and r["suggested"]["office_code"] == "PA-4RKP"
    assert r["postcode_normalized"] == "10118"
    k = resolve_address(db, {"city": "Kaduwela", "postcode": "10640"})
    assert k["status"] == "RESOLVED" and k["suggested"]["office_id"] == KDW


@requires_mongo
def test_conflicting_postcode_is_never_resolved(db):
    from regmail.services.postal.resolver import resolve_address
    r = resolve_address(db, {**HOKANDARA, "postcode": "10640"})       # Kaduwela's postcode, Hokandara's town
    assert r["status"] == "CONFLICT" and r["suggested"] is None and r["requires_staff_selection"]
    assert "POSTCODE_TOWN_CONFLICT" in {i["code"] for i in r["issues"]}
    assert {HOK, KDW} <= {c["office_id"] for c in r["candidates"]}


@requires_mongo
def test_vidyala_junction_stays_an_unresolved_locality(db):
    from regmail.services.postal.resolver import resolve_address
    alone = resolve_address(db, {"city": "Vidyala Junction"})
    assert alone["status"] != "RESOLVED" and alone["suggested"] is None
    assert "LOCALITY_UNRESOLVED" in {i["code"] for i in alone["issues"]}
    assert db.offices.count_documents({"name_keys": "vidyala junction"}) == 0      # not a post office
    # as the locality line of an address with a postal town, delivery follows the postal town
    with_town = resolve_address(db, {**HOKANDARA, "locality": "Vidyala Junction"})
    assert with_town["suggested"]["office_id"] == HOK
    assert any(i["code"] == "LOCALITY_UNRESOLVED" for i in with_town["issues"])


@requires_mongo
def test_fuzzy_spelling_gives_candidates_only(db):
    from regmail.services.postal.resolver import resolve_address
    r = resolve_address(db, {"city": "Hokandra"})
    assert r["status"] == "AMBIGUOUS" and r["suggested"] is None
    assert HOK in {c["office_id"] for c in r["candidates"]}
    assert "FUZZY_ONLY" in {i["code"] for i in r["issues"]}


@requires_mongo
def test_non_delivery_office_needs_confirmed_mapping(db):
    from regmail.services.postal.resolver import resolve_address
    checked = 0
    for m in db.locality_mappings.find({"status": "inferred", "kind": "non_delivery_office_area"}).limit(40):
        office = db.offices.find_one({"_id": m["named_office_id"]})
        if office.get("postcode") or db.offices.count_documents({"name_keys": office["name_keys"][0]}) != 1:
            continue
        r = resolve_address(db, {"city": office["name"]})
        assert r["status"] != "RESOLVED" and r["requires_staff_selection"], (office["name"], r["status"])
        assert "MAPPING_NOT_VERIFIED" in {i["code"] for i in r["issues"]}
        checked += 1
    assert checked >= 5


# ------------------------------------------------------------------------------------- routing
@requires_mongo
def test_required_hub_beats_a_shorter_direct_path(db, test_network):
    assert path(plan(db, "T-A", "T-C")) == ["T-A", "T-C"]                       # 5 km direct
    db.routing_rules.replace_one({"_id": "TR-HUB"}, {
        "_id": "TR-HUB", "type": "mandatory_hub", "hub_office_id": "T-HUB", "origin": {"office_ids": ["T-A"]},
        "destination": {}, "services": [], "sequence": 1, "active": True, "dataset": "operational",
        "verification_status": "verified", "revision": 1}, upsert=True)
    r = plan(db, "T-A", "T-C")
    assert r["status"] == "PLANNED" and path(r) == ["T-A", "T-HUB", "T-C"] and r["total_distance_km"] == 20.0
    assert r["stops"][1]["role"] == "hub" and "TR-HUB" in r["rules_applied"]
    db.routing_rules.update_one({"_id": "TR-HUB"}, {"$set": {"type": "office_closed", "office_id": "T-HUB"}})
    closed = plan(db, "T-A", "T-C")
    assert path(closed) == ["T-A", "T-C"]          # a closed office is avoided


@requires_mongo
def test_direction_restriction_and_inactive_connection(db, test_network):
    db.routing_rules.replace_one({"_id": "TR-DIR"}, {
        "_id": "TR-DIR", "type": "direction_restriction", "from_office_id": "T-A", "to_office_id": "T-C",
        "active": True, "dataset": "operational", "verification_status": "verified", "revision": 1}, upsert=True)
    assert path(plan(db, "T-A", "T-C")) == ["T-A", "T-HUB", "T-C"]
    db.postal_connections.update_one({"_id": "TC-A-HUB"}, {"$set": {"active": False}})
    r = plan(db, "T-A", "T-C")
    assert r["status"] == "ROUTE_REVIEW_REQUIRED" and "NO_VERIFIED_CONNECTION" in codes(r)


@requires_mongo
def test_unknown_distances_are_never_zero(db, test_network):
    r = plan(db, "T-A", "T-B")                       # only via T-X, whose links have no verified distance
    assert r["status"] == "ROUTE_REVIEW_REQUIRED" and "DISTANCE_UNKNOWN" in codes(r)
    f = plan(db, "T-A", "T-B", objective="fewest_transfers")
    assert f["status"] == "PLANNED" and path(f) == ["T-A", "T-X", "T-B"]
    assert f["objective_label"].startswith("Fewest verified transfers") and f["total_distance_km"] is None
    assert any("not claimed" in line for line in f["explanation"])


@requires_mongo
def test_unverified_and_missing_connections(db, test_network):
    r = plan(db, "T-C", "T-B")                       # only an unverified C -> B link exists
    assert r["status"] == "ROUTE_REVIEW_REQUIRED" and "NO_OUTGOING_CONNECTION" in codes(r)
    assert r["stops"] == []


@requires_mongo
def test_kaduwela_hokandara_route_is_simulation_only(db):
    op = plan(db, KDW, HOK)
    assert op["status"] == "ROUTE_REVIEW_REQUIRED" and op["network"] == "operational"
    assert {"NO_VERIFIED_CONNECTION", "NO_OUTGOING_CONNECTION", "NO_INCOMING_CONNECTION"} <= codes(op)
    sim = plan(db, KDW, HOK, network="simulation", objective="fewest_transfers")
    assert sim["status"] == "PLANNED" and path(sim) == [KDW, CMX, HOK]
    assert sim["network"] == "simulation" and sim["explanation"][0].startswith("SIMULATION")
    assert plan(db, KDW, HOK, network="simulation")["status"] == "ROUTE_REVIEW_REQUIRED"   # no distances known
    assert db.postal_connections.count_documents({"dataset": "simulation", "verification_status": "verified"}) == 0


# ------------------------------------------------------------------------------------- workflow helpers
def register(client, h, *, recipient, office_id, reason="", notify=False, next_office=None):
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    body = {"sender": {"name": "S. Fernando", "house_number": "3", "street": "Main Street", "city": "Kaduwela",
                       "postcode": "10640"},
            "recipient": recipient,
            "notification": {"channel": "email" if notify else "none", "contact": "s@example.test" if notify else "",
                             "language": "en", "updates": "all"}}
    assert client.patch(f"/api/intake/drafts/{d}", headers=h, json=body).status_code == 200
    resolution = client.post(f"/api/intake/drafts/{d}/resolve-destination", headers=h).json()
    r = client.post(f"/api/intake/drafts/{d}/destination", headers=h, json={"office_id": office_id, "reason": reason})
    assert r.status_code == 200, r.text
    if next_office:
        r = client.post(f"/api/intake/drafts/{d}/next-office", headers=h, json={"office_id": next_office})
        assert r.status_code == 200, r.text
    confirm(client, h, d)
    if h is SCALE_COUNTER["h"]:    # the test scale belongs to Malabe; other counters key in a weight
        reading(client, net=20.0, placement=next(_placement))
        r = client.post(f"/api/intake/drafts/{d}/weight/pair", headers=h, json={"device_id": "SCALECAM-T1"})
    else:
        r = client.post(f"/api/intake/drafts/{d}/weight/manual", headers=h,
                        json={"grams": 20.0, "reason": "test: no scale at this counter", "instrument": "test balance"})
    assert r.status_code == 200, r.text
    q = client.post(f"/api/intake/drafts/{d}/quote", headers=h, json={}).json()
    r = client.post(f"/api/intake/drafts/{d}/accept", headers=h,
                    json={"quote_id": q["quote_id"], "payment": {"method": "cash", "amount_lkr": q["total_lkr"]}})
    assert r.status_code == 201, r.text
    return resolution, r.json()["item"]["tracking_id"]


def receive(client, h, tid, event_id=None):
    return client.post("/api/handling/receive", headers=h,
                       json={"event_id": event_id or uuid.uuid4().hex, "tracking_id": tid})


def dispatch(client, h, tid, event_id=None, to=None):
    body = {"event_id": event_id or uuid.uuid4().hex, "tracking_id": tid}
    if to:
        body["to_office_id"] = to
    return client.post("/api/handling/dispatch", headers=h, json=body)


def lookup(client, h, tid):
    r = client.get(f"/api/handling/lookup/{tid}", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------------------------- workflow tests
@requires_mongo
def test_destination_selection_needs_a_reason_unless_resolved(client, tokens):
    h = tokens["counter1"]
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    client.patch(f"/api/intake/drafts/{d}", headers=h, json={"recipient": {**HOKANDARA, "postcode": "10640"}})
    res = client.post(f"/api/intake/drafts/{d}/resolve-destination", headers=h).json()
    assert res["status"] == "CONFLICT"
    r = client.post(f"/api/intake/drafts/{d}/destination", headers=h, json={"office_id": HOK})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "REASON_REQUIRED"
    r = client.post(f"/api/intake/drafts/{d}/destination", headers=h,
                    json={"office_id": HOK, "reason": "recipient confirmed Hokandara by phone"})
    assert r.status_code == 200 and r.json()["destination_confirmation"]["method"] == "staff_selected"


@requires_mongo
def test_dispatch_without_a_route_asks_for_the_next_office(client, tokens, db, clean_learning):
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    item = db.items.find_one({"_id": tid})
    assert item["route"]["status"] == "ROUTE_REVIEW_REQUIRED" and item["destination_office_code"] == "PA-4RKP"
    assert any(e["code"] == "ROUTE_REVIEW_REQUIRED" and e["status"] == "open" for e in item["exceptions"])
    r = dispatch(client, tokens["counter1"], tid)                    # nothing chosen: never guessed
    assert r.status_code == 409 and r.json()["detail"]["code"] == "NEXT_OFFICE_REQUIRED"
    first = r.json()["detail"]["suggestions"][0]
    assert first["office_id"] == HOK and first["source"] == "direct" and first["is_final_office"]
    r = dispatch(client, tokens["counter1"], tid, to=HOK)            # staff choose: straight to Hokandara
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["decision"] == "dispatched" and body["to_office"]["office_id"] == HOK
    assert body["next_office_source"] == "suggested"
    view = body["item"]
    assert view["route"]["network"] == "staff" and [s["office_id"] for s in view["route"]["stops"]] == [KDW, HOK]
    assert not any(e["code"] == "ROUTE_REVIEW_REQUIRED" for e in view["exceptions_open"])
    ev = next(e for e in db.items.find_one({"_id": tid})["events"] if e.get("action") == "dispatch")
    assert ev["final_office_id"] == HOK and ev["suggested_next_office_id"] == HOK
    assert db.next_office_stats.find_one({"_id": f"{KDW}|office|{HOK}|DIRECT"})["count"] == 1   # learned
    got = receive(client, tokens["hubhok"], tid).json()
    assert got["decision"] == "received" and got["item"]["no_transfer_required"] is True


@requires_mongo
def test_kaduwela_to_hokandara_full_journey(client, tokens, db, simulation_routing):
    resolution, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    assert resolution["status"] == "RESOLVED"
    item = db.items.find_one({"_id": tid})
    assert [s["office_id"] for s in item["route"]["stops"]] == [KDW, CMX, HOK] and item["route"]["network"] == "simulation"
    assert item["origin_office_code"] == "PA-KC6A" and item["destination_office_code"] == "PA-4RKP"
    origin_ref, reserved = item["handling"]["origin_ref"], item["handling"]["reserved_destination_ref"]
    assert origin_ref.startswith("HR-KC6A-") and reserved.startswith("HR-4RKP-")

    # reservation is not an arrival
    res_visit = db.office_visits.find_one({"_id": reserved})
    assert res_visit["status"] == "EXPECTED" and res_visit["received_at"] is None
    assert not any(e.get("office_id") == HOK for e in item["events"])
    view = lookup(client, tokens["hubhok"], tid)
    assert view["for_your_office"]["holds_letter"] is False and view["status"] == "accepted"
    assert view["current_handling_ref"] == origin_ref and view["next_office"]["office_id"] == CMX

    # one label: permanent ID in the codes, office snapshot beside it
    label = client.get(f"/api/items/{tid}/label", headers=tokens["counter1"]).json()
    offices = label["offices"]
    assert offices["final_delivery_office"]["office_code"] == "PA-4RKP" and offices["initial_next_office"]["office_id"] == CMX
    assert offices["reserved_destination_ref"] == reserved and "not Sri Lanka Post" in offices["notice"]
    assert CMX not in label["qr_svg"] and HOK not in label["qr_svg"]
    assert client.post(f"/api/items/{tid}/label/printed", headers=tokens["counter1"]).status_code == 200

    # a lookup scan changes nothing
    rev = db.items.find_one({"_id": tid})["revision"]
    lookup(client, tokens["hub1"], tid)
    assert db.items.find_one({"_id": tid})["revision"] == rev

    # never to a closed office or to itself; retries are idempotent
    db.offices.update_one({"_id": "OF-00575"}, {"$set": {"operational_status": "temporarily_closed"}})
    bad = dispatch(client, tokens["counter1"], tid, to="OF-00575")
    db.offices.update_one({"_id": "OF-00575"}, {"$set": {"operational_status": "open"}})
    assert bad.status_code == 409 and bad.json()["detail"]["code"] == "NEXT_OFFICE_UNAVAILABLE"
    assert dispatch(client, tokens["counter1"], tid, to=KDW).json()["detail"]["code"] == "SAME_OFFICE"
    ev = uuid.uuid4().hex
    first = dispatch(client, tokens["counter1"], tid, event_id=ev)
    assert first.json()["decision"] == "dispatched" and first.json()["to_office"]["office_id"] == CMX
    assert dispatch(client, tokens["counter1"], tid, event_id=ev).json()["decision"] == "duplicate"
    assert dispatch(client, tokens["counter1"], tid).json()["decision"] == "already_dispatched"
    early = dispatch(client, tokens["hubhok"], tid)
    assert early.status_code == 409 and early.json()["detail"]["code"] == "NOT_IN_CUSTODY_HERE"

    # intermediate office
    ev = uuid.uuid4().hex
    got = receive(client, tokens["hub1"], tid, ev).json()
    assert got["decision"] == "received" and got["exceptions"] == []
    cmx_ref = got["handling_ref"]
    assert receive(client, tokens["hub1"], tid, ev).json()["handling_ref"] == cmx_ref          # same event: duplicate
    again = receive(client, tokens["hub1"], tid).json()
    assert again["decision"] == "already_received" and again["handling_ref"] == cmx_ref
    v = got["item"]
    assert v["status"] == "in_transit" and v["custody"]["office_id"] == CMX and v["next_office"]["office_id"] == HOK
    assert [s["state"] for s in v["route"]["stops"]] == ["completed", "current", "remaining"]
    assert dispatch(client, tokens["hub1"], tid).json()["to_office"]["office_id"] == HOK

    # final delivery office: the reservation is activated, arrival is not delivery
    arrived = receive(client, tokens["hubhok"], tid).json()
    assert arrived["handling_ref"] == reserved and arrived["item"]["status"] == "at_destination_office"
    assert arrived["item"]["no_transfer_required"] and arrived["item"]["next_office"] is None
    assert db.office_visits.find_one({"_id": reserved})["status"] == "ACTIVE"
    nt = dispatch(client, tokens["hubhok"], tid)
    assert nt.status_code == 409 and nt.json()["detail"]["code"] == "NO_TRANSFER_REQUIRED"
    assert db.items.find_one({"_id": tid})["status"] != "delivered"

    # delivery workflow with the recipient's acknowledgement
    assert scan(client, tokens["postmanhok"], tid, "out_for_delivery").json()["decision"] == "accepted"
    no_ack = scan(client, tokens["postmanhok"], tid, "delivered")
    assert no_ack.status_code == 422
    done = scan(client, tokens["postmanhok"], tid, "delivered", ack={**SIGNED, "recipient_name": "W. A. Perera"})
    assert done.json()["decision"] == "accepted"
    final = db.items.find_one({"_id": tid})
    assert final["status"] == "delivered" and final["_id"] == tid and final["label"]["prints"] == 1
    visits = {v["_id"]: v["status"] for v in db.office_visits.find({"item_id": tid})}
    assert visits[origin_ref] == "DISPATCHED" and visits[cmx_ref] == "DISPATCHED" and len(visits) == 3


@requires_mongo
def test_any_postman_of_the_office_delivers_without_assignment(client, tokens, db):
    from conftest import PASSWORD
    # a second postman at Malabe, same password as the demo accounts
    other = {**db.users.find_one({"username": "postman2"}), "_id": "postman2b", "username": "postman2b", "beat_postcodes": []}
    db.users.replace_one({"_id": "postman2b"}, other, upsert=True)
    h2b = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"username": "postman2b", "password": PASSWORD}).json()["token"]}
    _, tid = register(client, tokens["counter2"], office_id=MLB, recipient={
        "name": "K. Sivarajah", "house_number": "9", "street": "Kasthuriyar Road", "city": "Malabe", "postcode": "10115"})
    receive(client, tokens["hub2"], tid)
    assert db.items.find_one({"_id": tid}).get("assigned_postman") is None          # nobody assigns it
    assert scan(client, h2b, tid, "out_for_delivery").json()["decision"] == "accepted"
    assert db.items.find_one({"_id": tid})["assigned_postman"] == "postman2b"       # the postman who took it out
    other_try = scan(client, tokens["postman2"], tid, "delivered", ack=SIGNED)       # it is in postman2b's bag
    assert other_try.status_code == 403 and "postman2b" in other_try.json()["reasons"][0]["message"]
    assert scan(client, tokens["postmanhok"], tid, "out_for_delivery").status_code == 403   # another office
    assert scan(client, h2b, tid, "delivered", ack=SIGNED).json()["decision"] == "accepted"
    ev = db.items.find_one({"_id": tid})["events"][-1]
    assert ev["acknowledgement"]["type"] == "signature" and ev["acknowledgement"]["signature_svg"].startswith("<svg")


@requires_mongo
def test_same_office_registration_and_delivery(client, tokens, db):
    resolution, tid = register(client, tokens["counter2"], office_id=MLB, recipient={
        "name": "K. Sivarajah", "house_number": "7", "street": "Kasthuriyar Road", "city": "Malabe", "postcode": "10115"})
    assert resolution["status"] == "RESOLVED" and resolution["suggested"]["office_id"] == MLB
    item = db.items.find_one({"_id": tid})
    assert item["route"]["status"] == "PLANNED" and item["route"]["stops"][0]["role"] == "origin_and_destination"
    assert item["handling"]["reserved_destination_ref"] is None
    label = client.get(f"/api/items/{tid}/label", headers=tokens["counter2"]).json()
    assert label["offices"]["initial_next_office"] is None and label["offices"]["no_transfer_required"]
    got = receive(client, tokens["hub2"], tid).json()
    assert got["decision"] == "received" and got["handling_ref"] == item["handling"]["origin_ref"]
    assert got["item"]["status"] == "at_destination_office" and got["exceptions"] == []
    assert dispatch(client, tokens["hub2"], tid).json()["detail"]["code"] == "NO_TRANSFER_REQUIRED"
    assert scan(client, tokens["postman2"], tid, "out_for_delivery").json()["decision"] == "accepted"
    r = scan(client, tokens["postman2"], tid, "delivered", ack=SIGNED)
    assert r.json()["decision"] == "accepted" and db.items.find_one({"_id": tid})["status"] == "delivered"


@requires_mongo
def test_concurrent_receives_make_one_reference(client, tokens, db, simulation_routing):
    from regmail.services.postal import handling
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    dispatch(client, tokens["counter1"], tid)
    user = db.users.find_one({"username": "hub1"})
    shared = uuid.uuid4().hex
    results, errors = [], []

    def worker(i):
        try:
            results.append(handling.receive(db, user, tracking_id=tid, event_id=shared if i % 2 else uuid.uuid4().hex))
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)
    threads = [threading.Thread(target=worker, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not errors, errors
    assert sum(r["decision"] == "received" for r in results) == 1
    assert len({r["handling_ref"] for r in results}) == 1
    item = db.items.find_one({"_id": tid})
    assert sum(e.get("action") == "receive" for e in item["events"]) == 1
    assert db.office_visits.count_documents({"item_id": tid, "office_id": CMX}) == 1
    assert item["route"]["position"] == 1


@requires_mongo
def test_unexpected_office_receipt_reroutes_without_new_label(client, tokens, db, simulation_routing):
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    assert client.post(f"/api/items/{tid}/label/printed", headers=tokens["counter1"]).status_code == 200
    dispatch(client, tokens["counter1"], tid)                                   # sent to the exchange ...
    got = receive(client, tokens["hub2"], tid).json()                            # ... but turns up at Malabe
    assert got["decision"] == "received" and "UNEXPECTED_OFFICE" in got["exceptions"]
    v = got["item"]
    assert v["custody"]["office_id"] == MLB and v["route"]["version"] == 2
    assert [s["office_id"] for s in v["route"]["stops"]] == [MLB, CMX, HOK] and v["next_office"]["office_id"] == CMX
    assert v["label_snapshot"]["route_changed_since_print"] is True
    item = db.items.find_one({"_id": tid})
    assert item["label"]["prints"] == 1 and item["_id"] == tid
    assert [r["version"] for r in db.item_routes.find({"item_id": tid}).sort("version", 1)] == [1, 2]
    assert db.item_routes.find_one({"item_id": tid, "version": 1})["stops"][0]["office_id"] == KDW   # history kept
    assert any(e["code"] == "UNEXPECTED_OFFICE" for e in v["exceptions_open"])


@requires_mongo
def test_skipped_stop_and_reroute_and_address_correction(client, tokens, db, simulation_routing):
    _, tid = register(client, tokens["counter1"], recipient=HOKANDARA, office_id=HOK)
    reserved = db.items.find_one({"_id": tid})["handling"]["reserved_destination_ref"]
    dispatch(client, tokens["counter1"], tid)
    direct = receive(client, tokens["hubhok"], tid).json()                      # exchange never scanned it
    assert {"UNEXPECTED_OFFICE", "ROUTE_STOP_SKIPPED"} <= set(direct["exceptions"])
    assert direct["handling_ref"] == reserved and direct["item"]["status"] == "at_destination_office"

    # supervisor reroute keeps the tracking ID; a new version is appended
    rr = client.post(f"/api/handling/{tid}/reroute", headers=tokens["pmhok"], json={"reason": "recalculate after skip"})
    assert rr.status_code == 200 and rr.json()["route"]["version"] == 2
    # address correction to an office with no simulated link: the next office is chosen at dispatch
    corr = client.post(f"/api/handling/{tid}/address-correction", headers=tokens["pmhok"], json={
        "recipient": {"name": "W. A. Perera", "city": "Athurugiriya", "postcode": "10150"},
        "destination_office_id": "OF-00575", "reason": "sender gave the wrong town"})
    assert corr.status_code == 200, corr.text
    item = db.items.find_one({"_id": tid})
    assert item["_id"] == tid and item["route"]["version"] == 3 and item["route"]["status"] == "ROUTE_REVIEW_REQUIRED"
    assert item["recipient_history"][0]["previous"]["city"] == "Hokandara"
    assert item["handling"]["reserved_destination_ref"].startswith("HR-A3TJ-")
    assert db.office_visits.count_documents({"item_id": tid, "office_id": "OF-00575", "status": "EXPECTED"}) == 1
    blocked = dispatch(client, tokens["hubhok"], tid)
    assert blocked.status_code == 409 and blocked.json()["detail"]["code"] == "NEXT_OFFICE_REQUIRED"
    sent = dispatch(client, tokens["hubhok"], tid, to="OF-00575")
    assert sent.status_code == 200 and sent.json()["item"]["tracking_id"] == tid      # same ID, same label


@requires_mongo
def test_return_needs_a_validated_return_office(client, tokens, db):
    _, tid = register(client, tokens["counter2"], office_id=MLB, recipient={
        "name": "K. Sivarajah", "house_number": "7", "street": "Kasthuriyar Road", "city": "Malabe", "postcode": "10115"})
    receive(client, tokens["hub2"], tid)
    scan(client, tokens["postman2"], tid, "out_for_delivery")
    r = scan(client, tokens["postman2"], tid, "delivery_attempted", reason="addressee absent")
    assert r.json()["decision"] == "accepted", r.text
    # the sender's address (Kaduwela 10640) resolves to Kaduwela, not to the accepting office
    ret = client.post(f"/api/handling/{tid}/return", headers=tokens["pm2"],
                      json={"event_id": uuid.uuid4().hex, "reason": "addressee absent twice", "early_return": True})
    assert ret.status_code == 200, ret.text
    item = db.items.find_one({"_id": tid})
    assert item["direction"] == "return" and item["return_office_id"] == KDW and item["status"] == "return_started"
    assert item["return_resolution"]["status"] == "RESOLVED"


# ------------------------------------------------------------------------------------- staff-confirmed routes
HOMAGAMA = "OF-00629"     # Homagama, Colombo South division; Kaduwela is in Colombo North


@pytest.fixture
def clean_confirmed(db):
    yield
    db.postal_connections.delete_many({"verification_method": "staff_confirmed"})


@requires_mongo
def test_distance_fallback_is_labelled_fewest_transfers(db, test_network):
    r = plan(db, "T-A", "T-B", distance_fallback=True)       # only links without distances reach T-B
    assert r["status"] == "PLANNED" and path(r) == ["T-A", "T-X", "T-B"]
    assert r["objective"] == "fewest_transfers" and r["objective_fallback"] is True
    assert r["requested_objective"] == "shortest_distance" and r["total_distance_km"] is None
    assert "not claimed to be the shortest distance" in r["explanation"][0]
    k = plan(db, "T-A", "T-C", distance_fallback=True)       # distances known: still the shortest distance
    assert k["objective"] == "shortest_distance" and not k.get("objective_fallback") and path(k) == ["T-A", "T-C"]


@requires_mongo
def test_route_suggestion_comes_from_the_directory_and_saves_nothing(client, tokens, db):
    h = tokens["counter1"]
    s = client.get(f"/api/postal/route-suggestion?origin_office_id={KDW}&destination_office_id={HOMAGAMA}", headers=h)
    assert s.status_code == 200, s.text
    assert [x["office_id"] for x in s.json()["stops"]] == [KDW, CMX, HOMAGAMA]   # between divisions: via the exchange
    assert not any(leg["confirmed"] for leg in s.json()["legs"])
    same = client.get(f"/api/postal/route-suggestion?origin_office_id={KDW}&destination_office_id={HOK}", headers=h).json()
    assert [x["office_id"] for x in same["stops"]] == [KDW, HOK]                  # same division: no forced hub
    assert db.postal_connections.count_documents({"verification_method": "staff_confirmed"}) == 0
    assert plan(db, KDW, HOMAGAMA)["status"] == "ROUTE_REVIEW_REQUIRED"


@requires_mongo
def test_staff_confirmed_route_is_saved_reused_and_respects_admin(client, tokens, db, clean_confirmed):
    h = tokens["counter1"]
    body = {"stop_office_ids": [KDW, CMX, HOMAGAMA], "reason": "This is how our office sends mail to this area"}
    r = client.post("/api/postal/route-confirmations", headers=h, json={**body, "stop_office_ids": [MLB, CMX, HOMAGAMA]})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "NOT_YOUR_OFFICE"
    r = client.post("/api/postal/route-confirmations", headers=h, json={**body, "stop_office_ids": [KDW, CMX, KDW]})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "ROUTE_LOOP"
    assert client.post("/api/postal/route-confirmations", headers=tokens["postman1"], json=body).status_code == 403
    r = client.post("/api/postal/route-confirmations", headers=h, json=body)
    assert r.status_code == 201, r.text
    out = r.json()
    assert len(out["created"]) == 2 and out["reused"] == []
    route = out["route"]
    assert route["status"] == "PLANNED" and path(route) == [KDW, CMX, HOMAGAMA] and route["network"] == "operational"
    assert route["objective_fallback"] is True and route["objective"] == "fewest_transfers"
    leg = db.postal_connections.find_one({"_id": out["created"][0]})
    assert leg["verification_method"] == "staff_confirmed" and leg["verified_by"] == "counter1"
    assert leg["distance_km"] is None and leg["evidence"]["office_id"] == KDW and leg["dataset"] == "operational"
    again = client.post("/api/postal/route-confirmations", headers=h, json=body).json()
    assert again["created"] == [] and sorted(again["reused"]) == sorted(out["created"])
    # an administrator switches the exchange -> Homagama link off: staff cannot re-create it
    r = client.patch(f"/api/postal/connections/{out['created'][1]}", headers=tokens["admin"],
                     json={"active": False, "evidence": "link closed by the postmaster"})
    assert r.status_code == 200, r.text
    r = client.post("/api/postal/route-confirmations", headers=h, json=body)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "CONNECTION_SWITCHED_OFF"
    assert plan(db, KDW, HOMAGAMA)["status"] == "ROUTE_REVIEW_REQUIRED"


@requires_mongo
def test_office_holding_a_letter_confirms_its_route(client, tokens, db, clean_confirmed):
    h = tokens["counter1"]
    _, tid = register(client, h, recipient=HOKANDARA, office_id=HOK)
    v = lookup(client, h, tid)
    assert v["route"]["status"] == "ROUTE_REVIEW_REQUIRED" and v["for_your_office"]["can_confirm_route"] is True
    assert lookup(client, tokens["hub1"], tid)["for_your_office"]["can_confirm_route"] is False
    body = {"stop_office_ids": [KDW, CMX, HOK], "reason": "Checked with the postmaster"}
    r = client.post(f"/api/handling/{tid}/route-confirmation", headers=tokens["hub1"], json=body)
    assert r.status_code == 403                                   # not the office that holds the letter
    r = client.post(f"/api/handling/{tid}/route-confirmation", headers=h, json={**body, "stop_office_ids": [KDW, CMX]})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "ROUTE_END_MISMATCH"
    r = client.post(f"/api/handling/{tid}/route-confirmation", headers=h, json=body)
    assert r.status_code == 200, r.text
    view = r.json()["item"]
    assert view["tracking_id"] == tid and view["route"]["status"] == "PLANNED" and view["route"]["version"] == 2
    assert view["next_office"]["office_id"] == CMX
    assert not any(e["code"] == "ROUTE_REVIEW_REQUIRED" for e in view["exceptions_open"])
    item = db.items.find_one({"_id": tid})
    assert any(j["type"] == "route_confirmed" for j in item["journal"])
    assert db.item_routes.count_documents({"item_id": tid}) == 2           # version 1 is kept
    r = dispatch(client, h, tid)
    assert r.status_code == 200, r.text
    assert r.json()["to_office"]["office_id"] == CMX
    # the next letter on the same path is planned at registration without asking again
    _, tid2 = register(client, h, recipient=HOKANDARA, office_id=HOK)
    assert db.items.find_one({"_id": tid2})["route"]["status"] == "PLANNED"


# ------------------------------------------------------------------------------------- next-office suggestion
MAHARAGAMA_DIVISION = "Colombo South"


@pytest.fixture
def clean_learning(db):
    db.next_office_stats.delete_many({})
    yield
    db.next_office_stats.delete_many({})


def test_next_office_model_learns_and_backs_off():
    from regmail.services.postal.next_office import NextOfficeModel
    hom = {"_id": "OF-HOM", "mail_closing_division": "Colombo South", "district": "Colombo"}
    mah = {"_id": "OF-MAH", "mail_closing_division": "Colombo South", "district": "Colombo"}
    kdy = {"_id": "OF-KDY", "mail_closing_division": "Kandy North", "district": "Kandy"}
    m = NextOfficeModel()
    assert m.rank("A", hom) == (["OF-HOM"], None)                        # nothing learned: direct
    m.fit([{"from_office_id": "A", "final_office": hom, "next_office_id": "CMX"}] * 3
          + [{"from_office_id": "A", "final_office": hom, "next_office_id": "OF-HOM"}])
    assert m.rank("A", hom) == (["CMX", "OF-HOM"], "office")              # most frequent first
    assert m.rank("A", mah) == (["CMX", "OF-MAH"], "division")            # same division: DIRECT means Maharagama
    assert m.rank("A", kdy) == (["OF-KDY"], None)                         # other division, nothing learned
    assert m.rank("B", hom) == (["OF-HOM"], None)                         # learned per office


@requires_mongo
def test_next_office_suggestions_learn_from_dispatches(client, tokens, db, clean_learning):
    h = tokens["counter1"]
    url = f"/api/postal/next-office?from_office_id={KDW}&final_office_id={HOMAGAMA}"
    s = client.get(url, headers=h).json()
    assert [x["office_id"] for x in s["suggestions"]] == [HOMAGAMA] and s["suggestions"][0]["source"] == "direct"
    assert client.get(f"/api/postal/next-office?from_office_id={HOK}&final_office_id={HOK}", headers=h).json()["deliver_here"]
    from regmail.services.postal.next_office import record_decision
    for _ in range(3):
        record_decision(db, KDW, HOMAGAMA, CMX)              # Kaduwela sends Homagama letters via the exchange
    s = client.get(url, headers=h).json()["suggestions"]
    assert s[0]["office_id"] == CMX and s[0]["source"] == "learned" and s[0]["score"] == 1.0
    assert "3 of 3" in s[0]["reason"] and s[1]["office_id"] == HOMAGAMA     # direct is always offered too
    other = db.offices.find_one({"mail_closing_division": MAHARAGAMA_DIVISION, "_id": {"$nin": [HOMAGAMA]},
                                 "delivery_capability": "delivery"}, {"_id": 1})
    s2 = client.get(f"/api/postal/next-office?from_office_id={KDW}&final_office_id={other['_id']}", headers=h).json()
    assert s2["suggestions"][0]["office_id"] == CMX and "Colombo South division" in s2["suggestions"][0]["reason"]
    db.offices.update_one({"_id": CMX}, {"$set": {"operational_status": "temporarily_closed"}})
    try:
        s3 = client.get(url, headers=h).json()["suggestions"]
        assert all(x["office_id"] != CMX for x in s3)                       # a closed office is never suggested
    finally:
        db.offices.update_one({"_id": CMX}, {"$set": {"operational_status": "open"}})


@requires_mongo
def test_counter_chooses_the_first_next_office(client, tokens, db, clean_learning):
    h = tokens["counter1"]
    d = client.post("/api/intake/drafts", headers=h).json()["_id"]
    assert client.post(f"/api/intake/drafts/{d}/next-office", headers=h, json={"office_id": HOK}).status_code == 422
    client.patch(f"/api/intake/drafts/{d}", headers=h, json={"recipient": HOKANDARA})
    client.post(f"/api/intake/drafts/{d}/destination", headers=h, json={"office_id": HOK})
    r = client.post(f"/api/intake/drafts/{d}/next-office", headers=h, json={"office_id": KDW})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "SAME_OFFICE"
    r = client.post(f"/api/intake/drafts/{d}/next-office", headers=h, json={"office_id": CMX, "source": "manual"})
    assert r.status_code == 200 and r.json()["next_office_choice"]["direct"] is False
    # registering with that choice prints the exchange as the initial next office and dispatches there by default
    _, tid = register(client, h, recipient=HOKANDARA, office_id=HOK, next_office=CMX)
    item = db.items.find_one({"_id": tid})
    assert item["route"]["status"] == "PLANNED" and item["route"]["network"] == "staff"
    assert [s["office_id"] for s in item["route"]["stops"]] == [KDW, CMX, HOK] and item["route"]["stops"][2]["decided_later"]
    assert item["next_office_choice"]["office_id"] == CMX
    label = client.get(f"/api/items/{tid}/label", headers=h).json()
    assert label["offices"]["initial_next_office"]["office_id"] == CMX
    out = dispatch(client, h, tid).json()
    assert out["to_office"]["office_id"] == CMX and out["next_office_source"] == "route"
    assert receive(client, tokens["hub1"], tid).json()["decision"] == "received"
    v = lookup(client, tokens["hub1"], tid)                  # at the exchange: Hokandara is only provisional
    assert v["next_office"]["office_id"] == HOK and v["next_office_provisional"] is True
    assert dispatch(client, tokens["hub1"], tid, to=HOK).json()["to_office"]["office_id"] == HOK


def test_training_script_evaluates_a_csv(tmp_path):
    import subprocess
    import sys
    from pathlib import Path
    root = Path(__file__).resolve().parents[3]
    rows = ["at,from_office_id,final_office_id,next_office_id,suggested_next_office_id"]
    for i in range(20):   # Kaduwela sends Homagama letters via the exchange, Hokandara letters direct
        final, nxt = (HOMAGAMA, CMX) if i % 2 else (HOK, HOK)
        rows.append(f"2026-12-{1 + i:02d}T09:00:00+00:00,{KDW},{final},{nxt},{final}")
    csv_path = tmp_path / "decisions.csv"
    csv_path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    out = subprocess.run([sys.executable, str(root / "ml" / "next_office" / "train_next_office.py"), "--csv", str(csv_path),
                          "--out", str(tmp_path)], capture_output=True, text=True, cwd=root, timeout=120)
    assert out.returncode == 0, out.stderr
    import json
    report = json.loads((tmp_path / "next_office_model.json").read_text(encoding="utf-8"))
    assert (tmp_path / "next_office_model.md").exists()
    ev = report["evaluation"]
    assert report["decisions"] == 20 and ev["test"] == 4 and ev["top1_accuracy"] == 1.0
    assert ev["baseline_direct_accuracy"] == 0.5 and report["live_suggestion_acceptance"] == 0.5


# ------------------------------------------------------------------------------------- bags, hold and collection
@requires_mongo
def test_bag_with_dispatch_list_is_sent_and_received_with_one_scan(client, tokens, db):
    h = tokens["counter1"]
    tids = [register(client, h, recipient=HOKANDARA, office_id=HOK, next_office=CMX)[1] for _ in range(3)]
    ev = uuid.uuid4().hex
    r = client.post("/api/handling/bags", headers=h, json={"event_id": ev, "to_office_id": CMX,
                                                           "tracking_ids": tids + ["PA-DEMO-NOTREAL1"]})
    assert r.status_code == 201, r.text
    bag = r.json()["bag"]
    assert bag["_id"].startswith("BAG-KC6A-") and bag["count"] == 3 and len(bag["failed"]) == 1
    assert client.post("/api/handling/bags", headers=h, json={"event_id": ev, "to_office_id": CMX,
                                                              "tracking_ids": tids}).json()["decision"] == "duplicate"
    assert all(db.items.find_one({"_id": t})["custody"]["to_office_id"] == CMX for t in tids)
    lst = client.get(f"/api/handling/bags/{bag['_id']}/list", headers=tokens["hub1"]).json()
    assert "<svg" in lst["barcode_svg"] and len(lst["letters"]) == 3
    wrong = client.post(f"/api/handling/bags/{bag['_id']}/receive", headers=tokens["hub2"], json={"event_id": uuid.uuid4().hex})
    assert wrong.status_code == 409 and wrong.json()["detail"]["code"] == "WRONG_OFFICE"
    # the exchange opens the bag: one letter is missing, everything else is received with its own reference
    got = client.post(f"/api/handling/bags/{bag['_id']}/receive", headers=tokens["hub1"],
                      json={"event_id": uuid.uuid4().hex, "scanned_tracking_ids": tids[:2]}).json()
    assert got["missing"] == [tids[2]] and len(got["received"]) == 2
    assert all(x["handling_ref"].startswith("HR-NVG1-") for x in got["received"])
    lost = db.items.find_one({"_id": tids[2]})
    assert lost["custody"]["state"] == "in_transit" and any(e["code"] == "MISSING_FROM_BAG" for e in lost["exceptions"])
    again = client.post(f"/api/handling/bags/{bag['_id']}/receive", headers=tokens["hub1"], json={"event_id": uuid.uuid4().hex})
    assert again.json()["decision"] == "already_received"


@requires_mongo
def test_failed_delivery_is_held_and_collected_at_the_counter(client, tokens, db):
    malabe = {"name": "K. Sivarajah", "house_number": "7", "street": "Kasthuriyar Road", "city": "Malabe", "postcode": "10115"}
    _, tid = register(client, tokens["counter2"], office_id=MLB, recipient=malabe)
    receive(client, tokens["hub2"], tid)
    scan(client, tokens["postman2"], tid, "out_for_delivery")
    scan(client, tokens["postman2"], tid, "delivery_attempted", reason="nobody at home")
    item = db.items.find_one({"_id": tid})
    assert item["hold"]["days"] == 7 and item["hold"]["notice_ref"].endswith("-1")
    view = lookup(client, tokens["pm2"], tid)
    assert view["hold"]["until"] and view["status"] == "delivery_attempted"
    # returning inside the hold period needs an explicit decision
    r = client.post(f"/api/handling/{tid}/return", headers=tokens["pm2"], json={"event_id": uuid.uuid4().hex, "reason": "x-ray"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "HOLD_NOT_OVER"
    assert scan(client, tokens["pm2"], tid, "return_started", reason="moved").json()["reasons"][0]["code"] == "HOLD_NOT_OVER"
    # collection needs a name and a signature or a checked ID
    body = {"event_id": uuid.uuid4().hex, "acknowledgement": {"type": "recipient_name", "recipient_name": "K. Sivarajah"}}
    no_id = client.post(f"/api/handling/{tid}/collected", headers=tokens["counter2"], json=body)
    assert no_id.status_code == 422 and no_id.json()["detail"]["code"] == "ACK_REQUIRED"
    assert client.post(f"/api/handling/{tid}/collected", headers=tokens["postman2"], json=body).status_code == 403
    body["acknowledgement"].update(id_checked=True, id_last4="123V")
    done = client.post(f"/api/handling/{tid}/collected", headers=tokens["counter2"], json=body)
    assert done.status_code == 200, done.text
    final = db.items.find_one({"_id": tid})
    assert final["status"] == "delivered" and "hold" not in final
    ev = final["events"][-1]
    assert ev["action"] == "collect" and ev["acknowledgement"]["id_last4"] == "123V" and ev["collected_at_counter"]
    assert client.post(f"/api/handling/{tid}/collected", headers=tokens["counter2"], json=body).json()["decision"] == "duplicate"


@requires_mongo
def test_usual_dispatch_office_and_misrouted_choices_are_unlearned(client, tokens, db, clean_learning):
    h = tokens["counter1"]
    url = f"/api/postal/next-office?from_office_id={KDW}&final_office_id={HOMAGAMA}"
    body = {"office_id": CMX, "evidence": "daily bag goes to the CMX"}
    assert client.put(f"/api/postal/offices/{KDW}/dispatch-office", headers=tokens["pm2"], json=body).status_code == 403
    assert client.put(f"/api/postal/offices/{KDW}/dispatch-office", headers=tokens["admin"], json=body).status_code == 200
    try:
        s = client.get(url, headers=h).json()["suggestions"]              # other division: the usual office comes first
        assert s[0]["office_id"] == CMX and s[0]["source"] == "office_default" and s[1]["office_id"] == HOMAGAMA
        same = client.get(f"/api/postal/next-office?from_office_id={KDW}&final_office_id={HOK}", headers=h).json()
        assert same["suggestions"][0]["office_id"] == HOK                  # same division: direct stays first
        # a dispatch to the exchange is learned, and unlearned when the letter turns up elsewhere
        _, tid = register(client, h, recipient=HOKANDARA, office_id=HOK, next_office=CMX)
        dispatch(client, h, tid)
        key = f"{KDW}|office|{HOK}|{CMX}"
        assert db.next_office_stats.find_one({"_id": key})["count"] == 1
        r = receive(client, tokens["hub2"], tid).json()
        assert "UNEXPECTED_OFFICE" in r["exceptions"] and db.next_office_stats.find_one({"_id": key}) is None
        from regmail.services.postal.next_office import dispatch_decisions
        mine = [d for d in dispatch_decisions(db) if d["item_id"] == tid]
        assert mine and mine[0]["outcome"] == "misrouted"
    finally:
        client.put(f"/api/postal/offices/{KDW}/dispatch-office", headers=tokens["admin"],
                   json={"office_id": None, "evidence": "reset after the test"})
