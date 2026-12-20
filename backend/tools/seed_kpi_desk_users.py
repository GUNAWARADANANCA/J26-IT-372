"""Add the Postal KPI desk's sign-in accounts (component 3) to the MongoDB database in backend/.env.

The desk keeps its accounts in the `app_user` collection (backend/auth.py): scrypt password hashes, roles
`postmaster` and `clerk`. Its sign-in page offers three accounts - postmaster (Chief Officer), admin (System
Admin, postmaster role) and clerk (Colombo PO) - and this script creates exactly those, so the desk can be used
with USE_IN_MEMORY_DB=0 (its data in MongoDB instead of the in-memory demo database).

Passwords: POSTMASTER_PASSWORD (postmaster and admin) and CLERK_PASSWORD from backend/.env when set, otherwise
the component's own demo passwords (the ones its sign-in page fills in). Existing accounts are left unchanged
unless --reset-passwords is given. Nothing secret is printed.

    backend\\.venv\\Scripts\\python backend\\tools\\seed_kpi_desk_users.py
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(BACKEND / ".env")
os.environ["USE_IN_MEMORY_DB"] = "0"   # write to MongoDB, never to the in-memory demo database

import db as desk_db  # noqa: E402
from auth import ROLE_CLERK, ROLE_POSTMASTER, USERS, hash_password  # noqa: E402

OFFICE = "PO-COLOMBO-CENTRAL"   # the office the desk's demo accounts belong to (backend/db.py, auth.py)


def accounts() -> list[dict]:
    pm = os.environ.get("POSTMASTER_PASSWORD") or "YourStrongDemoPassword123!"
    clerk = os.environ.get("CLERK_PASSWORD") or "Clerk@123456"
    return [
        {"_id": "postmaster", "role": ROLE_POSTMASTER, "full_name": "Chief Postmaster", "password": pm},
        {"_id": "admin", "role": ROLE_POSTMASTER, "full_name": "System Administrator", "password": pm},
        {"_id": os.environ.get("CLERK_USERNAME", "clerk").strip() or "clerk", "role": ROLE_CLERK,
         "full_name": "Amila Silva", "password": clerk},
    ]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--reset-passwords", action="store_true", help="also set the password of accounts that exist")
    args = ap.parse_args()

    client = desk_db.connect()
    if type(client).__module__.startswith("mongomock"):
        print("MongoDB could not be reached (the desk fell back to its in-memory database). Nothing was written.")
        return 1
    users = desk_db.get_db()[USERS]
    for a in accounts():
        existing = users.find_one({"_id": a["_id"]})
        hashed = hash_password(a["password"])
        doc = {"_id": a["_id"], "username": a["_id"], "role": a["role"], "full_name": a["full_name"],
               "office_id": OFFICE, "password_hash": hashed, "hashed_password": hashed}
        if existing is None:
            users.insert_one(doc)
            print(f"created   {a['_id']:<11} role {a['role']}")
        elif args.reset_passwords:
            users.update_one({"_id": a["_id"]}, {"$set": doc})
            print(f"updated   {a['_id']:<11} role {a['role']} (password reset)")
        else:
            print(f"kept      {a['_id']:<11} role {existing.get('role')} (already there)")
    print(f"{users.count_documents({})} desk account(s) in the database.")
    desk_db.disconnect()
    return 0


if __name__ == "__main__":
    sys.exit(main())
