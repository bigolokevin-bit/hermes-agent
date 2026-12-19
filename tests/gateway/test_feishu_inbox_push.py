"""B5b 收件箱推送（飞书侧）：开关默认关、空集零发信、按 workflow 聚合成一条、去重。"""

from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest

from plugins.platforms.feishu import feishu_inbox_push as push


_ENV_KEYS = (
    push.ENABLED_ENV,
    push.BASE_URL_ENV,
    push.TOKEN_ENV,
    push.TENANT_ENV,
    push.EMPLOYEE_ENV,
    push.CHAT_ID_ENV,
    push.INTERVAL_ENV,
)


def _env(**over: str) -> dict[str, str]:
    base = {
        push.ENABLED_ENV: "1",
        push.BASE_URL_ENV: "http://inbox.test/",
        push.TOKEN_ENV: "tok",
        push.TENANT_ENV: "t-1",
        push.EMPLOYEE_ENV: "emp_1",
        push.CHAT_ID_ENV: "oc_chat",
        push.INTERVAL_ENV: "30",
    }
    base.update(over)
    return base


def _response(body: Any, status: int = 200) -> Any:
    class _Response:
        def __init__(self) -> None:
            self.status = status
            self._raw = json.dumps(body, ensure_ascii=False).encode("utf-8") if not isinstance(body, bytes) else body
            self.closed = False

        def read(self) -> bytes:
            return self._raw

        def close(self) -> None:
            self.closed = True

    return _Response()


def _item(workflow_id: str, source: str, ident: str, occurred_at: str = "2026-12-19T10:00:00Z", **over: Any) -> dict[str, Any]:
    key = {
        "approval": "approvalId",
        "question": "questionId",
        "artifact_review": "reviewId",
    }[source]
    row: dict[str, Any] = {
        "workflowId": workflow_id,
        "source": source,
        key: ident,
        "occurredAt": occurred_at,
    }
    row.update(over)
    return row


def _config() -> push.InboxPushConfig:
    config = push.load_config(_env())
    assert config is not None
    return config


def test_disabled_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in _ENV_KEYS:
        monkeypatch.delenv(key, raising=False)
    assert push.load_config() is None
    assert push.load_config({}) is None
    assert push.load_config(_env(**{push.ENABLED_ENV: "0"})) is None


def test_enabled_but_missing_config_is_none() -> None:
    assert push.load_config(_env(**{push.CHAT_ID_ENV: " "})) is None
    assert push.load_config(_env(**{push.TOKEN_ENV: ""})) is None


def test_config_defaults() -> None:
    config = push.load_config({push.ENABLED_ENV: "true", push.BASE_URL_ENV: "http://inbox.test/",
                               push.TOKEN_ENV: "tok", push.EMPLOYEE_ENV: "emp_1",
                               push.CHAT_ID_ENV: "oc_chat"})
    assert config is not None
    assert config.base_url == "http://inbox.test"
    assert config.tenant_id == push.DEFAULT_TENANT
    assert config.interval_seconds == push.DEFAULT_INTERVAL_SECONDS


def test_fetch_inbox_request_shape() -> None:
    captured: list[Any] = []

    def opener(request: Any, *, timeout: float) -> Any:
        captured.append((request, timeout))
        return _response({"items": []})

    body = push.fetch_inbox(_config(), opener=opener)
    assert body == {"items": []}
    request, timeout = captured[0]
    assert request.full_url == "http://inbox.test/v1/me/inbox"
    headers = {str(k).lower(): v for k, v in request.headers.items()}
    assert headers["x-tenant-id"] == "t-1"
    assert headers["x-actor-id"] == "emp_1"
    assert headers["x-internal-token"] == "tok"
    assert timeout == push.TIMEOUT_SECONDS


@pytest.mark.parametrize(
    "body,status",
    [
        ({"items": []}, 500),
        (b"not-json", 200),
        ({"items": "nope"}, 200),
        (["not-a-map"], 200),
    ],
)
def test_fetch_inbox_rejects_bad_responses(body: Any, status: int) -> None:
    with pytest.raises(push.InboxFetchError):
        push.fetch_inbox(_config(), opener=lambda request, *, timeout: _response(body, status))


