"""Remove personal data the system no longer needs (data minimisation).

    backend\\.venv\\Scripts\\python backend\\tools\\purge_personal_data.py                  # report only
    backend\\.venv\\Scripts\\python backend\\tools\\purge_personal_data.py --apply          # delete

What it removes, by default after 90 days (change with --image-days / --signature-days):

* envelope photos of letters that were registered or cancelled more than N days ago (the confirmed address and
  the OCR text stay with the letter; the photo itself is no longer needed);
* the drawn signature image on delivered letters older than N days (the recipient's name, the time and the
  fact that a signature was taken stay in the history).

Drafts still being worked on are never touched. Every run is written to the audit log. It uses the database in
backend/.env, so run it where that is the live system.
"""
from __future__ import annotations

import argparse
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


def purge(db, *, image_days: int = 90, signature_days: int = 90, apply: bool = False, now=None) -> dict:
    from regmail.audit import audit
    from regmail.services.images import delete_image
    from regmail.timeutil import utcnow
    now = now or utcnow()
    image_cut, sig_cut = now - timedelta(days=image_days), now - timedelta(days=signature_days)
    closed = {d["_id"] for d in db.drafts.find({"status": {"$ne": "draft"}, "updated_at": {"$lt": image_cut}}, {"_id": 1})}
    old_images = [i for i in db.images.find({"created_at": {"$lt": image_cut}})
                  if i.get("draft_id") is None or i.get("draft_id") in closed]
    letters = list(db.items.find({"status": "delivered", "status_captured_at": {"$lt": sig_cut},
                                  "events.acknowledgement.signature_svg": {"$nin": ["", None]}}, {"_id": 1}))
    report = {"apply": apply, "image_days": image_days, "signature_days": signature_days,
              "images": len(old_images), "signatures_on_letters": len(letters)}
    if apply:
        for img in old_images:
            delete_image(img, db)
        for it in letters:
            db.items.update_many({"_id": it["_id"]}, {"$set": {"events.$[e].acknowledgement.signature_svg": "",
                                                              "events.$[e].acknowledgement.signature_removed_at": now}},
                                 array_filters=[{"e.acknowledgement.signature_svg": {"$nin": ["", None]}}])
        audit("system", "privacy.purge", "images+signatures", report)
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--image-days", type=int, default=90)
    ap.add_argument("--signature-days", type=int, default=90)
    ap.add_argument("--apply", action="store_true", help="really delete (otherwise only report)")
    args = ap.parse_args()
    from regmail.db import get_db
    r = purge(get_db(), image_days=args.image_days, signature_days=args.signature_days, apply=args.apply)
    verb = "deleted" if args.apply else "would delete"
    print(f"{verb}: {r['images']} envelope photo(s) older than {args.image_days} days, "
          f"signature images on {r['signatures_on_letters']} delivered letter(s) older than {args.signature_days} days")
    if not args.apply:
        print("nothing was changed - add --apply to delete")


if __name__ == "__main__":
    main()
