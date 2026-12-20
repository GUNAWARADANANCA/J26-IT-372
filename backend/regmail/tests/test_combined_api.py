"""The Postal KPI desk (backend/routes.py) is served by the same app; it must never shadow a registered-mail path."""
from __future__ import annotations

from fastapi.routing import APIRoute

from conftest import requires_mongo


def test_desk_routes_come_after_every_registered_mail_route():
    from regmail.main import app

    routes = [r for r in app.routes if isinstance(r, APIRoute)]
    desk = [i for i, r in enumerate(routes) if "kpi desk" in (r.tags or [])]
    ours = [i for i, r in enumerate(routes) if "kpi desk" not in (r.tags or [])]
    if desk:   # the desk is optional: it is skipped when its packages are missing
        assert min(desk) > max(ours)


@requires_mongo
def test_both_apps_sign_in_on_the_shared_paths(client):
    """POST /api/auth/login and GET /api/auth/me exist in both apps: each request reaches the app it belongs to."""
    from conftest import PASSWORD
    from regmail.main import _desk_routes

    mail = client.post("/api/auth/login", json={"username": "pm2", "password": PASSWORD})
    assert mail.status_code == 200 and mail.json()["user"]["username"] == "pm2"
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {mail.json()['token']}"})
    assert me.status_code == 200 and me.json()["username"] == "pm2"
    assert client.post("/api/auth/login", json={"username": "pm2", "password": "wrong"}).status_code == 401
    if _desk_routes() is None:   # the desk is optional
        return
    desk = client.post("/api/auth/login", json={"username": "postmaster", "password": "Desk#Password1"})
    assert desk.status_code == 200, desk.text
    assert desk.json()["csrf_token"] and "set-cookie" in desk.headers
    who = client.get("/api/auth/me")                     # the session cookie, no bearer token
    assert who.status_code == 200 and who.json()["username"] == "postmaster"
    assert client.post("/api/auth/login", json={"username": "postmaster", "password": "wrong"}).status_code == 401
    client.cookies.clear()


@requires_mongo
def test_both_health_checks_answer(client):
    assert client.get("/api/health").json()["component"] == "smart-registered-mail"
    desk = client.get("/health")
    assert desk.status_code in (200, 404)   # 404 when the desk is not installed
