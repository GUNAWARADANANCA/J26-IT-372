"""Train and evaluate the next-office suggestion model from real dispatch decisions.

    backend/.venv/Scripts/python ml/next_office/train_next_office.py              # evaluate on the dispatch history
    backend/.venv/Scripts/python ml/next_office/train_next_office.py --apply      # ...and rebuild the live model
    backend/.venv/Scripts/python ml/next_office/train_next_office.py --csv decisions.csv
    backend/.venv/Scripts/python ml/next_office/train_next_office.py --export decisions.csv

What it learns: for a letter at office A going to final office F, which office staff send it to next.
The model (backend/regmail/services/postal/next_office.py) counts staff decisions per from-office at three levels
of the final office - the office itself, its mail-closing division, its district - and suggests the most
frequent one at the most specific level that has data. "Straight to the delivery office" is learned as DIRECT.

Data: every dispatch recorded in the system (Receive & dispatch page / mobile app) is one example. The live
server already learns online after each dispatch; this script rebuilds the same counts from scratch (--apply)
and measures how good the suggestions are on the most recent decisions (time-ordered split, no shuffling):
  * top-1 / top-3 accuracy of the model on held-out decisions,
  * the baseline "always send straight to the delivery office",
  * how often staff accepted the suggestion shown at dispatch time (logged with each dispatch).
No synthetic data is used: until offices have dispatched letters there is nothing to learn, and the report says so.

CSV columns (for --csv / --export): at, from_office_id, final_office_id, next_office_id[, suggested_next_office_id]
Reports: ml/reports/next_office/next_office_model.json and .md
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "ml"))

from regmail.services.postal.next_office import NextOfficeModel  # noqa: E402
from common.paths import REPORTS, ensure  # noqa: E402

OUT = REPORTS / "next_office"
OFFICE_CSV = ROOT / "backend" / "regmail" / "reference" / "postal" / "postal_offices.csv"


def offices_from_directory() -> dict[str, dict]:
    """Office metadata (division, district) from the sourced directory, for CSV input without a database."""
    out = {}
    with OFFICE_CSV.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            out[r["office_id"]] = {"_id": r["office_id"], "name": r["name_en"],
                                   "mail_closing_division": r["mail_closing_division"], "district": r["district"]}
    return out


def from_csv(path: Path) -> list[dict]:
    offices = offices_from_directory()
    rows = []
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            final = offices.get(r["final_office_id"]) or {"_id": r["final_office_id"]}
            at = datetime.fromisoformat(r["at"]) if r.get("at") else None
            rows.append({"at": at, "from_office_id": r["from_office_id"], "final_office_id": r["final_office_id"],
                         "next_office_id": r["next_office_id"], "final_office": final,
                         "suggested_next_office_id": r.get("suggested_next_office_id") or None})
    rows.sort(key=lambda r: (r["at"] is None, r["at"] or datetime.min.replace(tzinfo=timezone.utc)))
    return rows


def evaluate(decisions: list[dict], test_share: float = 0.2) -> dict:
    n = len(decisions)
    report: dict = {"decisions": n, "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "model": "frequency classifier with back-off (office -> division -> district), DIRECT token"}
    shown = [d for d in decisions if d.get("suggested_next_office_id")]
    if shown:
        report["live_suggestion_acceptance"] = round(
            sum(d["suggested_next_office_id"] == d["next_office_id"] for d in shown) / len(shown), 3)
        report["live_suggestions_logged"] = len(shown)
    report["direct_share"] = round(sum(d["next_office_id"] == d["final_office_id"] for d in decisions) / n, 3) if n else None
    known = [d for d in decisions if d.get("outcome") in ("arrived_as_sent", "misrouted")]
    if known:   # staff choices are not always right: a letter received somewhere else was mis-sent
        report["misrouted_share"] = round(sum(d["outcome"] == "misrouted" for d in known) / len(known), 3)
        report["outcome_known"] = len(known)
    # learn only from decisions that were not shown to be wrong
    decisions = [d for d in decisions if d.get("outcome") != "misrouted"]
    n = len(decisions)
    if n < 10:
        report["evaluation"] = None
        report["note"] = ("Too few dispatch decisions to evaluate (need at least 10). The live system still "
                          "suggests 'straight to the delivery office' and learns from every dispatch.")
        return report
    cut = max(1, int(round(n * (1 - test_share))))
    train, test = decisions[:cut], decisions[cut:]
    model = NextOfficeModel().fit(train)
    top1 = top3 = base = covered = 0
    by_level: dict[str, int] = {}
    for d in test:
        ranked, level = model.rank(d["from_office_id"], d["final_office"], k=3)
        top1 += ranked[0] == d["next_office_id"]
        top3 += d["next_office_id"] in ranked
        base += d["next_office_id"] == d["final_office_id"]
        covered += level is not None
        by_level[level or "none (direct default)"] = by_level.get(level or "none (direct default)", 0) + 1
    k = len(test)
    report["evaluation"] = {
        "split": "time-ordered: oldest {:.0%} train, newest {:.0%} test".format(1 - test_share, test_share),
        "train": len(train), "test": k,
        "top1_accuracy": round(top1 / k, 3), "top3_accuracy": round(top3 / k, 3),
        "baseline_direct_accuracy": round(base / k, 3),
        "coverage_learned": round(covered / k, 3), "level_used": by_level,
    }
    return report


def write_report(report: dict, out: Path = OUT) -> None:
    ensure(out)
    (out / "next_office_model.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    ev = report.get("evaluation")
    lines = ["# Next-office suggestion model", "", f"Generated {report['generated_at']} from {report['decisions']} "
             "staff dispatch decisions.", "", f"Model: {report['model']}.", ""]
    if ev:
        lines += ["| Measure | Value |", "|---|---|",
                  f"| Split | {ev['split']} ({ev['train']} / {ev['test']}) |",
                  f"| Top-1 accuracy (model) | {ev['top1_accuracy']:.1%} |",
                  f"| Top-3 accuracy (model) | {ev['top3_accuracy']:.1%} |",
                  f"| Baseline: always straight to the delivery office | {ev['baseline_direct_accuracy']:.1%} |",
                  f"| Test letters where a learned suggestion existed | {ev['coverage_learned']:.1%} |"]
    else:
        lines.append(report.get("note", ""))
    if report.get("misrouted_share") is not None:
        lines += ["", f"{report['misrouted_share']:.1%} of {report['outcome_known']} dispatches with a known outcome were "
                      "received at a different office than the one chosen; they are left out of training and testing."]
    if report.get("live_suggestion_acceptance") is not None:
        lines += ["", f"Staff accepted the suggestion shown at dispatch for {report['live_suggestion_acceptance']:.1%} "
                      f"of {report['live_suggestions_logged']} logged dispatches."]
    (out / "next_office_model.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--csv", type=Path, help="read decisions from this CSV instead of the database")
    ap.add_argument("--export", type=Path, help="write the decisions read from the database to this CSV")
    ap.add_argument("--apply", action="store_true", help="rebuild the live model (next_office_stats) from all decisions")
    ap.add_argument("--test-share", type=float, default=0.2)
    ap.add_argument("--out", type=Path, default=OUT, help=f"report folder (default {OUT})")
    args = ap.parse_args()

    db = None
    if args.csv:
        decisions = from_csv(args.csv)
    else:
        from regmail.db import get_db
        from regmail.services.postal.next_office import dispatch_decisions
        db = get_db()
        decisions = dispatch_decisions(db)
    print(f"{len(decisions)} dispatch decisions")
    if args.export and decisions:
        with args.export.open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["at", "from_office_id", "final_office_id", "next_office_id", "suggested_next_office_id"])
            for d in decisions:
                w.writerow([d["at"].isoformat() if d["at"] else "", d["from_office_id"], d["final_office_id"],
                            d["next_office_id"], d.get("suggested_next_office_id") or ""])
        print(f"exported to {args.export}")
    report = evaluate(decisions, args.test_share)
    write_report(report, args.out)
    print(json.dumps(report.get("evaluation") or {"note": report.get("note")}, indent=2))
    if args.apply:
        if db is None:
            from regmail.db import get_db
            db = get_db()
        from regmail.services.postal.next_office import rebuild_stats
        print(f"live model rebuilt: {rebuild_stats(db, decisions)} count rows")
    print(f"report: {args.out / 'next_office_model.md'}")


if __name__ == "__main__":
    main()
