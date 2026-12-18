"""W11 飞书对话建单 intake side-channel (pure stdlib, no core imports).

This module is the business-logic core of the W11 "create a workflow ticket
from a natural-language Feishu requirement" feature. It is deliberately kept
free of any Hermes core imports so ``scripts/boundary_lint.py`` stays clean and
the per-conversation prompt-cache invariant is never touched: the intake path
is a pure side effect (one HTTP POST to the BFF + one channel message), it
never mutates conversation context, the system prompt or ``tools[]``.

Three responsibilities, all deterministic and unit-testable offline:

* :func:`assess_maturity` — rule v0 maturity judgment. A requirement is either
  ``mature`` (create the ticket), ``insufficient`` (reply with a missing-item
  checklist, create nothing — lead decision D1) or ``not_a_request`` (a plain
  question; stay silent and let the normal agent answer).
* :func:`build_receipt` / :func:`build_insufficient_receipt` — the group
  receipt text sent back after a judgment.
* :func:`post_intake` — blocking stdlib-urllib POST to the BFF composite
  endpoint ``POST /v1/workflows/intake`` (W11a). Idempotency is the BFF's job
  (it dedupes on ``sourceRef`` = the Feishu ``message_id``), so a retry is safe.

The caller (``FeishuAdapter._run_w11_intake``) wraps :func:`post_intake` in
``asyncio.to_thread`` and guards everything with try/except so that any intake
failure can never affect the normal agent Q&A path.
"""

from __future__ import annotations

import json
import logging
import re
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any

logger = logging.getLogger(__name__)

# --------------------------------------------------------------------------
# Maturity rules (v0, deterministic)
# --------------------------------------------------------------------------

# Explicit "create a ticket" prefixes. These are strong intent: even if the
# rest looks like a question, an explicit ticket prefix means the user wants a
# workflow record.
_STRONG_PREFIXES: tuple[str, ...] = (
    "建单",
    "建个单",
    "建一个单",
    "开个单",
    "开单",
    "提单",
    "提个单",
    "ticket:",
    "request:",
    "需求:",
    "建单:",
    "提单:",
    "开单:",
)

# Actionable verbs / objects. Presence of one of these (with enough length)
# means the requirement names something concrete to build/do.
_ACTION_WORDS: tuple[str, ...] = (
    "实现",
    "开发",
    "新增",
    "添加",
    "支持",
    "接入",
    "集成",
    "部署",
    "上线",
    "搭建",
    "做一个",
    "搭一个",
    "搭个",
    "建一个",
    "搞一个",
    "做一",
    "功能",
    "页面",
    "模块",
    "报表",
    "看板",
    "面板",
    "仪表盘",
    "流程",
    "工作流",
    "自动化",
    "定时",
    "每天",
    "每周",
    "监控",
    "提醒",
    "汇总",
    "导出",
    "生成",
    "发送",
    "同步",
    "统计",
    "推送",
    "告警",
    "通知",
    "审批",
    "build",
    "implement",
    "create",
    "add",
    "develop",
    "support",
    "integrate",
    "deploy",
    "make",
    "feature",
    "dashboard",
    "workflow",
    "automat",
    "daily",
    "weekly",
    "monitor",
    "remind",
    "export",
    "generate",
    "sync",
    "report",
)

# Soft intent / politeness markers. Present without an actionable object and
# without a question marker → the user wants something but it is too vague.
_SOFT_INTENT: tuple[str, ...] = (
    "帮我",
    "帮忙",
    "请",
    "麻烦",
    "希望",
    "想要",
    "需要",
    "能不能",
    "能否",
    "可以帮",
    "could you",
    "can you",
    "would you",
    "please",
    "i need",
    "i want",
    "help me",
    "want to",
    "need to",
    "should we",
)

# Question markers. Used only to separate a polite question (not_a_request)
# from a vague intent (insufficient) when there is no actionable object.
_QUESTION_MARKERS: tuple[str, ...] = (
    "？",
    "?",
    "什么是",
    "怎么",
    "如何",
    "为什么",
    "是什么",
    "有什么",
    "是不是",
    "有没有",
    "好吗",
    "可否",
    "是否",
    "哪些",
    "哪个",
)

