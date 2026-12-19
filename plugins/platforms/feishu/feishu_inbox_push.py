"""B5b 收件箱推送出口：BFF `GET /v1/me/inbox` → 飞书一条汇总消息。

纯 stdlib、不 import Hermes core（boundary_lint 安全）。与入站 @ 提及门
（``adapter._require_mention_for``）解耦：推送是出站，不读群聊提及规则。

开关语义：``SEAKOI_INBOX_PUSH_ENABLED`` 未设（或非 1/true）时 ``load_config``
返回 None，适配器不启动任何任务 —— 行为与未接推送完全一致。空收件箱
（``{"items": []}``）不发任何消息（发信计数 0）。
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from dataclasses import dataclass
from typing import Any, Callable, Mapping
from urllib.request import Request, urlopen

logger = logging.getLogger(__name__)

ENABLED_ENV = "SEAKOI_INBOX_PUSH_ENABLED"
BASE_URL_ENV = "SEAKOI_INBOX_URL"
TOKEN_ENV = "SEAKOI_INBOX_TOKEN"
TENANT_ENV = "SEAKOI_INBOX_TENANT"
EMPLOYEE_ENV = "SEAKOI_INBOX_EMPLOYEE"
CHAT_ID_ENV = "SEAKOI_INBOX_CHAT_ID"
INTERVAL_ENV = "SEAKOI_INBOX_INTERVAL_SECONDS"

INBOX_PATH = "/v1/me/inbox"
DEFAULT_TENANT = "default"
DEFAULT_INTERVAL_SECONDS = 60.0
TIMEOUT_SECONDS = 5.0
_ENABLED_TRUTHY = frozenset({"1", "true", "yes", "on"})
_SOURCE_LABELS = {
    "approval": "审批",
    "question": "提问",
    "artifact_review": "评审",
}


class InboxFetchError(RuntimeError):
    """收件箱读取失败（HTTP 非 200 / 报文非法 / 传输异常）。"""


@dataclass(frozen=True)
class InboxPushConfig:
    base_url: str
    token: str
    tenant_id: str
    employee_id: str
    chat_id: str
    interval_seconds: float = DEFAULT_INTERVAL_SECONDS
    timeout_seconds: float = TIMEOUT_SECONDS


def _clean(value: Any) -> str:
    return str(value or "").strip()


def _enabled(environ: Mapping[str, str]) -> bool:
    return _clean(environ.get(ENABLED_ENV)).lower() in _ENABLED_TRUTHY


def load_config(env: Mapping[str, str] | None = None) -> InboxPushConfig | None:
    """读配置；未启用或必填缺失时返回 None（调用方据此不启动任务）。"""
    environ = os.environ if env is None else env
    if not _enabled(environ):
        return None
    base_url = _clean(environ.get(BASE_URL_ENV)).rstrip("/")
    token = _clean(environ.get(TOKEN_ENV))
    employee_id = _clean(environ.get(EMPLOYEE_ENV))
    chat_id = _clean(environ.get(CHAT_ID_ENV))
    missing = [
        name
        for name, value in (
            (BASE_URL_ENV, base_url),
            (TOKEN_ENV, token),
            (EMPLOYEE_ENV, employee_id),
            (CHAT_ID_ENV, chat_id),
        )
        if not value
    ]
    if missing:
        logger.warning("[Feishu] inbox push enabled but missing config: %s", ", ".join(missing))
        return None
    try:
        interval = float(_clean(environ.get(INTERVAL_ENV)) or DEFAULT_INTERVAL_SECONDS)
    except ValueError:
        interval = DEFAULT_INTERVAL_SECONDS
    if interval <= 0:
        interval = DEFAULT_INTERVAL_SECONDS
    return InboxPushConfig(
        base_url=base_url,
        token=token,
        tenant_id=_clean(environ.get(TENANT_ENV)) or DEFAULT_TENANT,
        employee_id=employee_id,
        chat_id=chat_id,
        interval_seconds=interval,
    )


def fetch_inbox(
    config: InboxPushConfig,
    *,
    opener: Callable[..., Any] = urlopen,
    timeout: float | None = None,
) -> dict[str, Any]:
    """读 `GET /v1/me/inbox`；失败统一抛 InboxFetchError（不泄露响应体）。"""
    request = Request(
        f"{config.base_url}{INBOX_PATH}",
        headers={
            "Accept": "application/json",
            "X-Tenant-Id": config.tenant_id,
            "X-Actor-Id": config.employee_id,
            "X-Internal-Token": config.token,
        },
        method="GET",
    )
    try:
        response = opener(request, timeout=timeout or config.timeout_seconds)
    except Exception as exc:  # 传输边界：统一降级为读取失败
        raise InboxFetchError(f"inbox unreachable ({type(exc).__name__})") from exc
    try:
        status = int(getattr(response, "status", 0) or 0)
        raw = response.read()
    finally:
        close = getattr(response, "close", None)
        if callable(close):
            close()
    if status != 200:
        raise InboxFetchError(f"inbox HTTP {status}")
    try:
        body = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise InboxFetchError("inbox payload not JSON") from exc
    if not isinstance(body, Mapping) or not isinstance(body.get("items"), list):
        raise InboxFetchError("inbox payload malformed")
    return dict(body)


def _workflow_id(item: Mapping[str, Any]) -> str:
    return _clean(item.get("workflowId"))


def _item_id(item: Mapping[str, Any]) -> str:
    for key in ("approvalId", "questionId", "reviewId", "delegationId", "artifactVersionId"):
        value = _clean(item.get(key))
        if value:
            return value
    return ""


def _item_key(item: Mapping[str, Any]) -> tuple[str, str, str, str]:
    return (
        _workflow_id(item),
        _clean(item.get("source")),
        _item_id(item),
        _clean(item.get("occurredAt")),
    )


def _valid_items(items: Any) -> list[dict[str, Any]]:
    if not isinstance(items, list):
        return []
    return [
        dict(item)
        for item in items
        if isinstance(item, Mapping) and _workflow_id(item)
    ]


def group_by_workflow(items: Any) -> dict[str, list[dict[str, Any]]]:
    """按 workflowId 聚合；非法条目与空 workflowId 直接忽略。"""
    grouped: dict[str, list[dict[str, Any]]] = {}
    for item in _valid_items(items):
        grouped.setdefault(_workflow_id(item), []).append(item)
    for rows in grouped.values():
        rows.sort(key=lambda row: (_clean(row.get("occurredAt")), _clean(row.get("source"))))
    return dict(sorted(grouped.items()))


def _describe(item: Mapping[str, Any]) -> str:
    label = _SOURCE_LABELS.get(_clean(item.get("source")), _clean(item.get("source")) or "待办")
    detail = _clean(item.get("action")) or _clean(item.get("verdict")) or ""
    ident = _item_id(item)
    if detail and ident:
        return f"{label} {ident}（{detail}）"
    return f"{label} {ident}".strip()


def build_message(employee_id: str, grouped: Mapping[str, list[dict[str, Any]]]) -> str | None:
    """空集返回 None；有项则聚合成一条消息（每个 workflow 一段，不 @all）。"""
    if not grouped:
        return None
    total = sum(len(rows) for rows in grouped.values())
    lines = [f"[待你处理] {employee_id}：{total} 项待决策，涉及 {len(grouped)} 个工作流"]
    for workflow_id, rows in grouped.items():
        lines.append("")
        lines.append(f"工作流 {workflow_id}（{len(rows)} 项）")
        lines.extend(f"- {_describe(row)}" for row in rows)
    return "\n".join(lines)


async def run_once(
    config: InboxPushConfig,
    *,
    send: Callable[[str, str], Any],
    fetcher: Callable[..., dict[str, Any]] = fetch_inbox,
    seen: set[tuple[str, str, str, str]] | None = None,
) -> int:
    """拉一次收件箱；只有出现未见过的项才发一条汇总消息。返回发送条数（0/1）。"""
    body = await asyncio.to_thread(fetcher, config)
    items = _valid_items(body.get("items"))
    current = {_item_key(item) for item in items}
    if seen is not None:
        # 已解决的项离开收件箱后从 seen 中清掉，之后若再次出现仍会提醒。
        stale = seen - current
        seen.difference_update(stale)
    fresh = [item for item in items if seen is None or _item_key(item) not in seen]
    if not fresh:
        return 0
    grouped = group_by_workflow(fresh)
    message = build_message(config.employee_id, grouped)
    if message is None:  # pragma: no cover - fresh 非空即 grouped 非空
        return 0
    result = send(config.chat_id, message)
    if asyncio.iscoroutine(result):
        result = await result
    if seen is not None:
        seen.update(current)
    if getattr(result, "success", True) is False:
        logger.warning(
            "[Feishu] inbox push send failed: %s", getattr(result, "error", "unknown")
        )
        return 0
    return 1


async def poll_forever(
    config: InboxPushConfig,
    *,
    send: Callable[[str, str], Any],
    fetcher: Callable[..., dict[str, Any]] = fetch_inbox,
    interval: float | None = None,
    sleep: Callable[[float], Any] = asyncio.sleep,
) -> None:
    """轮询循环：任何失败只记日志，绝不让任务死掉（取消由调用方负责）。"""
    seen: set[tuple[str, str, str, str]] = set()
    delay = interval if interval is not None else config.interval_seconds
    while True:
        try:
            await run_once(config, send=send, fetcher=fetcher, seen=seen)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # 常驻循环：失败不得终止任务
            logger.warning("[Feishu] inbox push failed: %s", type(exc).__name__)
        await sleep(delay)
