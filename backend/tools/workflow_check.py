"""PostAssist LK - whole-workflow check: every sign-in and every process, step by step.

    backend\\.venv\\Scripts\\python backend\\tools\\workflow_check.py              (or .\\check-workflow.ps1)
    backend\\.venv\\Scripts\\python backend\\tools\\workflow_check.py --serve 8010 (keep the test system running)

It never touches the real database (MongoDB Atlas in backend/.env). It starts a throw-away local MongoDB replica set
from the portable MongoDB (%USERPROFILE%\\PostAssist\\mongodb\\bin\\mongod.exe), loads the demo accounts and the
postal directory into it, and drives the real backend code (the same API the web and mobile apps call) through:

   1  start-up                         8  next-office learning
   2  sign-in for every account        9  mobile app API (offline batch upload)
   3  counter registration with the IoT scale (Malabe)
   4  counter registration with a manual weight (Kaduwela)
   5  journey A: Kaduwela -> Central Mail Exchange -> Hokandara -> delivered
   6  journey B: Malabe -> Jaffna -> failed delivery -> return to the sender's office
   7  journey C: same office + an office-check review
  10  problems: unexpected office, exceptions, address correction
  11  permissions: things that must be refused
  12  administrator, postmaster tools and reports
  13  KPI desk (teammates' component) - smoke check

Each step prints PASS / FAIL / SKIP and the report is written to Documents/Workflow_Check_Report.md.
Exit code 0 = no failures. --serve PORT afterwards keeps the API running on that throw-away database so every login
can be tried in the web app (start-frontend.ps1 -Api http://127.0.0.1:PORT); all demo accounts use the password
printed at the end. Everything is deleted when the script stops.
"""
from __future__ import annotations

import argparse
import atexit
import io
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))

PASSWORD = "Check#Workflow1"
DESK_PASSWORD = "Check#Desk12345"   # the KPI desk's postmaster on this throw-away system
DEVICE_ID, DEVICE_KEY = "SCALECAM-CHK", "check-device-key-" + secrets.token_hex(6)
MONGO_PORT = int(os.environ.get("CHECK_MONGODB_PORT", "27019"))
KDW, MLB, CMX, HOK, JAF = "KDW-PO", "MLB-PO", "COL-CMX", "OF-00628", "JAF-HPO"


# --------------------------------------------------------------------------- throw-away MongoDB
_MONGO: dict = {}


def start_mongo() -> str:
    exe = Path(os.environ.get("MONGOD_PATH") or Path.home() / "PostAssist" / "mongodb" / "bin" / "mongod.exe")
    if not exe.exists():
        sys.exit(f"portable MongoDB not found at {exe} (set MONGOD_PATH)")
    from pymongo import MongoClient
    dbpath = tempfile.mkdtemp(prefix="postassist-check-mongo-")
    proc = subprocess.Popen([str(exe), "--dbpath", dbpath, "--port", str(MONGO_PORT), "--bind_ip", "127.0.0.1",
                             "--replSet", "rs-check", "--quiet", "--logpath", os.path.join(dbpath, "mongod.log")],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    _MONGO.update(proc=proc, dbpath=dbpath)
    atexit.register(stop_mongo)
    direct = MongoClient(f"mongodb://127.0.0.1:{MONGO_PORT}/?directConnection=true", serverSelectionTimeoutMS=1000)
    for _ in range(60):
        try:
            direct.admin.command("ping")
            break
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    try:
        direct.admin.command("replSetInitiate", {"_id": "rs-check", "members": [{"_id": 0, "host": f"127.0.0.1:{MONGO_PORT}"}]})
    except Exception:  # noqa: BLE001
        pass
    for _ in range(60):
        try:
            if direct.admin.command("hello").get("isWritablePrimary"):
                return f"mongodb://127.0.0.1:{MONGO_PORT}/?replicaSet=rs-check&directConnection=true"
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.5)
    sys.exit("the throw-away MongoDB did not start")


def stop_mongo() -> None:
    proc = _MONGO.pop("proc", None)
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            proc.kill()
    folder = _MONGO.pop("dbpath", None)
    if folder:
        shutil.rmtree(folder, ignore_errors=True)


# --------------------------------------------------------------------------- step runner
RESULTS: list[dict] = []
S: dict = {}          # values handed from one step to the next
SECTION = [""]


class Skip(Exception):
    pass


def section(title: str) -> None:
    SECTION[0] = title
    print(f"\n== {title}")


def step(who: str, what: str, fn) -> bool:
    t0 = time.perf_counter()
    try:
        detail = fn() or ""
        status = "PASS"
    except Skip as exc:
        status, detail = "SKIP", str(exc)
    except AssertionError as exc:
        status, detail = "FAIL", str(exc) or "check failed"
    except Exception as exc:  # noqa: BLE001
        status, detail = "FAIL", f"{type(exc).__name__}: {exc}"
    RESULTS.append({"section": SECTION[0], "who": who, "what": what, "status": status, "detail": str(detail)[:400],
                    "ms": round((time.perf_counter() - t0) * 1000)})
    mark = {"PASS": "PASS", "FAIL": "FAIL", "SKIP": "skip"}[status]
    print(f"  [{mark}] {who:<10} {what}" + (f"  -- {detail}" if detail else ""))
    return status == "PASS"


def need(*keys: str):
    missing = [k for k in keys if S.get(k) is None]
    if missing:
        raise Skip("needs an earlier step that did not pass (" + ", ".join(missing) + ")")
    return [S[k] for k in keys] if len(keys) > 1 else S[keys[0]]


def ok(r, code: int | tuple = 200):
    codes = code if isinstance(code, tuple) else (code,)
    assert r.status_code in codes, f"HTTP {r.status_code} (expected {code}): {r.text[:250]}"
    ctype = r.headers.get("content-type", "")
    return r.json() if "json" in ctype else r.text


def refused(r, code: int, problem: str | None = None) -> str:
    assert r.status_code == code, f"expected HTTP {code}, got {r.status_code}: {r.text[:200]}"
    if problem:
        body = r.json()
        got = (body.get("detail") or {}).get("code") if isinstance(body.get("detail"), dict) else \
            ((body.get("reasons") or [{}])[0].get("code"))
        assert got == problem, f"expected {problem}, got {got}"
    return f"refused with HTTP {code}" + (f" {problem}" if problem else "")


