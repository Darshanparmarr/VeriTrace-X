"""Admin user management + register lockdown."""
from __future__ import annotations

from app.models.user import Role, User


def _register(client, email, name="User", password="supersecret123"):
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": name, "password": password},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _make_admin(db_session, email):
    """Promote an existing account to admin directly (the only bootstrap path)."""
    user = db_session.query(User).filter(User.email == email).first()
    user.role = Role.admin
    db_session.commit()


def test_register_ignores_role_field(client):
    # Even if a caller sends role=admin, the account must come back as analyst.
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "sneaky@example.com",
            "full_name": "Sneaky",
            "password": "supersecret123",
            "role": "admin",
        },
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["user"]["role"] == "analyst"


def test_list_users_requires_admin(client, auth_headers):
    # auth_headers is a plain analyst -> forbidden.
    resp = client.get("/api/v1/users", headers=auth_headers)
    assert resp.status_code == 403


def test_admin_can_list_and_change_role(client, db_session, auth_headers):
    _register(client, "other@example.com", "Other")
    _make_admin(db_session, "analyst@example.com")  # auth_headers' account

    listed = client.get("/api/v1/users", headers=auth_headers)
    assert listed.status_code == 200
    emails = {u["email"] for u in listed.json()}
    assert {"analyst@example.com", "other@example.com"} <= emails

    other_id = next(u["id"] for u in listed.json() if u["email"] == "other@example.com")
    promoted = client.patch(
        f"/api/v1/users/{other_id}/role",
        headers=auth_headers,
        json={"role": "reviewer"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "reviewer"


def test_admin_can_deactivate_other_user(client, db_session, auth_headers):
    _register(client, "other@example.com", "Other")
    _make_admin(db_session, "analyst@example.com")
    listed = client.get("/api/v1/users", headers=auth_headers).json()
    other_id = next(u["id"] for u in listed if u["email"] == "other@example.com")

    resp = client.patch(
        f"/api/v1/users/{other_id}/active", headers=auth_headers, json={"is_active": False}
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False


def test_cannot_demote_last_admin(client, db_session, auth_headers):
    _make_admin(db_session, "analyst@example.com")
    me = client.get("/api/v1/auth/me", headers=auth_headers).json()
    resp = client.patch(
        f"/api/v1/users/{me['id']}/role", headers=auth_headers, json={"role": "analyst"}
    )
    assert resp.status_code == 400
    assert "own role" in resp.json()["detail"].lower()


def test_cannot_deactivate_self(client, db_session, auth_headers):
    _make_admin(db_session, "analyst@example.com")
    me = client.get("/api/v1/auth/me", headers=auth_headers).json()
    resp = client.patch(
        f"/api/v1/users/{me['id']}/active", headers=auth_headers, json={"is_active": False}
    )
    assert resp.status_code == 400