def test_fetch_inbox_wraps_transport_errors() -> None:
    def opener(request: Any, *, timeout: float) -> Any:
        raise OSError("boom")

    with pytest.raises(push.InboxFetchError):
        push.fetch_inbox(_config(), opener=opener)


def test_group_by_workflow_ignores_malformed() -> None:
    items = [
        _item("wf_b", "approval", "ap_1", "2026-12-19T09:00:00Z"),
        "junk",
        {"source": "approval"},
        _item("wf_a", "question", "q_1"),
    ]
    grouped = push.group_by_workflow(items)
    assert list(grouped) == ["wf_a", "wf_b"]


def test_build_message_none_for_empty() -> None:
    assert push.build_message("emp_1", {}) is None


def test_build_message_lists_workflows_and_ids() -> None:
    grouped = push.group_by_workflow(
        [_item("wf_a", "approval", "ap_1", action="deploy"),
         _item("wf_a", "artifact_review", "rv_1", verdict="approve"),
         _item("wf_b", "question", "q_1")]
    )
    message = push.build_message("emp_1", grouped)
    assert message is not None
    assert "emp_1" in message and "3 项" in message and "2 个工作流" in message
    assert "wf_a" in message and "ap_1" in message and "rv_1" in message
    assert "wf_b" in message and "q_1" in message
    assert "@all" not in message


@pytest.mark.asyncio
async def test_empty_inbox_sends_nothing() -> None:
    sent: list[tuple[str, str]] = []

    async def send(chat_id: str, content: str) -> None:
        sent.append((chat_id, content))

    count = await push.run_once(_config(), send=send, fetcher=lambda config: {"items": []}, seen=set())
    assert count == 0
    assert sent == []


@pytest.mark.asyncio
async def test_multi_workflow_items_send_one_message() -> None:
    sent: list[tuple[str, str]] = []
    body = {"items": [_item("wf_a", "approval", "ap_1"), _item("wf_a", "question", "q_1"),
                      _item("wf_b", "artifact_review", "rv_1")]}

    async def send(chat_id: str, content: str) -> Any:
        sent.append((chat_id, content))
        return type("Result", (), {"success": True})()

    seen: set[Any] = set()
    count = await push.run_once(_config(), send=send, fetcher=lambda config: body, seen=seen)
    assert count == 1
    assert len(sent) == 1
    chat_id, message = sent[0]
    assert chat_id == "oc_chat"
    assert "wf_a" in message and "wf_b" in message


@pytest.mark.asyncio
async def test_dedupe_then_new_item_notifies_again() -> None:
    sent: list[str] = []
    body = {"items": [_item("wf_a", "approval", "ap_1")]}

    async def send(chat_id: str, content: str) -> None:
        sent.append(content)

    seen: set[Any] = set()
    assert await push.run_once(_config(), send=send, fetcher=lambda config: body, seen=seen) == 1
    assert await push.run_once(_config(), send=send, fetcher=lambda config: body, seen=seen) == 0
    # 项被处理后再次出现（新 occurredAt）→ 再提醒一次。
    again = {"items": [_item("wf_a", "approval", "ap_1", "2026-12-19T11:00:00Z")]}
    assert await push.run_once(_config(), send=send, fetcher=lambda config: again, seen=seen) == 1
    assert len(sent) == 2


@pytest.mark.asyncio
async def test_poll_forever_survives_fetch_errors() -> None:
    calls = {"n": 0}
    sleeps: list[float] = []

    def fetcher(config: push.InboxPushConfig) -> dict[str, Any]:
        calls["n"] += 1
        if calls["n"] == 1:
            raise push.InboxFetchError("down")
        raise asyncio.CancelledError

    async def sleep(delay: float) -> None:
        sleeps.append(delay)
        if len(sleeps) >= 2:
            raise asyncio.CancelledError

    async def send(chat_id: str, content: str) -> None:  # pragma: no cover - 无项可发
        raise AssertionError("no push expected")

    with pytest.raises(asyncio.CancelledError):
        await push.poll_forever(_config(), send=send, fetcher=fetcher, sleep=sleep)
    assert calls["n"] == 2
    assert sleeps == [30.0]