# --------------------------------------------------------------------------- the checks
def run_checks(c) -> None:  # noqa: C901 - one linear script, easier to read than many small files
    from regmail.seed import USERS
    H: dict = {}

    def h(user):
        if user not in H:
            raise Skip(f"{user} could not sign in")
        return H[user]

    def ev():
        return uuid.uuid4().hex

    SIG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160"><path d="M10 80 C 60 10, 120 150, 300 90"/></svg>'

    def signed(name):
        """The receiver signs on the postman's phone."""
        return {"type": "signature", "recipient_name": name, "relationship": "addressee", "signature_svg": SIG}

    def status_scan(user, tid, status, *, ack=None, reason="", captured=None, offline=False):
        """A status scan as the phone sends it: no GPS, the office comes from the signed-in account."""
        body = {"event_id": ev(), "item_id": tid, "requested_status": status,
                "captured_at": (captured or datetime.now(timezone.utc)).isoformat(), "device_id": "workflow-check",
                "offline": offline, "reason": reason}
        if ack:
            body["acknowledgement"] = ack
        return c.post("/api/scans", headers=h(user), json=body)

    def receive(user, tid, event_id=None):
        return c.post("/api/handling/receive", headers=h(user), json={"event_id": event_id or ev(), "tracking_id": tid})

    def dispatch(user, tid, to=None, event_id=None):
        body = {"event_id": event_id or ev(), "tracking_id": tid}
        if to:
            body["to_office_id"] = to
        return c.post("/api/handling/dispatch", headers=h(user), json=body)

    def reading(net, placement):
        body = {"seq": int(time.time() * 1000) % 10**9, "boot_id": "check", "uptime_ms": 1000, "net_g": net,
                "spread_g": 0.4, "stable": True, "loaded": True, "placement_id": placement, "calibration_id": "CAL-CHK",
                "sensor_ok": True, "sample_count": 10, "fw": "workflow-check", "camera_ok": True}
        return c.post("/api/iot/readings", json=body, headers={"X-Device-Id": DEVICE_ID, "X-Device-Key": DEVICE_KEY})

    def register(user, *, recipient, sender, office, reason="", next_office=None, scale=False, placement=None,
                 notify=True, key=""):
        """The counter process, step by step (stored in S[key + '_tid'])."""
        hh = h(user)
        d = ok(c.post("/api/intake/drafts", headers=hh), 201)["_id"]
        S[key + "_draft"] = d
        ok(c.patch(f"/api/intake/drafts/{d}", headers=hh, json={
            "sender": sender, "recipient": recipient,
            "notification": {"channel": "email" if notify else "none", "contact": "sender@example.test" if notify else "",
                             "language": "en", "updates": "all"}}))
        res = ok(c.post(f"/api/intake/drafts/{d}/resolve-destination", headers=hh))
        S[key + "_resolution"] = res
        ok(c.post(f"/api/intake/drafts/{d}/destination", headers=hh, json={"office_id": office, "reason": reason}))
        if next_office:
            ok(c.post(f"/api/intake/drafts/{d}/next-office", headers=hh, json={"office_id": next_office, "source": "manual"}))
        ok(c.post(f"/api/intake/drafts/{d}/confirm-fields", headers=hh,
                  json={"confirmed_fields": ["sender", "recipient", "notification"]}))
        if scale:
            ok(reading(20.0, placement))
            ok(c.post(f"/api/intake/drafts/{d}/weight/pair", headers=hh, json={"device_id": DEVICE_ID}))
        else:
            ok(c.post(f"/api/intake/drafts/{d}/weight/manual", headers=hh,
                      json={"grams": 20.0, "reason": "workflow check: no scale at this counter", "instrument": "test balance"}))
        q = ok(c.post(f"/api/intake/drafts/{d}/quote", headers=hh, json={}))
        assert q.get("status") == "ok", f"quote: {q}"
        item = ok(c.post(f"/api/intake/drafts/{d}/accept", headers=hh,
                         json={"quote_id": q["quote_id"], "payment": {"method": "cash", "amount_lkr": q["total_lkr"]}}), 201)["item"]
        S[key + "_tid"] = item["tracking_id"]
        return item

    # ---------------------------------------------------------------- 1 start-up
    section("1. Start-up")
    step("system", "API health check", lambda: ok(c.get("/api/health")) and "ok")
    step("system", "KPI desk health check", lambda: ok(c.get("/health")) and "ok")

    def directory_loaded():
        from regmail.db import get_db
        n = get_db().offices.estimated_document_count()
        assert n > 4000, f"only {n} offices loaded"
        return f"{n} offices in the directory"
    step("system", "postal directory loaded", directory_loaded)

    # ---------------------------------------------------------------- 2 sign-in
    section("2. Sign-in for every account")
    for username, full_name, role, office, _beat in USERS:
        def login(u=username, role=role, office=office):
            j = ok(c.post("/api/auth/login", json={"username": u, "password": PASSWORD}))
            H[u] = {"Authorization": f"Bearer {j['token']}"}
            me = ok(c.get("/api/auth/me", headers=H[u]))
            assert me["role"] == role and me["office_id"] == office, f"got {me['role']} at {me['office_id']}"
            return f"{role} at {me.get('office_name') or office}"
        step(username, "sign in and read own profile", login)
    step("anyone", "wrong password is refused",
         lambda: refused(c.post("/api/auth/login", json={"username": "counter1", "password": "wrong-password"}), 401))
    step("anyone", "no sign-in: protected page refused", lambda: refused(c.get("/api/items"), 401))

    def lockout():
        for _ in range(5):
            c.post("/api/auth/login", json={"username": "hubjaf", "password": "guess-" + ev()[:6]})
        r = c.post("/api/auth/login", json={"username": "hubjaf", "password": PASSWORD})
        refused(r, 429)
        from regmail.db import get_db
        get_db().login_failures.delete_many({"_id": "user:hubjaf"})
        return "after 5 wrong passwords the account waits 15 minutes, even for the right password"
    step("anyone", "repeated wrong passwords lock the account for a while", lockout)

    # ---------------------------------------------------------------- 3 counter with IoT scale
    section("3. Counter registration with the IoT scale - Malabe (counter2)")
    step("counter2", "read capabilities (OCR, models)", lambda: (lambda j: (
        S.__setitem__("ocr", j["ocr"].get("available")),
        f"OCR {'available' if j['ocr'].get('available') else 'not installed'}, address model "
        f"{'loaded' if j['address_model'] else 'missing'}")[1])(ok(c.get("/api/intake/capabilities", headers=h("counter2")))))

    def new_draft():
        S["b_draft"] = ok(c.post("/api/intake/drafts", headers=h("counter2")), 201)["_id"]
        return S["b_draft"]
    step("counter2", "start a new letter (draft)", new_draft)

    def upload_and_ocr():
        d = need("b_draft")
        import cv2
        import numpy as np
        img = np.full((420, 900, 3), 255, np.uint8)
        for i, line in enumerate(["S. Kumar", "12 Hospital Road", "Jaffna 40000"]):
            cv2.putText(img, line, (40, 110 + i * 100), cv2.FONT_HERSHEY_SIMPLEX, 2.0, (20, 20, 20), 4, cv2.LINE_AA)
        png = cv2.imencode(".png", img)[1].tobytes()
        ok(c.post(f"/api/intake/drafts/{d}/image", headers=h("counter2"),
                  files={"file": ("envelope.png", io.BytesIO(png), "image/png")}), (200, 201))
        if not S.get("ocr"):
            raise Skip("photo stored; OCR skipped because Tesseract is not installed on this computer")
        r = ok(c.post(f"/api/intake/drafts/{d}/ocr", headers=h("counter2"), json={"mode": "P1", "target": "recipient"}))
        return f"photo stored; OCR read: {(r.get('text') or '').strip()[:60]!r}"
    step("counter2", "upload envelope photo and read the address (OCR)", upload_and_ocr)

    def parse_text():
        d = need("b_draft")
        r = ok(c.post(f"/api/intake/drafts/{d}/parse/recipient", headers=h("counter2"),
                      json={"text": "S. Kumar\n12 Hospital Road\nJaffna 40000"}))
        f = r["fields"]
        assert "jaffna" in str(f.get("city", "")).lower(), f"city not found: {f}"
        return f"trained parser: city={f.get('city')} postcode={f.get('postcode')}"
    step("counter2", "split typed address into fields (CRF model)", parse_text)

    def fill():
        d = need("b_draft")
        ok(c.patch(f"/api/intake/drafts/{d}", headers=h("counter2"), json={
            "sender": {"name": "Nimal Silva", "house_number": "12", "street": "New Kandy Road", "city": "Malabe", "postcode": "10115"},
            "recipient": {"name": "S. Kumar", "house_number": "12", "street": "Hospital Road", "city": "Jaffna", "postcode": "40000"},
            "notification": {"channel": "email", "contact": "sender@example.test", "language": "en", "updates": "all"}}))
        return "sender, recipient and e-mail updates saved"
    step("counter2", "fill sender, recipient and updates", fill)

    def resolve():
        d = need("b_draft")
        r = ok(c.post(f"/api/intake/drafts/{d}/resolve-destination", headers=h("counter2")))
        assert r["status"] == "RESOLVED" and r["suggested"]["office_id"] == JAF, f"{r['status']} {r.get('suggested')}"
        return f"RESOLVED -> {r['suggested']['name']} {r['suggested']['office_code']}"
    step("counter2", "find the delivery office from the address", resolve)
    step("counter2", "confirm the delivery office (one click, no reason needed)", lambda: ok(c.post(
        f"/api/intake/drafts/{need('b_draft')}/destination", headers=h("counter2"), json={"office_id": JAF, "reason": ""}))
        and "Jaffna confirmed")

    def next_office():
        d = need("b_draft")
        s = ok(c.get(f"/api/postal/next-office?from_office_id={MLB}&final_office_id={JAF}", headers=h("counter2")))
        first = s["suggestions"][0]
        assert first["office_id"] == JAF and first["source"] == "direct", first
        ok(c.post(f"/api/intake/drafts/{d}/next-office", headers=h("counter2"), json={"office_id": JAF, "source": "direct"}))
        return "suggested and chosen: straight to Jaffna"
    step("counter2", "choose the next office (suggestion: direct)", next_office)
    step("counter2", "confirm the checked details", lambda: ok(c.post(
        f"/api/intake/drafts/{need('b_draft')}/confirm-fields", headers=h("counter2"),
        json={"confirmed_fields": ["sender", "recipient", "notification"]})) and "confirmed")
    step("scale", "IoT scale sends a stable reading (device key)", lambda: ok(reading(18.6, 501)) and "18.6 g accepted")
    step("counter2", "see the live weight", lambda: (lambda j: f"live: {j}"[:90])(ok(c.get(
        f"/api/intake/drafts/{need('b_draft')}/weight/live?device_id={DEVICE_ID}", headers=h("counter2")))))
    step("counter2", "use the scale weight for this letter", lambda: ok(c.post(
        f"/api/intake/drafts/{need('b_draft')}/weight/pair", headers=h("counter2"), json={"device_id": DEVICE_ID})) and "paired")

    def quote_accept():
        d = need("b_draft")
        q = ok(c.post(f"/api/intake/drafts/{d}/quote", headers=h("counter2"), json={}))
        assert q["status"] == "ok", q
        item = ok(c.post(f"/api/intake/drafts/{d}/accept", headers=h("counter2"),
                         json={"quote_id": q["quote_id"], "payment": {"method": "cash", "amount_lkr": q["total_lkr"]}}), 201)["item"]
        S["b_tid"] = item["tracking_id"]
        again = ok(c.post(f"/api/intake/drafts/{d}/accept", headers=h("counter2"),
                          json={"quote_id": q["quote_id"], "payment": {"method": "cash", "amount_lkr": q["total_lkr"]}}), (200, 201))
        assert again["item"]["tracking_id"] == item["tracking_id"], "repeated accept made a second letter"
        return f"Rs {q['total_lkr']} cash; tracking ID {item['tracking_id']} (repeat press gives the same letter)"
    step("counter2", "calculate charge, take payment, register", quote_accept)

    def label():
        tid = need("b_tid")
        lab = ok(c.get(f"/api/items/{tid}/label", headers=h("counter2")))
        o = lab["offices"]
        assert o["final_delivery_office"]["office_id"] == JAF and o["initial_next_office"]["office_id"] == JAF, o
        text = str(lab)
        assert "<svg" in text, "no barcode/QR image"
        return "label: QR + barcode, final office Jaffna, next office Jaffna (direct)"
    step("counter2", "build the label", label)

    def print_label():
        tid = need("b_tid")
        assert ok(c.post(f"/api/items/{tid}/label/printed", headers=h("counter2")))["prints"] == 1
        refused(c.post(f"/api/items/{tid}/label/printed", headers=h("counter2")), 422)
        assert ok(c.post(f"/api/items/{tid}/label/printed", headers=h("counter2"), json={"reason": "printer jam"}))["prints"] == 2
        ok(c.post(f"/api/items/{tid}/label/verify", headers=h("counter2"), json={"scanned_value": tid.lower()}))
        refused(c.post(f"/api/items/{tid}/label/verify", headers=h("counter2"), json={"scanned_value": "PA-DEMO-WRONG1"}), 422)
        return "printed; reprint needs a reason; the printed label scans back correctly"
    step("counter2", "print, reprint with reason, verify label scan", print_label)

    def receipt():
        tid = need("b_tid")
        item = ok(c.get(f"/api/items/{tid}", headers=h("counter2")))
        S["b_link"] = item["tracking_link"]
        assert "#t=" in item["tracking_link"]
        return "sender receipt has a private tracking link"
    step("counter2", "receipt with the sender's tracking link", receipt)

    # ---------------------------------------------------------------- 4 counter with manual weight
    section("4. Counter registration with a manual weight - Kaduwela (counter1)")
    HOKANDARA = {"name": "W. A. Perera", "house_number": "45", "street": "Temple Road", "locality": "Vidyala Junction",
                 "city": "Hokandara", "postcode": "10118"}
    SENDER_KDW = {"name": "S. Fernando", "house_number": "3", "street": "Main Street", "city": "Kaduwela", "postcode": "10640"}

    def reg_a():
        item = register("counter1", recipient=HOKANDARA, sender=SENDER_KDW, office=HOK, next_office=CMX, key="a")
        res = S["a_resolution"]
        assert res["status"] == "RESOLVED" and any(i["code"] == "LOCALITY_UNRESOLVED" for i in res["issues"]), res["status"]
        return f"{item['tracking_id']}: Hokandara resolved, 'Vidyala Junction' kept as a locality; first stop chosen: Central Mail Exchange"
    step("counter1", "register a letter to Hokandara (manual weight, next office CMX)", reg_a)

    def conflict():
        d = ok(c.post("/api/intake/drafts", headers=h("counter1")), 201)["_id"]
        ok(c.patch(f"/api/intake/drafts/{d}", headers=h("counter1"), json={"recipient": {**HOKANDARA, "postcode": "10640"}}))
        r = ok(c.post(f"/api/intake/drafts/{d}/resolve-destination", headers=h("counter1")))
        assert r["status"] == "CONFLICT", r["status"]
        refused(c.post(f"/api/intake/drafts/{d}/destination", headers=h("counter1"), json={"office_id": HOK}), 422, "REASON_REQUIRED")
        ok(c.post(f"/api/intake/drafts/{d}/destination", headers=h("counter1"),
                  json={"office_id": HOK, "reason": "Recipient confirmed the delivery office"}))
        ok(c.post(f"/api/intake/drafts/{d}/cancel", headers=h("counter1")))
        return "postcode/town conflict detected; choosing needs a reason; draft cancelled"
    step("counter1", "wrong postcode is caught, reason required, cancel draft", conflict)

    # ---------------------------------------------------------------- 5 journey A
    section("5. Journey A: Kaduwela -> Central Mail Exchange -> Hokandara -> delivered")

    def a_dispatch():
        tid = need("a_tid")
        e = ev()
        r = ok(dispatch("counter1", tid, event_id=e))
        assert r["to_office"]["office_id"] == CMX
        assert ok(dispatch("counter1", tid, event_id=e))["decision"] == "duplicate"
        return f"sent to Central Mail Exchange (reference {r['handling_ref']}); a scanner retry records nothing new"
    step("counter1", "dispatch (one click to the chosen next office)", a_dispatch)
    step("hub1", "letter shows in 'on the way here'", lambda: (lambda q: "listed" if any(
        r["tracking_id"] == need("a_tid") for r in q["expected"]) else (_ for _ in ()).throw(AssertionError("not listed")))(
        ok(c.get("/api/handling/queue", headers=h("hub1")))))

    def a_hub_receive():
        tid = need("a_tid")
        r = ok(receive("hub1", tid))
        assert r["decision"] == "received" and r["handling_ref"].startswith("HR-NVG1-"), r
        assert ok(receive("hub1", tid))["decision"] == "already_received"
        return f"received; handling reference {r['handling_ref']} (scanning again changes nothing)"
    step("hub1", "receive at the Central Mail Exchange", a_hub_receive)

    def a_hub_dispatch():
        tid = need("a_tid")
        v = ok(c.get(f"/api/handling/lookup/{tid}", headers=h("hub1")))
        s = ok(c.get(f"/api/postal/next-office?from_office_id={CMX}&final_office_id={HOK}", headers=h("hub1")))
        assert s["suggestions"][0]["office_id"] == HOK, s["suggestions"][0]
        r = ok(dispatch("hub1", tid, to=HOK))
        return f"next office suggested: {s['suggestions'][0]['name']} ({s['suggestions'][0]['reason']}); dispatched " \
               f"(was shown as {v['next_office']['name']})"
    step("hub1", "dispatch to the suggested next office", a_hub_dispatch)

    def a_final_receive():
        tid = need("a_tid")
        r = ok(receive("hubhok", tid))
        v = r["item"]
        assert v["status"] == "at_destination_office" and v["no_transfer_required"], v["status"]
        refused(dispatch("hubhok", tid, to=CMX), 409, "NO_TRANSFER_REQUIRED")
        return f"arrived; reserved reference {r['handling_ref']} now active; no further transfer; not yet delivered"
    step("hubhok", "receive at the delivery office", a_final_receive)
    step("postmanhok", "out for delivery (no assignment needed: any postman of the office)",
         lambda: (lambda r: r["decision"])(ok(status_scan("postmanhok", need("a_tid"), "out_for_delivery"))))
    step("postmanhok", "delivered without the receiver's signature is refused",
         lambda: refused(status_scan("postmanhok", need("a_tid"), "delivered"), 422, "SIGNATURE_REQUIRED"))
    step("postmanhok", "delivered with only a name is refused", lambda: refused(status_scan(
        "postmanhok", need("a_tid"), "delivered", ack={"type": "recipient_name", "recipient_name": "W. A. Perera"}), 422, "SIGNATURE_REQUIRED"))
    step("postmanhok", "delivered with the receiver's signature", lambda: (lambda r: (r["decision"] == "accepted" or
         (_ for _ in ()).throw(AssertionError(r))) and "delivered")(ok(status_scan(
             "postmanhok", need("a_tid"), "delivered", ack=signed("W. A. Perera")))))

    def a_history():
        tid = need("a_tid")
        item = ok(c.get(f"/api/items/{tid}", headers=h("counter1")))
        steps = [e.get("requested_status") for e in item["events"]]
        assert item["status"] == "delivered", item["status"]
        routes = ok(c.get(f"/api/handling/{tid}/routes", headers=h("counter1")))
        return f"history: {' -> '.join(steps)}; {len(routes)} route version(s) kept"
    step("counter1", "full history and route versions are kept", a_history)

    # ---------------------------------------------------------------- 6 journey B
    section("6. Journey B: Malabe -> Jaffna -> failed delivery -> return to sender")
    step("counter2", "dispatch straight to Jaffna", lambda: (lambda r: f"to {r['to_office']['name']}")(
        ok(dispatch("counter2", need("b_tid")))))
    step("hubjaf", "receive at Jaffna (delivery office)", lambda: (lambda r: f"{r['decision']}, {r['handling_ref']}")(
        ok(receive("hubjaf", need("b_tid")))))
    step("postman1", "out for delivery", lambda: ok(status_scan("postman1", need("b_tid"), "out_for_delivery"))["decision"])
    step("postman1", "failed delivery without a reason is refused",
         lambda: refused(status_scan("postman1", need("b_tid"), "delivery_attempted"), 422))
    step("postman1", "failed delivery with a reason", lambda: ok(status_scan(
        "postman1", need("b_tid"), "delivery_attempted", reason="house locked"))["decision"])

    def b_hold():
        tid = need("b_tid")
        v = ok(c.get(f"/api/handling/lookup/{tid}", headers=h("pm1")))
        assert v["hold"] and v["hold"]["notice_ref"], v.get("hold")
        refused(c.post(f"/api/handling/{tid}/return", headers=h("pm1"), json={"event_id": ev(), "reason": "addressee not known"}),
                409, "HOLD_NOT_OVER")
        return f"held for collection until {v['hold']['until'][:10]} (notice {v['hold']['notice_ref']}); an early return is refused"
    step("pm1", "failed letter is held for collection; early return refused", b_hold)

    def b_return():
        tid = need("b_tid")
        r = ok(c.post(f"/api/handling/{tid}/return", headers=h("pm1"),
                      json={"event_id": ev(), "reason": "addressee not known at the address (confirmed by neighbours)",
                            "early_return": True}))
        item = r.get("item") or ok(c.get(f"/api/handling/lookup/{tid}", headers=h("pm1")))
        ro = (item.get("return_office") or {}).get("office_id")
        assert ro == MLB, f"return office {ro}"
        return "return started; it goes back to the sender's delivery office (Malabe), worked out from the sender's address"
    step("pm1", "start an early return to the sender (with the reason)", b_return)
    step("hubjaf", "dispatch the return (suggestion: direct to Malabe)", lambda: (lambda r: f"to {r['to_office']['name']}")(
        ok(dispatch("hubjaf", need("b_tid"), to=MLB))))
    step("hub2", "receive the returned letter at Malabe", lambda: ok(receive("hub2", need("b_tid")))["decision"])
    step("pm2", "record 'returned to sender'", lambda: ok(status_scan("pm2", need("b_tid"), "returned_to_sender"))["decision"])

    # ---------------------------------------------------------------- 7 journey C
    section("7. Journey C: same office (Malabe) and an office-check review")
    SENDER_MLB = {"name": "Nimal Silva", "house_number": "12", "street": "New Kandy Road", "city": "Malabe", "postcode": "10115"}
    MALABE_RCPT = {"name": "K. Sivarajah", "house_number": "7", "street": "Kasthuriyar Road", "city": "Malabe", "postcode": "10115"}

    def reg_c():
        item = register("counter2", recipient=MALABE_RCPT, sender=SENDER_MLB, office=MLB, reason="Same office delivery",
                        scale=True, placement=502, key="c")
        return f"{item['tracking_id']}: no next office needed (Malabe delivers it)"
    step("counter2", "register a letter for Malabe itself (IoT scale)", reg_c)
    step("counter2", "dispatch is not needed at the delivery office",
         lambda: refused(dispatch("counter2", need("c_tid"), to=CMX), 409, "NO_TRANSFER_REQUIRED"))

    def too_early():
        r = status_scan("postman2", need("c_tid"), "out_for_delivery")
        refused(r, 409, "INVALID_TRANSITION")
        msg = r.json()["reasons"][0]["message"]
        assert "Receive" in msg, msg
        return "refused with a clear message: receive it at the delivery office first"
    step("postman2", "taking it out before hand-over is refused clearly", too_early)

    def hand_over():
        r = ok(receive("hub2", need("c_tid")))
        assert r["item"]["status"] == "at_destination_office" and r["item"]["no_transfer_required"], r["item"]["status"]
        return f"handed over for delivery (reference {r['handling_ref']})"
    step("hub2", "hand over for delivery (Receive)", hand_over)
    step("postman2", "out for delivery", lambda: ok(status_scan("postman2", need("c_tid"), "out_for_delivery"))["decision"])
    step("postman2", "delivered with the receiver's signature",
         lambda: ok(status_scan("postman2", need("c_tid"), "delivered", ack=signed("K. Sivarajah")))["decision"])

    def reg_d():
        register("counter2", recipient=MALABE_RCPT, sender=SENDER_MLB, office=MLB, reason="Same office delivery",
                 scale=True, placement=503, key="d", notify=False)
        tid = S["d_tid"]
        ok(status_scan("counter2", tid, "dispatched"))
        ok(status_scan("hub1", tid, "in_transit"))
        ok(dispatch("hub1", tid, to=JAF))                      # the exchange sends it to Jaffna by mistake
        r = status_scan("hub2", tid, "at_destination_office")  # ... but Malabe records its arrival
        assert r.status_code == 202 and r.json()["decision"] == "held_for_review", r.text[:200]
        assert r.json()["reasons"][0]["code"] == "OFFICE_MISMATCH"
        S["d_held"] = r.json()["event_id"]
        return "arrival recorded at Malabe while the letter was sent to Jaffna: held for review, status not changed"
    step("hub2", "arrival at an office the letter was not sent to is held", reg_d)

    def review():
        tid, held = need("d_tid", "d_held")
        q = ok(c.get("/api/review/held", headers=h("pm2")))
        assert any(row["event"]["event_id"] == held for row in q), "not in the review queue"
        r = ok(c.post(f"/api/review/{tid}/{held}", headers=h("pm2"),
                      json={"action": "approve", "reason": "officer confirmed arrival by phone"}))
        assert r["applied_to_state"], r
        return "seen in the review queue and approved with a reason"
    step("pm2", "review queue: approve the held scan", review)

    # ---------------------------------------------------------------- 8 next-office learning
    section("8. Next-office learning")

    def learned():
        s = ok(c.get(f"/api/postal/next-office?from_office_id={KDW}&final_office_id={HOK}", headers=h("counter1")))
        first = s["suggestions"][0]
        assert first["office_id"] == CMX and first["source"] == "learned", first
        return f"Kaduwela -> Hokandara now suggests {first['name']}: {first['reason']}"
    step("counter1", "suggestion learned from the earlier dispatch", learned)

    def model_eval():
        with tempfile.TemporaryDirectory(prefix="next-office-") as out_dir:
            out = subprocess.run([sys.executable, str(ROOT / "ml" / "next_office" / "train_next_office.py"),
                                  "--out", out_dir], capture_output=True, text=True, timeout=180, cwd=ROOT,
                                 env=os.environ.copy())
        assert out.returncode == 0, out.stderr[-300:]
        line = next((x for x in out.stdout.splitlines() if "dispatch decisions" in x), "")
        return f"training script ran on this check's history: {line}"
    step("system", "training / evaluation script runs", model_eval)

    # ---------------------------------------------------------------- 9 mobile API
    section("9. Mobile app API (postman, offline upload)")

    def mobile():
        reg = register("counter2", recipient=MALABE_RCPT, sender=SENDER_MLB, office=MLB, reason="Same office delivery",
                       scale=True, placement=504, key="m", notify=False)
        tid = reg["tracking_id"]
        ok(receive("hub2", tid))                       # handed over for delivery at Malabe
        look = ok(c.get(f"/api/scans/lookup/{tid}", headers=h("postman2")))
        e = ev()
        body = {"event_id": e, "item_id": tid, "requested_status": "out_for_delivery", "device_id": "phone-1", "offline": True,
                "captured_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()}
        r = ok(c.post("/api/scans/batch", headers=h("postman2"), json={"events": [body, body]}))
        item = ok(c.get(f"/api/items/{tid}", headers=h("counter2")))
        n = sum(1 for x in item["events"] if x["event_id"] == e)
        assert item["status"] == "out_for_delivery" and n == 1, f"status {item['status']}, {n} events"
        return f"lookup shows allowed statuses {look.get('allowed_statuses') or look.get('allowed')}; " \
               f"offline batch with a duplicate saved once"
    step("postman2", "look up, then upload offline scans (sent twice)", mobile)

    # ---------------------------------------------------------------- 10 problems
    section("10. Problems: unexpected office, exceptions, address correction")

    def unexpected():
        reg = register("counter1", recipient=HOKANDARA, sender=SENDER_KDW, office=HOK, next_office=CMX, key="p")
        tid = reg["tracking_id"]
        ok(dispatch("counter1", tid))
        r = ok(receive("hub2", tid))       # sent to the exchange, but Malabe received it
        assert "UNEXPECTED_OFFICE" in r["exceptions"], r["exceptions"]
        return "Malabe received a letter sent to the exchange: custody recorded, exception raised"
    step("hub2", "letter arrives at the wrong office", unexpected)

    def report_problem():
        tid = need("p_tid")
        ok(c.post(f"/api/handling/{tid}/exceptions", headers=h("hub2"), json={"code": "DAMAGED", "message": "envelope torn"}), 201)
        return "problem 'damaged' recorded"
    step("hub2", "report a problem", report_problem)

    def resolve_exc():
        tid = need("p_tid")
        v = ok(c.get(f"/api/handling/lookup/{tid}", headers=h("pm2")))
        ex = [e for e in v["exceptions_open"] if e["code"] in ("UNEXPECTED_OFFICE", "DAMAGED")]
        assert ex, "no open exceptions"
        for e in ex:
            ok(c.post(f"/api/handling/{tid}/exceptions/{e['exception_id']}/resolve", headers=h("pm2"),
                      json={"resolution": "checked and resealed"}))
        return f"{len(ex)} exception(s) resolved with a note"
    step("pm2", "resolve the exceptions", resolve_exc)

    def correct():
        tid = need("p_tid")
        r = ok(c.post(f"/api/handling/{tid}/address-correction", headers=h("pm2"), json={
            "recipient": {"city": "Athurugiriya", "postcode": "10150"}, "destination_office_id": "OF-00575",
            "reason": "sender gave the wrong town"}))
        item = ok(c.get(f"/api/items/{tid}", headers=h("pm2")))
        assert item["_id"] == tid and item["destination_office_id"] == "OF-00575"
        return "new delivery office Athurugiriya; same tracking ID and label; old address kept in history"
    step("pm2", "correct the address", correct)
    step("hub2", "send it on to the new delivery office", lambda: (lambda r: f"to {r['to_office']['name']}")(
        ok(dispatch("hub2", need("p_tid"), to="OF-00575"))))

    def closed_office():
        from regmail.db import get_db
        db = get_db()
        tid = need("p_tid")
        db.offices.update_one({"_id": "OF-00575"}, {"$set": {"operational_status": "temporarily_closed"}})
        try:
            s = ok(c.get(f"/api/postal/next-office?from_office_id={MLB}&final_office_id=OF-00575", headers=h("hub2")))
            assert all(x["office_id"] != "OF-00575" for x in s["suggestions"]), "closed office suggested"
        finally:
            db.offices.update_one({"_id": "OF-00575"}, {"$set": {"operational_status": "open"}})
        return f"a closed office is not suggested (letter {tid} unaffected)"
    step("hub2", "closed offices are never suggested", closed_office)

    # ---------------------------------------------------------------- 11 permissions
    section("10b. Bags with a dispatch list, and collection at the counter")

    def bag_cycle():
        tids = [register("counter1", recipient=HOKANDARA, sender=SENDER_KDW, office=HOK, next_office=CMX, key=f"bag{i}",
                         notify=False)["tracking_id"] for i in range(3)]
        bag = ok(c.post("/api/handling/bags", headers=h("counter1"),
                        json={"event_id": ev(), "to_office_id": CMX, "tracking_ids": tids}), 201)["bag"]
        got = ok(c.post(f"/api/handling/bags/{bag['_id']}/receive", headers=h("hub1"),
                        json={"event_id": ev(), "scanned_tracking_ids": tids[:2]}))
        assert got["missing"] == [tids[2]] and len(got["received"]) == 2, got
        S["bag_tids"] = tids
        return f"{bag['_id']}: 3 letters dispatched with one list; at the exchange 2 received, 1 reported missing"
    step("counter1", "close a bag of 3 letters; exchange receives it with one scan", bag_cycle)

    def collect():
        reg = register("counter2", recipient=MALABE_RCPT, sender=SENDER_MLB, office=MLB, reason="Same office delivery",
                       scale=True, placement=505, key="col", notify=False)
        tid = reg["tracking_id"]
        ok(receive("hub2", tid))
        ok(status_scan("postman2", tid, "out_for_delivery"))
        ok(status_scan("postman2", tid, "delivery_attempted", reason="nobody at home"))
        refused(c.post(f"/api/handling/{tid}/collected", headers=h("counter2"), json={
            "event_id": ev(), "acknowledgement": {"type": "recipient_name", "recipient_name": "K. Sivarajah"}}), 422, "ACK_REQUIRED")
        r = ok(c.post(f"/api/handling/{tid}/collected", headers=h("counter2"), json={
            "event_id": ev(), "acknowledgement": {"type": "recipient_name", "recipient_name": "K. Sivarajah",
                                                  "id_checked": True, "id_last4": "512V"}}))
        assert r["item"]["status"] == "delivered"
        return "after a failed delivery the addressee collected it at the counter; ID checked, last 4 characters kept"
    step("counter2", "collection at the counter after a failed delivery", collect)

    section("10c. Component boundaries: the integration contract")

    def contract():
        keys = {}
        for cid in ("component2", "component3", "component4"):
            keys[cid] = {"X-Integration-Client": cid, "X-Integration-Key":
                         ok(c.post(f"/api/integration/v1/clients/{cid}/rotate-key", headers=h("admin")))["key"]}
        S["int_keys"] = keys
        refused(c.get(f"/api/integration/v1/delivery-queue?office_id={HOK}", headers=keys["component4"]), 403)
        return "keys issued to the three components; a client outside its scope is refused"
    step("admin", "issue keys; scopes are enforced", contract)

    def c2():
        keys = need("int_keys")
        ok(dispatch("hub1", need("bag_tids")[0], to=HOK))
        ok(receive("hubhok", need("bag_tids")[0]))
        q = ok(c.get(f"/api/integration/v1/delivery-queue?office_id={HOK}", headers=keys["component2"]))
        tid = need("bag_tids")[0]
        assert any(r["tracking_id"] == tid for r in q["letters"]), "letter not in the delivery queue"
        r = ok(c.post("/api/integration/v1/delivery-assignments", headers=keys["component2"], json={
            "office_id": HOK, "assignments": [{"tracking_id": tid, "postman_username": "postmanhok", "delivery_area": "NORTH"}]}))
        assert r["results"][0]["result"] == "assigned"
        return f"component 2 read {q['count']} letter(s) waiting at Hokandara and assigned a postman"
    step("component2", "read the delivery queue and assign a postman", c2)

    def c3():
        keys = need("int_keys")
        from regmail.timeutil import SRI_LANKA
        day = datetime.now(SRI_LANKA).strftime("%Y-%m-%d")
        t = ok(c.get(f"/api/integration/v1/counter-takings?office_id={KDW}&date={day}", headers=keys["component3"]))
        a = ok(c.get(f"/api/integration/v1/staff-activity?date={day}", headers=keys["component3"]))
        return f"Kaduwela took Rs {t['total_charge_lkr']} for {t['count']} letter(s) today; activity for {len(a['staff'])} staff"
    step("component3", "read counter takings and staff activity", c3)

    def c4():
        keys = need("int_keys")
        d = ok(c.post("/api/intake/drafts", headers=h("counter1")), 201)["_id"]
        ok(c.post(f"/api/integration/v1/drafts/{d}/city-hint", headers=keys["component4"],
                  json={"city": "Hokandara", "confidence": 0.8}))
        ok(c.post(f"/api/intake/drafts/{d}/cancel", headers=h("counter1")))
        return "city hint stored as a suggestion only; the officer still confirms the address"
    step("component4", "send a city hint for a draft", c4)

    section("11. Permissions: things that must be refused")
    step("postman2", "cannot receive at an office", lambda: refused(receive("postman2", need("c_tid")), 403))
    step("postman1", "cannot scan a letter of another office", lambda: refused(status_scan("postman1", need("m_tid"), "delivered", ack=signed("x")), 403))
    step("counter1", "cannot open another office's draft", lambda: refused(c.get(f"/api/intake/drafts/{need('b_draft')}", headers=h("counter1")), (403)))
    step("hub1", "cannot register letters", lambda: refused(c.post("/api/intake/drafts", headers=h("hub1")), 403))
    step("counter2", "cannot approve held scans", lambda: refused(c.get("/api/review/held", headers=h("counter2")), 403))
    step("pm2", "cannot open a letter of other offices", lambda: refused(c.get(f"/api/items/{need('a_tid')}", headers=h("pm2")), 403))
    step("counter1", "cannot manage users", lambda: refused(c.get("/api/admin/users", headers=h("counter1")), 403))
    step("hubhok", "cannot dispatch a letter it does not hold", lambda: refused(dispatch("hubhok", need("m_tid"), to=MLB), 409))
    step("public", "tracking page needs the private link",
         lambda: refused(c.get(f"/api/public/track/{need('b_tid')}", headers={"X-Tracking-Token": "guess"}), 404))

    def public_ok():
        tid, link = need("b_tid", "b_link")
        r = ok(c.get(f"/api/public/track/{tid}", headers={"X-Tracking-Token": link.split('#t=')[1]}))
        text = str(r)
        assert "latitude" not in text and "postman1" not in text and "S. Kumar" not in text, "personal data leaked"
        return "sender sees office names and times only"
    step("public", "sender's tracking page works and hides personal data", public_ok)

    # ---------------------------------------------------------------- 12 administrator, postmaster, reports
    section("12. Administrator, postmaster tools and reports")

    def new_user():
        ok(c.post("/api/admin/users", headers=h("admin"), json={
            "username": "countercheck", "full_name": "Check Counter", "role": "counter_officer", "office_id": HOK,
            "password": "Check#User12345"}), (200, 201))
        j = ok(c.post("/api/auth/login", json={"username": "countercheck", "password": "Check#User12345"}))
        assert j["user"]["office_id"] == HOK
        return "new counter officer created at Hokandara and can sign in"
    step("admin", "create a user account", new_user)
    step("admin", "list users", lambda: f"{len(ok(c.get('/api/admin/users', headers=h('admin'))))} accounts")
    step("admin", "staffed offices", lambda: f"{len(ok(c.get('/api/admin/offices', headers=h('admin'))))} offices")
    step("admin", "tariffs", lambda: f"{len(ok(c.get('/api/admin/tariffs', headers=h('admin'))))} tariff version(s)")
    step("admin", "evidence rules (office check)", lambda: f"rules {ok(c.get('/api/admin/policy', headers=h('admin'))).get('rules_version')}")
    step("admin", "devices (IoT scale)", lambda: f"{len(ok(c.get('/api/devices', headers=h('admin'))))} device(s)")
    step("admin", "postal network summary", lambda: (lambda s: f"{s['offices_in_database']} offices, "
         f"{s['locality_mappings'].get('unresolved', 0)} unresolved locality")(ok(c.get('/api/postal/summary', headers=h('admin')))))
    step("admin", "search the postal directory", lambda: f"{ok(c.get('/api/postal/offices?q=Homagama', headers=h('admin')))['total']} match(es) for Homagama")
    step("admin", "locality mappings", lambda: f"{len(ok(c.get('/api/postal/localities?status=unresolved', headers=h('admin'))))} unresolved")
    step("admin", "connections and rules", lambda: f"{len(ok(c.get('/api/postal/connections', headers=h('admin'))))} connections, "
         f"{len(ok(c.get('/api/postal/rules', headers=h('admin'))))} rules")
    step("pm2", "registered items list", lambda: (lambda j: f"{len(j) if isinstance(j, list) else j.get('total')} item(s)")(
        ok(c.get('/api/items', headers=h('pm2')))))
    step("pmhok", "open one letter's details", lambda: (lambda j: f"{j['_id']}: {j['status']}, {len(j['events'])} events")(
        ok(c.get(f"/api/items/{need('a_tid')}", headers=h('pmhok')))))
    step("pm2", "sender messages (outbox)", lambda: f"{len(ok(c.get('/api/notifications', headers=h('pm2'))))} row(s)")

    def send_messages():
        from regmail.config import get_settings
        from regmail.services.notifications.outbox import OutboxWorker
        n = OutboxWorker(get_settings()).run_once()
        assert n > 0, "no messages were sent"
        return f"{n} e-mail(s) written by the file adapter"
    step("system", "send queued sender e-mails", send_messages)
    for name in ("intake.csv", "events.csv", "notifications.csv"):
        step("pm2", f"download report {name}", lambda name=name: (lambda t: f"{len(t.splitlines()) - 1} row(s)")(
            ok(c.get(f"/api/reports/{name}", headers=h("pm2")))))
    step("pm2", "report summary", lambda: "ok" if ok(c.get("/api/reports/summary", headers=h("pm2"))) else "")
    step("pm2", "audit log", lambda: f"{len(ok(c.get('/api/review/audit', headers=h('pm2'))))} entries")

    # ---------------------------------------------------------------- 13 KPI desk
    section("13. KPI desk (teammates' component) - smoke check")
    desk_h: dict = {}

    def desk_sign_in():
        r = ok(c.post("/api/auth/login", json={"username": "postmaster", "password": DESK_PASSWORD}))
        desk_h["X-CSRF-Token"] = r["csrf_token"]
        me = ok(c.get("/api/auth/me"))   # session cookie, no bearer token
        assert me["username"] == "postmaster", me
        return "signed in on the shared /api/auth/login (session cookie + CSRF token)"
    step("desk", "postmaster signs in to the desk", desk_sign_in)
    step("desk", "list employees", lambda: f"{len(ok(c.get('/api/employee')))} employee(s)")

    def employee_cycle():
        ok(c.post("/api/employee", headers=desk_h, json={"name": "CHK-EMP-1", "employee_name": "Workflow Check"}), (200, 201))
        got = ok(c.get("/api/employee/CHK-EMP-1"))
        assert got["name"] == "CHK-EMP-1"
        ok(c.delete("/api/employee/CHK-EMP-1", headers=desk_h), (200, 204))
        return "create, read, delete"
    step("desk", "add, read and delete an employee", employee_cycle)
    step("desk", "field options", lambda: "ok" if ok(c.get("/api/field-options")) is not None else "")
    step("desk", "payroll for a month", lambda: "ok" if ok(c.get("/api/payroll?month=2026-12")) is not None else "")
    c.cookies.clear()


# --------------------------------------------------------------------------- report
def write_report(path: Path, started: datetime, seconds: float) -> None:
    counts = {k: sum(r["status"] == k for r in RESULTS) for k in ("PASS", "FAIL", "SKIP")}
    lines = ["# PostAssist LK - whole-workflow check", "",
             f"Run {started.strftime('%Y-%m-%d %H:%M')} UTC in {seconds:.0f} s on a throw-away local database "
             "(the real Atlas database is never used).", "",
             f"**{counts['PASS']} passed, {counts['FAIL']} failed, {counts['SKIP']} skipped** "
             f"out of {len(RESULTS)} steps.", "",
             "Run it again with `.\\check-workflow.ps1` (or `backend\\.venv\\Scripts\\python backend\\tools\\workflow_check.py`).", ""]
    current = None
    for r in RESULTS:
        if r["section"] != current:
            current = r["section"]
            lines += ["", f"## {current}", "", "| Result | Who | Step | What happened |", "|---|---|---|---|"]
        icon = {"PASS": "PASS", "FAIL": "**FAIL**", "SKIP": "skipped"}[r["status"]]
        lines.append(f"| {icon} | `{r['who']}` | {r['what']} | {r['detail'].replace('|', '/')} |")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description="PostAssist LK whole-workflow check (throw-away database)")
    ap.add_argument("--serve", type=int, metavar="PORT", help="afterwards keep the API running on this port")
    ap.add_argument("--report", type=Path, default=ROOT / "Documents" / "Workflow_Check_Report.md")
    args = ap.parse_args()

    print("Starting a throw-away local MongoDB (your Atlas database is not used) ...")
    uri = start_mongo()
    db_name = "postassist_check_" + secrets.token_hex(3)
    storage = Path(tempfile.mkdtemp(prefix="postassist-check-storage-"))
    atexit.register(lambda: shutil.rmtree(storage, ignore_errors=True))
    os.environ.update({   # real environment variables win over backend/.env
        "MONGODB_URI": uri, "MONGODB_DB": db_name, "KPI_MONGODB_DB": db_name + "_kpi",
        "DEMO_SEED": "true", "DEMO_PASSWORD": PASSWORD, "SEED_DEVICE_ID": DEVICE_ID, "SEED_DEVICE_KEY": DEVICE_KEY,
        "JWT_SECRET": "check-" + secrets.token_hex(24), "OUTBOX_WORKER_ENABLED": "false", "NOTIFY_EMAIL_ADAPTER": "file",
        "STORAGE_DIR": str(storage), "PUBLIC_BASE_URL": "http://localhost:5173", "ROUTING_NETWORK": "operational",
        "ROUTING_OBJECTIVE": "shortest_distance", "POSTAL_AUTOLOAD": "true", "RESERVE_DESTINATION_REFERENCE": "true",
        # the KPI desk on its in-memory database, with a known postmaster sign-in (never Atlas)
        "USE_IN_MEMORY_DB": "1", "KPI_MONGODB_URI": "", "POSTMASTER_USERNAME": "postmaster", "POSTMASTER_PASSWORD": DESK_PASSWORD,
    })
    import logging
    logging.disable(logging.WARNING)
    from fastapi.testclient import TestClient

    from regmail.main import app
    started, t0 = datetime.now(timezone.utc), time.perf_counter()
    print("Loading the demo accounts and the postal directory (about a minute) ...")
    with TestClient(app) as c:
        run_checks(c)
    seconds = time.perf_counter() - t0
    args.report.parent.mkdir(parents=True, exist_ok=True)
    write_report(args.report, started, seconds)
    counts = {k: sum(r["status"] == k for r in RESULTS) for k in ("PASS", "FAIL", "SKIP")}
    print(f"\n{counts['PASS']} passed, {counts['FAIL']} failed, {counts['SKIP']} skipped ({len(RESULTS)} steps, {seconds:.0f} s)")
    for r in RESULTS:
        if r["status"] == "FAIL":
            print(f"  FAIL  [{r['section']}] {r['who']}: {r['what']} -- {r['detail']}")
    print(f"Report: {args.report}")
    if args.serve:
        logging.disable(logging.NOTSET)
        import uvicorn

        from regmail.db import get_client
        get_client.cache_clear()   # the check's shutdown closed the shared client; serving needs a fresh one
        os.environ["OUTBOX_WORKER_ENABLED"] = "true"
        print(f"\nTest system running on http://127.0.0.1:{args.serve} with this check's letters.")
        print("Start the web app against it:  .\\start-frontend.ps1 -Http -Api http://127.0.0.1:" + str(args.serve))
        print(f"Every demo account (admin, counter1, counter2, hub1, hub2, hubjaf, hubhok, postman1, postman2, postmanhok,"
              f" pm1, pm2, pmhok) uses the password {PASSWORD}  - press Ctrl+C to stop and delete everything.")
        uvicorn.run(app, host="0.0.0.0", port=args.serve, log_level="warning")
    return 1 if counts["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main())
