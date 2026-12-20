"""Contrôle d'autorisation local du suivi des commandes, sans base externe."""
import os

import pytest
from fastapi import HTTPException

os.environ.setdefault("DATABASE_URL", "postgresql://unused")
os.environ.setdefault("JWT_SECRET", "test-only")

from backend import app as api


OWNER = {"id": 7, "username": "resident", "role": "resident"}
OTHER = {"id": 8, "username": "invite", "role": "invite"}
ADMIN = {"id": 1, "username": "admin", "role": "admin"}
ROW = {
    "id": "command-1", "user_id": 7, "actuator": "led", "value": "on",
    "status": "sent", "reason": "", "created_at": "now", "acked_at": None,
}


class FakeCursor:
    def __init__(self, row):
        self.row = row

    def fetchone(self):
        return dict(self.row) if self.row else None


class FakeConnection:
    def __init__(self, row):
        self.row = row

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, _sql, _params):
        return FakeCursor(self.row)

    def commit(self):
        return None


def use_row(monkeypatch, row):
    monkeypatch.setattr(api, "db", lambda: FakeConnection(row))


def test_command_status_is_visible_to_its_owner_and_admin(monkeypatch):
    use_row(monkeypatch, ROW)
    owner_result = api.command_status("command-1", OWNER)
    assert owner_result["id"] == "command-1"
    assert "user_id" not in owner_result
    assert api.command_status("command-1", ADMIN)["status"] == "sent"


def test_command_status_rejects_another_user_and_unknown_id(monkeypatch):
    use_row(monkeypatch, ROW)
    with pytest.raises(HTTPException) as denied:
        api.command_status("command-1", OTHER)
    assert denied.value.status_code == 403

    use_row(monkeypatch, None)
    with pytest.raises(HTTPException) as missing:
        api.command_status("missing", OWNER)
    assert missing.value.status_code == 404


def test_command_endpoint_preserves_invite_salon_only_authorization(monkeypatch):
    connection = FakeConnection(ROW)
    monkeypatch.setattr(api, "db", lambda: connection)
    monkeypatch.setattr(api.client, "is_connected", lambda: True)
    published = []
    monkeypatch.setattr(api, "publish", lambda leaf, payload: published.append((leaf, payload)))

    with pytest.raises(HTTPException) as denied:
        api.command(api.Command(actuator="light_cuisine", value="on"), OTHER)
    assert denied.value.status_code == 403
    assert published == []

    for actuator in ("led", "light_salon"):
        result = api.command(api.Command(actuator=actuator, value="on"), OTHER)
        assert result["status"] == "sent"
        assert published[-1][1]["actuator"] == actuator
    assert len(published) == 2
