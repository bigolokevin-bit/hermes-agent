"""Real credential verification for a messaging platform, with no live adapter in the loop.

The dashboard's channel editor needs "are these saved credentials accepted by the vendor?" at save
time. The Channels ``/test`` route answers a different question — is the RUNNING gateway's existing
connection healthy — so right after a credential change it keeps reporting the previous (still
connected) adapter. This module dials the vendor once with the profile's SAVED values instead.

Rules:
* Only the credited endpoint is called; nothing is sent to a chat.
* ``accepted`` means the vendor itself answered ``code == 0`` (Feishu) / ``errcode == 0`` (WeCom).
* Secrets never leave this module: no token or secret is returned, logged or echoed, and an upstream
  message that happens to contain one is scrubbed before it reaches the caller or the log.
* Every failure is a structured result; nothing raises (a 500 from the editor would be worse than
  "could not check").
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from typing import Any, Optional

_log = logging.getLogger("hermes_cli.messaging_verify")

VERIFY_TIMEOUT_SECONDS = 5.0
_MAX_MESSAGE_CHARS = 240

_FEISHU_TOKEN_URLS = {
    "feishu": "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
    "lark": "https://open.larksuite.com/open-apis/auth/v3/tenant_access_token/internal",
}
_WECOM_CALLBACK_TOKEN_URL = "https://qyapi.weixin.qq.com/cgi-bin/gettoken"


def _scrub(text: Any, secrets: list[str]) -> str:
    """One printable line with every known secret removed (belt and braces: shapes may reach us)."""
    line = " ".join(str(text or "").split())
    for secret in secrets:
        if secret and len(secret) >= 4:
            line = line.replace(secret, "***")
    return line[:_MAX_MESSAGE_CHARS]


def _result(
    ok: bool, checked: bool, state: str, code: Any, message: str,
) -> dict[str, Any]:
    return {"ok": ok, "checked": checked, "state": state, "code": code, "message": message}


def _accepted(message: str, code: Any = 0) -> dict[str, Any]:
    return _result(True, True, "accepted", code, message)


def _rejected(code: Any, message: str) -> dict[str, Any]:
    return _result(False, True, "rejected", code, message)


def _unreachable(message: str) -> dict[str, Any]:
    """The vendor could not be asked at all (timeout, DNS, TLS, non-JSON body).

    Deliberately NOT ``rejected``: the credentials were never judged, so telling the user they are
    wrong would be a lie (and would send them hunting for a new app secret)."""
    return _result(False, True, "unreachable", None, message)


def _unsupported(platform_id: str, detail: str) -> dict[str, Any]:
    return _result(False, False, "unsupported", None, f"{platform_id}: {detail}")


def _no_credentials(platform_id: str, keys: str) -> dict[str, Any]:
    return _result(
        False, False, "no_credentials", None,
        f"{platform_id}: no saved credential to check (missing {keys}).",
    )


def _post_json(url: str, body: Mapping[str, Any], *, timeout: float) -> tuple[Optional[dict], Optional[str]]:
    """``(parsed_json, error)``; error is a short, secret-free description of what went wrong."""
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        # The vendor answers credential errors with a JSON body even on 4xx; try to read it.
        try:
            raw = exc.read()
        except Exception:  # health: allow BLE001 -- an unreadable error body is just "unreachable"
            return None, f"HTTP {exc.code}"
    except TimeoutError:
        return None, f"timed out after {timeout:g}s"
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", None)
        if isinstance(reason, TimeoutError):
            return None, f"timed out after {timeout:g}s"
        return None, "could not reach the vendor endpoint"
    except OSError:
        return None, "could not reach the vendor endpoint"
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, "the vendor answered with something that is not JSON"
    return (parsed if isinstance(parsed, dict) else None), None


def _get_json(url: str, *, timeout: float) -> tuple[Optional[dict], Optional[str]]:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        try:
            raw = exc.read()
        except Exception:  # health: allow BLE001 -- an unreadable error body is just "unreachable"
            return None, f"HTTP {exc.code}"
    except TimeoutError:
        return None, f"timed out after {timeout:g}s"
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", None)
        if isinstance(reason, TimeoutError):
            return None, f"timed out after {timeout:g}s"
        return None, "could not reach the vendor endpoint"
    except OSError:
        return None, "could not reach the vendor endpoint"
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, "the vendor answered with something that is not JSON"
    return (parsed if isinstance(parsed, dict) else None), None


def _verify_feishu(env: Mapping[str, str], *, timeout: float) -> dict[str, Any]:
    app_id = (env.get("FEISHU_APP_ID") or "").strip()
    app_secret = (env.get("FEISHU_APP_SECRET") or "").strip()
    if not app_id or not app_secret:
        return _no_credentials("feishu", "FEISHU_APP_ID / FEISHU_APP_SECRET")
    domain = (env.get("FEISHU_DOMAIN") or env.get("LARK_DOMAIN") or "feishu").strip().lower()
    url = _FEISHU_TOKEN_URLS.get("lark" if domain == "lark" else "feishu", _FEISHU_TOKEN_URLS["feishu"])
    secrets = [app_secret]
    body, error = _post_json(url, {"app_id": app_id, "app_secret": app_secret}, timeout=timeout)
    if body is None:
        return _unreachable(_scrub(f"Feishu credential check failed: {error}", secrets))
    code = body.get("code")
    if code == 0:
        return _accepted("Feishu accepted the saved app_id / app_secret.", code)
    detail = _scrub(body.get("msg") or "the app_id / app_secret pair was refused", secrets)
    return _rejected(code, _scrub(f"Feishu rejected the saved credentials (code {code}): {detail}", secrets))


def _verify_wecom_callback(env: Mapping[str, str], *, timeout: float) -> dict[str, Any]:
    corp_id = (env.get("WECOM_CALLBACK_CORP_ID") or "").strip()
    corp_secret = (env.get("WECOM_CALLBACK_CORP_SECRET") or "").strip()
    if not corp_id or not corp_secret:
        return _no_credentials("wecom_callback", "WECOM_CALLBACK_CORP_ID / WECOM_CALLBACK_CORP_SECRET")
    secrets = [corp_secret]
    query = urllib.parse.urlencode({"corpid": corp_id, "corpsecret": corp_secret})
    # The secret rides in the query string, so this URL is never logged or returned.
    body, error = _get_json(f"{_WECOM_CALLBACK_TOKEN_URL}?{query}", timeout=timeout)
    if body is None:
        return _unreachable(_scrub(f"WeCom callback credential check failed: {error}", secrets))
    code = body.get("errcode")
    if code == 0:
        return _accepted("WeCom accepted the saved corp ID / corp secret.", code)
    detail = _scrub(body.get("errmsg") or "the corp ID / corp secret pair was refused", secrets)
    return _rejected(code, _scrub(f"WeCom rejected the saved credentials (errcode {code}): {detail}", secrets))


def _verify_wecom(env: Mapping[str, str], *, timeout: float) -> dict[str, Any]:
    """WeCom's Smart Robot authenticates over a WebSocket (``WECOM_BOT_ID``/``WECOM_SECRET``).

    There is no HTTP dialing endpoint for that credential, and this module never sends a message to
    a chat to test one, so the honest answer is ``unsupported`` — the caller must read the gateway's
    live connection state (or reconnect) instead of a fabricated verdict."""
    if not (env.get("WECOM_BOT_ID") or "").strip() and not (env.get("WECOM_SECRET") or "").strip():
        return _no_credentials("wecom", "WECOM_BOT_ID / WECOM_SECRET")
    return _unsupported(
        "wecom",
        "the Smart Robot credential has no HTTP check endpoint (it connects over WebSocket); "
        "reconnect it and read the live connection state instead.",
    )


_PROBES: dict[str, Callable[..., dict[str, Any]]] = {
    "feishu": _verify_feishu,
    "wecom": _verify_wecom,
    "wecom_callback": _verify_wecom_callback,
}


def verify_platform_credentials(
    platform_id: str, env: Mapping[str, str], *, timeout: float = VERIFY_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Ask the vendor whether it accepts this platform's saved credentials.

    ``env`` is the profile's saved credential mapping (its ``.env`` plus resolved secret-source
    values) — never the dashboard process's ``os.environ``. Returns
    ``{"ok", "checked", "state", "code", "message"}`` with ``state`` one of ``accepted``,
    ``rejected``, ``unsupported``, ``no_credentials`` or ``unreachable`` (see
    :func:`_unreachable`)."""
    probe = _PROBES.get(platform_id)
    if probe is None:
        return _unsupported(platform_id, "no credential check is implemented for this platform yet.")
    try:
        return probe(env, timeout=timeout)
    except Exception as exc:  # health: allow BLE001 -- the editor must get a verdict, never a 500
        _log.warning("Credential check for %s failed unexpectedly: %s", platform_id, type(exc).__name__)
        return _unreachable(_scrub(f"credential check failed: {type(exc).__name__}", []))
