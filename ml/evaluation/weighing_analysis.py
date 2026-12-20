"""Analyse IoT-scale reference-mass trials (proposal 3.9, SO2: MAE <= 1 g over 5-500 g).

    ml/.venv/Scripts/python ml/evaluation/weighing_analysis.py path/to/SCALECAM-01_trials.csv

Input: the CSV downloaded from the "IoT scale" page (or filled by hand from
Datasets/templates/weighing_trials_template.csv) with at least
``reference_g`` and ``reading_g`` (optional ``condition``).

Output (ml/reports/weighing/):
  * per reference mass: n, mean error (bias), standard deviation (repeatability), max |error|
  * overall MAE, worst error, linear fit (reading = a * reference + b)
  * expanded uncertainty U (k = 2) = 2 * sqrt(max|bias|^2 + max(sd)^2)  - a simple,
    conservative GUM-style combination of systematic and random components.
    Enter U on the IoT page ("Expanded uncertainty"); the tariff engine then asks
    for a reweigh whenever [w - U, w + U] crosses a postage-band boundary.
  * pass/fail against the 1 g MAE target, and a reminder that the reference
    masses' own uncertainty limits what can be claimed.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.paths import REPORTS, ensure  # noqa: E402

OUT = REPORTS / "weighing"


def placements(rows: list[dict]) -> list[dict]:
    """One value per physical placement. Several readings taken while the same mass sat on the scale (same
    calibration and placement ID) are one trial, not several: they show reading noise, not repeatability."""
    groups: dict = defaultdict(list)
    for i, r in enumerate(rows):
        pid = (r.get("placement_id") or "").strip()
        key = (r.get("calibration_id") or "", pid) if pid else ("row", i)
        groups[key].append(r)
    out = []
    for key, rs in groups.items():
        readings = [float(r["reading_g"]) for r in rs]
        out.append({"reference_g": float(rs[0]["reference_g"]), "reading_g": statistics.median(readings),
                    "readings": len(readings), "within_sd_g": statistics.stdev(readings) if len(readings) > 1 else 0.0,
                    "calibration_id": rs[0].get("calibration_id") or "", "condition": rs[0].get("condition") or "unspecified"})
    return out


def analyse(rows: list[dict]) -> dict:
    trials = placements(rows)
    by_ref = defaultdict(list)
    for t in trials:
        by_ref[t["reference_g"]].append(t)
    per = []
    for ref, ts in sorted(by_ref.items()):
        values = [t["reading_g"] for t in ts]
        errors = [x - ref for x in values]
        per.append({"reference_g": ref, "n": len(ts), "readings": sum(t["readings"] for t in ts),
                    "bias_g": round(statistics.fmean(errors), 3),
                    "sd_g": round(statistics.stdev(values), 3) if len(values) > 1 else None,
                    "within_placement_sd_g": round(max(t["within_sd_g"] for t in ts), 3),
                    "max_abs_error_g": round(max(abs(e) for e in errors), 3),
                    "calibrations": sorted({t["calibration_id"] for t in ts})})
    all_err = [t["reading_g"] - t["reference_g"] for t in trials]
    xs = [t["reference_g"] for t in trials]
    ys = [t["reading_g"] for t in trials]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sxx = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx if sxx else float("nan")
    intercept = my - slope * mx
    max_bias = max(abs(p["bias_g"]) for p in per)
    sds = [p["sd_g"] for p in per if p["sd_g"] is not None]
    max_sd = max(sds) if sds else max(p["within_placement_sd_g"] for p in per)
    u = 2 * math.sqrt(max_bias ** 2 + max_sd ** 2)
    by_condition = defaultdict(list)
    for t in trials:
        by_condition[t["condition"]].append(abs(t["reading_g"] - t["reference_g"]))
    mae = statistics.fmean(abs(e) for e in all_err)
    calibrations = sorted({t["calibration_id"] for t in trials})
    problems = []
    if len(per) < 10:
        problems.append(f"only {len(per)} reference masses (protocol: 10)")
    if min(p["n"] for p in per) < 10:
        problems.append(f"only {min(p['n'] for p in per)}-{max(p['n'] for p in per)} independent placements per mass "
                        "(protocol: 10); repeated readings of one placement do not count")
    if min(xs) > 10 or max(xs) < 400:
        problems.append(f"masses cover {min(xs):g}-{max(xs):g} g, not the 5-500 g range")
    if len(calibrations) > 1:
        problems.append(f"{len(calibrations)} different calibrations were used; accuracy across the range under one "
                        "calibration is not shown")
    complete = not problems
    return {
        "n_readings": len(rows), "n_placements": len(trials), "reference_points": len(per), "per_reference": per,
        "calibrations": calibrations,
        "mae_g": round(mae, 3), "worst_abs_error_g": round(max(abs(e) for e in all_err), 3),
        "linear_fit": {"slope": round(slope, 6), "intercept_g": round(intercept, 3)},
        "mae_by_condition": {k: round(statistics.fmean(v), 3) for k, v in by_condition.items()},
        "expanded_uncertainty_g_k2": round(max(u, 0.1), 2),
        "target_mae_g": 1.0, "protocol_complete": complete, "protocol_problems": problems,
        # the target can only be judged on a complete protocol
        "meets_target": (mae <= 1.0) if complete else None,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", type=Path)
    ap.add_argument("--out", type=Path, default=OUT, help=f"report folder (default {OUT})")
    args = ap.parse_args()
    rows = list(csv.DictReader(args.csv.open(encoding="utf-8")))
    if len(rows) < 3:
        sys.exit("need at least 3 trials")
    res = analyse(rows)
    out = args.out
    ensure(out)
    stem = args.csv.stem
    (out / f"{stem}_analysis.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    verdict = ("met" if res["meets_target"] else "NOT met") if res["protocol_complete"] else \
        "cannot be judged yet - the protocol is not complete"
    lines = [f"# Weighing trial analysis - {args.csv.name}", "",
             f"* Readings: {res['n_readings']}, independent placements: {res['n_placements']}, reference masses: "
             f"{res['reference_points']} (protocol 10 x 10 {'complete' if res['protocol_complete'] else 'NOT complete'})"]
    lines += [f"  * {p}" for p in res["protocol_problems"]]
    lines += [f"* Mean absolute error over placements: **{res['mae_g']} g** (target <= 1 g: {verdict})",
             f"* Worst error: {res['worst_abs_error_g']} g; linear fit reading = {res['linear_fit']['slope']} x reference "
             f"+ {res['linear_fit']['intercept_g']} g",
             f"* Expanded uncertainty U (k=2): **{res['expanded_uncertainty_g_k2']} g** -> enter on the IoT scale page",
             "", "| Reference (g) | Placements | Readings | Bias (g) | SD between placements (g) | Max reading noise (g) | Max abs error (g) |",
             "|---|---|---|---|---|---|---|"]
    lines += [f"| {p['reference_g']} | {p['n']} | {p['readings']} | {p['bias_g']} | {p['sd_g'] if p['sd_g'] is not None else '-'} "
              f"| {p['within_placement_sd_g']} | {p['max_abs_error_g']} |" for p in res["per_reference"]]
    lines += ["", "MAE by condition: " + ", ".join(f"{k} {v} g" for k, v in res["mae_by_condition"].items()), "",
              "The claim is only as good as the reference: state the reference masses' class/tolerance (or the approved",
              "scale used as reference) next to these numbers. A DIY scale is a research demonstrator, not a legal-for-trade",
              "instrument (OIML R 76-1)."]
    (out / f"{stem}_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
