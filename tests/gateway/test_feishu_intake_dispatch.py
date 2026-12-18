"""W11 feishu ticket-intake side-channel: dispatch gating + receipt behavior.

Offline only. ``post_intake`` is monkeypatched (never touches the network — the
test conftest would refuse it anyway) and ``adapter.send`` is captured. Pins the
two invariants that matter for a side-channel bolted onto the Q&A path:

* the intake branch is fire-and-forget and NEVER blocks or alters normal agent
  Q&A (a BFF failure is swallowed, the message still reaches the agent path);
* it only fires for the narrow trigger: flag on + group/channel/thread + @bot +
  non-command TEXT (a vague requirement gets a maturity receipt, not a ticket).
"""

from __future__ import annotations

import asyncio

import pytest

from gateway.config import Platform
from gateway.platforms.event import MessageEvent, MessageType
from gateway.session import SessionSource
from plugins.platforms.feishu import feishu_intake
from tests.gateway.feishu_helpers import make_adapter_skeleton

BASE_URL = "http://bff.test:8101"
TOKEN = "tok_test"
TENANT = "tnt_test"


def _adapter(*, enabled: bool = True, base_url: str = BASE_URL,
             token: str = TOKEN, tenant: str = TENANT):
    """A FeishuAdapter skeleton with the W11 intake attributes wired on.

    ``make_adapter_skeleton`` builds via ``object.__new__`` (bypasses
    ``__init__``), so the W11 settings are not present — set them explicitly.
    """
    adapter = make_adapter_skeleton()
    adapter._w11_intake_enabled = enabled
    adapter._w11_intake_base_url = base_url
    adapter._w11_intake_internal_token = token
    adapter._w11_intake_tenant_id = tenant
    adapter._w11_intake_tasks = set()
    return adapter


def _event(text: str, *, chat_type: str = "group", chat_id: str = "oc_group",
           message_id: str = "om_msg_1", mentioned: bool = True,
           user_id: str = "ou_sender",
           message_type: MessageType = MessageType.TEXT) -> MessageEvent:
    source = SessionSource(
        platform=Platform.FEISHU, chat_id=chat_id, chat_type=chat_type,
        user_id=user_id,
    )
    return MessageEvent(
        text=text,
        message_type=message_type,
        user_id=user_id,
        source=source,
        message_id=message_id,
        metadata={"feishu_bot_mentioned": mentioned},
    )


def _capture_send(sent: list):
    async def fake_send(chat_id, content, reply_to=None, metadata=None):
        sent.append({"chat_id": chat_id, "content": content, "reply_to": reply_to})
    return fake_send


def _fake_post(calls: list, result: dict):
    def post(cfg, *, title, requirement, source_ref, requested_by):
        calls.append({"cfg": cfg, "title": title, "requirement": requirement,
                      "source_ref": source_ref, "requested_by": requested_by})
        return result
    return post


# --- side channel: _run_w11_intake -------------------------------------------

@pytest.mark.asyncio
async def test_run_intake_mature_posts_and_receipts(monkeypatch):
    """验收①: @bot one-line requirement -> intake posted, receipt carries workflowId."""
    adapter = _adapter()
    sent: list = []
    calls: list = []
    monkeypatch.setattr(adapter, "send", _capture_send(sent))
    monkeypatch.setattr(
        feishu_intake, "post_intake",
        _fake_post(calls, {"workflowId": "wf_123", "artifactId": "art_456",
                           "versionNo": 1, "created": True}),
    )
    event = _event("建单：实现一个每天自动导出报表的功能", message_id="om_msg_42")
    await adapter._run_w11_intake(event)

    assert len(calls) == 1
    # idempotency key is the feishu message_id (BFF dedupes on sourceRef)
    assert calls[0]["source_ref"] == "om_msg_42"
    assert calls[0]["cfg"].base_url == BASE_URL
    assert calls[0]["cfg"].tenant_id == TENANT
    assert calls[0]["requested_by"] == "ou_sender"
    assert len(sent) == 1
    assert "wf_123" in sent[0]["content"]          # receipt contains workflowId
    assert "art_456" in sent[0]["content"]         # ... and the first PRD artifact
    assert sent[0]["reply_to"] == "om_msg_42"


@pytest.mark.asyncio
async def test_run_intake_insufficient_no_ticket_receipt_only(monkeypatch):
    """验收②/D1: vague requirement -> maturity receipt, NO ticket created."""
    adapter = _adapter()
    sent: list = []
    calls: list = []
    monkeypatch.setattr(adapter, "send", _capture_send(sent))
    monkeypatch.setattr(feishu_intake, "post_intake", _fake_post(calls, {}))
    # soft intent ("请/帮我"), no actionable object -> insufficient
    event = _event("请帮我处理一下这个事情", message_id="om_msg_7")
    await adapter._run_w11_intake(event)

    assert not calls                              # no ticket (D1 ruling)
    assert len(sent) == 1
    assert "成熟度不足" in sent[0]["content"]      # maturity-insufficient receipt
    assert sent[0]["reply_to"] == "om_msg_7"


