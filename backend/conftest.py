"""Tests never touch the real database.

The KPI desk's tests (backend/test_*.py) load backend/.env, which may set USE_IN_MEMORY_DB=0 so that the desk keeps
its everyday data in MongoDB Atlas. Real environment variables win over .env, so setting them here keeps every test
on the desk's in-memory database. (Registered-mail tests in tests/ start their own throw-away MongoDB.)
"""
import os

os.environ["USE_IN_MEMORY_DB"] = "1"
os.environ["KPI_MONGODB_URI"] = ""
