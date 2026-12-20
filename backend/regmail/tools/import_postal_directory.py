"""Build the postal office directory from official Sri Lanka Post publications.

    .venv/Scripts/python tools/import_postal_directory.py            # parse + write data files
    .venv/Scripts/python tools/import_postal_directory.py --download # fetch the PDFs first
    .venv/Scripts/python tools/import_postal_directory.py --load     # ...and load them into MongoDB

Sources (see SOURCES below; the PDFs are kept outside the repo in %USERPROFILE%\\PostAssist\\sources\\slpost):

* 2026 "E-Book: Delivery Offices of Postal Department" (epay.slpost.lk) - per mail-closing division:
  controlling post office, its delivery sub post offices (SPO) and non-delivery SPOs.
* 2022 Post Code Directory (slpost.gov.lk) - postcode, English office name, district code, "(S)" = sub office.
  Its Sinhala and Tamil columns use fonts without a usable text mapping, so they cannot be extracted.

Output (backend/regmail/reference/postal/): raw parsed rows of both books, the reconciled office directory,
the permanent office-ID registry (append-only), derived locality -> delivery-office mappings, the import
conflicts and IMPORT_REPORT.md. Nothing here invents transport links: the publications do not describe
which office sends mail to which, so the operational network stays empty until staff verify connections.

Reconciliation rules
* The 2026 e-book is newer: its office classification (controlling / delivery SPO / non-delivery SPO) wins.
  A different 2022 classification is kept as a recorded conflict, never silently overwritten either way.
* Names are matched only on a conservative key (lower case, letters and digits only, doubled letters
  collapsed) inside the same district. Anything looser produces candidates in the report, not merges.
* Postcodes come only from the postcode book (as strings, leading zeros kept). A postcode is not assumed to
  identify one physical office.
* Delivery capability: SPOs as stated by their column. A controlling post office is listed in a book titled
  "Delivery offices" and the book flags its non-delivery exceptions ("- Non Delivery"), so unflagged controlling
  offices are recorded as delivery offices with basis "source_inferred". Offices found only in the 2022 book
  have delivery capability "unknown".
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND))
OUT = BACKEND / "regmail" / "reference" / "postal"
GAZETTEER = BACKEND / "regmail" / "reference" / "lk_localities.csv"
CACHE = Path.home() / "PostAssist" / "sources" / "slpost"
PARSER_VERSION = "postal-import-1.0"

SOURCES = {
    "slpost_delivery_offices_2026": {
        "title": "E Book - Delivery Offices of Postal Department",
        "publisher": "Department of Posts, Sri Lanka",
        "url": "https://epay.slpost.lk/document/E%20BOOK%20-DELIVERY%20OFFICES.pdf",
        "file": CACHE / "delivery_offices_2026" / "E_BOOK_DELIVERY_OFFICES.pdf",
        "edition": "2026 (PDF created 2026-12-01)",
    },
    "slpost_postcode_book_2022": {
        "title": "Post Code Directory",
        "publisher": "Department of Posts, Sri Lanka",
        "url": "https://www.slpost.gov.lk/wp-content/uploads/2022/11/POST-CODE-BOOK-.pdf",
        "file": CACHE / "postcode_book_2022" / "POST-CODE-BOOK-.pdf",
        "edition": "2022 (PDF created 2022-09-29)",
    },
    "slpost_addressing_guidelines": {
        "title": "Sending and receiving mail (addressing guidelines)",
        "publisher": "Department of Posts, Sri Lanka",
        "url": "https://slpost.gov.lk/services/sending-and-receiving-mail/",
        "edition": "web page, footer 'Last Updated: 2026-12-06'",
    },
    "slpost_registered_mail": {
        "title": "Registered mail",
        "publisher": "Department of Posts, Sri Lanka",
        "url": "https://slpost.gov.lk/domestic-mail/registered-mail/",
        "edition": "web page, footer 'Last Updated: 2026-12-06'",
    },
}

# District codes used by the postcode book. The code -> district reading is inferred from the entries
# (e.g. every CO entry is in Colombo District); the book's own legend is an image and was not extracted.
DISTRICTS = {
    "CO": "Colombo", "GQ": "Gampaha", "KT": "Kalutara", "KY": "Kandy", "MT": "Matale", "NW": "Nuwara Eliya",
    "RN": "Ratnapura", "KE": "Kegalle", "BD": "Badulla", "MJ": "Monaragala", "GL": "Galle", "MH": "Matara",
    "HB": "Hambantota", "TC": "Trincomalee", "BC": "Batticaloa", "APR": "Ampara", "AR": "Ampara",
    "AD": "Anuradhapura", "PR": "Polonnaruwa", "JA": "Jaffna", "KO": "Kilinochchi", "VA": "Vavuniya",
    "MB": "Mannar", "MP": "Mullaitivu", "KG": "Kurunegala", "PX": "Puttalam",
    "WP": "Western Province (code WP; district not stated)",
}
# e-book division -> district codes it may contain (for matching against the postcode book)
DIVISION_DISTRICT = {
    "COLOMBO": ["CO"], "GAMPAHA": ["GQ", "WP"], "KALUTARA": ["KT", "WP"], "KANDY": ["KY"], "MATALE": ["MT"],
    "NUWARAELIYA": ["NW"], "RATHNAPURA": ["RN"], "KEGALLE": ["KE"], "BADULLA": ["BD"], "MONARAGALA": ["MJ"],
    "GALLE": ["GL"], "MATARA": ["MH"], "HAMBANTOTA": ["HB"], "TRINCOMALEE": ["TC"], "BATTICALOA": ["BC"],
    "AMPARA": ["APR", "AR"], "ANURADHAPURA": ["AD"], "POLONNARUWA": ["PR"], "JAFFNA": ["JA"],
    "KILINOCHCHI": ["KO"], "VAVUNIYA": ["VA"], "MANNAR": ["MB"], "MULLAITIVU": ["MP"], "KURUNEGALA": ["KG"],
    "PUTTALAM": ["PX"],
}
# Existing seeded offices keep their IDs (users and items refer to them).
SEED_LINKS = {
    "MLB-PO": ("COLOMBO NORTH", "malabe"), "KDW-PO": ("COLOMBO NORTH", "kaduwela"),
    "COL-GPO": ("COLOMBO NORTH", "generalpostofice"), "KDY-PC": ("KANDY NORTH", "kandy"),
    "JAF-HPO": ("JAFFNA", "jafna"),
}
# Localities that must never be routed automatically until staff establish their delivery office.
CURATED_UNRESOLVED = [
    {"name_en": "Vidyala Junction", "kind": "junction",
     "note": "A junction/landmark name, not a post office. Its delivery office has not been established; "
             "staff must select the delivery office and record the evidence."},
]

HEADER = ("CONTROLLING POST\nOFFICE", "CONTROLLING POST OFFICE", "NON DELIVERY SPO", "DELIVERY SPO")
CLOSED_RE = re.compile(r"\(?\s*(?:temp\w*|tem)\.?\s*closed\s*\)?", re.I)
NON_DELIVERY_RE = re.compile(r"[\s-]*\(?\s*non\s*-?\s*delivery\s*\)?\s*$", re.I)
DELIVERY_RE = re.compile(r"\(\s*delivery\s*\)\s*$", re.I)
POSTCODE_LINE = re.compile(r"^(\d{5})\s+(.+?)\s*(?:\(+\s*|\s)([A-Z]{2,3})\s*\)\s*(\(\s*S\s*\))?")


# --------------------------------------------------------------------------- helpers
def key(name: str) -> str:
    """Conservative matching key: letters/digits only, lower case, doubled letters collapsed."""
    k = re.sub(r"[^a-z0-9]", "", (name or "").lower())
    return re.sub(r"(.)\1+", r"\1", k)


def display(name: str) -> str:
    words = name.split()
    out = []
    for w in words:
        out.append(w if (w.isupper() and len(w) <= 3 and w not in ("NEW", "OLD")) else w[:1].upper() + w[1:].lower())
    return " ".join(out)


def clean_cell(cell: str | None) -> str:
    text = " ".join((cell or "").replace("\n", " ").split())
    return "" if text in ("-", "–") else text


def parse_name(raw: str) -> dict:
    notes, status, capability = [], "open", None
    name = raw
    if CLOSED_RE.search(name):
        name = CLOSED_RE.sub("", name)
        status = "temporarily_closed"
        notes.append("marked temporarily closed in the source")
    if NON_DELIVERY_RE.search(name):
        name = NON_DELIVERY_RE.sub("", name)
        capability = "non_delivery"
        notes.append("marked non-delivery in the source")
    elif DELIVERY_RE.search(name):
        name = DELIVERY_RE.sub("", name)
        capability = "delivery"
        notes.append("marked delivery in the source")
    name = " ".join(name.strip(" -/").split())
    return {"name": name, "status": status, "capability": capability, "notes": notes}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def download(src: dict) -> None:
    path: Path = src["file"]
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"downloading {src['url']}")
    with urllib.request.urlopen(src["url"], timeout=120) as r, path.open("wb") as f:
        f.write(r.read())


# --------------------------------------------------------------------------- parsers
def parse_ebook(path: Path) -> tuple[list[dict], list[dict]]:
    import pdfplumber
    rows, anomalies = [], []
    division, controlling = None, None
    with pdfplumber.open(path) as pdf:
        for index, page in enumerate(pdf.pages):
            text = (page.extract_text() or "").splitlines()
            first = text[0].strip() if text else ""
            if first.upper().startswith("MAIL CLOSING"):
                new_division = first.split("-", 1)[1].strip().upper()
                if new_division != division:
                    division, controlling = new_division, None
            if division is None:
                continue
            for table in page.extract_tables():
                for r_index, row in enumerate(table):
                    cells = [c if c is not None else "" for c in row]
                    if len(cells) == 4:
                        number, cells = cells[0], cells[1:]
                        if number and not re.fullmatch(r"[\d\s]+", number):
                            anomalies.append({"page": index + 1, "issue": "text in the number column",
                                              "cell_text": clean_cell(number), "row": " | ".join(map(clean_cell, cells))})
                    elif len(cells) != 3:
                        anomalies.append({"page": index + 1, "issue": f"unexpected {len(cells)}-column row",
                                          "cell_text": "", "row": " | ".join(map(clean_cell, cells))})
                        continue
                    if any(c.startswith(HEADER) for c in cells if c):
                        stripped = []
                        for c in cells:
                            for h in HEADER:
                                if c.startswith(h):
                                    c = c[len(h):]
                                    break
                            stripped.append(c)
                        cells = stripped
                    ctrl, deliv, nondeliv = (clean_cell(c) for c in cells)
                    if ctrl:
                        parsed = parse_name(ctrl)
                        controlling = parsed["name"]
                        rows.append({"division": division, "page": index + 1, "role": "controlling_post_office",
                                     "controlling_office": controlling, "cell_text": ctrl, **parsed})
                    for role, cell in (("delivery_spo", deliv), ("non_delivery_spo", nondeliv)):
                        if not cell:
                            continue
                        if controlling is None:
                            anomalies.append({"page": index + 1, "issue": "SPO before any controlling office",
                                              "cell_text": cell, "row": ""})
                            continue
                        for part in [p for p in cell.split("/") if p.strip()]:
                            parsed = parse_name(part)
                            if parsed["name"]:
                                rows.append({"division": division, "page": index + 1, "role": role,
                                             "controlling_office": controlling, "cell_text": cell, **parsed})
    return rows, anomalies


def parse_postcode_book(path: Path) -> tuple[list[dict], list[dict]]:
    import pdfplumber
    rows, rejected = [], []
    with pdfplumber.open(path) as pdf:
        for index, page in enumerate(pdf.pages):
            for line in (page.extract_text() or "").splitlines():
                m = POSTCODE_LINE.match(line)
                if m:
                    rows.append({"postcode": m.group(1), "name": " ".join(m.group(2).split()),
                                 "district_code": m.group(3), "sub_office": bool(m.group(4)), "page": index + 1})
                elif line.strip() and "Post Code Directory Page" not in line:
                    rejected.append({"page": index + 1, "line": line[:80]})
    return rows, rejected


def load_gazetteer() -> dict[tuple[str, str], dict]:
    out = {}
    with GAZETTEER.open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["postcode"]:
                out[(row["postcode"], key(row["name_en"]))] = row
    return out


# --------------------------------------------------------------------------- registry
REGISTRY_FIELDS = ["office_id", "office_code", "identity_key", "assigned_on", "note"]
CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def load_registry() -> list[dict]:
    path = OUT / "office_registry.csv"
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def new_code(identity: str, used: set[str]) -> str:
    salt = 0
    while True:
        digest = hashlib.sha256(f"{identity}#{salt}".encode()).digest()
        value = int.from_bytes(digest[:4], "big")
        body = "".join(CODE_ALPHABET[(value >> (5 * i)) & 31] for i in range(4))
        code = f"PA-{body}"
        if code not in used:
            return code
        salt += 1


# --------------------------------------------------------------------------- reconciliation
def reconcile(ebook: list[dict], postcodes: list[dict], gazetteer: dict, today: str):
    conflicts: list[dict] = []
    offices: dict[str, dict] = {}   # identity -> office
    ref = lambda sid, **kw: {"source_id": sid, **kw}  # noqa: E731

    # 1. e-book offices (newest classification)
    by_div_name: dict[tuple[str, str], list[dict]] = defaultdict(list)
    ctrl_identity: dict[tuple[str, str], str] = {}
    for row in ebook:
        by_div_name[(row["division"], key(row["name"]))].append(row)
    for (division, k), group in by_div_name.items():
        roles = {r["role"] for r in group}
        ctrl_names = {r["controlling_office"] for r in group if r["role"] != "controlling_post_office"}
        base = group[0]
        identity_parts = [division.split()[0], k]
        if len(ctrl_names) > 1 and "controlling_post_office" not in roles:
            # the same SPO name under two controlling offices: keep them apart
            for ctrl in sorted(ctrl_names):
                sub = [r for r in group if r["controlling_office"] == ctrl]
                identity = f"{division.split()[0]}:{k}@{key(ctrl)}"
                offices[identity] = office_from_rows(identity, sub, conflicts)
            continue
        identity = ":".join(identity_parts)
        if identity in offices:   # same name in two divisions of one district, e.g. Kandy North/South
            identity = f"{identity}#{key(division)}"
        offices[identity] = office_from_rows(identity, group, conflicts)
        if "controlling_post_office" in roles:
            ctrl_identity[(division, k)] = identity
    for office in offices.values():
        ck = office.pop("_ctrl_key", None)
        office["controlling_office_identity"] = ctrl_identity.get(ck, "") if ck else ""
        if ck and not office["controlling_office_identity"]:
            conflicts.append({"office": office["identity"], "type": "controlling_office_unmatched",
                              "detail": f"controlling office '{ck[1]}' of {office['name_en']} not found in {ck[0]}"})

    # 2. attach postcodes (2022) - same district, conservative key
    pc_by_key: dict[str, list[dict]] = defaultdict(list)
    for row in postcodes:
        pc_by_key[key(row["name"])].append(row)
    matched_pc: set[int] = set()
    for office in offices.values():
        codes = DIVISION_DISTRICT.get(office["mail_closing_division"].split()[0].upper(), [])
        candidates = [r for r in pc_by_key.get(key(office["name_en"]), []) if r["district_code"] in codes]
        if not candidates:
            continue
        if len(candidates) > 1:
            conflicts.append({"office": office["identity"], "type": "postcode_ambiguous",
                              "detail": "several postcode-book entries share this name in the district: "
                                        + ", ".join(f"{c['postcode']} {c['name']}" for c in candidates)})
            continue
        pc = candidates[0]
        matched_pc.add(id(pc))
        apply_postcode(office, pc, conflicts)

    # 3. offices only in the 2022 book
    for pc in postcodes:
        if id(pc) in matched_pc:
            continue
        identity = f"PC:{pc['district_code']}:{key(pc['name'])}"
        if identity in offices:
            identity += f"#{pc['postcode']}"
        office = {
            "identity": identity, "name_en": display(pc["name"]), "name_source": pc["name"], "aliases": [],
            "office_type": "sub_post_office" if pc["sub_office"] else "post_office",
            "office_class": "postcode_book_sub_office" if pc["sub_office"] else "postcode_book_post_office",
            "delivery_capability": "unknown",
            "delivery_basis": "only in the 2022 postcode book, which does not state delivery capability",
            "operational_status": "unknown", "mail_closing_division": "", "controlling_office_identity": "",
            "controlling_basis": "", "postcode": "", "postcode_source": "", "district_code": pc["district_code"],
            "verification_status": "postcode_book_only", "notes": ["not listed in the 2026 delivery-office e-book"],
            "sources": [ref("slpost_postcode_book_2022", page=pc["page"], text=pc["name"])],
        }
        apply_postcode(office, pc, conflicts)
        offices[identity] = office

    # 4. Sinhala/Tamil names from the gazetteer (not from Sri Lanka Post - recorded as such)
    for office in offices.values():
        g = gazetteer.get((office["postcode"], key(office["name_en"]))) if office["postcode"] else None
        office["name_si"] = g["name_si"] if g else ""
        office["name_ta"] = g["name_ta"] if g else ""
        office["names_si_ta_source"] = "lk_localities gazetteer (unverified)" if g else ""
        office["district"] = DISTRICTS.get(office["district_code"], "") if office["district_code"] else ""
    return offices, conflicts


def office_from_rows(identity: str, rows: list[dict], conflicts: list[dict]) -> dict:
    roles = Counter(r["role"] for r in rows)
    base = rows[0]
    notes = sorted({n for r in rows for n in r["notes"]})
    status = "temporarily_closed" if any(r["status"] == "temporarily_closed" for r in rows) else "open"
    capability, basis = None, ""
    explicit = {r["capability"] for r in rows if r["capability"]}
    if "controlling_post_office" in roles:
        office_class, office_type = "controlling_post_office", "post_office"
        if explicit == {"non_delivery"}:
            capability, basis = "non_delivery", "controlling office marked '- Non Delivery' in the 2026 e-book"
        else:
            capability = "delivery"
            basis = ("controlling office marked '(DELIVERY)'" if explicit == {"delivery"} else
                     "listed as a controlling office in the 2026 'Delivery Offices' e-book without a non-delivery mark")
    elif set(roles) == {"delivery_spo"}:
        office_class, office_type, capability = "delivery_spo", "sub_post_office", "delivery"
        basis = "listed in the 'Delivery SPO' column of the 2026 e-book"
    elif set(roles) == {"non_delivery_spo"}:
        office_class, office_type, capability = "non_delivery_spo", "sub_post_office", "non_delivery"
        basis = "listed in the 'Non delivery SPO' column of the 2026 e-book"
    else:
        office_class, office_type, capability = "sub_post_office", "sub_post_office", "conflict"
        basis = "listed in more than one column of the 2026 e-book"
        conflicts.append({"office": identity, "type": "classification_conflict",
                          "detail": f"{base['name']}: listed as " + " and ".join(sorted(roles)) + " under "
                                    + ", ".join(sorted({r['controlling_office'] for r in rows}))})
    ctrl = next((r["controlling_office"] for r in rows if r["role"] != "controlling_post_office"), "")
    if "controlling_post_office" in roles:
        ctrl = ""
        others = [r for r in rows if r["role"] != "controlling_post_office"]
        if any(key(r["controlling_office"]) == key(base["name"]) for r in others):
            notes.append("also listed as an SPO of itself")
        if any(key(r["controlling_office"]) != key(base["name"]) for r in others):
            conflicts.append({"office": identity, "type": "classification_conflict",
                              "detail": f"{base['name']}: listed as a controlling office and also as an SPO of "
                                        + ", ".join(sorted({r['controlling_office'] for r in others}))})
    return {
        "identity": identity, "name_en": display(base["name"]), "name_source": base["name"], "aliases": [],
        "office_type": office_type, "office_class": office_class, "delivery_capability": capability,
        "delivery_basis": basis, "operational_status": status, "mail_closing_division": display(base["division"]),
        "_ctrl_key": (base["division"], key(ctrl)) if ctrl else None,
        "controlling_basis": "listed under this controlling post office in the 2026 e-book (administrative; "
                             "not evidence of a transport connection)" if ctrl else "",
        "postcode": "", "postcode_source": "", "district_code": "",
        "verification_status": "source_listed" if capability not in ("conflict",) else "conflict",
        "notes": notes,
        "sources": [{"source_id": "slpost_delivery_offices_2026", "page": r["page"], "column": r["role"],
                     "text": r["cell_text"]} for r in rows],
    }


def apply_postcode(office: dict, pc: dict, conflicts: list[dict]) -> None:
    office["postcode"] = pc["postcode"]
    office["postcode_source"] = f"slpost_postcode_book_2022 p.{pc['page']}"
    office["district_code"] = pc["district_code"]
    if office["name_source"] != pc["name"] and key(office["name_source"]) == key(pc["name"]):
        alias = display(pc["name"])
        if alias != office["name_en"]:
            office["aliases"].append(alias)
    if office["office_class"].startswith("postcode_book"):
        return
    office["sources"].append({"source_id": "slpost_postcode_book_2022", "page": pc["page"], "text": pc["name"]})
    book_sub = pc["sub_office"]
    if office["office_class"] == "controlling_post_office" and book_sub:
        conflicts.append({"office": office["identity"], "type": "classification_changed",
                          "detail": f"{office['name_en']}: controlling post office in 2026 e-book, sub office (S) in "
                                    "2022 postcode book - 2026 classification kept"})
    elif office["office_type"] == "sub_post_office" and not book_sub and office["office_class"] != "sub_post_office":
        conflicts.append({"office": office["identity"], "type": "classification_changed",
                          "detail": f"{office['name_en']}: sub post office in 2026 e-book, post office (no S) in "
                                    "2022 postcode book - 2026 classification kept"})


# --------------------------------------------------------------------------- main build
def build(args) -> dict:
    for sid, src in SOURCES.items():
        if "file" in src and (args.download or not src["file"].exists()):
            if not args.download:
                sys.exit(f"{src['file']} is missing; run with --download")
            download(src)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    ebook, ebook_anomalies = parse_ebook(SOURCES["slpost_delivery_offices_2026"]["file"])
    postcodes, pc_rejected = parse_postcode_book(SOURCES["slpost_postcode_book_2022"]["file"])
    offices, conflicts = reconcile(ebook, postcodes, load_gazetteer(), today)

    # seeded offices keep their IDs; the rest get permanent IDs from the registry
    registry = load_registry()
    by_identity = {r["identity_key"]: r for r in registry}
    used_codes = {r["office_code"] for r in registry}
    used_ids = {r["office_id"] for r in registry}
    seed_identity = {}
    for office_id, (division, k) in SEED_LINKS.items():
        seed_identity[f"{division.split()[0]}:{k}"] = office_id
    next_no = max([int(r["office_id"][3:]) for r in registry if r["office_id"].startswith("OF-")] or [0]) + 1
    for identity in sorted(offices):
        if identity in by_identity:
            continue
        office_id = seed_identity.get(identity)
        note = "existing seeded office" if office_id else ""
        if office_id is None:
            office_id = f"OF-{next_no:05d}"
            next_no += 1
        if office_id in used_ids:
            continue
        code = new_code(identity, used_codes)
        used_codes.add(code)
        used_ids.add(office_id)
        row = {"office_id": office_id, "office_code": code, "identity_key": identity, "assigned_on": today, "note": note}
        registry.append(row)
        by_identity[identity] = row
    # the mail exchange is not in either book; it keeps its seeded record
    if not any(r["office_id"] == "COL-CMX" for r in registry):
        code = new_code("SEED:COL-CMX", used_codes)
        registry.append({"office_id": "COL-CMX", "office_code": code, "identity_key": "SEED:COL-CMX",
                         "assigned_on": today, "note": "seeded mail exchange; not in either directory"})

    id_of = {identity: by_identity[identity]["office_id"] for identity in offices}
    code_of = {r["office_id"]: r["office_code"] for r in registry}
    missing_seed = [oid for oid in SEED_LINKS if oid not in id_of.values()]

    office_rows = []
    for identity, o in sorted(offices.items(), key=lambda kv: id_of[kv[0]]):
        oid = id_of[identity]
        ctrl = id_of.get(o["controlling_office_identity"], "") if o["controlling_office_identity"] else ""
        if o["controlling_office_identity"] and not ctrl:
            conflicts.append({"office": identity, "type": "controlling_office_unmatched",
                              "detail": f"controlling office {o['controlling_office_identity']} not found"})
        office_rows.append({
            "office_id": oid, "office_code": code_of[oid], "name_en": o["name_en"], "name_si": o["name_si"],
            "name_ta": o["name_ta"], "names_si_ta_source": o["names_si_ta_source"], "name_source": o["name_source"],
            "aliases": "|".join(o["aliases"]), "office_type": o["office_type"], "office_class": o["office_class"],
            "delivery_capability": o["delivery_capability"], "delivery_basis": o["delivery_basis"],
            "operational_status": o["operational_status"], "postcode": o["postcode"],
            "postcode_source": o["postcode_source"], "controlling_office_id": ctrl,
            "controlling_basis": o["controlling_basis"], "mail_closing_division": o["mail_closing_division"],
            "district_code": o["district_code"], "district": o["district"],
            "verification_status": o["verification_status"], "notes": "; ".join(o["notes"]),
            "sources": json.dumps(o["sources"], ensure_ascii=False), "identity_key": identity,
        })
    for c in conflicts:
        c["office_id"] = id_of.get(c["office"], "")

    # locality -> delivery office mappings
    mappings = derive_mappings(office_rows, today)

    # files
    OUT.mkdir(parents=True, exist_ok=True)
    write_csv(OUT / "slpost_delivery_offices_2026_rows.csv", ebook,
              ["division", "page", "role", "controlling_office", "name", "status", "capability", "cell_text"])
    write_csv(OUT / "slpost_postcodes_2022_rows.csv", postcodes, ["postcode", "name", "district_code", "sub_office", "page"])
    write_csv(OUT / "postal_offices.csv", office_rows, list(office_rows[0].keys()))
    write_csv(OUT / "office_registry.csv", sorted(registry, key=lambda r: r["office_id"]), REGISTRY_FIELDS)
    write_csv(OUT / "locality_mappings.csv", mappings, list(mappings[0].keys()))
    write_csv(OUT / "import_conflicts.csv", conflicts, ["office_id", "office", "type", "detail"])
    write_csv(OUT / "ebook_parse_anomalies.csv", ebook_anomalies, ["page", "issue", "cell_text", "row"])

    sources_out = {}
    for sid, src in SOURCES.items():
        entry = {k: v for k, v in src.items() if k != "file"}
        if "file" in src:
            entry.update(sha256=sha256(src["file"]), bytes=src["file"].stat().st_size,
                         local_copy=str(src["file"]).replace(str(Path.home()), "%USERPROFILE%"))
        sources_out[sid] = entry
    report = {
        "parser_version": PARSER_VERSION, "imported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": sources_out,
        "counts": {
            "ebook_rows": len(ebook), "postcode_book_rows": len(postcodes), "offices_total": len(office_rows),
            "by_class": dict(Counter(r["office_class"] for r in office_rows)),
            "by_delivery_capability": dict(Counter(r["delivery_capability"] for r in office_rows)),
            "with_postcode": sum(1 for r in office_rows if r["postcode"]),
            "ebook_offices_without_postcode": sum(1 for r in office_rows if not r["postcode"]),
            "postcode_book_only": sum(1 for r in office_rows if r["verification_status"] == "postcode_book_only"),
            "temporarily_closed": sum(1 for r in office_rows if r["operational_status"] == "temporarily_closed"),
            "divisions": len({r["mail_closing_division"] for r in office_rows if r["mail_closing_division"]}),
            "conflicts": dict(Counter(c["type"] for c in conflicts)),
            "parse_anomalies": len(ebook_anomalies), "postcode_lines_rejected": len(pc_rejected),
            "locality_mappings": dict(Counter(m["status"] for m in mappings)),
            "registry_size": len(registry),
        },
        "seed_offices_not_found": missing_seed,
        "postcode_lines_rejected": pc_rejected[:50],
    }
    (OUT / "sources.json").write_text(json.dumps(sources_out, indent=2, ensure_ascii=False), encoding="utf-8")
    (OUT / "import_summary.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    write_report(report, office_rows, conflicts, ebook_anomalies)
    return report


def derive_mappings(office_rows: list[dict], today: str) -> list[dict]:
    by_id = {r["office_id"]: r for r in office_rows}
    out = []
    for r in office_rows:
        if r["delivery_capability"] == "non_delivery" and r["controlling_office_id"]:
            ctrl = by_id[r["controlling_office_id"]]
            out.append({
                "mapping_id": f"LM-{r['office_id']}", "name_en": r["name_en"], "name_si": r["name_si"],
                "name_ta": r["name_ta"], "kind": "non_delivery_office_area", "postcode": r["postcode"],
                "district_code": r["district_code"], "named_office_id": r["office_id"],
                "delivery_office_id": ctrl["office_id"], "status": "inferred",
                "basis": f"{r['name_en']} is a non-delivery SPO listed under {ctrl['name_en']} in the 2026 e-book; "
                         "that the controlling office delivers its area is an inference - confirm before routing",
                "source_id": "slpost_delivery_offices_2026", "created_on": today})
    for c in CURATED_UNRESOLVED:
        out.append({"mapping_id": "LM-CUR-" + key(c["name_en"]).upper()[:16], "name_en": c["name_en"], "name_si": "",
                    "name_ta": "", "kind": c["kind"], "postcode": "", "district_code": "", "named_office_id": "",
                    "delivery_office_id": "", "status": "unresolved", "basis": c["note"], "source_id": "curated",
                    "created_on": today})
    return out


def write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def write_report(report: dict, offices: list[dict], conflicts: list[dict], anomalies: list[dict]) -> None:
    c = report["counts"]
    lines = [
        "# Postal directory import report", "",
        f"Generated by `backend/regmail/tools/import_postal_directory.py` ({report['parser_version']}) on "
        f"{report['imported_at']}. Regenerate rather than edit by hand.", "",
        "## Sources", "",
        "| Source | Edition | SHA-256 | URL |", "|---|---|---|---|",
    ]
    for sid, s in report["sources"].items():
        lines.append(f"| {s['title']} | {s['edition']} | {s.get('sha256', '-')[:16]}… | {s['url']} |")
    lines += [
        "", "## Counts", "",
        f"* 2026 e-book rows parsed: **{c['ebook_rows']}** across **{c['divisions']}** mail-closing divisions "
        "(pages 3-79; pages 80-129 of the PDF are blank).",
        f"* 2022 postcode-book entries parsed: **{c['postcode_book_rows']}** (rejected lines: {c['postcode_lines_rejected']}).",
        f"* Offices in the reconciled directory: **{c['offices_total']}** "
        f"(plus the seeded Central Mail Exchange, which is in neither book).",
        f"* By class: " + ", ".join(f"{k} {v}" for k, v in sorted(c["by_class"].items())),
        f"* Delivery capability: " + ", ".join(f"{k} {v}" for k, v in sorted(c["by_delivery_capability"].items())),
        f"* With a postcode: {c['with_postcode']}; e-book offices with no postcode-book match: "
        f"{c['ebook_offices_without_postcode']}; offices only in the 2022 book: {c['postcode_book_only']}.",
        f"* Marked temporarily closed: {c['temporarily_closed']}.",
        f"* Locality mappings: " + ", ".join(f"{k} {v}" for k, v in sorted(c["locality_mappings"].items())),
        f"* Conflicts: " + (", ".join(f"{k} {v}" for k, v in sorted(c["conflicts"].items())) or "none"),
        f"* Table rows the parser could not place cleanly: {c['parse_anomalies']} (see `ebook_parse_anomalies.csv`).",
        "", "## Completeness", "",
        "This is **not** a verified complete national dataset. The e-book has no postcodes and the postcode book is "
        "from 2022; offices opened, closed or renamed since then, Colombo P.O. Box ranges and offices whose spelling "
        "differs between the two books are listed below as unmatched. Sinhala and Tamil names come from the "
        "project's gazetteer (`lk_localities.csv`), not from Sri Lanka Post: the postcode book's Sinhala/Tamil "
        "columns use fonts without a text mapping and could not be extracted.",
        "", "## Not established by these sources", "",
        "* **Transport connections.** Neither publication says which office dispatches to which. No operational "
        "connection was imported; `postal_connections` starts empty and every operational route is "
        "`ROUTE_REVIEW_REQUIRED` until staff add verified connections.",
        "* **Distances, schedules, mandatory sorting hubs** - none published in these sources.",
        "* **Delivery responsibility for non-delivery SPO areas.** Mapped to the controlling office with status "
        "`inferred`; staff must confirm each before it is used without review.",
        "* **Office coordinates.** Not in either book.",
        "", "## Conflicts (first 60)", "", "| Office | Type | Detail |", "|---|---|---|",
    ]
    for cf in conflicts[:60]:
        lines.append(f"| {cf.get('office_id') or cf['office']} | {cf['type']} | {cf['detail']} |")
    if len(conflicts) > 60:
        lines.append(f"| … | | {len(conflicts) - 60} more in `import_conflicts.csv` |")
    unmatched = [o for o in offices if not o["postcode"] and o["office_class"] in ("controlling_post_office", "delivery_spo")]
    lines += ["", f"## Delivery offices without a postcode-book match ({len(unmatched)}; first 80)", "",
              ", ".join(f"{o['name_en']} ({o['mail_closing_division']})" for o in unmatched[:80])]
    lines += ["", "## Parse anomalies", "", "| Page | Issue | Cell | Row |", "|---|---|---|---|"]
    for a in anomalies:
        lines.append(f"| {a['page']} | {a['issue']} | {a['cell_text']} | {a['row']} |")
    (OUT / "IMPORT_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--download", action="store_true", help="download the source PDFs again")
    p.add_argument("--load", action="store_true", help="load the result into MongoDB (MONGODB_URI)")
    args = p.parse_args()
    report = build(args)
    print(json.dumps(report["counts"], indent=2))
    if report["seed_offices_not_found"]:
        print("WARNING seeded offices not matched:", report["seed_offices_not_found"])
    if args.load:
        from regmail.db import get_db
        from regmail.services.postal.directory import load_directory
        print(load_directory(get_db()))


if __name__ == "__main__":
    main()
