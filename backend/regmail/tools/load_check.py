"""Load check (NFR01): how the API behaves when many offices work at once.

    backend\\.venv\\Scripts\\python backend\\tools\\load_check.py                 # 200 letters, 16 parallel clients
    backend\\.venv\\Scripts\\python backend\\tools\\load_check.py --letters 500 --clients 32

Runs the real API (uvicorn, one process, as start-backend.ps1 does) on a throw-away local MongoDB replica set, never
on Atlas, and drives it over HTTP with parallel clients:

  1. registration at the counter (draft -> address -> office -> weight -> charge -> accept), one letter per call chain
  2. dispatch of every letter to the Central Mail Exchange
  3. receipt of every letter at the exchange
  4. read-only lookups, as offices and phones would do all day

For each step it reports throughput and the 50th / 95th / 99th percentile response time. The numbers describe this
laptop and a local database; Atlas over the internet adds network time, which the report says. Report:
ml/reports/load/LOAD_CHECK.md (or --out).
"""
from __future__ import annotations

import argparse
import os
import secrets
import statistics
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
ROOT = BACKEND.parent
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

PASSWORD = "Load#Check12345"
HOKANDARA = {"name": "W. A. Perera", "house_number": "45", "street": "Temple Road", "city": "Hokandara", "postcode": "10118"}
SENDER = {"name": "S. Fernando", "house_number": "3", "street": "Main Street", "city": "Kaduwela", "postcode": "10640"}


def pct(values: list[float], p: float) -> float:
    s = sorted(values)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))] if s else 0.0


class Timer:
    def __init__(self):
        self.lock = threading.Lock()
        self.samples: dict[str, list[float]] = {}
        self.errors: dict[str, int] = {}

    def call(self, name, fn, *args, **kwargs):
        t0 = time.perf_counter()
        r = fn(*args, **kwargs)
        ms = (time.perf_counter() - t0) * 1000
        with self.lock:
            self.samples.setdefault(name, []).append(ms)
            if r.status_code >= 400:
                self.errors[name] = self.errors.get(name, 0) + 1
        return r


