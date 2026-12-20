"""Next-office suggestion: where should this letter go *next*?

Each office only decides the next office; the next office decides again when the letter arrives. The default is
to send the letter straight to its final delivery office ("direct"). The model learns from what staff actually do:
every dispatch is a training example (from office, final office -> next office chosen).

Model: a frequency classifier with back-off (a simple, explainable learned model).
* Decisions are counted at three levels of the final office: the office itself, its mail-closing division and
  its district. A suggestion uses the most specific level that has data for this from-office.
* "Sent straight to the final office" is counted as the token DIRECT, so "office X sends letters for the Colombo
  South division direct" generalises to every office in that division instead of to one office's name.
* Score = share of decisions at that level (count / total). Staff always see the reason and can pick another office.

Before any decisions exist the suggestion is simply "direct". If an office has a confirmed route
(``postal_connections``) its next stop is offered first. Nothing is ever sent without a staff confirmation.

The same counting code is used online (``record_decision``, on every dispatch) and offline
(``ml/next_office/train_next_office.py`` rebuilds and evaluates it from the dispatch history).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime

from ...timeutil import utcnow

DIRECT = "DIRECT"
LEVELS = ("office", "division", "district")
_FIELDS = {"name": 1, "office_code": 1, "postcode": 1, "mail_closing_division": 1, "district": 1,
           "operational_status": 1, "active": 1, "delivery_capability": 1, "default_dispatch_office_id": 1}
LEVEL_WORDS = {"office": "{name}", "division": "the {key} division", "district": "{key} district"}


def level_keys(final_office: dict) -> list[tuple[str, str]]:
    """(level, key) pairs for a final office, most specific first."""
    out = [("office", final_office["_id"])]
    if final_office.get("mail_closing_division"):
        out.append(("division", final_office["mail_closing_division"]))
    if final_office.get("district"):
        out.append(("district", final_office["district"]))
    return out


def next_token(next_office_id: str, final_office_id: str) -> str:
    return DIRECT if next_office_id == final_office_id else next_office_id


class NextOfficeModel:
    """In-memory version of the model (training script and tests). ``counts[(from, level, key)][token]``."""

    def __init__(self):
        self.counts: dict[tuple[str, str, str], Counter] = defaultdict(Counter)

    def add(self, from_office_id: str, final_office: dict, next_office_id: str) -> None:
        token = next_token(next_office_id, final_office["_id"])
        for level, key in level_keys(final_office):
            self.counts[(from_office_id, level, key)][token] += 1

    def fit(self, decisions) -> "NextOfficeModel":
        for d in decisions:
            self.add(d["from_office_id"], d["final_office"], d["next_office_id"])
        return self

    def rank(self, from_office_id: str, final_office: dict, k: int = 3) -> tuple[list[str], str | None]:
        """Ranked next-office IDs (DIRECT resolved to the final office) and the level used."""
        for level, key in level_keys(final_office):
            c = self.counts.get((from_office_id, level, key))
            if c:
                ranked = [final_office["_id"] if t == DIRECT else t for t, _ in sorted(c.items(), key=lambda x: (-x[1], x[0]))]
                return ranked[:k], level
        return [final_office["_id"]], None


# --------------------------------------------------------------------------- database-backed (live system)
def record_decision(db, from_office_id: str, final_office_id: str, next_office_id: str, *, at: datetime | None = None,
                    source: str = "dispatch") -> None:
    """Learn from one confirmed dispatch (called once per dispatch event)."""
    final = db.offices.find_one({"_id": final_office_id}, _FIELDS)
    if final is None or from_office_id == final_office_id:
        return
    at = at or utcnow()
    token = next_token(next_office_id, final_office_id)
    for level, key in level_keys(final):
        db.next_office_stats.update_one(
            {"_id": f"{from_office_id}|{level}|{key}|{token}"},
            {"$inc": {"count": 1}, "$set": {"last_at": at, "last_source": source},
             "$setOnInsert": {"from_office_id": from_office_id, "level": level, "key": key, "token": token}},
            upsert=True)


def forget_decision(db, from_office_id: str, final_office_id: str, next_office_id: str) -> None:
    """Undo one learned decision (the letter was later received at a different office, so the choice was wrong)."""
    final = db.offices.find_one({"_id": final_office_id}, _FIELDS)
    if final is None:
        return
    token = next_token(next_office_id, final_office_id)
    for level, key in level_keys(final):
        _id = f"{from_office_id}|{level}|{key}|{token}"
        db.next_office_stats.update_one({"_id": _id, "count": {"$gt": 0}}, {"$inc": {"count": -1}})
        db.next_office_stats.delete_one({"_id": _id, "count": {"$lte": 0}})


def _brief(o: dict | None, oid: str) -> dict:
    o = o or {}
    return {"office_id": oid, "name": o.get("name", oid), "office_code": o.get("office_code"), "postcode": o.get("postcode"),
            "operational_status": o.get("operational_status", "open"), "active": o.get("active", True)}


def suggest_next_office(db, from_office_id: str, final_office_id: str, *, planned_next_id: str | None = None,
                        limit: int = 4) -> dict:
    """Ranked next-office suggestions, each with a plain-language reason. The first one is the default."""
    final = db.offices.find_one({"_id": final_office_id}, _FIELDS)
    if final is None:
        return {"from_office_id": from_office_id, "final_office": None, "deliver_here": False, "suggestions": []}
    if from_office_id == final_office_id:
        return {"from_office_id": from_office_id, "final_office": _brief(final, final_office_id), "deliver_here": True,
                "suggestions": []}
    picks: list[dict] = []

    def add(oid: str, source: str, reason: str, score: float | None = None, count: int | None = None):
        if oid and oid != from_office_id and all(p["office_id"] != oid for p in picks):
            picks.append({"office_id": oid, "source": source, "reason": reason, "score": score, "count": count})

    if planned_next_id:
        add(planned_next_id, "route", "the next office on this letter's route")
    try:   # a route confirmed in the postal network (verified connections), if there is one
        from .network import plan_route
        from ...config import get_settings
        s = get_settings()
        plan = plan_route(db, from_office_id, final_office_id, objective=s.routing_objective, network=s.routing_network,
                          distance_fallback=s.routing_distance_fallback)
        if plan["status"] == "PLANNED" and len(plan["stops"]) > 1:
            add(plan["stops"][1]["office_id"], "route", "the next stop on the confirmed route")
    except Exception:   # noqa: BLE001 - a suggestion must never fail because of routing data
        pass
    for level, key in level_keys(final):
        rows = list(db.next_office_stats.find({"from_office_id": from_office_id, "level": level, "key": key})
                    .sort([("count", -1), ("last_at", -1)]).limit(limit))
        if rows:
            total = sum(r["count"] for r in rows)
            where = LEVEL_WORDS[level].format(name=final.get("name", key), key=key)
            for r in rows:
                oid = final_office_id if r["token"] == DIRECT else r["token"]
                how = "straight to the delivery office" if r["token"] == DIRECT else "here"
                add(oid, "learned", f"your office sent {r['count']} of {total} letters for {where} {how}",
                    round(r["count"] / total, 2), r["count"])
            break
    # the office's usual dispatch office (its sorting office): before "direct" when the letter leaves the division
    here = db.offices.find_one({"_id": from_office_id}, _FIELDS) or {}
    usual = here.get("default_dispatch_office_id")
    other_division = not (here.get("mail_closing_division") and
                          here.get("mail_closing_division") == final.get("mail_closing_division"))
    if usual and other_division:
        add(usual, "office_default", "your office's usual dispatch office, for mail to other divisions")
    add(final_office_id, "direct", "send it straight to the delivery office")
    if usual and not other_division:
        add(usual, "office_default", "your office's usual dispatch office")
    picks = picks[:limit]
    offices = {o["_id"]: o for o in db.offices.find({"_id": {"$in": [p["office_id"] for p in picks]}}, _FIELDS)}
    out = []
    for p in picks:
        b = _brief(offices.get(p["office_id"]), p["office_id"])
        if b["operational_status"] in ("closed", "temporarily_closed") or b["active"] is False:
            continue   # never suggest a closed office
        out.append({**b, **{k: p[k] for k in ("source", "reason", "score", "count")},
                    "is_final_office": p["office_id"] == final_office_id})
    return {"from_office_id": from_office_id, "final_office": _brief(final, final_office_id), "deliver_here": False,
            "suggestions": out}


def dispatch_decisions(db, since: datetime | None = None):
    """Training examples from the dispatch history: one per dispatch event (oldest first)."""
    query: dict = {"events.action": "dispatch"}
    finals: dict[str, dict] = {}
    rows = []
    for item in db.items.find(query, {"events": 1, "destination_office_id": 1, "return_office_id": 1}):
        events = item.get("events", [])
        for n, e in enumerate(events):
            if e.get("action") != "dispatch" or not e.get("to_office_id") or not e.get("worker_office_id"):
                continue
            if since and e.get("captured_at") and e["captured_at"] < since:
                continue
            final_id = e.get("final_office_id") or item.get("destination_office_id")
            rows.append({"item_id": item["_id"], "at": e.get("captured_at"), "from_office_id": e["worker_office_id"],
                         "final_office_id": final_id, "next_office_id": e["to_office_id"],
                         "suggested_next_office_id": e.get("suggested_next_office_id"),
                         "source": e.get("next_office_source"), "outcome": _outcome(events[n + 1:], e["to_office_id"])})
    ids = list({r["final_office_id"] for r in rows if r["final_office_id"]})
    for o in db.offices.find({"_id": {"$in": ids}}, _FIELDS):
        finals[o["_id"]] = o
    out = [{**r, "final_office": finals[r["final_office_id"]]} for r in rows if r["final_office_id"] in finals
           and r["from_office_id"] != r["final_office_id"]]
    out.sort(key=lambda r: (r["at"] is None, r["at"] or datetime.min))
    return out


def _outcome(later_events: list[dict], sent_to: str) -> str:
    """Did the letter arrive where it was sent? The first receipt after the dispatch tells us."""
    for e in later_events:
        if e.get("action") == "receive" or (not e.get("action") and e.get("requested_status") in ("in_transit", "at_destination_office")):
            return "arrived_as_sent" if e.get("worker_office_id") == sent_to else "misrouted"
    return "not_received_yet"


def rebuild_stats(db, decisions) -> int:
    """Replace the live counts with ones rebuilt from the given decisions (the training script's --apply)."""
    model = NextOfficeModel().fit(decisions)
    db.next_office_stats.delete_many({})
    now = utcnow()
    docs = [{"_id": f"{f}|{lvl}|{key}|{tok}", "from_office_id": f, "level": lvl, "key": key, "token": tok, "count": n,
             "last_at": now, "last_source": "training"}
            for (f, lvl, key), c in model.counts.items() for tok, n in c.items()]
    if docs:
        db.next_office_stats.insert_many(docs)
    return len(docs)