@pytest.mark.asyncio
async def test_run_intake_not_a_request_is_silent(monkeypatch):
    """A plain question (no build intent) is left to the agent — no receipt, no ticket."""
    adapter = _adapter()
    sent: list = []
    calls: list = []
    monkeypatch.setattr(adapter, "send", _capture_send(sent))
    monkeypatch.setattr(feishu_intake, "post_intake", _fake_post(calls, {}))
    event = _event("什么是飞书多维表格？", message_id="om_msg_3")
    await adapter._run_w11_intake(event)

    assert not calls
    assert not sent                               # silent


@pytest.mark.asyncio
async def test_run_intake_bff_failure_does_not_raise(monkeypatch):
    """验收③(robustness): a BFF failure is swallowed — Q&A path is never affected."""
    adapter = _adapter()
    sent: list = []
    monkeypatch.setattr(adapter, "send", _capture_send(sent))

    def boom(cfg, *, title, requirement, source_ref, requested_by):
        raise feishu_intake.IntakeError("intake HTTP 500: upstream down")

    monkeypatch.setattr(feishu_intake, "post_intake", boom)
    event = _event("建单：实现每天自动导出报表的功能", message_id="om_msg_9")
    await adapter._run_w11_intake(event)          # must not raise
    assert not sent                               # no receipt on failure


# --- gating: _maybe_start_w11_intake -----------------------------------------

@pytest.mark.asyncio
async def test_gate_flag_off_no_spawn():
    adapter = _adapter(enabled=False)
    adapter._maybe_start_w11_intake(_event("建单：实现每天自动导出报表"))
    assert not adapter._w11_intake_tasks


@pytest.mark.asyncio
async def test_gate_dm_no_spawn():
    adapter = _adapter(enabled=True)
    adapter._maybe_start_w11_intake(_event("建单：实现每天自动导出报表", chat_type="dm"))
    assert not adapter._w11_intake_tasks


@pytest.mark.asyncio
async def test_gate_no_mention_no_spawn():
    adapter = _adapter(enabled=True)
    adapter._maybe_start_w11_intake(_event("建单：实现每天自动导出报表", mentioned=False))
    assert not adapter._w11_intake_tasks


@pytest.mark.asyncio
async def test_gate_command_no_spawn():
    adapter = _adapter(enabled=True)
    adapter._maybe_start_w11_intake(_event("/new"))
    assert not adapter._w11_intake_tasks


@pytest.mark.asyncio
async def test_gate_non_text_no_spawn():
    adapter = _adapter(enabled=True)
    adapter._maybe_start_w11_intake(
        _event("建单：实现每天自动导出报表", message_type=MessageType.VOICE))
    assert not adapter._w11_intake_tasks


@pytest.mark.asyncio
async def test_gate_all_pass_spawns_one_task(monkeypatch):
    adapter = _adapter(enabled=True)
    posted: list = []
    monkeypatch.setattr(feishu_intake, "post_intake", _fake_post(posted, {}))
    # not_a_request text -> the spawned task runs silently (no network)
    adapter._maybe_start_w11_intake(_event("什么是飞书？", mentioned=True))
    assert len(adapter._w11_intake_tasks) == 1
    await asyncio.gather(*list(adapter._w11_intake_tasks))
    assert not posted                             # silent: not a build request


# --- config wiring: _load_settings -------------------------------------------

def test_load_settings_reads_seakoi_env(monkeypatch):
    from plugins.platforms.feishu.adapter import FeishuAdapter
    monkeypatch.setenv("FEISHU_APP_ID", "cli_test")
    monkeypatch.setenv("FEISHU_APP_SECRET", "secret_test")
    monkeypatch.setenv("SEAKOI_W11_INTAKE", "on")
    monkeypatch.setenv("SEAKOI_BFF_BASE_URL", "http://bff.local:8101")
    monkeypatch.setenv("SEAKOI_BFF_INTERNAL_TOKEN", "tok_env")
    monkeypatch.setenv("SEAKOI_BFF_TENANT_ID", "tnt_env")

    settings = FeishuAdapter._load_settings(extra={})
    assert settings.w11_intake_enabled is True
    assert settings.w11_intake_base_url == "http://bff.local:8101"
    assert settings.w11_intake_internal_token == "tok_env"
    assert settings.w11_intake_tenant_id == "tnt_env"


def test_load_settings_w11_default_off(monkeypatch):
    """Rollback invariant: with no env, the intake side-channel is OFF."""
    from plugins.platforms.feishu.adapter import FeishuAdapter
    monkeypatch.setenv("FEISHU_APP_ID", "cli_test")
    monkeypatch.setenv("FEISHU_APP_SECRET", "secret_test")
    monkeypatch.delenv("SEAKOI_W11_INTAKE", raising=False)

    settings = FeishuAdapter._load_settings(extra={})
    assert settings.w11_intake_enabled is False