def main() -> int:
    ap = argparse.ArgumentParser(description="PostAssist LK load check (throw-away database)")
    ap.add_argument("--letters", type=int, default=200)
    ap.add_argument("--clients", type=int, default=16)
    ap.add_argument("--lookups", type=int, default=1000)
    ap.add_argument("--port", type=int, default=8031)
    ap.add_argument("--out", type=Path, default=ROOT / "ml" / "reports" / "load")
    args = ap.parse_args()

    import workflow_check as wc   # reuses its throw-away MongoDB helper
    print("Starting a throw-away local MongoDB (Atlas is not used) ...")
    uri = wc.start_mongo()
    os.environ.update({"MONGODB_URI": uri, "MONGODB_DB": "postassist_load_" + secrets.token_hex(3),
                       "KPI_MONGODB_DB": "postassist_load_kpi", "DEMO_SEED": "true", "DEMO_PASSWORD": PASSWORD,
                       "JWT_SECRET": "load-" + secrets.token_hex(24), "OUTBOX_WORKER_ENABLED": "false",
                       "NOTIFY_EMAIL_ADAPTER": "file", "STORAGE_DIR": str(Path(os.environ.get("TEMP", "/tmp")) / "pa-load"),
                       "POSTAL_AUTOLOAD": "true", "LOGIN_MAX_FAILURES": "1000"})
    import logging
    logging.disable(logging.WARNING)
    import httpx
    import uvicorn

    from regmail.main import app
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=args.port, log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    base = f"http://127.0.0.1:{args.port}"
    print("Starting the API and loading the postal directory ...")
    for _ in range(240):
        try:
            if httpx.get(base + "/api/health", timeout=2).status_code == 200:
                break
        except httpx.HTTPError:
            pass
        time.sleep(0.5)
    else:
        print("the API did not start")
        return 1

    def token(user):
        r = httpx.post(base + "/api/auth/login", json={"username": user, "password": PASSWORD}, timeout=30)
        return {"Authorization": f"Bearer {r.json()['token']}"}
    counter, hub = token("counter1"), token("hub1")
    timer = Timer()
    client = httpx.Client(base_url=base, timeout=60, limits=httpx.Limits(max_connections=args.clients * 2))

    def register(_):
        d = timer.call("register: create draft", client.post, "/api/intake/drafts", headers=counter).json()["_id"]
        timer.call("register: save address", client.patch, f"/api/intake/drafts/{d}", headers=counter,
                   json={"sender": SENDER, "recipient": HOKANDARA,
                         "notification": {"channel": "none", "contact": "", "language": "en", "updates": "all"}})
        timer.call("register: find delivery office", client.post, f"/api/intake/drafts/{d}/resolve-destination", headers=counter)
        timer.call("register: confirm office", client.post, f"/api/intake/drafts/{d}/destination", headers=counter,
                   json={"office_id": "OF-00628", "reason": ""})
        client.post(f"/api/intake/drafts/{d}/next-office", headers=counter, json={"office_id": "COL-CMX", "source": "manual"})
        client.post(f"/api/intake/drafts/{d}/confirm-fields", headers=counter,
                    json={"confirmed_fields": ["sender", "recipient", "notification"]})
        client.post(f"/api/intake/drafts/{d}/weight/manual", headers=counter,
                    json={"grams": 20, "reason": "load check", "instrument": "test"})
        q = timer.call("register: quote", client.post, f"/api/intake/drafts/{d}/quote", headers=counter, json={}).json()
        r = timer.call("register: accept and pay", client.post, f"/api/intake/drafts/{d}/accept", headers=counter,
                       json={"quote_id": q["quote_id"], "payment": {"method": "cash", "amount_lkr": q["total_lkr"]}})
        return r.json()["item"]["tracking_id"]

    results = {}

    def phase(name, fn, items, workers):
        t0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as ex:
            out = list(ex.map(fn, items))
        results[name] = time.perf_counter() - t0
        return out

    print(f"Registering {args.letters} letters with {args.clients} parallel counters ...")
    tids = phase("registration", register, range(args.letters), args.clients)
    print("Dispatching ...")
    phase("dispatch", lambda t: timer.call("dispatch", client.post, "/api/handling/dispatch", headers=counter,
                                           json={"event_id": uuid.uuid4().hex, "tracking_id": t}), tids, args.clients)
    print("Receiving at the exchange ...")
    phase("receive", lambda t: timer.call("receive", client.post, "/api/handling/receive", headers=hub,
                                          json={"event_id": uuid.uuid4().hex, "tracking_id": t}), tids, args.clients)
    print(f"{args.lookups} lookups ...")
    phase("lookup", lambda i: timer.call("lookup", client.get, f"/api/handling/lookup/{tids[i % len(tids)]}", headers=hub),
          range(args.lookups), args.clients * 2)
    server.should_exit = True

    args.out.mkdir(parents=True, exist_ok=True)
    lines = ["# Load check (NFR01)", "",
             f"Run {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC: {args.letters} letters, {args.clients} parallel clients "
             f"({args.clients * 2} for lookups), one API process, local MongoDB replica set on the same laptop.",
             "Atlas over the internet adds the network round trip to every database call, so expect higher times there.", "",
             "| Step | Calls | Errors | p50 (ms) | p95 (ms) | p99 (ms) |", "|---|---|---|---|---|---|"]
    for name, vals in timer.samples.items():
        lines.append(f"| {name} | {len(vals)} | {timer.errors.get(name, 0)} | {statistics.median(vals):.0f} | "
                     f"{pct(vals, 95):.0f} | {pct(vals, 99):.0f} |")
    lines += ["", "| Phase | Wall time (s) | Throughput |", "|---|---|---|"]
    per = {"registration": args.letters, "dispatch": args.letters, "receive": args.letters, "lookup": args.lookups}
    for name, secs in results.items():
        unit = "letters/s" if name == "registration" else "calls/s"
        lines.append(f"| {name} | {secs:.1f} | {per[name] / secs:.1f} {unit} |")
    (args.out / "LOAD_CHECK.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    wc.stop_mongo()
    return 1 if timer.errors else 0


if __name__ == "__main__":
    sys.exit(main())
