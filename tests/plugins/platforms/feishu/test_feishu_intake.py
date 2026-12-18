"""W11 offline unit tests for the Feishu ticket-intake business logic.

Covers the pure maturity rules, the receipt builders and the stdlib-urllib BFF
client (``post_intake``). Everything runs offline: the network call is mocked at
``urllib.request.urlopen`` so no real socket is ever opened (the repo test fence
refuses off-machine lookups anyway).
"""

from __future__ import annotations

import io
import json
import urllib.error
import urllib.request

import pytest

from plugins.platforms.feishu.feishu_intake import (
    INTAKE_PATH,
    IntakeConfig,
    IntakeError,
    assess_maturity,
    build_insufficient_receipt,
    build_receipt,
    build_title,
    post_intake,
)

BASE_URL = "http://bff.test:8101"
TOKEN = "tok_test"
TENANT = "tnt_test"


def _cfg(base_url: str = BASE_URL) -> IntakeConfig:
    return IntakeConfig(
        enabled=True,
        base_url=base_url,
        internal_token=TOKEN,
        tenant_id=TENANT,
    )


# --- assess_maturity: mature -------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "建单：实现一个每天定时导出销售报表的功能",  # strong prefix + action
        "帮我开发一个数据分析看板",  # soft + action + len>=8
        "新增一个用户审批流程",  # action + len>=8
        "build a sales report dashboard",  # english action + len>=8
        "做一个自动提醒功能",  # 做一个 + 功能 + len>=8
    ],
)
def test_assess_mature(text):
    verdict = assess_maturity(text)
    assert verdict.mature is True
    assert verdict.reason == "mature"
    assert verdict.missing == []


# --- assess_maturity: insufficient ------------------------------------------


def test_assess_too_short_is_insufficient():
    verdict = assess_maturity("好")
    assert verdict.mature is False
    assert verdict.reason == "insufficient"
    assert verdict.missing  # non-empty checklist


def test_candidate_but_short_is_insufficient():
    # strong prefix present but under the mature length floor
    verdict = assess_maturity("建单功能")
    assert verdict.mature is False
    assert verdict.reason == "insufficient"
    assert verdict.missing


def test_soft_intent_without_action_is_insufficient():
    verdict = assess_maturity("帮我处理一下")
    assert verdict.mature is False
    assert verdict.reason == "insufficient"
    assert verdict.missing


# --- assess_maturity: not_a_request -----------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "什么是飞书？",  # question marker, no intent
        "今天天气不错",  # no intent at all
        "How does the gateway work?",  # english question, no actionable intent
    ],
)
def test_assess_not_a_request(text):
    verdict = assess_maturity(text)
    assert verdict.mature is False
    assert verdict.reason == "not_a_request"


# --- build_title ------------------------------------------------------------


def test_build_title_strips_ticket_prefix():
    assert build_title("建单：实现导出功能") == "实现导出功能"


def test_build_title_first_line_only():
    assert build_title("第一行需求\n第二行补充") == "第一行需求"


def test_build_title_truncates_to_cap():
    long = "x" * 300
    assert len(build_title(long)) <= 120


def test_build_title_empty_fallback():
    assert build_title("") == "飞书需求建单"


# --- build_receipt ----------------------------------------------------------


def test_build_receipt_created_with_artifact():
    receipt = build_receipt("wf_1", "art_1", created=True)
    assert "已建单" in receipt
    assert "wf_1" in receipt
    assert "art_1" in receipt


def test_build_receipt_replay_noted():
    receipt = build_receipt("wf_1", "art_1", created=False)
    assert "重复消息" in receipt
    assert "wf_1" in receipt


def test_build_receipt_without_artifact():
    receipt = build_receipt("wf_1", None, created=True)
    assert "wf_1" in receipt
    assert "暂无" in receipt


# --- build_insufficient_receipt ---------------------------------------------


def test_build_insufficient_receipt_lists_items():
    receipt = build_insufficient_receipt(["缺 A", "缺 B"])
    assert "未建单" in receipt
    assert "缺 A" in receipt
    assert "缺 B" in receipt


def test_build_insufficient_receipt_empty_fallback():
    receipt = build_insufficient_receipt([])
    assert "未建单" in receipt
    # fallback line present when the checklist is empty
    assert len(receipt.splitlines()) >= 2


# --- post_intake: success ---------------------------------------------------


class _FakeResp:
    def __init__(self, body: bytes, status: int = 200):
        self._body = body
        self.status = status

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_post_intake_success_sends_contract_and_parses(monkeypatch):
    captured = {}

    def fake_urlopen(req, timeout=None):
        captured["req"] = req
        captured["timeout"] = timeout
        return _FakeResp(
            b'{"workflowId":"wf_1","artifactId":"art_1","versionNo":1,"created":true}'
        )

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    result = post_intake(
        _cfg(),
        title="实现导出",
        requirement="实现一个导出报表的功能",
        source_ref="om_msg_1",
        requested_by="ou_user",
    )

    assert result["workflowId"] == "wf_1"
    assert result["created"] is True

    req = captured["req"]
    assert req.full_url == BASE_URL + INTAKE_PATH
    assert req.method == "POST"
    # urllib capitalizes header names on the Request object
    assert req.headers["X-tenant-id"] == TENANT
    assert req.headers["X-internal-token"] == TOKEN

    body = json.loads(req.data.decode("utf-8"))
    assert body["sourceRef"] == "om_msg_1"
    assert body["sourceChannel"] == "feishu"
    assert body["maturity"] == "mature"
    assert body["requestedBy"] == "ou_user"
    assert body["title"] == "实现导出"
    assert body["requirement"] == "实现一个导出报表的功能"


# --- post_intake: failures --------------------------------------------------


def test_post_intake_http_error_raises_intake_error(monkeypatch):
    def fake_urlopen(req, timeout=None):
        raise urllib.error.HTTPError(
            req.full_url, 400, "Bad Request", {}, io.BytesIO(b'{"message":"invalid body"}')
        )

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    with pytest.raises(IntakeError) as excinfo:
        post_intake(
            _cfg(),
            title="t",
            requirement="r",
            source_ref="om_1",
            requested_by="ou_1",
        )
    assert "400" in str(excinfo.value)


def test_post_intake_url_error_raises_intake_error(monkeypatch):
    def fake_urlopen(req, timeout=None):
        raise urllib.error.URLError("connection refused")

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    with pytest.raises(IntakeError):
        post_intake(
            _cfg(),
            title="t",
            requirement="r",
            source_ref="om_1",
            requested_by="ou_1",
        )


def test_post_intake_empty_base_url_raises_without_network():
    with pytest.raises(IntakeError):
        post_intake(
            _cfg(base_url=""),
            title="t",
            requirement="r",
            source_ref="om_1",
            requested_by="ou_1",
        )


def test_post_intake_invalid_json_raises_intake_error(monkeypatch):
    def fake_urlopen(req, timeout=None):
        return _FakeResp(b"not-json")

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    with pytest.raises(IntakeError):
        post_intake(
            _cfg(),
            title="t",
            requirement="r",
            source_ref="om_1",
            requested_by="ou_1",
        )