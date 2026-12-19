"""V6 审批桥出口：Feishu 卡片决策 → BFF runtime 审批口。

纯 stdlib、不 import Hermes core（boundary_lint 安全）。本模块只做报文组装与
一次 HTTP POST；任何失败由调用方记为日志，绝不影响卡片回调本身。
"""

from __future__ import annotations

import json
import os
from typing import Any, Callable, Mapping
from urllib.request import Request, urlopen

BRIDGE_ENV = "SEAKOI_APPROVAL_BRIDGE_URL"
TENANT_ENV = "SEAKOI_INTAKE_TENANT"
BRIDGE_PATH = "/v1/runtime/approvals/decisions"
TIMEOUT_SECONDS = 5.0
DEFAULT_TENANT = "default"
_REJECT_CHOICES = frozenset({"deny", "reject"})


def verdict_for_choice(choice: str) -> str:
    """卡片动作 → 域审批裁决：只有 deny/reject 算拒绝，其余（含空）一律 approve。"""
    return "reject" if str(choice or "").strip().lower() in _REJECT_CHOICES else "approve"


def bridge_base(env: Mapping[str, str] | None = None) -> str:
    """桥地址；未配置返回空串（调用方据此不发请求）。"""
    environ = os.environ if env is None else env
    return str(environ.get(BRIDGE_ENV, "") or "").strip().rstrip("/")


def build_payload(
    approval_id: Any,
    choice: str,
    *,
    user_id: str = "",
    open_id: str = "",
    tenant_id: str | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, str]:
    environ = os.environ if env is None else env
    tenant = (
        tenant_id
        if tenant_id is not None
        else str(environ.get(TENANT_ENV, "") or "").strip()
    )
    return {
        "approvalId": str(approval_id or ""),
        "verdict": verdict_for_choice(choice),
        "actorId": str(user_id or open_id or "feishu"),
        "tenantId": tenant or DEFAULT_TENANT,
    }


def post_decision(
    payload: Mapping[str, Any],
    *,
    base_url: str,
    opener: Callable[..., Any] = urlopen,
    timeout: float = TIMEOUT_SECONDS,
) -> int:
    """把决策 POST 给 BFF runtime；base_url 为空视为未启用（返回 0，不发请求）。"""
    base = str(base_url or "").strip().rstrip("/")
    if not base:
        return 0
    data = json.dumps(dict(payload), ensure_ascii=False).encode("utf-8")
    request = Request(
        f"{base}{BRIDGE_PATH}",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    response = opener(request, timeout=timeout)
    try:
        return int(getattr(response, "status", 0) or 0)
    finally:
        close = getattr(response, "close", None)
        if callable(close):
            close()
