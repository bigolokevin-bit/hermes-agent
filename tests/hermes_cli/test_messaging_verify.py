"""Credential-check probes: one case per vendor verdict, plus "a secret never leaves".

The probes are the only new outbound calls in this lane, so each behaviour is pinned here: accepted
comes from the vendor's ``code == 0``, a refusal keeps the vendor's code, and neither the response
nor a log line may contain the credential. ``urlopen`` is replaced — no network in tests.
"""

from __future__ import annotations

import json
import urllib.error

import pytest

from hermes_cli import messaging_verify

FEISHU_SECRET = "sec-feishu-TOPSECRET-123456"
WECOM_CORP_SECRET = "sec-wecom-TOPSECRET-987654"


class _FakeResponse:
    def __init__(self, payload: dict):
        self._body = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _patch_post(monkeypatch, payload: dict, *, captured: dict | None = None):
    def fake_urlopen(request, timeout=None):
        if captured is not None:
            captured["url"] = request.full_url
            captured["body"] = json.loads(request.data.decode("utf-8"))
            captured["timeout"] = timeout
        return _FakeResponse(payload)

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", fake_urlopen)


def _patch_get(monkeypatch, payload: dict, *, captured: dict | None = None):
    def fake_urlopen(url, timeout=None):
        if captured is not None:
            captured["url"] = url
            captured["timeout"] = timeout
        return _FakeResponse(payload)

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", fake_urlopen)


FEISHU_ENV = {"FEISHU_APP_ID": "cli_app_123", "FEISHU_APP_SECRET": FEISHU_SECRET}


def test_feishu_accepted_only_on_vendor_code_zero(monkeypatch):
    captured: dict = {}
    _patch_post(monkeypatch, {"code": 0, "msg": "ok", "tenant_access_token": "t-should-not-leak"}, captured=captured)

    result = messaging_verify.verify_platform_credentials("feishu", FEISHU_ENV)

    assert result["ok"] is True
    assert result["checked"] is True
    assert result["state"] == "accepted"
    assert result["code"] == 0
    assert captured["url"].endswith("/open-apis/auth/v3/tenant_access_token/internal")
    assert captured["body"] == {"app_id": "cli_app_123", "app_secret": FEISHU_SECRET}
    assert captured["timeout"] == messaging_verify.VERIFY_TIMEOUT_SECONDS
    # Neither the secret nor the token minted from it may reach the answer.
    assert FEISHU_SECRET not in json.dumps(result)
    assert "t-should-not-leak" not in json.dumps(result)


def test_feishu_rejected_carries_the_vendor_code_and_scrubs_the_secret(monkeypatch):
    # The vendor echoes the submitted secret back in its message: it must not survive.
    _patch_post(monkeypatch, {"code": 10003, "msg": f"invalid param app_secret={FEISHU_SECRET}"})

    result = messaging_verify.verify_platform_credentials("feishu", FEISHU_ENV)

    assert result["ok"] is False
    assert result["state"] == "rejected"
    assert result["code"] == 10003
    assert "10003" in result["message"]
    assert FEISHU_SECRET not in json.dumps(result)


def test_feishu_without_credentials_is_not_a_rejection(monkeypatch):
    def boom(*_a, **_k):
        raise AssertionError("must not dial without credentials")

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", boom)

    result = messaging_verify.verify_platform_credentials("feishu", {"FEISHU_APP_ID": "cli_app_123"})

    assert result == {
        "ok": False, "checked": False, "state": "no_credentials", "code": None,
        "message": "feishu: no saved credential to check (missing FEISHU_APP_ID / FEISHU_APP_SECRET).",
    }


def test_timeout_degrades_to_unreachable_not_rejected(monkeypatch):
    def timed_out(request, timeout=None):
        raise urllib.error.URLError(TimeoutError("timed out"))

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", timed_out)

    result = messaging_verify.verify_platform_credentials("feishu", FEISHU_ENV)

    assert result["ok"] is False
    assert result["checked"] is True
    assert result["state"] == "unreachable"  # not "rejected": the credentials were never judged
    assert result["code"] is None
    assert "5s" in result["message"]
    assert FEISHU_SECRET not in result["message"]


def test_http_error_body_is_still_judged(monkeypatch):
    body = json.dumps({"code": 99992361, "msg": "invalid app_id"}).encode("utf-8")

    def unauthorized(request, timeout=None):
        raise urllib.error.HTTPError(request.full_url, 400, "Bad Request", {}, _BytesReader(body))

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", unauthorized)

    result = messaging_verify.verify_platform_credentials("feishu", FEISHU_ENV)

    assert result["state"] == "rejected"
    assert result["code"] == 99992361


class _BytesReader:
    def __init__(self, body: bytes):
        self._body = body

    def read(self) -> bytes:
        return self._body


def test_wecom_callback_uses_gettoken_errcode(monkeypatch):
    captured: dict = {}
    _patch_get(monkeypatch, {"errcode": 0, "errmsg": "ok", "access_token": "at-not-for-display"}, captured=captured)

    result = messaging_verify.verify_platform_credentials(
        "wecom_callback",
        {"WECOM_CALLBACK_CORP_ID": "ww-corp", "WECOM_CALLBACK_CORP_SECRET": WECOM_CORP_SECRET},
    )

    assert result["state"] == "accepted"
    assert result["code"] == 0
    assert "gettoken" in captured["url"]
    assert "corpid=ww-corp" in captured["url"]
    assert WECOM_CORP_SECRET not in json.dumps(result)
    assert "at-not-for-display" not in json.dumps(result)


def test_wecom_smart_robot_is_unsupported_not_a_fake_verdict(monkeypatch):
    def boom(*_a, **_k):
        raise AssertionError("the WebSocket credential has no HTTP endpoint to dial")

    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", boom)

    result = messaging_verify.verify_platform_credentials(
        "wecom", {"WECOM_BOT_ID": "bot", "WECOM_SECRET": "s3cret-wecom"})

    assert result["ok"] is False
    assert result["checked"] is False
    assert result["state"] == "unsupported"
    assert result["code"] is None


def test_unknown_platform_is_unsupported_and_never_raises():
    result = messaging_verify.verify_platform_credentials("telegram", {"TELEGRAM_BOT_TOKEN": "1:x"})

    assert result["state"] == "unsupported"
    assert result["checked"] is False


def test_a_secret_never_reaches_the_log(monkeypatch, caplog):
    _patch_post(monkeypatch, {"code": 10003, "msg": f"bad secret {FEISHU_SECRET}"})

    with caplog.at_level("DEBUG", logger="hermes_cli.messaging_verify"):
        result = messaging_verify.verify_platform_credentials("feishu", FEISHU_ENV)

    assert result["state"] == "rejected"
    assert FEISHU_SECRET not in caplog.text


@pytest.mark.parametrize("platform_id", ["feishu", "wecom_callback"])
def test_non_json_answer_is_unreachable(monkeypatch, platform_id):
    monkeypatch.setattr(messaging_verify.urllib.request, "urlopen", lambda *a, **k: _HtmlResponse())

    env = FEISHU_ENV if platform_id == "feishu" else {
        "WECOM_CALLBACK_CORP_ID": "ww-corp", "WECOM_CALLBACK_CORP_SECRET": WECOM_CORP_SECRET}
    result = messaging_verify.verify_platform_credentials(platform_id, env)

    assert result["state"] == "unreachable"
    assert result["code"] is None


class _HtmlResponse:
    def read(self) -> bytes:
        return b"<html>gateway</html>"

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False
