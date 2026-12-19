"""V6 审批桥（飞书侧）：决策出站报文、开关与零请求退化。

桥只在 SEAKOI_APPROVAL_BRIDGE_URL 已设时工作；未设时 post_decision 返回 0 且不发请求，
飞书卡片回调行为与未接桥完全一致。
"""

from __future__ import annotations

import json

import pytest

from plugins.platforms.feishu import feishu_approval_bridge as bridge


def test_verdict_mapping() -> None:
    assert bridge.verdict_for_choice("deny") == "reject"
    assert bridge.verdict_for_choice(" DENY ") == "reject"
    assert bridge.verdict_for_choice("reject") == "reject"
    assert bridge.verdict_for_choice("approve_once") == "approve"
    assert bridge.verdict_for_choice("approve_session") == "approve"
    assert bridge.verdict_for_choice("approve_always") == "approve"
    assert bridge.verdict_for_choice("") == "approve"


def test_bridge_base_reads_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(bridge.BRIDGE_ENV, raising=False)
    assert bridge.bridge_base() == ""
    monkeypatch.setenv(bridge.BRIDGE_ENV, "   ")
    assert bridge.bridge_base() == ""
    monkeypatch.setenv(bridge.BRIDGE_ENV, "  http://bridge.test/  ")
    assert bridge.bridge_base() == "http://bridge.test"


def test_build_payload_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(bridge.TENANT_ENV, raising=False)
    assert bridge.build_payload("ap_1", "deny", user_id="", open_id="ou_1") == {
        "approvalId": "ap_1",
        "verdict": "reject",
        "actorId": "ou_1",
        "tenantId": "default",
    }
    monkeypatch.setenv(bridge.TENANT_ENV, "t-accept")
    assert bridge.build_payload("ap_1", "approve_once", user_id="u1")["tenantId"] == (
        "t-accept"
    )
    assert bridge.build_payload("ap_1", "approve_once", user_id="u1")["actorId"] == "u1"


def test_disabled_bridge_makes_no_request() -> None:
    calls: list[object] = []

    def opener(*args: object, **kwargs: object) -> object:  # pragma: no cover
        calls.append(args)
        return object()

    assert bridge.post_decision({"approvalId": "ap_1"}, base_url="", opener=opener) == 0
    assert calls == []


def test_post_decision_wire_shape() -> None:
    captured: dict[str, object] = {}

    class Response:
        status = 202

        def __init__(self) -> None:
            self.closed = False

        def close(self) -> None:
            self.closed = True

    response = Response()

    def opener(request, timeout=None):
        captured["url"] = request.full_url
        captured["method"] = request.get_method()
        captured["body"] = json.loads(request.data.decode("utf-8"))
        captured["content_type"] = request.get_header("Content-type")
        captured["timeout"] = timeout
        return response

    status = bridge.post_decision(
        {"approvalId": "ap_1", "verdict": "approve"}, base_url="http://b.test", opener=opener
    )
    assert status == 202
    assert response.closed is True
    assert captured["url"] == "http://b.test" + bridge.BRIDGE_PATH
    assert captured["method"] == "POST"
    assert captured["body"] == {"approvalId": "ap_1", "verdict": "approve"}
    assert captured["content_type"] == "application/json"
    assert captured["timeout"] == bridge.TIMEOUT_SECONDS


def test_post_decision_propagates_transport_error() -> None:
    def opener(request, timeout=None):  # pragma: no cover
        raise OSError("bridge down")

    with pytest.raises(OSError):
        bridge.post_decision({"approvalId": "ap_1"}, base_url="http://b.test", opener=opener)
