"""The two new Channels routes: "are the saved credentials accepted?" and "apply them now".

Route-level only — the vendor probe is unit-tested in ``test_messaging_verify.py`` and the gateway
orchestration in ``tests/gateway/test_platform_reconnect.py``. What matters here is that the routes
read the TARGET profile's values (never the dashboard process's ``os.environ``), never echo a secret,
and never report ``ok`` for a reconnect the gateway did not confirm.
"""

from __future__ import annotations

import json

import pytest

pytest.importorskip("fastapi")
from starlette.testclient import TestClient

FEISHU_SECRET = "sec-ROUTE-TOPSECRET-abcdef"


@pytest.fixture
def env_home(tmp_path, monkeypatch, _isolate_hermes_home):
    from agent import secret_scope
    from hermes_cli import plugins as plugins_mod
    from tui_gateway import launch_profile_policy as lpp

    root = tmp_path / "hermes_home"
    root.mkdir(parents=True, exist_ok=True)
    (root / "config.yaml").write_text("{}\n", encoding="utf-8")
    (root / ".env").write_text(
        f"FEISHU_APP_ID=cli_app_123\nFEISHU_APP_SECRET={FEISHU_SECRET}\n", encoding="utf-8")
    bundled = tmp_path / "bundled"
    bundled.mkdir()
    monkeypatch.setattr(plugins_mod, "get_bundled_plugins_dir", lambda: bundled)
    monkeypatch.setenv("HERMES_HOME", str(root))
    monkeypatch.setattr(secret_scope, "_MULTIPLEX_ACTIVE", False)
    monkeypatch.setattr(lpp, "_snapshot", None)
    # The dashboard's own env must never supply the credential for a profile-scoped read.
    monkeypatch.delenv("FEISHU_APP_ID", raising=False)
    monkeypatch.delenv("FEISHU_APP_SECRET", raising=False)
    plugins_mod._reset_plugin_managers_for_tests()
    yield root
    plugins_mod._reset_plugin_managers_for_tests()


@pytest.fixture
def client(env_home):
    from hermes_cli.web_server import _SESSION_HEADER_NAME, _SESSION_TOKEN, app

    c = TestClient(app)
    c.headers[_SESSION_HEADER_NAME] = _SESSION_TOKEN
    return c


class _FakeResponse:
    def __init__(self, payload: dict):
        self._body = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_verify_reports_the_vendor_verdict_without_echoing_the_secret(client, monkeypatch):
    from hermes_cli import messaging_verify

    seen: dict = {}

    def fake_urlopen(request, timeout=None):
        seen["body"] = json.loads(request.data.decode("utf-8"))
        return _FakeResponse({"code": 0, "msg": "ok", "tenant_access_token": "t-not-for-display"})

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", fake_urlopen)

    response = client.post("/api/messaging/platforms/feishu/verify")

    assert response.status_code == 200
    payload = response.json()
    assert payload == {
        "ok": True, "checked": True, "state": "accepted", "code": 0,
        "message": "Feishu accepted the saved app_id / app_secret.",
    }
    assert seen["body"] == {"app_id": "cli_app_123", "app_secret": FEISHU_SECRET}
    assert FEISHU_SECRET not in response.text


def test_verify_reports_a_rejection_with_the_vendor_code(client, monkeypatch):
    from hermes_cli import messaging_verify

    monkeypatch.setattr(
        messaging_verify.urllib.request, "urlopen",
        lambda request, timeout=None: _FakeResponse({"code": 10003, "msg": "invalid param"}))

    payload = client.post("/api/messaging/platforms/feishu/verify").json()

    assert payload["ok"] is False
    assert payload["state"] == "rejected"
    assert payload["code"] == 10003
    assert FEISHU_SECRET not in json.dumps(payload)


def test_verify_refuses_an_unknown_platform(client):
    assert client.post("/api/messaging/platforms/nope/verify").status_code == 404


def test_reconnect_forwards_profile_and_platform_and_returns_the_gateway_verdict(client, monkeypatch, tmp_path):
    from gateway import control_socket
    from hermes_cli.web_routers import messaging as messaging_router

    forwarded: dict = {}

    def fake_reconnect(home, profile, platform, *, timeout=None):
        forwarded.update(home=home, profile=profile, platform=platform, timeout=timeout)
        return {"ok": True, "state": "connected", "message": "feishu reconnected with the saved credentials."}

    monkeypatch.setattr(messaging_router, "_gateway_home_serving", lambda name: tmp_path)
    monkeypatch.setattr(control_socket, "reconnect_gateway_platform", fake_reconnect)

    response = client.post("/api/messaging/platforms/feishu/reconnect?profile=default")

    assert response.status_code == 200
    assert response.json() == {
        "ok": True, "state": "connected",
        "message": "feishu reconnected with the saved credentials.",
    }
    assert forwarded["profile"] == "default"
    assert forwarded["platform"] == "feishu"
    assert forwarded["home"] == tmp_path


def test_reconnect_says_unavailable_when_no_gateway_answers(client, monkeypatch):
    from gateway import control_socket
    from hermes_cli.web_routers import messaging as messaging_router

    monkeypatch.setattr(messaging_router, "_gateway_home_serving", lambda name: None)
    monkeypatch.setattr(control_socket, "reconnect_gateway_platform", lambda *a, **k: pytest.fail("must not dial"))

    payload = client.post("/api/messaging/platforms/feishu/reconnect").json()

    assert payload["ok"] is False
    assert payload["state"] == "gateway_unavailable"


def test_reconnect_never_turns_an_unanswered_verb_into_success(client, monkeypatch, tmp_path):
    from gateway import control_socket
    from hermes_cli.web_routers import messaging as messaging_router

    monkeypatch.setattr(messaging_router, "_gateway_home_serving", lambda name: tmp_path)
    # An older gateway without the verb: query_gateway_control returns None.
    monkeypatch.setattr(control_socket, "reconnect_gateway_platform", lambda *a, **k: None)

    payload = client.post("/api/messaging/platforms/feishu/reconnect").json()

    assert payload["ok"] is False
    assert payload["state"] == "gateway_unavailable"
    assert "restart" in payload["message"].lower()
