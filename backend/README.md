# Backend – FastAPI + MongoDB

Smart Registered Mail Intake and Tracking API (PostAssist LK, IT23324138).

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
cp .env.example .env                       # set MONGODB_URI (Atlas), JWT_SECRET, SEED_DEVICE_KEY, DEMO_PASSWORD
../start-backend.ps1                       # API on port 8000 (-Simulation: demonstration transfer links)
.venv/Scripts/python -m pytest -q regmail/tests    # 93 tests; starts a throw-away local MongoDB, never touches Atlas
```
The database is the one in `MONGODB_URI`; the API does not start a local MongoDB. Postal directory, routing and
handling: [../Documents/Postal_Routing_and_Handling.md](../Documents/Postal_Routing_and_Handling.md).
OpenAPI docs: <http://localhost:8000/docs>. Full instructions: [../Documents/Setup_and_Run_Guide.md](../Documents/Setup_and_Run_Guide.md).

## Layout
```
regmail/                 component 1 (registered mail); the API is started as regmail.main:app
├── main.py              app, CORS, start-up (indexes, demo seed, outbox worker)
├── config.py            settings from environment / .env
├── db.py                MongoDB client (one MONGODB_URI, redacted in logs) and indexes (integrity rules live here)
├── security.py          PBKDF2 passwords, JWT, role guards, device-key auth
├── audit.py             append-only audit log
├── schemas.py           request models (Pydantic)
├── seed.py              demo offices (OSM provenance), users, tariff, policy, device
├── reference/           gazetteer, post offices, vocabulary, 2026 tariff (from Datasets/), postal/ (sourced directory)
├── routers/             auth, intake, items, scans, review, notifications, devices, iot, public, admin, reports,
│                        postal (directory, mappings, connections, rules), handling (receive / dispatch / exceptions)
└── services/
    ├── address/         tokenizer, lexicon, CRF features/parser, normaliser + unsupported-change guard
    ├── ocr/             quality gate, script-ID (ONNX), B1/P1 Tesseract pipelines, handwriting reader (htr.py, ONNX)
    ├── notifications/   templates (EN/SI/TA), adapters (file/SMTP/Resend/SMS stub), outbox worker
    ├── postal/          directory loader, destination resolver, verified-network routing, handling references
    ├── tariff.py        versioned tariff engine with boundary-uncertainty rule
    ├── weighing.py      pairing rules for IoT readings
    ├── state_machine.py mail states, transitions, role permissions
    ├── custody_check.py office custody check (expected office per status)
    ├── scan_events.py   scan decision pipeline + review
    ├── labels.py        Code 128 / QR SVG
    └── item_views.py    staff view vs. redacted public timeline
regmail/models/          trained address CRF, script-ID and handwriting ONNX models (+ metadata)
regmail/tests/           unit tests and end-to-end acceptance tests (T03–T17)
regmail/tools/device_simulator.py  software stand-in for the ESP32 scale + camera
regmail/tools/device_bridge.py     connects a board running a pull sketch (/weight, /tare, /calibrate, /capture)
regmail/tools/import_postal_directory.py  parses the Sri Lanka Post PDFs into regmail/reference/postal (--download, --load)
tools/start_all.ps1        common: starts the API and the web app in separate windows (-Bridge: also the old device bridge)
tools/workflow_check.py    common: checks every sign-in and process of every component on a throw-away database
```

## Key design decisions
* **Atomic event + status + notification** without multi-document transactions: an item document embeds
  its events and outbox, and every change is one `update_one` guarded by `revision` (optimistic concurrency).
* **Idempotency everywhere:** unique `draft_id` (repeated acceptance), unique `weight.placement_key`
  (no reused scale reading), client-generated `event_id` (offline replays), notification de-dup key.
* **Decisions are explainable:** quotes list their lines and tariff version; scan decisions list reasons and the
  office-check rules version.