# Minimum length for a mature (actionable) requirement.
_MATURE_MIN_LEN = 8

# Ticket title cap (must match the BFF workflow.title CHECK 1..120).
_TITLE_MAX = 120

# Common leading prefixes stripped from the title so the receipt reads cleanly.
_TITLE_STRIP_PREFIXES: tuple[str, ...] = (
    "建单：",
    "建单:",
    "建个单：",
    "建个单:",
    "开个单：",
    "开个单:",
    "提单：",
    "提单:",
    "提个单：",
    "提个单:",
    "需求：",
    "需求:",
    "ticket:",
    "request:",
)


@dataclass
class IntakeVerdict:
    """Result of a maturity judgment.

    Attributes:
        mature: True only when a workflow ticket should be created.
        reason: One of ``"mature"``, ``"insufficient"``, ``"not_a_request"``.
        missing: Checklist of what the user should add (only non-empty when
            ``reason == "insufficient"``).
    """

    mature: bool
    reason: str
    missing: list[str] = field(default_factory=list)


def _matches(text_lower: str, needles: tuple[str, ...]) -> bool:
    return any(needle in text_lower for needle in needles)


def assess_maturity(text: str) -> IntakeVerdict:
    """Rule v0 maturity judgment for a natural-language requirement.

    Deterministic and dependency-free so it can be unit-tested offline:

    * explicit ticket prefix OR an actionable verb/object AND enough length
      → :attr:`IntakeVerdict.mature` is True (create the ticket);
    * same candidate but too short, OR soft intent with no actionable object
      and no question marker → ``"insufficient"`` with a ``missing`` checklist
      (reply only, create nothing — lead decision D1);
    * a plain question, or text with no intent at all → ``"not_a_request"``
      (stay silent, the normal agent answers).
    """
    s = (text or "").strip()
    if len(s) < 4:
        return IntakeVerdict(
            mature=False,
            reason="insufficient",
            missing=["需求描述过短（少于 4 字），请补充具体内容"],
        )

    s_lower = s.lower()
    strong = _matches(s_lower, _STRONG_PREFIXES)
    action = _matches(s_lower, _ACTION_WORDS)
    soft = _matches(s_lower, _SOFT_INTENT)
    question = _matches(s, _QUESTION_MARKERS)

    request_candidate = strong or action
    if request_candidate:
        if len(s) >= _MATURE_MIN_LEN:
            return IntakeVerdict(mature=True, reason="mature")
        return IntakeVerdict(
            mature=False,
            reason="insufficient",
            missing=["需求描述过短（少于 8 字），请补充要做的具体对象/动作"],
        )

    if soft and not question:
        return IntakeVerdict(
            mature=False,
            reason="insufficient",
            missing=[
                "缺少可操作对象或动作（请说明具体要做什么，例如『每天定时导出销售报表』）"
            ],
        )

    return IntakeVerdict(mature=False, reason="not_a_request")


def build_title(text: str, max_len: int = _TITLE_MAX) -> str:
    """Derive a ticket title from the requirement text.

    Takes the first non-empty line, strips a leading ticket prefix, collapses
    whitespace and truncates to ``max_len`` (the BFF enforces 1..120).
    """
    first_line = ""
    for line in (text or "").splitlines():
        if line.strip():
            first_line = line.strip()
            break
    if not first_line:
        first_line = (text or "").strip()

    for prefix in _TITLE_STRIP_PREFIXES:
        if first_line.startswith(prefix):
            first_line = first_line[len(prefix):].strip()
            break

    first_line = re.sub(r"\s+", " ", first_line).strip()
    if len(first_line) > max_len:
        first_line = first_line[:max_len].rstrip()
    return first_line or "飞书需求建单"


def build_receipt(
    workflow_id: str,
    artifact_id: str | None,
    created: bool = True,
) -> str:
    """Build the group receipt sent after a successful (or replayed) intake.

    Args:
        workflow_id: The created/existing workflow id.
        artifact_id: The first PRD artifact id (may be None on a replay that
            found a plain workflow without a PRD artifact).
        created: True for a fresh creation (HTTP 201), False for an idempotent
            replay (HTTP 200) — the receipt notes the replay.
    """
    lines = [
        "✅ 已建单" if created else "✅ 该需求已建单（重复消息，未重复创建）",
        f"- workflowId: `{workflow_id}`",
    ]
    if artifact_id:
        lines.append(f"- 首个 PRD artifact: `{artifact_id}`")
    else:
        lines.append("- 首个 PRD artifact: 暂无（已关联既有工单）")
    return "\n".join(lines)


def build_insufficient_receipt(missing: list[str]) -> str:
    """Build the "insufficient maturity" receipt (no ticket created — D1)."""
    lines = ["⚠️ 需求成熟度不足，未建单。请补充："]
    for item in missing or ["需求不够明确，请补充具体要做的内容"]:
        lines.append(f"- {item}")
    return "\n".join(lines)


# --------------------------------------------------------------------------
# BFF client
# --------------------------------------------------------------------------

# BFF composite intake endpoint path (W11a). Kept as a module constant so the
# dispatch wiring and the tests agree on the contract.
INTAKE_PATH = "/v1/workflows/intake"


@dataclass
class IntakeConfig:
    """Profile-bound configuration for the intake side-channel.

    Attributes:
        enabled: Master switch (SEAKOI_W11_INTAKE). When False the adapter does
            not spawn the side-channel at all.
        base_url: BFF base URL (SEAKOI_BFF_BASE_URL), e.g. ``http://host:8101``.
        internal_token: Shared internal token (SEAKOI_BFF_INTERNAL_TOKEN) sent
            as ``X-Internal-Token``. Never logged.
        tenant_id: Tenant sent as ``X-Tenant-Id`` (SEAKOI_BFF_TENANT_ID,
            defaults to ``"default"``).
        timeout_seconds: Per-request timeout for the blocking POST.
    """

    enabled: bool
    base_url: str
    internal_token: str
    tenant_id: str = "default"
    timeout_seconds: float = 10.0


class IntakeError(RuntimeError):
    """Raised when the BFF intake call fails (network, HTTP or contract)."""


def post_intake(
    cfg: IntakeConfig,
    *,
    title: str,
    requirement: str,
    source_ref: str,
    requested_by: str,
) -> dict[str, Any]:
    """Blocking POST to the BFF composite intake endpoint.

    Builds the W11a-conformant body (whitelist keys only) and sends it with the
    ``X-Tenant-Id`` / ``X-Internal-Token`` headers. Returns the parsed JSON
    response on 2xx (``{workflowId, artifactId, versionNo, created}``); raises
    :class:`IntakeError` on any network/HTTP/contract failure.

    The caller is responsible for wrapping this in ``asyncio.to_thread`` and
    for never letting an :class:`IntakeError` affect the agent Q&A path.
    Idempotency is handled BFF-side via ``source_ref`` (the Feishu
    ``message_id``), so retrying after a transient failure is safe.
    """
    if not cfg.base_url:
        raise IntakeError("intake base_url is empty (SEAKOI_BFF_BASE_URL unset)")

    url = cfg.base_url.rstrip("/") + INTAKE_PATH
    body = {
        "title": title,
        "requirement": requirement,
        "sourceChannel": "feishu",
        "sourceRef": source_ref,
        "requestedBy": requested_by,
        "maturity": "mature",
    }
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "X-Tenant-Id": cfg.tenant_id,
        "X-Internal-Token": cfg.internal_token,
    }

    request = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=cfg.timeout_seconds) as resp:
            raw = resp.read()
            status = getattr(resp, "status", 200)
    except urllib.error.HTTPError as exc:  # non-2xx with a JSON error body
        detail = ""
        try:
            payload = json.loads(exc.read().decode("utf-8", "replace"))
            detail = payload.get("message") or payload.get("code") or ""
        except Exception:
            detail = str(exc)
        raise IntakeError(f"intake HTTP {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise IntakeError(f"intake network error: {exc.reason}") from exc
    except OSError as exc:
        raise IntakeError(f"intake connection error: {exc}") from exc

    if not (200 <= status < 300):
        raise IntakeError(f"intake unexpected HTTP status {status}")

    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise IntakeError("intake response was not valid JSON") from exc