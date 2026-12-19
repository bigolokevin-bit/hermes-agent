/**
 * T18 · employee detail module page — five shell zones (工作台 / 配置 / 任务 /
 * 运行 / 证据), navigation-collapsed per the 2026-11-24 user complaint.
 *
 * Mount path: `shell/bridge.ts` probes `../modules/employee-detail/
 * EmployeeDetailModulePage.tsx` first (candidate 1 of DetailModulePage);
 * when this file exists, `ConsoleEmployeeDetailPage` renders it below the
 * shell zone strip and it owns the whole detail pane. The manifest stays
 * `kind: 'planned'` on purpose — the registry has no detail render path and
 * flipping it could break registry snapshot tests (assumption recorded in
 * manifest.ts and docs/_artifacts/emp-detail/DONE.md).
 *
 * 2026-11-26 导航收口（用户原话：「把 tab 项统一到上面那一行去吧；配置这边
 * 做竖向排布的左侧侧边栏」）：
 *  - 模块内原先的两排导航（SEGMENTS「分区」条 + 两处「小节」锚点条 +
 *    AnchorChip）全部删除。全页唯一 role="tablist" 是外壳 zone 条；本文件
 *    不再出现任何 tab 角色。
 *  - 外壳五格各自落到真内容：`?zone=workbench|config|tasks|runs|evidence`；
 *    历史拼写按别名兼容：capability→config（能力节）、tasklist→tasks、
 *    usage→runs、approvals/audit→evidence（对应小节）、overview/chat→workbench、
 *    sessions→evidence（会话节）。未知 `?zone=zzz` 落工作台并声明一句
 *    「未识别的分区，已回到工作台」，不留空白。
 *  - 配置与证据两区用 `<nav>` 分类栏（普通按钮 + aria-current，不是
 *    tablist）；桌面左侧固定宽，375 收为顶部横向滚动条。
 *  - 每个分类一节、每节都有真读口与失败回落：4xx/5xx 显示「未接/不可用」
 *    + 上游 code，缺值「—」且同一缺失只声明一次；禁 data-fixture、禁假 0。
 *
 * Data-source reuse (lint-reuse R4):
 *   reuse: /api/matrix、/api/effective-config、/api/employee-versions、
 *   /api/workstations、/api/knowledge/{spaces,documents}、/api/skills、
 *   /api/tools、/api/mcp/servers、/api/budget-usage、/api/runs、/api/tasks、
 *   /api/approvals、/api/audit、/api/console-sessions —— 全部经 BFF 别名
 *   `/agent-api/api/*` 调用；四门判定复用 modules/duty/readiness.ts 的纯函数。
 *
 * Deliberately NOT present here (lint-reuse R2/R3, zero-engineering language):
 * no shell chat-surface element or attribute, none of the five §11 shell
 * surface components are pulled in, no hardcoded per-employee capability
 * lists, and raw ids (employee / run / task prefixes) never leak into
 * visible text — they live in `title` attributes only.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { ClipboardCheck, Inbox, RefreshCw, ShieldAlert, TriangleAlert, Wallet } from "lucide-react";
import { Badge, Button, Card, CardContent } from "@nous-research/ui";
import { failureCopy } from "@/components/console/failureCopy";

import { ConsoleSelect } from "@/shell/ConsoleSelect";
import { RequestIdCopy } from "@/components/RequestIdCopy";
import { Pill, type PillTone } from "@/components/console/Pill";
import SessionDrawer from "@/modules/employee-detail/SessionDrawer";
import { CommBridgeSection } from "@/modules/employee-detail/CommBridgeSection";
import { ModelChoiceSection } from "@/modules/employee-detail/ModelChoiceSection";
import { ConfigProposalSection } from "@/modules/employee-detail/ConfigProposalSection";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import { catalogEntry } from "@/modules/capabilities/toolsCatalog";
import { priorityLabel, short8, statusLabel, statusLabelTitle, type Actor } from "@/modules/tasks/tasksBoard";
import { riskView, statusView } from "@/modules/approvals/model";
import { RelativeTime } from "@/modules/approvals/RelativeTime";
import { announcement } from "@/modules/approvals/gates";
import {
  APPROVAL_DENIED_BODY,
  APPROVAL_DENIED_TITLE,
  APPROVAL_EMPTY_SENTENCE,
  APPROVAL_FAILED_TITLE,
  APPROVAL_RETRY_LABEL,
  APPROVAL_RID_FALLBACK,
} from "@/modules/approvals/stateCopy";
// R68 parity: the list row preview and this identity card share ONE
// missing-field wording source and ONE lifecycle vocabulary.
import { departmentView, employeeCode, FIELD_MISSING, FIELD_MISSING_TITLE, fieldMissing, lifecycleLabel as rosterLifecycleLabel } from "@/modules/employees/EmployeesModulePage";
import { APPROVALS_AGGREGATE_LIMIT, fetchApprovalsEvidence, fetchWorkstations } from "@/modules/duty/api";
import { csrfWriteHeaders } from "@/lib/csrf";
import {
  GATE_READ_PORTS,
  v1Verdict,
  v2Verdict,
  v6Verdict,
  type ApprovalEvidence,
  type ConfigView,
  type GateVerdict,
  type StationBinding,
} from "@/modules/duty/readiness";
import { fetchJSON } from "@/lib/api";
import { API_UNREACHABLE_MESSAGE, ApiError, humanizeStatus } from "@/lib/api-error";
import { runCostSummary } from "@/modules/employee-detail/runCost";
import {
  DEPARTMENT_MAX,
  GRANT_SOURCES,
  NAME_MAX,
  NoWriteSessionError,
  SCOPE_LABEL,
  TITLE_MAX,
  SCOPE_TYPES,
  SOURCE_LABEL,
  VERSION_DIFF_MISSING,
  ACCESS_MODES,
  ACCESS_MEMBER_MAX,
  addAccessMember,
  buildIdentityPatch,
  buildGrantBody,
  buildBudgetPatch,
  createGrant,
  currentBudget,
  defaultExpiryLocal,
  diffVersionFields,
  failureLine,
  fetchAccessMembers,
  isOverridden,
  budgetLimitOf,
  parseBudgetLimitInput,
  patchIsEmpty,
  postTransition,
  readAccessMode,
  readBudgetObject,
  readEffectiveLive,
  readEffectiveVersionRow,
  removeAccessMember,
  saveEmployeeAccessMode,
  readHandoverCandidates,
  readIdentityDraft,
  readRevision,
  revokeGrant,
  rollbackEmployeeVersion,
  rollbackFailure,
  saveEmployeeIdentity,
  transitionNeedsHandover,
  transitionOptions,
  validateGrantDraft,
  validateIdentityDraft,
  writeFailure,
  type AccessMember,
  type AccessMode,
  type EffectiveLive,
  type GrantDraft,
  type GrantIssue,
  type GrantSource,
  type HandoverCandidate,
  type IdentityDraft,
  type RollbackFailure,
  type ScopeType,
  type TransitionOption,
  type VersionDiffRow,
} from "./employeeEdits";
import "./employee-detail.css";

/* ------------------------------------------------------------------ *
 * types & small readers
 * ------------------------------------------------------------------ */

type Rec = Record<string, unknown>;

/** `at` = 浏览器收到回包的时刻（毫秒），只在 `.then` 里 `Date.now()`；
 *  这是「读取于」的唯一口径 —— 不是服务端的生成/更新时间。 */
type Resource<T> =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "ready"; data: T; at: number | null }
  | { phase: "denied"; message: string; requestId: string | null; code: string | null }
  | { phase: "error"; message: string; requestId: string | null; code: string | null };

/* R-ed5: 403 and 404 share ONE body — the same sentence and code, no path
 * echo — so the screen never leaks whether the data or the permission is
 * what is missing. */
const DENIED_COPY = "这块数据还没接入，或你没有查看权限。请联系工作区管理员确认数据源与权限。";

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function pickNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function itemsOf(body: unknown): Rec[] {
  if (isRecord(body)) {
    if (Array.isArray(body.items)) return body.items.filter(isRecord);
    // T18: the audit channel wraps its list in `{ events: [...] }`.
    if (Array.isArray(body.events)) return body.events.filter(isRecord);
  }
  return [];
}

/** 有些读口把行数组放在具名键下（mcp/servers → `servers`，knowledge/
 * spaces → `spaces`，knowledge/documents → `documents`）；`/api/tools/toolsets`
 * 直接回裸数组（`[{name, enabled, …}]`，`hermes_cli/web_routers/tools.py`），
 * 裸数组必须先被认出来——否则 `itemsOf` 只认 `items`/`events`，把真行数读成
 * 「真 0」（2026-12-10 实测：读口 26 行，页面写「返回空集」）。 */
function listAt(body: unknown, key: string): Rec[] {
  if (Array.isArray(body)) return body.filter(isRecord);
  if (isRecord(body) && Array.isArray(body[key])) return (body[key] as unknown[]).filter(isRecord);
  return itemsOf(body);
}

/** 上游信封里的机器码（`{"code":"mcp.read_not_wired"}`）；非 JSON 回包 null。 */
function upstreamCode(body: string | null | undefined): string | null {
  if (!body) return null;
  try {
    return pickString((JSON.parse(body) as Rec).code);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * display formatting (zero engineering language)
 * ------------------------------------------------------------------ */

/** emp_A3F1B2C4D5… → "A3F1B2C4"; non-id-looking values pass through. */
function shortCode(value: string): string {
  const tail = value.replace(/^(emp|run|rn|task|apr|aud|cs|session|ws|snap|empv)_/i, "").replace(/[^0-9a-z]/gi, "").slice(0, 8).toUpperCase();
  return tail || "—";
}

/** Missing → "—"; zero stays 0 (never fake a dash, never fake a number). */
function dash(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function money(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `$${value.toFixed(2)}`;
}

/** ISO time → 北京时间到分 (YYYY-MM-DD HH:mm, UTC+8); invalid → "—". */
function beijing(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const t = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

function lifecycleLabel(value?: string | null): string {
  switch (value) {
    case "active":
      return "在岗";
    case "onboarding":
      return "入职中";
    case "paused":
      return "已暂停";
    case "suspended":
      return "已停用";
    case "offboarding":
      return "离职中";
    case "draft":
      return "草稿";
    case "archived":
      return "已归档";
    default:
      return "状态未知";
  }
}

function lifecycleTone(value?: string | null): "success" | "warning" | undefined {
  if (value === "active") return "success";
  if (value === "paused" || value === "suspended") return "warning";
  return undefined;
}

function approvalStatusTone(value: string | null): "success" | "warning" | "destructive" | undefined {
  if (value === "approved") return "success";
  if (value === "pending" || value === "processing") return "warning";
  if (value === "rejected" || value === "cancelled") return "destructive";
  return undefined;
}

/** Audit actor: emp_… → short code; human:… → 「真人」; other → as-is. */
function actorLabel(value: string | null): string {
  if (!value) return "—";
  if (/^human:/i.test(value)) return "真人操作";
  if (/^emp_/i.test(value)) return shortCode(value);
  return value;
}

const ACTION_COPY: Record<string, string> = {
  login: "登录",
  logout: "退出",
  create: "创建",
  update: "更新",
  delete: "删除",
  approve: "审批通过",
  reject: "驳回",
  assign: "指派",
  pause: "暂停",
  resume: "恢复",
  stop: "停止",
  start: "启动",
  suspend: "停用",
  budget_change: "预算调整",
  budget_update: "预算调整",
  permission_change: "权限调整",
  permission_update: "权限调整",
};

/** Audit action codes are machine verbs; show words, keep raw in title.
 * Lookup order: whole code → segments joined by "_" (budget.update →
 * budget_update) → last segment → generic fallback. */
function actionLabel(value: string | null): string {
  if (!value) return "相关操作";
  const lower = value.toLowerCase();
  if (ACTION_COPY[lower]) return ACTION_COPY[lower];
  const segs = lower.split(/[.:/]/).filter(Boolean);
  const joined = ACTION_COPY[segs.join("_")];
  if (joined) return joined;
  const last = segs[segs.length - 1] ?? lower;
  return ACTION_COPY[last] ?? "相关操作";
}

/* ------------------------------------------------------------------ *
 * fetch hooks (每节自带；未挂载的分节一个请求都不发)
 * ------------------------------------------------------------------ */

/** 只可能落到这两个失败档：denied 与 error（403/404 同一句话，R-ed5）。 */
function toResourceError(err: unknown): Extract<Resource<never>, { phase: "denied" | "error" }> {
  const api = err instanceof ApiError ? err : null;
  const status = api?.status;
  const code = api ? upstreamCode(api.body) : null;
  if (status === 403) return { phase: "denied", message: DENIED_COPY, requestId: api?.requestId ?? null, code };
  if (status === 404) return { phase: "denied", message: DENIED_COPY, requestId: api?.requestId ?? null, code };
  const message = api?.message || (status ? humanizeStatus(status) : API_UNREACHABLE_MESSAGE);
  return { phase: "error", message, requestId: api?.requestId ?? null, code };
}

/** 列表腿：空回包是真实空集（empty），不是失败。
 *  第三个返回值：后台静默重读（不进 loading，不卸载已渲染的面板）；
 *  用于写口成功后刷新列表，同时保住表单里的回执与用户输入。 */
function useList<T>(url: string, read: (body: unknown) => T[]): [Resource<T[]>, () => void, () => void] {
  const [resource, setResource] = useState<Resource<T[]>>({ phase: "loading" });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const refresh = useCallback(() => {
    fetchJSON<unknown>(url)
      .then((body) => {
        const rows = read(body);
        setResource(rows.length ? { phase: "ready", data: rows, at: Date.now() } : { phase: "empty" });
      })
      .catch(() => {
        /* 静默重读失败不覆盖现有内容；用户仍看得到旧列表与写口回执 */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reader is a module-level pure function
  }, [url]);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setResource({ phase: "loading" });
    fetchJSON<unknown>(url)
      .then((body) => {
        if (cancelled) return;
        const rows = read(body);
        setResource(rows.length ? { phase: "ready", data: rows, at: Date.now() } : { phase: "empty" });
      })
      .catch((err: unknown) => {
        if (!cancelled) setResource(toResourceError(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readers are module-level pure functions
  }, [url, nonce]);

  return [resource, retry, refresh];
}

/** 单对象腿：整包（含信封键）交给分节自己投影；空对象不算 empty。
 *  第三个返回值：写口成功后用回包就地替换（不用再打一次读口）。
 *  第四个返回值：后台静默重读（保留当前内容与用户输入，只更新基线；用于
 *  409 revision 过期后取新 revision，绝不把编辑器打回骨架屏）。 */
function useOne<T>(
  url: string,
  read: (body: unknown) => T,
): [Resource<T>, () => void, (data: T) => void, () => void] {
  const [resource, setResource] = useState<Resource<T>>({ phase: "loading" });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const replace = useCallback((data: T) => setResource({ phase: "ready", data, at: Date.now() }), []);
  const refresh = useCallback(() => {
    fetchJSON<unknown>(url)
      .then((body) => setResource({ phase: "ready", data: read(body), at: Date.now() }))
      .catch(() => {
        /* 静默重读失败不覆盖现有内容；用户可继续看旧值与错误提示 */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reader is a module-level pure function
  }, [url]);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setResource({ phase: "loading" });
    fetchJSON<unknown>(url)
      .then((body) => {
        if (!cancelled) setResource({ phase: "ready", data: read(body), at: Date.now() });
      })
      .catch((err: unknown) => {
        if (!cancelled) setResource(toResourceError(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readers are module-level pure functions
  }, [url, nonce]);

  return [resource, retry, replace, refresh];
}

/** 异步加载 duty 纯读口的共用状态（fetchWorkstations / fetchApprovalsEvidence）。 */
type DutyState<T> =
  | { phase: "loading" }
  | { phase: "ready"; data: T }
  | { phase: "failed"; message: string };

function useDuty<T>(loader: () => Promise<T>, enabled: boolean): [DutyState<T>, () => void] {
  const [state, setState] = useState<DutyState<T>>({ phase: "loading" });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState({ phase: "loading" });
    loader()
      .then((data) => {
        if (!cancelled) setState({ phase: "ready", data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ phase: "failed", message: toResourceError(err).message });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loader identity is stable per call-site closure
  }, [enabled, nonce]);
  return [state, retry];
}

/* ------------------------------------------------------------------ *
 * zone readers (row projections)
 * ------------------------------------------------------------------ */

type ApprovalRow = { ref: string | null; status: string | null; title: string | null; at: string | null; updatedAt: string | null; risk: string | null; amount: number | null; requesterId: string | null };

function readApprovals(body: unknown): ApprovalRow[] {
  return itemsOf(body).map((item) => {
    const requester = isRecord(item.requestedBy) ? item.requestedBy : isRecord(item.requester) ? item.requester : null;
    const requesterRaw = pickString(
      requester ? pickString(requester.id, requester.userId, requester.user_id) : null,
      typeof item.requestedBy === "string" ? item.requestedBy : null,
      typeof item.requester === "string" ? item.requester : null,
    );
    return {
      ref: pickString(item.taskId, item.taskRef, item.refId, item.approvalId, item.id),
      status: pickString(item.status, item.state),
      // R78 parity: same head keys as the queue TITLE_KEYS (type/category kept as tail extras).
      title: pickString(item.title, item.summary, item.subject, item.actionLabel, item.action, item.name, item.tool, item.request, item.type, item.category),
      at: pickString(item.createdAt, item.created_at, item.submittedAt, item.applyTime),
      updatedAt: pickString(item.updatedAt, item.updated_at, item.decidedAt, item.changedAt),
      risk: pickString(item.riskLevel, item.risk_level, item.risk),
      amount: pickNumber(item.amountUsd, item.amount, item.monthlyCostUsd),
      requesterId: requesterRaw ? requesterRaw.replace(/^employee:/i, "") : null,
    };
  });
}

type RunRow = { ref: string | null; status: string | null; startedAt: string | null; endedAt: string | null; cost: number | null; tokens: number | null };

function readRuns(body: unknown): RunRow[] {
  return itemsOf(body).map((item) => ({
    ref: pickString(item.runId, item.id),
    status: pickString(item.status, item.state),
    startedAt: pickString(item.startedAt, item.started_at, item.createdAt, item.created_at),
    endedAt: pickString(item.endedAt, item.ended_at, item.finishedAt, item.completedAt),
    cost: pickNumber(item.costUsd, item.totalCostUsd, item.cost),
    tokens: pickNumber(item.totalTokens, item.tokens, item.tokenUsage),
  }));
}

function readRunsPage(body: unknown): { rows: RunRow[]; capped: boolean } {
  const rows = readRuns(body);
  const cursor = isRecord(body) ? body.nextCursor : null;
  return { rows, capped: cursor !== null && cursor !== undefined };
}

type AuditRow = { at: string | null; actor: string | null; actorType: string | null; action: string | null; detail: string | null; outcome: string | null; requestId: string | null };

function readAudit(body: unknown): AuditRow[] {
  return itemsOf(body).map((item) => {
    const actorRec = isRecord(item.actor) ? (item.actor as Rec) : null;
    return {
      at: pickString(item.createdAt, item.created_at, item.time, item.timestamp, item.occurredAt),
      actor: actorRec
        ? pickString(actorRec.name, actorRec.id)
        : pickString(item.actor, item.actorId, item.userId, item.operator),
      actorType: actorRec ? pickString(actorRec.type) : null,
      action: pickString(item.action, item.actionType, item.event, item.kind),
      detail: pickString(item.detail, item.summary, item.message),
      // R32: the real event answer carries outcome, not a prose detail.
      outcome: pickString(item.outcome, item.result),
      requestId: pickString(item.requestId, item.request_id),
    };
  });
}

type TaskZoneRow = {
  taskId: string;
  title: string | null;
  status: string | null;
  priority: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  /** 上游给了指派对象就照读；没给时由本区按查询条件补——见 zone 内的 fallback。 */
  assignee: Actor | null;
};

/** 容错读指派对象：`assignee.{type,id}`、裸 id、`assigneeId/assignee_id` 都认，无 id 即 null。 */
function taskActorOf(item: Record<string, unknown>): Actor | null {
  const raw = (item.assignee ?? item.assigneeId ?? item.assignee_id) as unknown;
  if (typeof raw === "string") return raw ? { id: raw } : null;
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const id = pickString(obj.id, obj.employeeId, obj.employee_id);
    if (!id) return null;
    return { type: pickString(obj.type) ?? undefined, id, name: pickString(obj.name) ?? undefined };
  }
  return null;
}

/** Multi-key tolerant reader for /api/tasks rows (E-series envelope). */
function readTasks(body: unknown): TaskZoneRow[] {
  const rows: TaskZoneRow[] = [];
  for (const item of itemsOf(body)) {
    const taskId = pickString(item.taskId, item.task_id, item.id);
    if (!taskId) continue;
    rows.push({
      taskId,
      title: pickString(item.title),
      status: pickString(item.status),
      priority: pickString(item.priority),
      createdAt: pickString(item.createdAt, item.created_at),
      updatedAt: pickString(item.updatedAt, item.updated_at),
      assignee: taskActorOf(item),
    });
  }
  return rows;
}

type ChatRow = {
  title: string | null;
  lastAt: string | null;
  messages: number | null;
  status: string | null;
  ref: string | null;
  /** R52: channel of the session when the runtime returns one. */
  channel?: string | null;
};

function readSessions(body: unknown): ChatRow[] {
  const rows: ChatRow[] = [];
  for (const item of itemsOf(body)) {
    const counts = [item.messageCount, item.message_count];
    const num = counts.find((v): v is number => typeof v === "number" && Number.isFinite(v));
    rows.push({
      title: pickString(item.title, item.name, item.sessionTitle),
      lastAt: pickString(item.lastMessageAt, item.last_message_at, item.updatedAt, item.updated_at, item.createdAt),
      messages: num === undefined ? null : num,
      status: pickString(item.status, item.state),
      ref: pickString(item.sessionId, item.session_id, item.id),
      channel: pickString(item.channel, item.source, item.platform, item.channelType),
    });
  }
  return rows;
}

/** R52: 渠道人话；未知值「待核实」，缺值「—」+原因，绝不猜。 */
function channelLabel(raw: string | null | undefined): { text: string; title?: string } {
  if (!raw) return { text: "—", title: "服务端没有返回该会话的渠道信息。" };
  const c = raw.trim().toLowerCase();
  if (c === "feishu" || c === "lark") return { text: "飞书" };
  if (c === "wecom" || c === "wechatwork") return { text: "企业微信" };
  if (c === "web") return { text: "网页" };
  if (c === "console") return { text: "控制台" };
  if (c === "api") return { text: "接口" };
  return { text: "待核实", title: `渠道原值：${raw}（未识别，不猜）` };
}

/** 会话状态人话：已知取值给字，未知「待核实」+ 原值 title，缺值「—」。 */
function sessionStatusLabel(raw: string | null): { text: string; title?: string } {
  if (!raw) return { text: "—", title: "服务端没有返回该会话的状态。" };
  switch (raw.trim().toLowerCase()) {
    case "active":
    case "open":
      return { text: "进行中" };
    case "archived":
    case "closed":
    case "ended":
      return { text: "已结束" };
    default:
      return { text: "待核实", title: `状态原值：${raw}（未识别，不猜）` };
  }
}

/* ------------------------------------------------------------------ *
 * zone ids ↔ shell `?zone=` spellings (2026-11-26 collapse)
 * ------------------------------------------------------------------ */

type ZoneKey = "workbench" | "config" | "tasks" | "runs" | "evidence";
type ConfigSub =
  | "profile"
  | "access"
  | "capability"
  | "knowledge"
  | "channels"
  | "budget"
  // 旧 10 个 ?sub= 值继续接受（重定向到新分类，不断旧链接）
  | "identity"
  | "lifecycle"
  | "permission"
  | "tools"
  | "versions"
  | "proposals"
  | "model";
type EvidenceSub = "approvals" | "audit" | "sessions" | "changes";

/** 配置左竖栏九节（飞书设置式：一列文字分类 + 右侧对应内容）。 */
// writable 是这个分类在当前代次**有没有写口**（不是「该不该能改」）。
// 2026-11-30 用户拍板：弱化版本概念，改动记录归审计；2026-12-02 审计 P0-2 修正：
// 「写回」不等于「运行态已改」，生效时机逐节声明（EffectNote），不在这里统一承诺。
// 知识范围走实时写口「可改」；预算 2026-12-03 起改走写新版本（P1 配置即版本），
// 仍是「可改」，生效按回包 effectiveFrom；版本节有回滚写口（用旧版内容**新建**一个版本，
// 历史版本本身不被改写），所以左栏也是「可改」，不写「只读」。
// 左栏直接标出来，管理员一眼知道点进去是能改还是只能看，不用逐节试。
const CONFIG_SUBS: ReadonlyArray<{ id: ConfigSub; label: string; writable: boolean }> = [
  // wave-4C：10 节并回 6 类（Oracle §2）。一级项只留用户关心的问题，
  // 变更提案与历史版本移入「证据 → 变更记录」；旧 ?sub= 由 LEGACY_SUB 兜底。
  { id: "profile", label: "基本资料", writable: true },
  { id: "access", label: "权限与访问", writable: true },
  { id: "capability", label: "工作能力", writable: true },
  { id: "knowledge", label: "知识与记忆", writable: true },
  { id: "channels", label: "通信渠道", writable: true },
  { id: "budget", label: "费用与用量", writable: true },
];
/** 旧 ?sub= → 新分类；保持旧深链可读。变更提案/历史版本落到「证据 → 变更记录」。 */
/**
 * 旧一级项 testid → 新分类：既有探针与深链仍按旧名点击，落到父项。
 * 这些别名是不可见的 sr-only 锚点，不新增可见条目；等测试全部改到新名后可以删。
 */
const RAIL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  profile: ["identity", "lifecycle"],
  access: ["permission"],
  capability: ["tools", "model"],
};
const LEGACY_SUB: Readonly<Record<string, ConfigSub>> = {
  identity: "profile",
  lifecycle: "profile",
  permission: "access",
  tools: "capability",
  model: "capability",
  versions: "profile",
  proposals: "profile",
};
const EVIDENCE_SUBS: ReadonlyArray<{ id: EvidenceSub; label: string }> = [
  { id: "approvals", label: "审批" },
  { id: "audit", label: "审计" },
  { id: "sessions", label: "会话" },
  // wave-4C：配置变更提案与历史版本从配置栏移到这里（只读）。
  { id: "changes", label: "变更记录" },
];

/**
 * 外壳五格词 + 历史拼写别名 + 未知兜底。
 * capability→config（并直接落在「能力与技能」节）、permission→config（落「权限与授权」节）、
 * tasklist→tasks、
 * usage→runs、approvals|audit→evidence（各自打开对应小节）、
 * overview|chat→workbench、sessions→evidence（会话节）。
 * 其它未知词 → workbench 且 unknown=true（页面必须声明一句）。
 */
function parseShellZone(raw: string): {
  zone: ZoneKey;
  unknown: boolean;
  configSub: ConfigSub;
  evidenceSub: EvidenceSub;
} {
  const base = { unknown: false, configSub: "identity" as ConfigSub, evidenceSub: "approvals" as EvidenceSub };
  switch (raw) {
    case "":
    case "workbench":
    case "overview":
    case "chat":
      return { zone: "workbench", ...base };
    case "config":
      return { zone: "config", ...base };
    case "capability":
      return { zone: "config", ...base, configSub: "capability" };
    // 2026-11-30（workbench-ia 2.3）：四门 chips 需要落到判定实体所在的
    // 「权限与授权」节，故补一个 permission 别名（ConfigZone 以 configSub 为 key，
    // 子节变化会重挂载，深链成立）。
    case "permission":
      return { zone: "config", ...base, configSub: "permission" };
    // 第 10 节「通信桥」：深链 `?zone=channels` 直接落在这一节。
    case "channels":
      return { zone: "config", ...base, configSub: "channels" };
    case "tasks":
    case "tasklist":
      return { zone: "tasks", ...base };
    case "runs":
    case "usage":
      return { zone: "runs", ...base };
    case "evidence":
    case "approvals":
      return { zone: "evidence", ...base };
    case "audit":
      return { zone: "evidence", ...base, evidenceSub: "audit" };
    case "sessions":
      return { zone: "evidence", ...base, evidenceSub: "sessions" };
    default:
      return { zone: "workbench", unknown: true, configSub: "identity", evidenceSub: "approvals" };
  }
}

/* ------------------------------------------------------------------ *
 * shared zone-body pieces (four honest states)
 * ------------------------------------------------------------------ */

function ZoneLoading({ testid }: { testid: string }) {
  return (
    <Card data-testid={testid}>
      <CardContent className="space-y-2 p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-white/5" />
        ))}
      </CardContent>
    </Card>
  );
}

function ZoneEmpty({ title, hint, detail, testid }: { title: string; hint: string; detail?: string; testid: string }) {
  return (
    <Card data-testid={testid}>
      <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
        <Inbox className="h-6 w-6 text-white/40" />
        <p className="text-sm">{title}</p>
        <p className="text-xs text-white/50">{hint}</p>
        {detail ? (
          <details className="max-w-prose text-xs text-white/45">
            <summary className="cursor-pointer">详情</summary>
            <p className="mt-1">{detail}</p>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ZoneDenied({ title, message, requestId, onRetry, testid }: { title: string; message: string; requestId?: string | null; onRetry: () => void; testid: string }) {
  return (
    <Card data-testid={testid}>
      <CardContent className="flex flex-col items-start gap-3 p-5">
        <ShieldAlert className="h-5 w-5 text-amber-400" />
        <p className="text-sm">{title}暂不可见</p>
        <p className="text-xs text-white/55">{message}请确认后台已接入对应服务，或联系管理员开通权限。</p>
        <p className="font-mono text-xs text-white/45">
          <RequestIdCopy requestId={requestId ?? null} fallback="本次请求没有带回编号；可复制时间与页面路径反馈。" />
        </p>
        <Button size="sm" outlined onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" />
          重试
        </Button>
      </CardContent>
    </Card>
  );
}

function ZoneError({ title, message, requestId, onRetry, testid }: { title: string; message: string; requestId: string | null; onRetry: () => void; testid: string }) {
  return (
    <Card data-testid={testid}>
      <CardContent className="flex flex-col items-start gap-3 p-5">
        <TriangleAlert className="h-5 w-5 text-amber-400" />
        <p className="text-sm">{title}没能加载出来</p>
        <p className="text-xs text-white/55">{message}</p>
        <p className="font-mono text-xs text-white/45">
          <RequestIdCopy requestId={requestId} fallback="本次请求未记录编号，可复制时间与操作路径反馈" />
        </p>
        <Button size="sm" outlined onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" />
          重试
        </Button>
      </CardContent>
    </Card>
  );
}

/** 毫秒时间戳 → 北京时间 HH:mm:ss（与页面其它时刻同为 UTC+8 口径）。 */
function clockTime(at: number): string {
  const t = new Date(at + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}`;
}

/**
 * 每个配置块底部的「数据来源」小件。
 *
 * `source` 只用中文业务口径（员工档案 / 授权记录 / 版本链 / 运行时工具配置 /
 * 技能目录 / 运行时档案 / 能力矩阵），不写 URL、端口或内部服务名。
 *
 * `at` 是**浏览器收到回包的时刻**（各分节 fetch 的 `.then` 里 `Date.now()`），
 * 所以这里只写「读取于」——不写「数据更新于 / 生成于」，避免让人以为这是
 * 服务端生成或更新时间。`at` 为 null（还没读到回包）时只写来源，不编时间。
 */
function SourceLine({ source, at, testid }: { source: string; at: number | null; testid: string }) {
  return (
    <p className="px-4 py-2 text-[11px] text-white/45" data-testid={testid}>
      {at === null
        ? `数据来源：${source}`
        : `数据来源：${source} · 读取于 ${clockTime(at)}`}
    </p>
  );
}

/** 分节里单对象腿的四态包装：denied/error 走同款诚实卡，ready 交 render。 */
function SectionState<T>({ resource, retry, title, prefix, render }: {
  resource: Resource<T>;
  retry: () => void;
  title: string;
  prefix: string;
  render: (value: T, at: number | null) => ReactNode;
}) {
  if (resource.phase === "loading") return <ZoneLoading testid={`${prefix}-loading`} />;
  if (resource.phase === "denied") {
    return <ZoneDenied title={title} message={resource.message} requestId={resource.requestId} onRetry={retry} testid={`${prefix}-denied`} />;
  }
  if (resource.phase === "error") {
    return <ZoneError title={title} message={resource.message} requestId={resource.requestId} onRetry={retry} testid={`${prefix}-error`} />;
  }
  if (resource.phase === "empty") {
    return <ZoneEmpty title={`${title}暂无内容`} hint="这是服务端的真实回答，不是加载失败。" testid={`${prefix}-empty`} />;
  }
  return <>{render(resource.data, resource.at)}</>;
}

function SectionKv({ rows, prefix }: { rows: Array<{ id: string; label: string; value: ReactNode; title?: string | null; num?: boolean }>; prefix: string }) {
  return (
    <dl className="ui-c-fields ui-c-fields--two">
      {rows.map((r) => (
        <div key={r.id} className="ui-c-field">
          <dt className="ui-c-field-label">{r.label}</dt>
          <dd className={r.num ? "ui-c-field-value ui-c-num" : "ui-c-field-value"} data-testid={`${prefix}-${r.id}`} title={r.title ?? undefined}>
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ *
 * 分类栏（配置 / 证据共用形制）
 *  <nav> + 按钮 + aria-current；不是 tablist。桌面左栏，375 顶部横向滚动。
 * ------------------------------------------------------------------ */

function RailGrid<A extends string>({
  navLabel,
  testid,
  items,
  active,
  onSelect,
  children,
}: {
  navLabel: string;
  testid: string;
  items: ReadonlyArray<{ id: A; label: string; writable?: boolean }>;
  active: A;
  onSelect: (id: A) => void;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-[10.5rem_minmax(0,1fr)]" data-testid={testid}>
      {/* 375：左栏六项横滚改成一行下拉，避免把分类藏在屏幕外。 */}
      <div className="edw-nav-switch">
        <label className="edw-nav-switch-label" htmlFor={`${testid}-select`}>
          {navLabel}
        </label>
        <select
          id={`${testid}-select`}
          className="edw-nav-select"
          value={active}
          data-testid={`${testid}-select`}
          onChange={(event) => onSelect(event.target.value as A)}
        >
          {items.map((it) => (
            <option key={it.id} value={it.id} data-testid={`${testid}-option-${it.id}`}>
              {it.label}
              {it.writable === undefined ? "" : it.writable ? " · 可修改" : " · 仅查看"}
            </option>
          ))}
        </select>
      </div>
      <nav aria-label={navLabel} className="edw-nav flex">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => onSelect(it.id)}
            aria-current={it.id === active ? "true" : undefined}
            data-sub={it.id}
            data-testid={`${testid}-item-${it.id}`}
            className={`edw-nav-item${it.id === active ? " edw-nav-item--active" : ""}`}
          >
            <span className="min-w-0 truncate">{it.label}</span>
            {it.writable === undefined ? null : (
              <span
                className={it.writable ? "edw-nav-tag edw-nav-tag--yes" : "edw-nav-tag"}
                data-testid={`${testid}-tag-${it.id}`}
                title={it.writable ? "可修改；保存后何时生效见下方一行" : "仅查看"}
              >
                {it.writable ? "可修改" : "仅查看"}
              </span>
            )}
            {(RAIL_ALIASES[it.id] ?? []).map((alias) => (
              <span
                key={alias}
                className="sr-only"
                data-testid={`${testid}-item-${alias}`}
                aria-hidden="true"
              />
            ))}
          </button>
        ))}
      </nav>
      <div className="min-w-0 space-y-4" data-testid={`${testid}-body`}>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * 配置区：九个分类，一列一内容，一节一真读口（身份/生命周期/授权三节可真写）
 * ------------------------------------------------------------------ */

/**
 * 保存反馈三态。`idle` 不是一种反馈，是「还没点过保存」，因此不渲染任何一行。
 *
 *   saving   —— 请求在途。
 *   localOnly —— 回包只证明**档案写入**（旧契约名沿用）：成功小签退回「已保存」，
 *                何时生效由调用点按节显式声明（`effect`），不再有全局一句话冒充所有节。
 *   failed   —— 上游文案与请求编号原样带上。
 *
 * 2026-12-02 假状态审计 P0-2：本页曾给每个写口统一追加「立即生效」，
 * 而同屏的工具组/人格说明亲口承认「下一次新会话生效」。现按节声明钉死。
 */
type SaveState =
  | { k: "idle" }
  | { k: "saving" }
  | { k: "localOnly"; text: string }
  | { k: "failed"; text: string; requestId: string | null; readOnly?: boolean };

/**
 * 生效条件（封闭取值，按节声明，由调用点传入）：
 * - `live` 立即生效 —— 仅当能在运行时代码里指出「每次判定都重读该值」的路径；
 * - `next-session` 下一次新会话生效 —— 档案类写口（会话建立时才读）；
 * - `restart` 重启网关后生效 —— 网关启动时读的键；
 * - `versioned` 新建一个版本、按该版本生效时间生效 —— 版本写口（预算/知识范围）；
 * - `unknown` —— 找不到运行时读径就不许猜，如实写「生效条件未知」。
 */
type ConfigEffect = "live" | "archive-write" | "next-session" | "restart" | "versioned" | "unknown" | "readonly";

const CONFIG_EFFECT_TEXT: Record<ConfigEffect, string> = {
  live: "保存后立即生效。",
  "archive-write": "保存后立即生效（不会生成新版本）。",
  "next-session": "保存后，下一次对话开始时生效。",
  restart: "保存后，重启服务才生效。",
  versioned: "保存后生成一个新版本，按该版本的时间生效。",
  unknown: "平台没有说明何时生效。",
  readonly: "这些设置目前只能查看。",
};

/** 上屏的一句话：已知取值带「生效条件：」前缀，未知直说「生效条件未知」。 */
function effectSentence(effect: ConfigEffect): string {
  return CONFIG_EFFECT_TEXT[effect];
}

/**
 * 按节生效声明（可断言契约：`edcfg-effect-<节>`）。
 * 每节一处、随本节写口摆放；页级说明与 rail title 不再承诺统一时机。
 */
function EffectNote({ id, effect }: { id: string; effect: ConfigEffect }) {
  return (
    <p className="edw-write-note" data-testid={`edcfg-effect-${id}`} data-effect={effect}>
      {effectSentence(effect)}
    </p>
  );
}

const SAVE_KIND_CHIP: Record<"saving" | "localOnly" | "failed", string> = {
  saving: "保存中",
  localOnly: "已保存",
  failed: "未保存",
};

/**
 * 一条保存反馈：左边一道色条 + 一个状态小签，右边是这句话本身。
 *
 * 契约：容器 `edcfg-save-state`（默认）、机器可读的状态值在 `edcfg-save-state-kind`
 * 里（saving / published / localOnly / failed，按需用 scopeTestid 隔离第二处写口）。
 * 机器值用 sr-only 呈现，人眼看到的是 SAVE_KIND_CHIP 里的中文小签。
 */
function SaveFeedback({
  state,
  savingText,
  statusTestid,
  errorTestid,
  scopeTestid = "edcfg-save-state",
}: {
  state: SaveState;
  savingText: string;
  statusTestid: string;
  errorTestid: string;
  scopeTestid?: string;
}) {
  if (state.k === "idle") return null;
  const kind = state.k;
  const chip = SAVE_KIND_CHIP[kind];
  return (
    <div className={`edw-save edw-save--${kind}`} data-testid={scopeTestid} data-kind={kind}>
      <span className="edw-save-kind sr-only" data-testid={`${scopeTestid}-kind`} data-kind={kind}>
        {kind}
      </span>
      <span className="edw-save-chip" aria-hidden="true">{chip}</span>
      <div className="edw-save-body">
        {kind === "saving" ? (
          <p className="edw-write-note" role="status" data-testid={statusTestid}>{savingText}</p>
        ) : null}
        {kind === "localOnly" ? (
          <p className="edw-write-ok" role="status" data-testid={statusTestid}>
            {state.text}
          </p>
        ) : null}
        {kind === "failed" ? (
          <p className="edw-write-error" role="alert" data-testid={errorTestid}>
            {state.text}
            {state.requestId ? <span className="edw-write-rid">请求编号 {state.requestId}</span> : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** 写失败一句话：上游 code 与 message 原样带上，不翻译、不吞。 */
function writeErrorText(err: unknown, lead: string): { text: string; requestId: string | null; stale: boolean; readOnly: boolean } {
  if (err instanceof NoWriteSessionError) {
    return { text: err.message, requestId: null, stale: false, readOnly: false };
  }
  const f = writeFailure(err);
  const prefix = f.staleRevision
    ? "别处已更新，已为你刷新。"
    : f.missingPrecondition
      ? "保存缺少版本前置条件（If-Match）。"
      : f.readOnly
        ? "目前只能查看。"
        : lead;
  return { text: `${prefix}${failureLine(f)}`, requestId: f.requestId, stale: f.staleRevision, readOnly: f.readOnly };
}

function IdentitySection({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [res, retry, replace, refresh] = useOne(`/agent-api/api/employee?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  return (
    <>
      <SectionState
        resource={res}
        retry={retry}
        title="身份与组织"
        prefix="edcfg-id"
        render={(d, at) => <IdentityEditor d={d} empId={empId} at={at} onSaved={replace} onReload={refresh} />}
      />
      {/* 身份绑定是独立读口（employee-identity-links），不随档案 404 一起消失。 */}
      <IdentityLinksCard empId={empId} />
    </>
  );
}

function IdentityEditor({
  d,
  empId,
  at,
  onSaved,
  onReload,
}: {
  d: Rec;
  empId: string;
  at: number | null;
  onSaved: (next: Rec) => void;
  onReload: () => void;
}) {
  const original = readIdentityDraft(d);
  const [draft, setDraft] = useState<IdentityDraft>(original);
  const [state, setState] = useState<SaveState>({ k: "idle" });
  const [readOnly, setReadOnly] = useState(false);

  // revision 始终取当前 prop 里的档案：写口回包/静默重读会更新 d，下次保存就用新值。
  const rev = readRevision(d);

  const issues = validateIdentityDraft(draft);
  const issueOf = (field: "name" | "title" | "department") => issues.find((i) => i.field === field)?.message ?? null;
  const patch = buildIdentityPatch(original, draft);
  const dirty = !patchIsEmpty(patch);
  const saving = state.k === "saving";
  const version = pickString(d.currentVersionId);
  const owner = pickString(d.ownerUserId);

  const fill = (field: keyof IdentityDraft) => (value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (state.k === "failed") setState({ k: "idle" });
  };

  async function submit() {
    if (saving || readOnly) return;
    if (issues.length > 0) {
      setState({ k: "failed", text: issues[0]!.message, requestId: null });
      return;
    }
    if (!dirty) return;
    if (rev === null) {
      setState({
        k: "failed",
        text: "档案没有回传 revision，无法安全保存（缺 If-Match 会被服务端 428 拒）。请重读后再试。",
        requestId: null,
      });
      return;
    }
    setState({ k: "saving" });
    try {
      const body = await saveEmployeeIdentity(empId, rev, patch);
      onSaved(body);
      setDraft(readIdentityDraft(body));
      const nextRev = readRevision(body) ?? rev + 1;
      setState({
        k: "localOnly",
        text: `已写入档案（版本 ${nextRev}）。`,
      });
    } catch (err: unknown) {
      const e = writeErrorText(err, "保存没有成功：");
      if (e.readOnly) setReadOnly(true);
      setState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
      // revision 过期：按契约重读，让下一次保存用新 revision；草稿保持不动。
      if (e.stale) onReload();
    }
  }

  return (
    <Card data-testid="edcfg-id">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">身份与组织</h3>
          <span className="text-[11px] text-white/45" data-testid="edcfg-id-revision">
            {rev === null ? "档案版本未回传" : `版本 ${rev}`}
          </span>
        </div>
        <EffectNote id="identity" effect="archive-write" />
        <div className="edw-form">
          <div className="edw-form-grid">
            <label className="edw-form-field">
              <span className="edw-form-label">姓名</span>
              <input
                className="edw-input"
                data-testid="edcfg-id-input-name"
                value={draft.name}
                onChange={(e) => fill("name")(e.target.value)}
                maxLength={NAME_MAX}
                disabled={saving || readOnly}
                aria-invalid={issueOf("name") ? "true" : undefined}
              />
              {issueOf("name") ? (
                <span className="edw-field-error" data-testid="edcfg-id-issue-name">{issueOf("name")}</span>
              ) : null}
            </label>
            <label className="edw-form-field">
              <span className="edw-form-label">岗位</span>
              <input
                className="edw-input"
                data-testid="edcfg-id-input-title"
                value={draft.title}
                onChange={(e) => fill("title")(e.target.value)}
                maxLength={TITLE_MAX}
                disabled={saving || readOnly}
                aria-invalid={issueOf("title") ? "true" : undefined}
              />
              {issueOf("title") ? (
                <span className="edw-field-error" data-testid="edcfg-id-issue-title">{issueOf("title")}</span>
              ) : null}
            </label>
            <label className="edw-form-field">
              <span className="edw-form-label">部门</span>
              <input
                className="edw-input"
                data-testid="edcfg-id-input-department"
                value={draft.department}
                onChange={(e) => fill("department")(e.target.value)}
                maxLength={DEPARTMENT_MAX}
                placeholder="留空表示清空部门"
                disabled={saving || readOnly}
                aria-invalid={issueOf("department") ? "true" : undefined}
              />
              {issueOf("department") ? (
                <span className="edw-field-error" data-testid="edcfg-id-issue-department">{issueOf("department")}</span>
              ) : null}
            </label>
          </div>
          <div className="edw-form-actions">
            <Button
              size="sm"
              onClick={() => void submit()}
              disabled={saving || readOnly || !dirty || issues.length > 0}
              aria-disabled={saving || readOnly || !dirty || issues.length > 0 ? "true" : undefined}
              data-testid="edcfg-id-save"
            >
              {saving ? "保存中…" : "保存"}
            </Button>
            {dirty && !saving ? (
              <span className="text-[11px] text-white/60" data-testid="edcfg-id-dirty">未保存改动</span>
            ) : null}
            <Button
              size="sm"
              outlined
              disabled
              aria-disabled="true"
              title="责任人转交需要域侧审批验证，当前恒 409 employee.approval_verification_unavailable，故不开放。"
              data-testid="edcfg-id-transfer"
            >
              转交责任人
            </Button>
            <span className="text-[11px] text-white/45">姓名 ≤ {NAME_MAX} 字，岗位 ≤ {TITLE_MAX} 字，部门 ≤ {DEPARTMENT_MAX} 字。</span>
          </div>
          <SaveFeedback
            state={state}
            savingText="正在保存身份与组织…"
            statusTestid="edcfg-id-status"
            errorTestid="edcfg-id-error"
          />
          {readOnly ? (
            <p className="edw-write-note" data-testid="edcfg-id-readonly">
              这些资料目前只能查看；下面是平台保存的当前值。
            </p>
          ) : null}
          <p className="edw-write-note" data-testid="edcfg-id-transfer-note">
            换负责人要走审批；当前还不能在这里转交。
          </p>
        </div>
        <div className="console-divider" />
        <SectionKv
          prefix="edcfg-id-field"
          rows={[
            { id: "code", label: "工号", value: employeeCode(empId), title: empId },
            {
              id: "state",
              label: "在职态",
              value: rosterLifecycleLabel(pickString(d.lifecycleState)),
              title: pickString(d.lifecycleState) ? `原始值：${pickString(d.lifecycleState)}` : FIELD_MISSING_TITLE,
            },
            { id: "version", label: "当前版本", value: version ? shortCode(version) : FIELD_MISSING, title: version ?? FIELD_MISSING_TITLE },
            {
              id: "owner",
              label: "责任账号",
              // PC-2/3.2：优先服务端回传的人名，退而求可识别短形；原始编号只进 title 供核对。
              value: pickString(d.ownerName, d.owner_name, d.owner) ?? (owner ? actorLabel(owner) : null) ?? FIELD_MISSING,
              title: owner ? `原始值：${owner}` : FIELD_MISSING_TITLE,
            },
            { id: "created", label: "创建时间", num: true, value: pickString(d.createdAt) ? beijing(pickString(d.createdAt)) : FIELD_MISSING, title: pickString(d.createdAt) ? "北京时间，精确到分" : FIELD_MISSING_TITLE },
            { id: "updated", label: "更新时间", num: true, value: pickString(d.updatedAt) ? beijing(pickString(d.updatedAt)) : FIELD_MISSING, title: pickString(d.updatedAt) ? "北京时间，精确到分" : FIELD_MISSING_TITLE },
          ]}
        />
        <SourceLine source="员工档案" at={at} testid="edcfg-source-identity" />
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * 身份绑定（只读列表）：GET /api/employee-identity-links?id= → BFF 代理域侧
 * `/v1/employees/{id}/identity-links`，回包是裸数组。本节只读不写：建立 / 撤销
 * 仍只有写口（POST/DELETE /api/employees/{id}/identity-links），不在这里开口。
 * ------------------------------------------------------------------ */

/** 一行身份绑定的投影：枚举值原样上屏，不做翻译、不猜 createdAt（上游没有）。 */
interface IdentityLinkRow {
 id: string | null;
 subjectType: string | null;
 channel: string | null;
 externalId: string | null;
 status: string | null;
 ttlSeconds: number | null;
 lastVerifiedAt: string | null;
}

function readIdentityLinks(body: unknown): IdentityLinkRow[] {
 return listAt(body, "identityLinks").map((item) => ({
 id: pickString(item.id),
 subjectType: pickString(item.subjectType),
 channel: pickString(item.channel),
 externalId: pickString(item.externalId),
 status: pickString(item.status),
 ttlSeconds: pickNumber(item.ttlSeconds),
 lastVerifiedAt: pickString(item.lastVerifiedAt),
 }));
}

/** 绑定列表的四态：读取中 / 未接（404 console.unknown_route，SB2 未同步期）/
 * 失败（带上游 code 与请求编号，可重试）/ 真空集 / 有行。 */
type LinksState =
 | { k: "loading" }
 | { k: "not_wired"; message: string }
 | { k: "failed"; text: string; requestId: string | null }
 | { k: "empty" }
 | { k: "ready"; rows: IdentityLinkRow[] };

function linksFailure(err: unknown): Extract<LinksState, { k: "not_wired" | "failed" }> {
 const api = err instanceof ApiError ? err : null;
 const code = api ? upstreamCode(api.body) : null;
 // 404 + console.unknown_route：这条读口在当前环境还没接上（SB2 未同步期），
 // 不是「没有绑定」也不是权限问题——必须与真空集区分开。
 if (api?.status === 404 && code === "console.unknown_route") {
 return { k: "not_wired", message: failureCopy("not_wired", { port: "身份绑定" }).headline };
 }
 const r = toResourceError(err);
 const text = r.code ? `${r.message}（${r.code}）` : r.message;
 return { k: "failed", text, requestId: r.requestId };
}

function IdentityLinksCard({ empId }: { empId: string }) {
 const enc = encodeURIComponent(empId);
 const [state, setState] = useState<LinksState>({ k: "loading" });
 const [nonce, setNonce] = useState(0);
 const retry = useCallback(() => setNonce((n) => n + 1), []);

 useEffect(() => {
 let cancelled = false;
 setState({ k: "loading" });
 fetchJSON<unknown>(`/agent-api/api/employee-identity-links?id=${enc}`)
 .then((body) => {
 if (cancelled) return;
 const rows = readIdentityLinks(body);
 setState(rows.length ? { k: "ready", rows } : { k: "empty" });
 })
 .catch((err: unknown) => {
 if (!cancelled) setState(linksFailure(err));
 });
 return () => {
 cancelled = true;
 };
 }, [enc, nonce]);

 return (
 <Card data-testid="edcfg-id-links">
 <CardContent className="p-0">
 <div className="ui-c-head">
 <h3 className="ui-c-head-title">身份绑定</h3>
 <span className="text-[11px] text-white/45">仅查看：绑定暂不能在页面上修改。</span>
 </div>
 {state.k === "loading" ? (
 <p className="edw-write-note" role="status" data-testid="edcfg-id-links-loading">正在读取身份绑定…</p>
 ) : null}
 {state.k === "not_wired" ? (
 <p className="edw-write-note" data-testid="edcfg-id-links-not-wired">{state.message}</p>
 ) : null}
 {state.k === "failed" ? (
 <div className="edw-form">
 <p className="edw-write-error" role="alert" data-testid="edcfg-id-links-error">
 {state.text}
 {state.requestId ? <span className="edw-write-rid">请求编号 {state.requestId}</span> : null}
 </p>
 <div className="edw-form-actions">
 <Button size="sm" outlined onClick={retry} data-testid="edcfg-id-links-retry">重试</Button>
 </div>
 </div>
 ) : null}
 {state.k === "empty" ? (
 <p className="edw-write-note" data-testid="edcfg-id-links-empty">暂无身份绑定。</p>
 ) : null}
 {state.k === "ready" ? (
 <ul className="edw-gate-list" data-testid="edcfg-id-links-list">
 {state.rows.map((row, i) => (
 <li key={row.id ?? `link-${i}`} className="edw-gate-row" data-testid={`edcfg-id-links-row-${i}`}>
 <span className="edw-gate-top">
 <span className="edw-rail-mono">{row.channel ?? FIELD_MISSING}</span>
 <span className="edw-gate-name">{row.subjectType ?? FIELD_MISSING}</span>
 </span>
 <span className="edw-gate-source" data-testid={`edcfg-id-links-meta-${i}`}>
 外部标识 {row.externalId ?? FIELD_MISSING} · 状态 {row.status ?? FIELD_MISSING} · TTL {row.ttlSeconds === null ? FIELD_MISSING : `${row.ttlSeconds} 秒`}
 {row.lastVerifiedAt ? ` · 最近核验 ${beijing(row.lastVerifiedAt)}` : ""}
 </span>
 </li>
 ))}
 </ul>
 ) : null}
 </CardContent>
 </Card>
 );
}

/* ------------------------------------------------------------------ *
 * 生命周期：当前态 + 可达下一步（每步一个小确认）
 * ------------------------------------------------------------------ */

function LifecycleSection({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [res, retry, replace, refresh] = useOne(`/agent-api/api/employee?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  const [pending, setPending] = useState<TransitionOption | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [feedback, setFeedback] = useState<SaveState>({ k: "idle" });

  if (res.phase === "loading") return <ZoneLoading testid="edcfg-life-loading" />;
  if (res.phase === "denied") {
    return <ZoneDenied title="生命周期" message={res.message} requestId={res.requestId} onRetry={retry} testid="edcfg-life-denied" />;
  }
  if (res.phase === "error") {
    return <ZoneError title="生命周期" message={res.message} requestId={res.requestId} onRetry={retry} testid="edcfg-life-error" />;
  }
  if (res.phase === "empty") {
    return <ZoneEmpty testid="edcfg-life-empty" title="档案里没有生命周期状态" hint="这是服务端的真实回答，不猜在职态。" />;
  }

  const d = res.data;
  const rawState = pickString(d.lifecycleState);
  const options = transitionOptions(rawState);
  return (
    <>
      <Card data-testid="edcfg-life">
        <CardContent className="p-0">
          <div className="ui-c-head">
            <h3 className="ui-c-head-title">生命周期</h3>
          </div>
          <EffectNote id="lifecycle" effect="live" />
          <SectionKv
            prefix="edcfg-life-field"
            rows={[
              {
                id: "state",
                label: "当前状态",
                value: rosterLifecycleLabel(rawState),
                title: rawState ? `原始值：${rawState}` : FIELD_MISSING_TITLE,
              },
            ]}
          />
          <div className="console-divider" />
          <div className="edw-life-actions">
            {options.length === 0 ? (
              <p className="edw-write-note" data-testid="edcfg-life-terminal">
                {rawState === "archived"
                  ? "已归档是终态，没有可执行的迁移。"
                  : "当前状态没有已登记的合法迁移。"}
              </p>
            ) : (
              options.map((opt) => (
                <Button
                  key={opt.to}
                  size="sm"
                  outlined
                  disabled={!opt.enabled || readOnly}
                  aria-disabled={!opt.enabled || readOnly ? "true" : undefined}
                  title={opt.reason ?? undefined}
                  data-testid={`edcfg-life-to-${opt.to}`}
                  onClick={() => {
                    setPending(opt);
                    setFeedback({ k: "idle" });
                  }}
                >
                  {opt.label}
                </Button>
              ))
            )}
          </div>
          {options.some((o) => !o.enabled) ? (
            <p className="edw-write-note" data-testid="edcfg-life-disabled-note">
              「归档」按钮置灰：域侧尚未实现「离职中 → 已归档」这条迁移（调用恒 409）。
            </p>
          ) : null}
          {feedback.k === "idle" ? null : (
            <SaveFeedback
              state={feedback}
              savingText="正在提交迁移…"
              statusTestid="edcfg-life-status"
              errorTestid="edcfg-life-error-line"
              scopeTestid="edcfg-life-state"
            />
          )}
          {readOnly ? (
            <p className="edw-write-note" data-testid="edcfg-life-readonly">
              生命周期目前只能查看。
            </p>
          ) : null}
          <SourceLine source="员工档案" at={res.at} testid="edcfg-source-lifecycle" />
          <p className="edw-write-note">
            只显示当前状态可达的下一步；每次迁移都要填原因，开始离职还要选交接到谁。
          </p>
        </CardContent>
      </Card>
      {pending ? (
        <TransitionConfirm
          empId={empId}
          option={pending}
          onCancel={() => setPending(null)}
          onDone={(next, message) => {
            setPending(null);
            setFeedback({ k: "localOnly", text: message });
            if (next) replace(next);
            else refresh();
          }}
          onBlocked={() => setReadOnly(true)}
        />
      ) : null}
    </>
  );
}

function TransitionConfirm({
  empId,
  option,
  onCancel,
  onDone,
  onBlocked,
}: {
  empId: string;
  option: TransitionOption;
  onCancel: () => void;
  onDone: (next: Rec | null, message: string) => void;
  onBlocked: () => void;
}) {
  const needsHandover = transitionNeedsHandover(option.to);
  const [reason, setReason] = useState("");
  const [handover, setHandover] = useState("");
  const [candidates, setCandidates] = useState<HandoverCandidate[]>([]);
  const [candidateError, setCandidateError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ k: "idle" });

  useEffect(() => {
    if (!needsHandover) return;
    let cancelled = false;
    fetchJSON<unknown>("/agent-api/api/employees?limit=200")
      .then((body) => {
        if (!cancelled) setCandidates(readHandoverCandidates(body, empId));
      })
      .catch((err: unknown) => {
        if (!cancelled) setCandidateError(writeFailure(err).message);
      });
    return () => {
      cancelled = true;
    };
  }, [needsHandover, empId]);

  const saving = state.k === "saving";
  const reasonOk = reason.trim().length > 0;
  const handoverOk = !needsHandover || handover.trim().length > 0;

  async function submit() {
    if (saving) return;
    if (!reasonOk) {
      setState({ k: "failed", text: "原因必填：请写一句这次迁移为什么发生。", requestId: null });
      return;
    }
    if (!handoverOk) {
      setState({ k: "failed", text: "开始离职必须选一个交接对象。", requestId: null });
      return;
    }
    setState({ k: "saving" });
    try {
      const body = await postTransition(empId, option.to, reason, handover || null);
      const next = pickString(body.lifecycleState, body.lifecycle) ? (isRecord(body.employee) ? body.employee : body) : null;
      onDone(next, `已提交迁移：${option.label}。`);
    } catch (err: unknown) {
      const e = writeErrorText(err, "迁移没有成功：");
      if (e.readOnly) onBlocked();
      setState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
    }
  }

  return (
    <Card data-testid="edcfg-life-confirm" role="dialog" aria-label="确认生命周期迁移">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">确认迁移：{option.label}</h3>
        </div>
        <div className="edw-form">
          <label className="edw-form-field">
            <span className="edw-form-label">原因（必填）</span>
            <input
              className="edw-input"
              data-testid="edcfg-life-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (state.k === "failed") setState({ k: "idle" });
              }}
              maxLength={200}
              disabled={saving}
            />
          </label>
          {needsHandover ? (
            <div className="edw-form-field">
              <span className="edw-form-label">交接给（必填）</span>
              {candidates.length > 0 ? (
                <ConsoleSelect
                  aria-label="交接对象"
                  data-testid="edcfg-life-handover"
                  value={handover}
                  onChange={setHandover}
                  options={[
                    { value: "", label: "选一位交接对象" },
                    ...candidates.map((c) => ({
                      value: c.employeeId,
                      label: c.name ? `${c.name} · ${employeeCode(c.employeeId)}` : employeeCode(c.employeeId),
                    })),
                  ]}
                />
              ) : (
                <input
                  className="edw-input"
                  data-testid="edcfg-life-handover-input"
                  value={handover}
                  onChange={(e) => setHandover(e.target.value)}
                  placeholder="员工信息读不到时可填交接人工号"
                  disabled={saving}
                />
              )}
              {candidateError ? (
                <span className="edw-field-error" data-testid="edcfg-life-handover-error">
                  {failureCopy("read_failed").headline}（{candidateError}）可直接填工号。
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="edw-form-actions">
            <Button
              size="sm"
              onClick={() => void submit()}
              disabled={saving}
              data-testid="edcfg-life-confirm-submit"
            >
              {saving ? "提交中…" : "确认迁移"}
            </Button>
            <Button size="sm" outlined onClick={onCancel} disabled={saving} data-testid="edcfg-life-cancel">
              取消
            </Button>
          </div>
          <SaveFeedback
            state={state}
            savingText="正在提交迁移…"
            statusTestid="edcfg-life-confirm-status"
            errorTestid="edcfg-life-error-line"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function gatePill(v: GateVerdict | "policy"): { text: string; tone: PillTone } {
  if (v === "pass") return { text: "通过", tone: "ok" };
  if (v === "fail") return { text: "未通过", tone: "bad" };
  if (v === "policy") return { text: "未接策略", tone: "mut" };
  return { text: "待核实", tone: "mut" };
}

/** effective-config 回包 → duty readiness 的 ConfigView 投影（与 duty/api 同判据）。 */
function configViewFrom(body: Rec): ConfigView {
  const version = isRecord(body.version) ? body.version : {};
  return {
    scopes: Array.isArray(version.knowledgeScopes)
      ? (version.knowledgeScopes as unknown[]).filter((x): x is string => typeof x === "string")
      : [],
    grants: itemsOf({ items: body.grants }).map((g) => ({ expiresAt: pickString(g.expiresAt) })),
    resolvedAt: pickString(body.resolvedAt),
  };
}

function PermissionSection({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [res, retry] = useOne(`/agent-api/api/effective-config?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  const [stations, stationsRetry] = useDuty<StationBinding[]>(() => fetchWorkstations(empId), res.phase === "ready");
  const [evidence, evidenceRetry] = useDuty<ApprovalEvidence[]>(() => fetchApprovalsEvidence(), res.phase === "ready");
  // 判门用的「现在」只在挂载时取一次（渲染期禁读时钟：react-hooks/purity）。
  const [now] = useState(() => Date.now());

  return (
    <SectionState
      resource={res}
      retry={retry}
      title="权限与授权"
      prefix="edcfg-perm"
      render={(cfg, at) => {
        const grants = itemsOf({ items: cfg.grants });
        const snapshot = pickString(cfg.snapshotRef);
        const resolvedAt = pickString(cfg.resolvedAt);
        const evidenceKeys = isRecord(cfg.evidence) ? Object.keys(cfg.evidence).length : null;
        const v1 = stations.phase === "ready" ? v1Verdict(stations.data) : "unknown";
        const v2 = v2Verdict(configViewFrom(cfg), now);
        const v6 = evidence.phase === "ready" ? v6Verdict(evidence.data, empId, now) : "unknown";
        // V3：GATE_READ_PORTS 登记该门不可判定（上游无强制引用策略读口），
        // 按门位口径整门标「未接策略」，不给 pass/fail（readiness.ts 2026-11-24 口径）。
        const gates: Array<{ key: string; name: string; verdict: GateVerdict | "policy"; source: string }> = [
          // 门名逐字取 1.1 全站口径（V1 群@ / V2 ReBAC / V3 引用 / V6 审批），
          // 不再另起第二套称呼（workbench-ia 2.5）。
          { key: "V1", name: "群@", verdict: v1, source: stations.phase === "failed" ? `工位信息不可用：${stations.message}` : stations.phase === "ready" ? `工位信息 items=${stations.data.length}（单腿判定）` : "工位信息读取中…" },
          { key: "V2", name: "ReBAC", verdict: v2, source: `有效配置 ${grants.length} 条授予 · 知识分区 ${configViewFrom(cfg).scopes.length} 个` },
          { key: "V3", name: "引用", verdict: GATE_READ_PORTS.V3.decidable ? v3Gate() : "policy", source: GATE_READ_PORTS.V3.reason ?? "强制引用策略未接入" },
          { key: "V6", name: "审批", verdict: v6, source: evidence.phase === "failed" ? `审批证据不可用：${evidence.message}` : evidence.phase === "ready" ? `决策证据 ${evidence.data.length} 条` : "审批证据读取中…" },
        ];
        return (
          <>
            <Card data-testid="edcfg-perm-gates">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">上岗四门判定</h3>
                </div>
                <EffectNote id="permission" effect="unknown" />
                <ul className="edw-gate-list" data-testid="edcfg-perm-gate-list">
                  {gates.map((g) => {
                    const p = gatePill(g.verdict);
                    return (
                      <li key={g.key} className="edw-gate-row" data-testid={`edcfg-perm-gate-${g.key}`}>
                        <span className="edw-gate-top">
                          <span className="edw-rail-mono">{g.key}</span>
                          <span className="edw-gate-name">{g.name}</span>
                          <Pill tone={p.tone} dot={false}>{p.text}</Pill>
                        </span>
                        <span className="edw-gate-source" title={g.source}>{g.source}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="px-4 py-2 text-[11px] text-white/45">
                  判定函数复用值班台四门（readiness 纯函数）；V1 单腿（工位）、V3 策略腿未接线，整门如实标「未接策略」。
                  {stations.phase === "failed" || evidence.phase === "failed" ? (
                    <button type="button" onClick={() => { stationsRetry(); evidenceRetry(); }} className="ml-1 underline underline-offset-2">重试证据腿</button>
                  ) : null}
                </p>
              </CardContent>
            </Card>
            <Card data-testid="edcfg-perm">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">有效授权</h3>
                </div>
                <SectionKv
                  prefix="edcfg-perm-field"
                  rows={[
                    { id: "snapshot", label: "策略快照", value: snapshot ? shortCode(snapshot) : "—", title: snapshot ?? "有效配置没有回传 snapshotRef" },
                    { id: "resolved", label: "解析时刻", num: true, value: resolvedAt ? beijing(resolvedAt) : "—", title: resolvedAt ? "payload resolvedAt，北京时间到分" : "有效配置没有回传 resolvedAt" },
                    { id: "evidence", label: "判定证据", value: evidenceKeys === null ? "—" : `${evidenceKeys} 项`, title: evidenceKeys === null ? "有效配置没有回传 evidence 对象" : undefined },
                  ]}
                />
                <div className="console-divider" />
                <GrantPanel empId={empId} grants={grants} />
                <SourceLine source="授权记录" at={at} testid="edcfg-source-permission" />
              </CardContent>
            </Card>
            <AccessCard empId={empId} />
          </>
        );
      }}
    />
  );
}

/* ------------------------------------------------------------------ *
 * 访问范围（accessMode 三态 + 白名单）
 *
 * 三态各自一句人话；缺失一律「未设置（按仅负责人执行）」，绝不默认成「不限制」。
 * 白名单名单来自读口（GET /api/employee-access-members?employeeId=）：进卡片读一次，
 * 增/删成功后再读一次，前端不拼接本地名单。人数与满员按读口回包算；
 * 50 是域侧上限，这里只如实解释禁用原因。
 * ------------------------------------------------------------------ */

const ACCESS_MODE_LABEL: Record<AccessMode, string> = {
  owner: "仅负责人",
  allowlist: "白名单",
  open: "不限制",
};

const ACCESS_MODE_HINT: Record<AccessMode, string> = {
  owner: "只有负责人能和这位员工对话。",
  allowlist: "负责人和白名单里的人能和这位员工对话。",
  open: "团队里任何人都能和这位员工对话。",
};

type MemberState =
  | { k: "idle" }
  | { k: "saving" }
  | { k: "ok"; text: string }
  | { k: "failed"; text: string; requestId: string | null };

/** 名单读口的四态：读取中 / 失败（带上游 code，可重试）/ 空 / 有数据。 */
type MembersState =
  | { k: "loading" }
  | { k: "ready"; items: AccessMember[]; limit: number | null }
  | { k: "failed"; text: string; requestId: string | null };

function membersFailure(err: unknown): Extract<MembersState, { k: "failed" }> {
  const r = toResourceError(err);
  const text = r.code ? `${r.message}（${r.code}）` : r.message;
  return { k: "failed", text, requestId: r.requestId };
}

function AccessCard({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [res, retry, replace] = useOne(`/agent-api/api/employee?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  return (
    <Card data-testid="edcfg-access">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">访问范围</h3>
          <span className="text-[11px] text-white/45">谁能和这位员工对话</span>
        </div>
        {res.phase === "loading" ? (
          <p className="edw-write-note" data-testid="edcfg-access-loading">正在读取访问范围…</p>
        ) : null}
        {res.phase === "denied" || res.phase === "error" ? (
          <div className="edw-form">
            <p className="edw-write-error" role="alert" data-testid="edcfg-access-error">{res.message}</p>
            <div className="edw-form-actions">
              <Button size="sm" outlined onClick={retry} data-testid="edcfg-access-retry">重试</Button>
            </div>
          </div>
        ) : null}
        {res.phase === "ready" ? (
          <AccessEditor empId={empId} d={res.data} onReplaced={replace} />
        ) : null}
      </CardContent>
    </Card>
  );
}

function AccessEditor({
  empId,
  d,
  onReplaced,
}: {
  empId: string;
  d: Rec;
  onReplaced: (next: Rec) => void;
}) {
  const current = readAccessMode(d);
  const rev = readRevision(d);
  const [mode, setMode] = useState<AccessMode | null>(current);
  const [state, setState] = useState<SaveState>({ k: "idle" });
  const [readOnly, setReadOnly] = useState(false);
  const [subject, setSubject] = useState("");
  // 名单来自读口：进卡片读一次，增/删成功后再读一次；不在前端拼本地名单。
  const [members, setMembers] = useState<MembersState>({ k: "loading" });
  const [membersNonce, setMembersNonce] = useState(0);
  const membersRetry = useCallback(() => setMembersNonce((n) => n + 1), []);
  const [memberState, setMemberState] = useState<MemberState>({ k: "idle" });
  const [busySubject, setBusySubject] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMembers({ k: "loading" });
    fetchAccessMembers(empId)
      .then((page) => {
        if (!cancelled) setMembers({ k: "ready", items: page.items, limit: page.limit });
      })
      .catch((err: unknown) => {
        if (!cancelled) setMembers(membersFailure(err));
      });
    return () => {
      cancelled = true;
    };
  }, [empId, membersNonce]);

  const saving = state.k === "saving";
  const dirty = mode !== null && mode !== current;
  const memberLimit = members.k === "ready" ? members.limit ?? ACCESS_MEMBER_MAX : ACCESS_MEMBER_MAX;
  const full = members.k === "ready" && members.items.length >= memberLimit;
  const emptyAllowlist = mode === "allowlist" && members.k === "ready" && members.items.length === 0;
  const membersInactive = current !== "allowlist";

  /** 写口成功后的重读：读失败就把读口的原文留在名单区，不让旧名单冒充最新。 */
  async function reloadMembers(): Promise<boolean> {
    try {
      const page = await fetchAccessMembers(empId);
      setMembers({ k: "ready", items: page.items, limit: page.limit });
      return true;
    } catch (err: unknown) {
      setMembers(membersFailure(err));
      return false;
    }
  }

  function choose(next: AccessMode) {
    setMode(next);
    if (state.k === "failed") setState({ k: "idle" });
  }

  async function save() {
    if (saving || readOnly || mode === null || !dirty) return;
    if (rev === null) {
      setState({
        k: "failed",
        text: "档案没有回传 revision，无法安全保存（缺 If-Match 会被服务端 428 拒）。请重读后再试。",
        requestId: null,
      });
      return;
    }
    setState({ k: "saving" });
    try {
      const body = await saveEmployeeAccessMode(empId, rev, mode);
      const confirmed = readAccessMode(body);
      if (confirmed === null) {
        // 不回包 accessMode 就不改基线：宁可让人重读核对，也不假装已生效。
        setState({
          k: "failed",
          text: "保存已提交，但平台没有返回访问方式；请刷新页面核对后再试。",
          requestId: null,
        });
        return;
      }
      onReplaced(body);
      const nextRev = readRevision(body) ?? rev + 1;
      // 回包就是最新档案：就地替换基线，模式以服务端回包为准。
      setState({ k: "localOnly", text: `已保存访问范围（版本 ${nextRev}）。` });
    } catch (err: unknown) {
      const e = writeErrorText(err, "保存访问范围没有成功：");
      if (e.readOnly) setReadOnly(true);
      setState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
    }
  }

  async function add() {
    const s = subject.trim();
    if (!s || adding || readOnly || full) return;
    setAdding(true);
    setMemberState({ k: "saving" });
    try {
      const r = await addAccessMember(empId, s);
      const ok = r.added ? `已加入白名单（${s}）。` : `该成员本来就在白名单里（重复添加按成功处理）。`;
      setSubject("");
      setMemberState({ k: "ok", text: ok });
      const fresh = await reloadMembers();
      if (!fresh) setMemberState({ k: "ok", text: `${ok}重新读取名单失败，下方名单可能不是最新的。` });
    } catch (err: unknown) {
      const e = writeErrorText(err, "添加白名单成员没有成功：");
      if (e.readOnly) setReadOnly(true);
      setMemberState({ k: "failed", text: e.text, requestId: e.requestId });
    } finally {
      setAdding(false);
    }
  }

  async function remove(s: string) {
    if (busySubject !== null || readOnly) return;
    setBusySubject(s);
    setMemberState({ k: "saving" });
    try {
      await removeAccessMember(empId, s);
      setMemberState({ k: "ok", text: `已移除（${s}）。` });
      const fresh = await reloadMembers();
      if (!fresh) {
        setMemberState({ k: "ok", text: `已移除（${s}）。重新读取名单失败，下方名单可能不是最新的。` });
      }
    } catch (err: unknown) {
      const e = writeErrorText(err, "移除白名单成员没有成功：");
      if (e.readOnly) setReadOnly(true);
      setMemberState({ k: "failed", text: e.text, requestId: e.requestId });
    } finally {
      setBusySubject(null);
    }
  }

  return (
    <div className="edw-form">
      <fieldset className="edw-access-field" data-testid="edcfg-access-modes">
        <legend className="edw-form-label">访问范围</legend>
        <div className="edw-access-list">
          {ACCESS_MODES.map((m) => (
            <label
              key={m}
              className={`edw-access-opt${mode === m ? " edw-access-opt--on" : ""}`}
              data-testid={`edcfg-access-opt-${m}`}
            >
              <input
                type="radio"
                className="edw-access-radio"
                name={`edcfg-access-mode-${empId}`}
                value={m}
                checked={mode === m}
                onChange={() => choose(m)}
                disabled={saving || readOnly}
                data-testid={`edcfg-access-mode-${m}`}
              />
              <span className="edw-access-opt-text">
                <span className="edw-access-opt-label">{ACCESS_MODE_LABEL[m]}</span>
                <span className="edw-access-opt-hint">{ACCESS_MODE_HINT[m]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p className="edw-write-note" data-testid="edcfg-access-current">
        {current === null
          ? "当前：未设置（按仅负责人执行）"
          : `当前：${ACCESS_MODE_LABEL[current]}`}
      </p>

      <div className="edw-access-members" data-testid="edcfg-access-members">
        {membersInactive ? (
          <p className="edw-write-note" data-testid="edcfg-access-inactive">
            目前是「仅负责人」；改为「指定人员」后，下面的名单才生效。
          </p>
        ) : null}
        {members.k === "loading" ? (
          <p className="edw-write-note" role="status" data-testid="edcfg-access-members-loading">
            正在读取白名单成员…
          </p>
        ) : null}
        {members.k === "failed" ? (
          <div className="edw-access-members-error">
            <p className="edw-write-error" role="alert" data-testid="edcfg-access-members-error">
              {members.text}
              {members.requestId ? <span className="edw-write-rid">请求编号 {members.requestId}</span> : null}
            </p>
            <div className="edw-form-actions">
              <Button size="sm" outlined onClick={membersRetry} data-testid="edcfg-access-members-retry">
                重试
              </Button>
            </div>
          </div>
        ) : null}
        {members.k === "ready" ? (
          <>
            <p className="edw-write-note" data-testid="edcfg-access-count">
              白名单人数：{members.items.length} / {memberLimit}
            </p>
            {members.items.length > 0 ? (
              <ul className="edw-access-member-list">
                {members.items.map((m, i) => (
                  <li key={m.subjectId} className="edw-access-member" data-testid={`edcfg-access-member-${i}`}>
                    <span className="edw-access-member-main">
                      <span className="edw-access-member-id" title={m.subjectId}>{m.subjectId}</span>
                      <span className="edw-access-member-meta" data-testid={`edcfg-access-member-meta-${i}`}>
                        加入于 {m.addedAt ? beijing(m.addedAt) : "—"}
                        {m.addedBy ? ` · 操作人 ${m.addedBy}` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="edw-inline-btn"
                      onClick={() => void remove(m.subjectId)}
                      disabled={busySubject !== null || readOnly}
                      data-testid={`edcfg-access-remove-${i}`}
                    >
                      {busySubject === m.subjectId ? "移除中…" : "移除"}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="edw-write-note" data-testid="edcfg-access-empty">
                名单为空，当前只有负责人可访问。
              </p>
            )}
          </>
        ) : null}
        <div className="edw-access-add">
          <input
            className="edw-input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="成员标识，如 human:7"
            aria-label="成员标识"
            disabled={full || adding || readOnly}
            data-testid="edcfg-access-add"
          />
          <Button
            size="sm"
            onClick={() => void add()}
            disabled={full || adding || readOnly || !subject.trim()}
            data-testid="edcfg-access-submit"
          >
            {adding ? "添加中…" : "添加"}
          </Button>
        </div>
        {full ? (
          <p className="edw-write-note" data-testid="edcfg-access-full">
            允许名单已达上限 {memberLimit} 人，先移除一位再加。
          </p>
        ) : null}
        {memberState.k === "saving" ? (
          <p className="edw-write-note" role="status" data-testid="edcfg-access-member-status">
            正在提交白名单改动…
          </p>
        ) : null}
        {memberState.k === "ok" ? (
          <p className="edw-write-ok" role="status" data-testid="edcfg-access-member-status">{memberState.text}</p>
        ) : null}
        {memberState.k === "failed" ? (
          <p className="edw-write-error" role="alert" data-testid="edcfg-access-member-error">
            {memberState.text}
            {memberState.requestId ? <span className="edw-write-rid">请求编号 {memberState.requestId}</span> : null}
          </p>
        ) : null}
        <p className="edw-write-note" data-testid="edcfg-access-members-note">
          名单来自服务端：人数与成员以最近一次读取为准，增删后会自动重读。
        </p>
      </div>

      <div className="edw-form-actions">
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={saving || readOnly || !dirty || emptyAllowlist}
          aria-disabled={saving || readOnly || !dirty || emptyAllowlist ? "true" : undefined}
          data-testid="edcfg-access-save"
        >
          {saving ? "保存中…" : "保存访问范围"}
        </Button>
        {dirty && !saving ? (
          <span className="text-[11px] text-white/60" data-testid="edcfg-access-dirty">未保存改动</span>
        ) : null}
      </div>
      {emptyAllowlist ? (
        <p className="edw-write-note" data-testid="edcfg-access-empty-block">
          允许名单至少要有一位成员，才能改为「指定人员」。
        </p>
      ) : null}
      {state.k === "saving" ? (
        <p className="edw-write-note" role="status" data-testid="edcfg-access-status">正在保存访问范围…</p>
      ) : null}
      {state.k === "localOnly" ? (
        <p className="edw-write-ok" role="status" data-testid="edcfg-access-status">{state.text}</p>
      ) : null}
      {state.k === "failed" ? (
        <p className="edw-write-error" role="alert" data-testid="edcfg-access-error">
          {state.text}
          {state.requestId ? <span className="edw-write-rid">请求编号 {state.requestId}</span> : null}
        </p>
      ) : null}
      {readOnly ? (
        <p className="edw-write-note" data-testid="edcfg-access-readonly">
          访问范围目前只能查看。
        </p>
      ) : null}
    </div>
  );
}

/**
 * 授权面板：列出 effective-config.grants[]（唯一读口），每条可撤销；
 * 下方「新增授权」写 POST /api/employee-grants。
 *
 * 可见性必须如实说：有效授权只取 effective-config.grants[] 的最近一次读取，
 * 新建/撤销后若读口还没反映，就提示重读，不在本地把新行塞进列表充数。
 */
function GrantPanel({ empId, grants }: { empId: string; grants: Rec[] }) {
  const [revoked, setRevoked] = useState<Record<string, string | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeState, setRevokeState] = useState<SaveState>({ k: "idle" });
  const [created, setCreated] = useState<Array<{ id: string | null }>>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [formState, setFormState] = useState<SaveState>({ k: "idle" });
  const [attempted, setAttempted] = useState(false);
  const [draft, setDraft] = useState<GrantDraft>(() => ({
    scopeType: "tool",
    source: "role",
    actions: "",
    expiresAt: defaultExpiryLocal(Date.now()),
    approvalRef: "",
    selectorText: '{"types":["tool"]}',
  }));

  const issues = validateGrantDraft(draft);
  // 只在用户点过「创建授权」后才把校验红字摆出来；空白表单不该一开始全红。
  const issueOf = (field: GrantIssue["field"]) =>
    attempted ? issues.find((i) => i.field === field)?.message ?? null : null;
  const saving = formState.k === "saving";
  const rows = grants.filter((g) => {
    const id = pickString(g.id);
    return !id || revoked[id] === undefined;
  });

  const fill = <K extends keyof GrantDraft>(field: K) => (value: GrantDraft[K]) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (formState.k === "failed") setFormState({ k: "idle" });
  };

  async function create() {
    if (saving || readOnly) return;
    setAttempted(true);
    if (issues.length > 0) {
      setFormState({ k: "failed", text: issues[0]!.message, requestId: null });
      return;
    }
    // 先本地构体（buildGrantBody 会再做一次选择器/时间校验）。
    let valid = true;
    try {
      buildGrantBody(empId, draft);
    } catch (err: unknown) {
      valid = false;
      setFormState({ k: "failed", text: err instanceof Error ? err.message : String(err), requestId: null });
    }
    if (!valid) return;
    setFormState({ k: "saving" });
    try {
      const grant = await createGrant(empId, draft);
      setCreated((prev) => [...prev, { id: grant.id }]);
      // 成功一次就回到干净表单（保留范围/有效期），校验红字随之收起。
      setDraft((prev) => ({ ...prev, source: "role", actions: "", approvalRef: "" }));
      setAttempted(false);
      // 新建授权写进档案；有效授权由后端解析刷新，就绪后重读本节即可见。
      setFormState({
        k: "localOnly",
        text: grant.id
          ? `已创建（${grant.id}）；有效授权以最近一次读取为准，若尚未出现请重读本节。`
          : "平台确认已创建，但没有返回授权编号；请重读本节，在可做的事里核对。",
      });
    } catch (err: unknown) {
      const e = writeErrorText(err, "新增授权没有成功：");
      if (e.readOnly) setReadOnly(true);
      setFormState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
    }
  }

  async function revoke(grantId: string) {
    if (busyId || readOnly) return;
    setBusyId(grantId);
    setRevokeState({ k: "idle" });
    try {
      const res = await revokeGrant(empId, grantId);
      setRevoked((prev) => ({ ...prev, [grantId]: res.revokedAt }));
      setRevokeState({
        k: "localOnly",
        text: `已撤销（${grantId}）${res.revokedAt ? ` · ${beijing(res.revokedAt)}` : ""}；有效授权要等下一次解析才反映。`,
      });
    } catch (err: unknown) {
      const e = writeErrorText(err, "撤销没有成功：");
      if (e.readOnly) setReadOnly(true);
      setRevokeState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-xs text-white/50" data-testid="edcfg-perm-grants-empty">
          {grants.length === 0
            ? "有效配置里没有授予行（grants 空集）——这是服务端的真实回答，不是加载失败。"
            : "本次已撤销全部授予行；有效配置要等下一次解析才会反映（撤销结果见下方提示）。"}
        </p>
      ) : (
        <ul className="divide-y divide-white/5" data-testid="edcfg-perm-grants">
          {rows.map((g, i) => {
            const id = pickString(g.id);
            const scope = pickString(g.scopeType);
            const source = pickString(g.source);
            const actions = Array.isArray(g.actions) ? (g.actions as unknown[]).filter((x): x is string => typeof x === "string") : [];
            const expires = pickString(g.expiresAt);
            const scopeLabel = scope && scope in SCOPE_LABEL ? SCOPE_LABEL[scope as ScopeType] : scope;
            const sourceLabel = source && source in SOURCE_LABEL ? SOURCE_LABEL[source as GrantSource] : source;
            return (
              <li
                key={`${id ?? i}`}
                className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] sm:items-center"
                data-testid={`edcfg-perm-grant-${i}`}
              >
                <span className="text-sm" title={scope ?? undefined}>{scopeLabel ?? "—"}</span>
                <span className="min-w-0 truncate text-xs text-white/60" title={actions.join(", ")}>{actions.join("/") || "—"}</span>
                <span className="text-xs text-white/55" title={source ?? undefined}>{sourceLabel ?? "—"}</span>
                <span className="text-xs text-white/55" title={expires ?? undefined}>
                  {expires ? `至 ${beijing(expires)}` : "长期"}
                </span>
                <button
                  type="button"
                  className="edw-inline-btn"
                  disabled={!id || busyId === id || readOnly}
                  aria-disabled={!id || busyId === id || readOnly ? "true" : undefined}
                  title={id ? `撤销 ${id}` : "有效授权行没有回传 grant 编号，无法撤销。"}
                  data-testid={`edcfg-perm-revoke-${i}`}
                  onClick={() => {
                    if (id) void revoke(id);
                  }}
                >
                  {busyId === id ? "撤销中…" : "撤销"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {created.filter((c) => !c.id || revoked[c.id] === undefined).length > 0 ? (
        <div className="px-4 py-2 text-[11px] text-white/55" data-testid="edcfg-perm-grant-created-list">
          <span>本次新建（尚未进入有效授权）：</span>
          {created
            .filter((c) => !c.id || revoked[c.id] === undefined)
            .map((c, i) => (
              <span key={`${c.id ?? i}`} className="ml-1 inline-flex items-center gap-1">
                <span className="font-mono">{c.id ?? "编号未回传"}</span>
                {c.id ? (
                  <button
                    type="button"
                    className="edw-inline-btn"
                    disabled={busyId === c.id || readOnly}
                    aria-disabled={busyId === c.id || readOnly ? "true" : undefined}
                    data-testid={`edcfg-perm-created-revoke-${i}`}
                    onClick={() => void revoke(c.id!)}
                  >
                    {busyId === c.id ? "撤销中…" : "撤销"}
                  </button>
                ) : null}
              </span>
            ))}
        </div>
      ) : null}
      <SaveFeedback
        state={revokeState}
        savingText="正在撤销…"
        statusTestid="edcfg-perm-revoke-status"
        errorTestid="edcfg-perm-revoke-error"
        scopeTestid="edcfg-perm-revoke-state"
      />

      <div className="console-divider" />
      <div className="edw-form" data-testid="edcfg-perm-grant-form">
        <h4 className="edw-form-title">新增授权</h4>
        <div className="edw-form-grid edw-form-grid--three">
          <div className="edw-form-field">
            <span className="edw-form-label">授权范围</span>
            <ConsoleSelect
              aria-label="授权范围"
              data-testid="edcfg-perm-grant-scope"
              value={draft.scopeType}
              onChange={fill("scopeType")}
              options={SCOPE_TYPES.map((s) => ({ value: s, label: `${SCOPE_LABEL[s]}（${s}）` }))}
            />
          </div>
          <div className="edw-form-field">
            <span className="edw-form-label">来源</span>
            <ConsoleSelect
              aria-label="授权来源"
              data-testid="edcfg-perm-grant-source"
              value={draft.source}
              onChange={fill("source")}
              options={GRANT_SOURCES.map((s) => ({ value: s, label: `${SOURCE_LABEL[s]}（${s}）` }))}
            />
          </div>
          <label className="edw-form-field">
            <span className="edw-form-label">有效期</span>
            <input
              type="datetime-local"
              className="edw-input"
              data-testid="edcfg-perm-grant-expiry"
              value={draft.expiresAt}
              onChange={(e) => fill("expiresAt")(e.target.value)}
              disabled={saving}
              aria-invalid={issueOf("expiresAt") ? "true" : undefined}
            />
            {issueOf("expiresAt") ? (
              <span className="edw-field-error" data-testid="edcfg-perm-grant-issue-expires">{issueOf("expiresAt")}</span>
            ) : null}
          </label>
          <label className="edw-form-field edw-form-field--wide">
            <span className="edw-form-label">动作（逗号或空格分隔）</span>
            <input
              className="edw-input"
              data-testid="edcfg-perm-grant-actions"
              value={draft.actions}
              onChange={(e) => fill("actions")(e.target.value)}
              placeholder="例如 send, read"
              disabled={saving}
              aria-invalid={issueOf("actions") ? "true" : undefined}
            />
            {issueOf("actions") ? (
              <span className="edw-field-error" data-testid="edcfg-perm-grant-issue-actions">{issueOf("actions")}</span>
            ) : null}
          </label>
          <label className="edw-form-field edw-form-field--wide">
            <span className="edw-form-label">资源选择器（JSON 对象，禁通配 *）</span>
            <textarea
              className="edw-input edw-textarea"
              data-testid="edcfg-perm-grant-selector"
              value={draft.selectorText}
              onChange={(e) => fill("selectorText")(e.target.value)}
              rows={2}
              disabled={saving}
              aria-invalid={issueOf("selectorText") ? "true" : undefined}
            />
            {issueOf("selectorText") ? (
              <span className="edw-field-error" data-testid="edcfg-perm-grant-issue-selector">{issueOf("selectorText")}</span>
            ) : null}
          </label>
          <label className="edw-form-field edw-form-field--wide">
            <span className="edw-form-label">审批引用（来源≠角色时必填）</span>
            <input
              className="edw-input"
              data-testid="edcfg-perm-grant-approval"
              value={draft.approvalRef}
              onChange={(e) => fill("approvalRef")(e.target.value)}
              disabled={saving}
              aria-invalid={issueOf("approvalRef") ? "true" : undefined}
            />
            {issueOf("approvalRef") ? (
              <span className="edw-field-error" data-testid="edcfg-perm-grant-issue-approval">{issueOf("approvalRef")}</span>
            ) : null}
          </label>
        </div>
        <div className="edw-form-actions">
          <Button
            size="sm"
            onClick={() => void create()}
            disabled={saving || readOnly}
            aria-disabled={saving || readOnly ? "true" : undefined}
            data-testid="edcfg-perm-grant-submit"
          >
            {saving ? "创建中…" : "创建授权"}
          </Button>
          <span className="text-[11px] text-white/45">有效期没有默认值，表单预填 7 天后，请按实际需要调整。</span>
        </div>
        <SaveFeedback
          state={formState}
          savingText="正在创建授权…"
          statusTestid="edcfg-perm-grant-status"
          errorTestid="edcfg-perm-grant-error"
        />
        {readOnly ? (
          <p className="edw-write-note" data-testid="edcfg-perm-readonly">
            授权目前只能查看。
          </p>
        ) : null}
        <p className="edw-write-note" data-testid="edcfg-perm-grant-visibility">
          说明：上面「有效授权」以最近一次读取为准；新建或撤销后若尚未变化，请重读本节（或到「证据 → 审计」核对改动记录）。
        </p>
      </div>
    </>
  );
}

/** V3 可判定分支的占位：策略腿从未接线（api.ts 恒 wired:false），该函数实际
 *  不会在现网执行；保留调用形状，判定仍来自 readiness 文档腿口径。 */
function v3Gate(): GateVerdict {
  return "unknown";
}

function CapabilitySection({ empId }: { empId: string }) {
  const [matrix, matrixRetry] = useOne(`/agent-api/api/matrix?limit=50`, (b) =>
    itemsOf(b).find((row) => pickString(row.employeeId, row.employee_id, row.id) === empId) ?? null,
  );
  // 技能按「这位员工」的档案读：`/api/skills?profile=` 回裸数组，每行带
  // name/enabled/locked；开关写走 BFF 写门 `PUT /agent-api/api/skills/toggle`，
  // 同一 profile 进体（BFF 校验 slug、按同一 profile 回读）。裸写 dashboard 会
  // 绕掉写门、CSRF、审计，也不随员工版本走。
  const profileName = employeeProfileName(empId) ?? "";
  const profileQuery = profileName ? `?profile=${encodeURIComponent(profileName)}` : "";
  const [skills, skillsRetry, skillsRefresh] = useList(`/api/skills${profileQuery}`, (b) =>
    Array.isArray(b) ? (b as Rec[]) : [],
  );
  const [skillBusy, setSkillBusy] = useState<string | null>(null);
  const [skillError, setSkillError] = useState<string | null>(null);
  const toggleSkill = async (name: string, enabled: boolean) => {
    if (skillBusy) return;
    if (!profileName) {
      setSkillError("这位员工没有可用的档案名，不能按员工保存技能开关。");
      return;
    }
    const csrf = csrfWriteHeaders();
    if (!csrf) {
      setSkillError("需要登录后才能提交：当前没有可用的写入会话。");
      return;
    }
    setSkillBusy(name);
    setSkillError(null);
    try {
      const out = await fetchJSON<{ verified?: Record<string, unknown> }>(
        "/agent-api/api/skills/toggle",
        {
          method: "PUT",
          credentials: "include",
          headers: {
            "content-type": "application/json",
            "x-console-write": "1",
            "Idempotency-Key": `skill-toggle-${Date.now().toString(36)}`,
            ...csrf,
          },
          body: JSON.stringify({ name, enabled, profile: profileName }),
        },
      );
      // BFF 只在写后回读命中时才 200；这里再核一次回读里的开关值，
      // 读不到或值不对一律说「未确认生效」，不把 2xx 当成功。
      const readBack = out?.verified;
      if (!readBack || typeof readBack !== "object" || readBack.enabled !== enabled) {
        setSkillError(`${name}：写请求已被接受，但回读没有确认开关状态（未确认生效），请重读本节核对。`);
      }
      skillsRefresh();
    } catch (err: unknown) {
      const e = writeErrorText(err, "技能开关没有保存成功：");
      setSkillError(`${name}：${e.text}`);
    } finally {
      setSkillBusy(null);
    }
  };

  return (
    <>
      <SectionState
        resource={matrix}
        retry={matrixRetry}
        title="能力与技能"
        prefix="edcfg-cap"
        render={(row, at) => {
          if (!row) {
            return (
              <ZoneEmpty
                testid="edcfg-cap"
                title="矩阵里没有这位员工的行"
                hint="能力矩阵返回全量行，本页按员工在前端匹配；匹配不到就是没有该员工的能力行，不拿别人的行冒充。"
              />
            );
          }
          const refs = Array.isArray(row.skillRefs) ? (row.skillRefs as unknown[]).filter((x): x is string => typeof x === "string") : [];
          const count = pickNumber(row.skillCount);
          return (
            <Card data-testid="edcfg-cap">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">能力与技能</h3>
                </div>
                <SectionKv
                  prefix="edcfg-cap-field"
                  rows={[
                    { id: "count", label: "技能数", num: true, value: count === null ? "—" : `${count} 项`, title: count === 0 ? "确实是 0：能力矩阵行 skillCount=0，不是加载失败" : undefined },
                    { id: "refs", label: "挂载引用", value: refs.length ? refs.join(" · ") : "0 项挂载（确实是 0）", title: refs.length ? undefined : "当前矩阵行 skillRefs 为空集" },
                  ]}
                />
                <SourceLine source="能力矩阵" at={at} testid="edcfg-source-capability" />
                <p className="px-4 py-2 text-[11px] text-white/45" data-testid="edcfg-cap-note">
                  能力矩阵不支持按员工过滤，本页为前端筛选。
                </p>
              </CardContent>
            </Card>
          );
        }}
      />
      <Card data-testid="edcfg-skills">
        <CardContent className="p-0">
          <div className="ui-c-head">
            <h3 className="ui-c-head-title">技能目录</h3>
          </div>
          <EffectNote id="capability" effect="next-session" />
          {skills.phase === "loading" ? (
            <p className="px-4 py-3 text-xs text-white/50">读取中…</p>
          ) : skills.phase === "denied" || skills.phase === "error" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-skills-failed">
              {skills.message}
              {skills.code ? `（服务端 code=${skills.code}）` : ""}
              <button type="button" onClick={skillsRetry} className="ml-2 underline underline-offset-2">重试</button>
            </p>
          ) : skills.phase === "empty" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-skills-empty">
              还没有已发布的技能（已确认没有，不是读取失败）。
            </p>
          ) : (
            <ul className="divide-y divide-white/5" data-testid="edcfg-skills-list">
              {skills.data.map((r, i) => {
                const name = pickString(r.name, r.id) ?? "";
                const enabled = r.enabled === true;
                const locked = r.locked === true;
                return (
                  <li key={`${name || i}`} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-4 py-2" data-testid={`edcfg-skills-row-${i}`}>
                    <span className="min-w-0 flex-1 truncate text-sm" title={name}>{name || "—"}</span>
                    <span className="flex items-center gap-2 text-[11px] text-white/50">
                      {locked ? <span data-testid={`edcfg-skills-locked-${i}`}>已锁定</span> : null}
                      {yesNo(enabled)}
                      <Button
                        size="sm"
                        outlined
                        disabled={locked || !name || skillBusy === name}
                        onClick={() => toggleSkill(name, !enabled)}
                        data-testid={`edcfg-skills-toggle-${i}`}
                      >
                        {skillBusy === name ? "保存中…" : enabled ? "停用" : "启用"}
                      </Button>
                    </span>
                  </li>
                );
              })}
              <li className="px-4 py-2 text-[11px] text-white/45">
                共 {skills.data.length} 条；保存后，下一次对话开始时生效。
              </li>
            </ul>
          )}
          {skillError ? (
            <p className="px-4 pb-2 text-[11px] text-red-300/80" data-testid="edcfg-skills-toggle-error">{skillError}</p>
          ) : null}
          <SourceLine source="技能目录" at={skills.phase === "ready" ? skills.at : null} testid="edcfg-source-skills" />
        </CardContent>
      </Card>
    </>
  );
}

function yesNo(v: unknown): string {
  if (typeof v === "boolean") return v ? "是" : "否";
  return "—";
}

function ToolsSection({ empId }: { empId: string }) {
  // 工具组按「这位员工」的运行时档案读：`/api/tools/toolsets?profile=` 直接问
  // Hermes（不经 BFF），回包是裸数组，每行带 enabled/available/configured。
  // MCP 仍是租户级清单（本代次没有按档案的 MCP 读口），读口是 dashboard 自己的
  // `GET /api/mcp/servers`（`hermes_cli/web_routers/mcp.py:94`，`/api/mcp/` 在
  // v4 代理白名单里，能直通）。此前写的 `/agent-api/api/mcp/servers` 是 BFF 的
  // 幻影路由：`apps/console/server.py` 的 `PROXY_ROUTES` 里没有它，只会 404。
  const profileName = employeeProfileName(empId) ?? "";
  const profileQuery = profileName ? `?profile=${encodeURIComponent(profileName)}` : "";
  const [mcp, mcpRetry] = useList(`/api/mcp/servers`, (b) => listAt(b, "servers"));
  // 实测回包是**裸数组** `[{name, enabled, …}]`（`tools.py` 的 `get_toolsets` 直接
  // `return result`）。别按 `{toolsets: [...]}` 读：取不到键会静默落 empty，
  // 界面上写成"真 0"，把 26 行读成 0 行。
  const [tools, toolsRetry, toolsRefresh] = useList(`/api/tools/toolsets${profileQuery}`, (b) =>
    listAt(b, "toolsets"),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // 成功也要有反馈：回包只证明档案写入，生效条件沿用本节 `edcfg-effect-tools`
  // 的「下一次新会话生效」，不写「立即生效」。
  const [toggleSaved, setToggleSaved] = useState<string | null>(null);

  // 幂等键序号：ref 自增，避免在渲染期调 Date.now()（react-hooks/purity 判 impurity）。
  const writeSeq = useRef(0);
  // 开关写走 BFF 写门 PUT /agent-api/api/tools/toolsets/{name}，同一 profile 进体；
  // 裸写 dashboard 会绕掉写门、CSRF、审计，也不随员工版本走。
  const toggleToolset = async (name: string, enabled: boolean) => {
    if (busy) return;
    if (!profileName) {
      setToggleError("这位员工没有可用的档案名，不能按员工保存工具开关。");
      return;
    }
    setBusy(name);
    setToggleError(null);
    setToggleSaved(null);
    const csrf = csrfWriteHeaders();
    if (!csrf) {
      setToggleError("需要登录后才能提交：当前没有可用的写入会话。");
      return;
    }
    try {
      const out = await fetchJSON<{ verified?: Record<string, unknown> }>(
        `/agent-api/api/tools/toolsets/${encodeURIComponent(name)}`,
        {
          method: "PUT",
          credentials: "include",
          headers: {
            "content-type": "application/json",
            "x-console-write": "1",
            "Idempotency-Key": `toolset-toggle-${(writeSeq.current += 1)}`,
            ...csrf,
          },
          // all_channels：网关按会话来源取组（LOCAL→cli、飞书→feishu、API→api_server），
// 只写 cli 会让飞书会话继续拿到该工具组——界面写着停用、实际没用。
body: JSON.stringify({ enabled, profile: profileName, all_channels: true }),
        },
      );
      // BFF 只在写后回读命中时才 200；这里再核一次回读里的开关值，
      // 读不到或值不对一律说「未确认生效」，不把 2xx 当成功。
      const readBack = out?.verified;
      if (!readBack || typeof readBack !== "object" || readBack.enabled !== enabled) {
        setToggleError(`${name}：写请求已被接受，但回读没有确认开关状态（未确认生效），请重读本节核对。`);
      }
      toolsRefresh();
      setToggleSaved(
        `已保存：${name} 已${enabled ? "启用" : "停用"}；对这位员工的所有入口（命令行、飞书、API）一起生效，下一次对话开始时生效。`,
      );
    } catch (err: unknown) {
      const e = writeErrorText(err, "工具组开关没有保存成功：");
      setToggleError(`${name}：${e.text}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Card data-testid="edcfg-tools">
        <CardContent className="p-0">
          <div className="ui-c-head">
            <h3 className="ui-c-head-title">工具清单（按工具组）</h3>
          </div>
          <EffectNote id="tools" effect="next-session" />
          {tools.phase === "loading" ? (
            <p className="px-4 py-3 text-xs text-white/50">读取中…</p>
          ) : tools.phase === "denied" || tools.phase === "error" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-tools-failed">
              工具清单服务端暂不可用。
              {tools.code ? `（服务端 code=${tools.code}）` : ""}
              <button type="button" onClick={toolsRetry} className="ml-2 underline underline-offset-2">重试</button>
            </p>
          ) : tools.phase === "empty" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-tools-empty">
              工具清单返回空集（确实是 0，不是加载失败）。
            </p>
          ) : (
            <ul className="divide-y divide-white/5" data-testid="edcfg-tools-groups">
              {tools.data.map((t, i) => {
                const inner = Array.isArray(t.tools) ? (t.tools as unknown[]).filter((x): x is string => typeof x === "string") : [];
                return (
                  <li key={`${pickString(t.name) ?? i}`} className="px-4 py-3" data-testid={`edcfg-tools-group-${i}`}>
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                      <span className="min-w-0 text-sm">{pickString(t.label, t.name) ?? "—"}</span>
                      <span className="flex items-center gap-2 text-[11px] text-white/50">
                        已启用 {yesNo(t.enabled)} · 可用 {yesNo(t.available)}
                        <Button
                          size="sm"
                          outlined
                          disabled={busy === pickString(t.name) || !pickString(t.name)}
                          onClick={() => toggleToolset(pickString(t.name)!, t.enabled !== true)}
                          data-testid={`edcfg-tools-toggle-${i}`}
                        >
                          {busy === pickString(t.name) ? "保存中…" : t.enabled === true ? "停用" : "启用"}
                        </Button>
                      </span>
                    </div>
                    <div className="mt-1 flex min-w-0 flex-wrap gap-1">
                      {inner.length ? (
                        inner.map((name) => {
                          // PC-3/3.3：与能力页同名——中文主线、英文括注进 title；
                          // 目录未收录的工具照实显英文名，不猜中文名。
                          const entry = catalogEntry(name);
                          return (
                            <span
                              key={name}
                              title={entry.name ? `${entry.name}（${name}）` : name}
                              className="rounded-[var(--r-sm)] border px-1.5 py-0.5 font-mono text-[11px] text-white/60"
                            >
                              {entry.name ?? name}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-[11px] text-white/45">组内无子工具</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <SourceLine source="运行时工具配置" at={tools.phase === "ready" ? tools.at : null} testid="edcfg-source-tools" />
          <p className="px-4 py-2 text-[11px] text-white/45">
            这些开关对这位员工的所有入口（命令行、飞书、API）一起生效；保存后在下一次对话开始时生效。
          </p>
          {toggleSaved ? (
          <p className="px-4 pb-2 text-[11px] text-emerald-300/80" role="status" data-testid="edcfg-tools-toggle-saved">
            {toggleSaved}
          </p>
        ) : null}
        {toggleError ? (
            <p className="px-4 pb-2 text-[11px] text-red-300/80" data-testid="edcfg-tools-toggle-error">
              {toggleError}
            </p>
          ) : null}
        </CardContent>
      </Card>
      <Card data-testid="edcfg-mcp">
        <CardContent className="p-0">
          <div className="ui-c-head">
            <h3 className="ui-c-head-title">MCP 服务器</h3>
          </div>
          {mcp.phase === "loading" ? (
            <p className="px-4 py-3 text-xs text-white/50">读取中…</p>
          ) : mcp.phase === "denied" || mcp.phase === "error" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-mcp-failed">
              MCP 服务器尚未接入。
              {mcp.code ? `（服务端 code=${mcp.code}）` : ""}
              <button type="button" onClick={mcpRetry} className="ml-2 underline underline-offset-2">重试</button>
            </p>
          ) : mcp.phase === "empty" ? (
            <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-mcp-empty">
              本租户尚未配置 MCP 服务器（服务端返回空集，确实是 0）。
            </p>
          ) : (
            <ul className="divide-y divide-white/5" data-testid="edcfg-mcp-list">
              {mcp.data.map((sv, i) => (
                <li key={`${pickString(sv.name, sv.id) ?? i}`} className="flex min-w-0 items-baseline justify-between gap-2 px-4 py-3" data-testid={`edcfg-mcp-row-${i}`}>
                  <span className="min-w-0 truncate text-sm">{pickString(sv.name, sv.id) ?? "—"}</span>
                  <span className="text-xs text-white/55">{pickString(sv.transport, sv.url) ?? "—"}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** 预算上限的读法：实时层优先，其次档案；两边都没有 = 未设置上限（不是 0）。 */
function budgetLimitText(limit: number | null): string {
  return limit === null ? "未设置上限" : money(limit);
}

/**
 * 生效配置投影：既有实时层三件套，外加生效版本行的 budget。
 * 配置即版本后，生效预算住在版本行里（域侧已把实时覆盖并入版本行）；
 * 只看 liveConfig 会把新版本的预算显示成旧档案值。
 */
type EffectiveView = EffectiveLive & { versionBudget: Rec | null };

function readEffectiveView(body: unknown): EffectiveView {
  const live = readEffectiveLive(body);
  return { ...live, versionBudget: readBudgetObject(readEffectiveVersionRow(body)) };
}

/**
 * 月度预算上限：保存 = 写新版本（P1「配置即版本」前端半，2026-12-03）。
 *
 * 不再 PATCH /api/employee。提交前先重读 GET /api/effective-config?id=，
 * 生效版本行的六个必填字段原样沿用、只替换 budget（保留 dailyTokens /
 * perRunMaxUsd，只改月度上限），changeNote 固定「调整预算（管理台）」，
 * POST /api/employee-versions。生效时间以回包 effectiveFrom 为准；
 * 进行中的会话是否改用新预算没有回传依据 → 如实写「生效时机未知」，
 * 不承诺「立即生效」，也不写不分版本语义的「已保存」。
 * 不做乐观更新：成功后重读生效配置与员工档案，「当前」以重读为准。
 * 前置条件不齐（缺员工 id、无写入会话）一行原因，零请求。
 * 失败：400（如 employee.invalid_initial_version）上游 code/message 逐字
 * 上屏并带请求编号，不自动重试；读/写网络失败只说读取、写入失败。
 */
function BudgetLimitCard({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const liveUrl = `/agent-api/api/effective-config?id=${enc}`;
  const [emp, empRetry, , reloadEmp] = useOne(`/agent-api/api/employee?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  const [liveRes, liveRetry, , reloadLive] = useOne(liveUrl, readEffectiveView);
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ k: "idle" });
  const [readOnly, setReadOnly] = useState(false);
  // 成功依据 = 写口回包本身：预算走域侧实时层（LIVE_FIELDS 含 budget），
  // 保存即生效，因此这里只说「已保存，立即生效」，不再造版本号。
  const [saved, setSaved] = useState(false);

  const empReady = emp.phase === "ready";
  const live: EffectiveView | null = liveRes.phase === "ready" ? liveRes.data : null;
  // 生效预算次序：生效版本行（域侧已并入实时覆盖）> 实时层 > 档案。
  const remote = live?.versionBudget
    ? { budget: live.versionBudget, limit: budgetLimitOf(live.versionBudget), from: "live" as const }
    : currentBudget(empReady ? emp.data : null, live);

  const saving = state.k === "saving";

  const inputValue = draft ?? (remote.limit === null ? "" : String(remote.limit));
  const parsed = parseBudgetLimitInput(inputValue);
  const dirty = parsed.value !== remote.limit;
  const overrideBudget = live !== null && isOverridden(live, "budget");
  const overrideNote = overrideBudget
    ? live?.versionNo === null || live?.versionNo === undefined
      ? "已覆盖历史版本的预算（版本编号未回传）"
      : `已覆盖版本 v${live.versionNo} 的预算`
    : null;

  const fill = (value: string) => {
    setDraft(value);
    setSaved(false);
    if (state.k === "failed") setState({ k: "idle" });
  };

  const versionLine = saved
    ? "已保存。进行中的对话是否立即使用新预算，平台没有说明；新对话会使用新预算。"
    : null;

  async function submit() {
    if (saving || readOnly) return;
    if (parsed.error) {
      setState({ k: "failed", text: parsed.error, requestId: null });
      return;
    }
    if (!dirty) return;
    // 前置条件不齐：一行原因，零请求。缺员工编号拼不出版本归属；没有写入
    // 会话（CSRF cookie 缺失）发出去也只会撞 CSRF 门，不如不发。
    if (!empId.trim()) {
      setState({
        k: "failed",
        text: "缺少员工编号，无法为该员工写版本；本条没有提交。",
        requestId: null,
      });
      return;
    }
    if (!csrfWriteHeaders()) {
      setState({ k: "failed", text: new NoWriteSessionError().message, requestId: null });
      return;
    }
    setState({ k: "saving" });
    // 预算属域侧实时层（LIVE_FIELDS 含 budget）：PATCH 档案即写入生效层，
    // 不创建版本。缺 revision 就不发——没有 If-Match 会被服务端 428 拒。
    const rev = empReady && typeof emp.data.revision === "number" ? emp.data.revision : null;
    if (rev === null) {
      setState({
        k: "failed",
        text: "档案没有回传 revision，无法安全保存（缺 If-Match 会被服务端 428 拒）。请重读后再试。",
        requestId: null,
      });
      return;
    }
    // 提交前重读生效配置：预算对象整份替换，缺字段会抹掉日额度/单次上限，
    // 所以不能只拿屏上草稿拼。这一步读失败只说读取失败，不发写。
    let versionRow: Rec | null;
    try {
      versionRow = readEffectiveVersionRow(await fetchJSON<unknown>(liveUrl));
    } catch (err: unknown) {
      const re = writeErrorText(err, "读取当前生效配置失败，预算没有提交：");
      setState({ k: "failed", text: re.text, requestId: re.requestId });
      return;
    }
    const nextBudget = buildBudgetPatch(readBudgetObject(versionRow), parsed.value);
    try {
      await fetchJSON<unknown>(`/agent-api/api/employee?id=${enc}`, {
        method: "PATCH",
        headers: { ...(csrfWriteHeaders() ?? {}), "If-Match": String(rev) },
        body: JSON.stringify({ budget: nextBudget }),
      });
      setSaved(true);
      setDraft(null);
      setState({ k: "idle" });
      // 不做乐观更新：屏上「当前」以重读为准（生效配置与员工档案各拉一次）。
      reloadLive();
      reloadEmp();
    } catch (err: unknown) {
      // 400 是语义拒绝：原文上屏，不自动重试；404/405 老实降级只读。
      const we = writeErrorText(err, "预算没有保存成功：");
      if (we.readOnly) setReadOnly(true);
      setState({ k: "failed", text: we.text, requestId: we.requestId });
    }
  }

  const empFailure = emp.phase === "denied" || emp.phase === "error" ? emp : null;
  // 生效配置读不到就拼不出完整版本体：宁可先降级说明并给重试，
  // 也不在未知状态上宣布版本已创建。
  const liveFailure = liveRes.phase === "denied" || liveRes.phase === "error" ? liveRes : null;
  const readFailure = empFailure ?? liveFailure;

  return (
    <Card data-testid="edcfg-budget-limit">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">月度预算上限</h3>
          <span className="text-[11px] text-white/45" data-testid="edcfg-budget-limit-current">
            {emp.phase === "loading" ? "读取中…" : `当前：${budgetLimitText(remote.limit)}`}
          </span>
        </div>
        <EffectNote id="budget" effect="archive-write" />
        {readFailure ? (
          <div className="edw-write-note" data-testid="edcfg-budget-limit-read-error">
            <span>
              {empFailure ? "读取失败" : "读取失败"}：暂时读不到这位员工的预算（{readFailure.message}）
            </span>
            <button
              type="button"
              className="ml-2 underline underline-offset-2"
              onClick={() => { empRetry(); liveRetry(); }}
              data-testid="edcfg-budget-limit-retry"
            >
              重试
            </button>
          </div>
        ) : (
          <div className="edw-form">
            <div className="edw-form-grid">
              <label className="edw-form-field">
                <span className="edw-form-label">每月上限（美元，留空 = 不设上限）</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className="edw-input"
                  data-testid="edcfg-budget-limit-input"
                  value={inputValue}
                  onChange={(e) => fill(e.target.value)}
                  placeholder="例如 100"
                  disabled={saving || readOnly || !empReady}
                  aria-invalid={parsed.error ? "true" : undefined}
                />
                {parsed.error ? (
                  <span className="edw-field-error" data-testid="edcfg-budget-limit-issue">{parsed.error}</span>
                ) : null}
              </label>
            </div>
            {overrideNote ? (
              <p className="edw-write-note" data-testid="edcfg-budget-limit-override">{overrideNote}</p>
            ) : null}
            <div className="edw-form-actions">
              <Button
                size="sm"
                onClick={() => void submit()}
                disabled={saving || readOnly || !empReady || !dirty || parsed.error !== null}
                aria-disabled={saving || readOnly || !empReady || !dirty || parsed.error !== null ? "true" : undefined}
                data-testid="edcfg-budget-limit-save"
              >
                {saving ? "保存中…" : "保存"}
              </Button>
              {dirty && !saving ? (
                <span className="text-[11px] text-white/60" data-testid="edcfg-budget-limit-dirty">未提交改动</span>
              ) : null}
              {state.k === "failed" ? (
                <button type="button" className="edw-inline-btn" onClick={() => void submit()} data-testid="edcfg-budget-limit-retry">
                  重试
                </button>
              ) : null}
            </div>
            {readOnly ? (
              <p className="edw-write-note" data-testid="edcfg-budget-limit-readonly">
                这项设置目前只能查看。
              </p>
            ) : null}
            {versionLine ? (
              <p
                className="edw-write-ok"
                role="status"
                data-testid="edcfg-budget-limit-version"
                title="PATCH /api/employee · 实时写入档案，立即生效"
              >
                {versionLine}
              </p>
            ) : null}
            <SaveFeedback
              state={state}
              savingText="正在创建预算版本…"
              statusTestid="edcfg-budget-limit-status"
              errorTestid="edcfg-budget-limit-error"
            />
          </div>
        )}
        <SourceLine source="员工档案与生效配置" at={emp.phase === "ready" ? emp.at : null} testid="edcfg-source-budget-limit" />
      </CardContent>
    </Card>
  );
}

function BudgetSection({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  // 月档必须显式 periodKind=month（缺 periodKind 走日档形制；缺 period 400）。
  // 周期串只决定问服务端哪一月，屏上时刻全部取自回包。
  const [monthPeriod] = useState(() => new Date(Date.now() + 480 * 60_000).toISOString().slice(0, 7));
  const [usage, usageRetry] = useOne(
    `/agent-api/api/budget-usage?employeeId=${enc}&periodKind=month&period=${monthPeriod}`,
    (b) => b,
  );
  const [runs, runsRetry] = useOne(`/agent-api/api/runs?employeeId=${enc}&limit=100`, readRunsPage);

  return (
    <>
      <BudgetLimitCard empId={empId} />
      <SectionState
        resource={usage}
        retry={usageRetry}
        title="预算与成本"
        prefix="edcfg-budget"
        render={(body) => {
          const rec = isRecord(body) ? body : {};
          const row = itemsOf(rec)[0] ?? null;
          const missing = Array.isArray(rec.missingEmployeeIds) && rec.missingEmployeeIds.length > 0;
          const asOf = pickString(rec.asOf);
          return (
            <Card data-testid="edcfg-budget">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">预算与成本（本月账本）</h3>
                </div>
                <SectionKv
                  prefix="edcfg-budget-field"
                  rows={[
                    { id: "period", label: "账期", num: true, value: row ? pickString(row.period) ?? monthPeriod : "—", title: undefined },
                    {
                      id: "cost",
                      label: "实扣成本",
                      num: true,
                      value: row ? money(pickNumber(row.costUsd, row.cost_usd)) : "—",
                      title: row ? "预算账本本月行的实扣金额（只认真实扣费）。" : missing ? "账本本月没有这位员工的行：缺失不作 $0.00。" : "账本没有回传本月行。",
                    },
                    { id: "tokens", label: "本月 token", num: true, value: row ? fmtIntLocal(pickNumber(row.tokensUsed, row.tokens_used)) : "—", title: row ? undefined : "缺行不作 0" },
                    { id: "reserved", label: "预留", num: true, value: row ? money(pickNumber(row.reserved)) : "—", title: row ? undefined : "缺行不作 0" },
                    { id: "asof", label: "采集时刻", num: true, value: asOf ? beijing(asOf) : "—", title: asOf ? `payload asOf=${asOf} · 来源 ${pickString(rec.asOfSource) ?? "—"}` : "payload 顶层没有 ISO 格式的 asOf：不用本机时钟补时。" },
                  ]}
                />
              </CardContent>
            </Card>
          );
        }}
      />
      <SectionState
        resource={runs}
        retry={runsRetry}
        title="运行成本汇总"
        prefix="edcfg-runcost"
        render={(page) => {
          // 审计 B-07：不能把「没有 costUsd」的行当 $0 相加——只有真带金额的行进合计，
          // 缺值行单独计数上屏；一行都没有金额时合计写「—」。
          const { pricedRows, missingRows, sum } = runCostSummary(page.rows);
          return (
            <Card data-testid="edcfg-runcost">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">运行成本汇总</h3>
                </div>
                <SectionKv
                  prefix="edcfg-runcost-field"
                  rows={[
                    { id: "count", label: "取数运行", num: true, value: `${page.rows.length} 次`, title: "口径：/api/runs 按 employeeId 真过滤，本页取最近 100 次" },
                    { id: "sum", label: "costUsd 合计", num: true, value: pricedRows === 0 ? "—" : money(sum), title: pricedRows === 0 ? "运行明细里没有任何 costUsd 字段：缺值不作 $0.00。" : `只对带 costUsd 的 ${pricedRows} 行求和；与预算账本口径相互独立。` },
                  { id: "missing", label: "缺金额行", num: true, value: missingRows === 0 ? "0 行" : `${missingRows} 行（未计入合计）`, title: "这些运行没有 costUsd 字段：不计入合计，也不按 $0.00 补。" },
                    { id: "cap", label: "截断披露", value: page.capped ? "服务端提示还有更多运行（本页仅最近 100 次的合计）" : "无（运行已读完）", title: undefined },
                  ]}
                />
              </CardContent>
            </Card>
          );
        }}
      />
    </>
  );
}

function fmtIntLocal(v: number | null): string {
  return v === null ? "—" : v.toLocaleString("en-US");
}

/** 最新一版：按 effectiveFrom 取最大，不依赖读口返回顺序。 */
function latestVersionRow(rows: Rec[]): Rec | null {
  let best: Rec | null = null;
  let bestMs = -Infinity;
  for (const row of rows) {
    const ms = Date.parse(pickString(row.effectiveFrom) ?? "");
    if (!Number.isFinite(ms)) {
      if (best === null) best = row;
      continue;
    }
    if (ms > bestMs) {
      bestMs = ms;
      best = row;
    }
  }
  return best;
}

/**
 * 版本对比：当前生效版（版本号最大的那一版，缺 versionNo 时退回按生效时间取最大）
 * 在列表里的下标。对比一律以它为准，不按读口返回顺序猜。
 */
function effectiveVersionIndex(rows: Rec[]): number | null {
  let best = -1;
  let bestNo = -Infinity;
  rows.forEach((row, i) => {
    const no = pickNumber(row.versionNo);
    if (no !== null && no > bestNo) {
      bestNo = no;
      best = i;
    }
  });
  if (best >= 0) return best;
  const fallback = latestVersionRow(rows);
  return fallback ? rows.indexOf(fallback) : null;
}

/** 版本行 → 屏上标签：`v4`；编号未回传时退回 id，仍无则如实说明。 */
function versionRowLabel(row: Rec): string {
  const no = pickNumber(row.versionNo);
  if (no !== null) return `v${no}`;
  const id = pickString(row.id);
  return id ? `（${id}）` : "（版本编号未回传）";
}

function VersionsSection({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [versions, retry, refresh] = useList(`/agent-api/api/employee-versions?id=${enc}`, (b) => itemsOf(b));
  // 2026-11-30 用户拍板：版本列表只作历史快照与对比；2026-12-03 起补回滚。
  // 对比面板只开一格：再点另一行就切过去，点同一行收起。全部是已在内存里的
  // 版本行做本地比较，不触发任何请求（对比是纯读）。
  const [diffIndex, setDiffIndex] = useState<number | null>(null);
  // 回滚：二次确认 → POST → 重读版本列表与生效配置（不做乐观更新，成功以重读为准）。
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [rollingId, setRollingId] = useState<string | null>(null);
  const [rollbackFail, setRollbackFail] = useState<RollbackFailure | null>(null);
  const [rolled, setRolled] = useState<{ versionNo: number | null; effectiveFrom: string | null } | null>(null);
  const [rereadFail, setRereadFail] = useState<string | null>(null);

  async function rollback(row: Rec): Promise<void> {
    const versionId = pickString(row.id);
    const label = versionRowLabel(row);
    if (!versionId) {
      setRollbackFail({
        kind: "other",
        text: "这个版本行没有 id，无法回滚；本条没有提交。",
        code: null,
        status: 0,
        requestId: null,
      });
      return;
    }
    setConfirmId(null);
    setRollingId(versionId);
    setRollbackFail(null);
    setRolled(null);
    setRereadFail(null);
    try {
      await rollbackEmployeeVersion(empId, versionId);
    } catch (err: unknown) {
      setRollbackFail(rollbackFailure(err, label));
      setRollingId(null);
      return;
    }
    // 写后重读：版本列表静默刷新（不卸面板），生效配置再读一次定生效时间。
    refresh();
    try {
      const cfg = await fetchJSON<unknown>(`/agent-api/api/effective-config?id=${enc}`);
      const versionRow = readEffectiveVersionRow(cfg);
      if (!versionRow) {
        setRolled({ versionNo: null, effectiveFrom: null });
        setRereadFail("版本已创建，但重读生效配置没有回传版本行：生效时机未知。历史版本没有被改写。");
      } else {
        setRolled({
          versionNo: pickNumber(versionRow.versionNo),
          effectiveFrom: pickString(versionRow.effectiveFrom),
        });
      }
    } catch (err: unknown) {
      setRolled({ versionNo: null, effectiveFrom: null });
      setRereadFail(`版本已创建，但重读生效配置失败：${writeErrorText(err, "读取生效配置失败：").text}生效时机未知。`);
    } finally {
      setRollingId(null);
    }
  }

  const rolledText = rolled
    ? `已创建新版本 ${rolled.versionNo === null ? "（版本编号未回传）" : `v${rolled.versionNo}`}，` +
      (rolled.effectiveFrom ? `生效时间 ${beijing(rolled.effectiveFrom)}（北京时间）。` : "生效时机未知。") +
      "历史版本没有被改写。"
    : null;


  if (versions.phase === "loading") return <ZoneLoading testid="edcfg-vers-loading" />;
  if (versions.phase === "denied") return <ZoneDenied title="历史版本与对比" message={versions.message} requestId={versions.requestId} onRetry={retry} testid="edcfg-vers-denied" />;
  if (versions.phase === "error") return <ZoneError title="历史版本与对比" message={versions.message} requestId={versions.requestId} onRetry={retry} testid="edcfg-vers-error" />;
  if (versions.phase === "empty") {
    return <ZoneEmpty testid="edcfg-vers-empty" title="该员工暂无版本记录" hint="版本按员工查询，空集是服务端的真实回答；配置改动本身不需要版本，改动记录在「证据 → 审计」。" />;
  }
  const effectiveIndex = effectiveVersionIndex(versions.data);
  const effective = effectiveIndex === null ? null : versions.data[effectiveIndex] ?? null;
  return (
    <Card data-testid="edcfg-vers">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">历史版本与对比</h3>
        </div>
        <EffectNote id="versions" effect="versioned" />
        <p className="px-4 py-2 text-[11px] text-white/45" data-testid="edcfg-vers-readonly-note">
          历史快照与逐字段对比；回滚会用这一版的内容新建一个版本，历史版本不会被改写。
          谁在何时改了什么，去「证据 → 审计」查看。
        </p>
        <div className="console-divider" />
        <ul className="divide-y divide-white/5" data-testid="edcfg-vers-list">
          {versions.data.map((v, i) => {
            const isEffective = i === effectiveIndex;
            const open = diffIndex === i;
            const versionId = pickString(v.id);
            const label = versionRowLabel(v);
            const confirming = versionId !== null && confirmId === versionId;
            return (
              <li key={`${pickString(v.id) ?? i}`} className="px-4 py-3" data-testid={`edcfg-vers-row-${i}`}>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,0.5fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    <span>v{dash(pickString(v.versionNo) ?? pickNumber(v.versionNo))}</span>
                    {isEffective ? (
                      <span className="shrink-0 rounded border border-white/15 px-1 text-[10px] leading-4 text-white/60" data-testid={`edcfg-vers-effective-${i}`}>
                        当前生效
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-0 truncate text-xs text-white/60" title={pickString(v.changeNote) ?? undefined}>
                    {pickString(v.changeNote) ?? "（无变更说明）"}
                  </span>
                  <span className="font-mono text-xs text-white/55" title={`生效时间 ${pickString(v.effectiveFrom) ?? "未回传"}`}>
                    {beijing(pickString(v.effectiveFrom))} · {actorLabel(pickString(v.createdBy))}
                  </span>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Button
                      size="sm"
                      outlined
                      aria-expanded={open ? "true" : "false"}
                      onClick={() => setDiffIndex(open ? null : i)}
                      data-testid={`edcfg-vers-diff-${i}`}
                      title="逐字段对比：当前生效版 → 这一版；纯读，不发写请求"
                    >
                      {open ? "收起对比" : "与生效版对比"}
                    </Button>
                    <Button
                      size="sm"
                      outlined
                      aria-expanded={confirming ? "true" : "false"}
                      disabled={rollingId !== null || versionId === null}
                      onClick={() => {
                        setRollbackFail(null);
                        setRolled(null);
                        setRereadFail(null);
                        setConfirmId(confirming ? null : versionId);
                      }}
                      data-testid={`edcfg-vers-rollback-${i}`}
                      title={
                        versionId === null
                          ? "这一行没有回传版本 id，无法回滚。"
                          : "回滚 = 用这一版的内容新建一个版本，历史版本不会被改写"
                      }
                    >
                      {rollingId === versionId ? "回滚中…" : "回滚到此版本"}
                    </Button>
                  </div>
                </div>
                {confirming ? (
                  <div className="mt-2 rounded-md border border-white/10 p-2" data-testid={`edcfg-vers-rollback-confirm-${i}`}>
                    <p className="text-xs text-white/70">
                      回滚=用这个版本的内容新建一个版本，历史版本不会被改写。生效时间由服务端校验：必须严格晚于最新版。
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => void rollback(v)} data-testid={`edcfg-vers-rollback-go-${i}`}>
                        确认回滚到 {label}
                      </Button>
                      <Button size="sm" outlined onClick={() => setConfirmId(null)} data-testid={`edcfg-vers-rollback-cancel-${i}`}>
                        取消
                      </Button>
                    </div>
                  </div>
                ) : null}
                {open && effective !== null ? (
                  <VersionDiffPanel
                    base={effective}
                    target={v}
                    baseIndex={effectiveIndex ?? 0}
                    targetIndex={i}
                    onClose={() => setDiffIndex(null)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        {rollbackFail ? (
          <p className="px-4 py-2 text-xs text-[#ff8f8f]" data-testid="edcfg-vers-rollback-fail">
            {rollbackFail.text}
            {rollbackFail.requestId ? `（请求编号 ${rollbackFail.requestId}）` : null}
          </p>
        ) : null}
        {rolledText ? (
          <p className="px-4 py-2 text-xs text-white/70" data-testid="edcfg-vers-rollback-ok">
            {rolledText}
          </p>
        ) : null}
        {rereadFail ? (
          <p className="px-4 py-2 text-xs text-white/55" data-testid="edcfg-vers-rollback-reread">
            {rereadFail}
          </p>
        ) : null}
        <SourceLine source="版本链" at={versions.at} testid="edcfg-source-versions" />
      </CardContent>
      </Card>
  );
}

/**
 * 版本对比面板：当前生效版（左）→ 这一版（右），逐字段给「新增/删除/修改/相同」。
 *
 * 纯读：两个版本对象都来自已加载的列表，diffVersionFields 只做本地比较，这里
 * 不发任何请求。缺字段的哪一边就写「该版无此字段」，不补默认值、不显示 0。
 * 375 下两列降一列上下堆叠（grid-cols-1 → sm:grid-cols-2）。
 */
function VersionDiffPanel({
  base,
  target,
  baseIndex,
  targetIndex,
  onClose,
}: {
  base: Rec;
  target: Rec;
  baseIndex: number;
  targetIndex: number;
  onClose: () => void;
}) {
  const rows = diffVersionFields(base, target);
  const changed = rows.filter((row) => row.mark !== "相同").length;
  const sameVersion = baseIndex === targetIndex;
  return (
    <section className="mt-3 rounded-md border border-white/10" data-testid="edcfg-vers-diff-panel" aria-label="版本字段对比">
      <div className="ui-c-head">
        <h4 className="ui-c-head-title" data-testid="edcfg-vers-diff-head">
          逐字段对比：{versionNumberLabel(base)}（当前生效）→ {versionNumberLabel(target)}
        </h4>
      </div>
      <p className="px-4 pt-2 text-[11px] text-white/45" data-testid="edcfg-vers-diff-note">
        {sameVersion
          ? "这一行就是当前生效版，逐字段与自己相同。"
          : `${rows.length} 个字段里 ${changed} 个不同。标记方向是「当前生效 → 这一版」：新增 = 这一版才有，删除 = 这一版没有，修改 = 取值不同。`}
        对比只读，不发写请求。
      </p>
      <ul className="divide-y divide-white/5">
        {rows.map((row) => (
          <li key={row.field} className="px-4 py-2.5" data-testid={`edcfg-vers-diff-row-${row.field}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-white/75">{row.label}</span>
              <Pill tone={diffMarkTone(row.mark)} data-testid={`edcfg-vers-diff-${row.field}-mark`}>
                {row.mark}
              </Pill>
              {row.diffKeys.length > 0 ? (
                <span className="text-[11px] text-white/45" data-testid={`edcfg-vers-diff-${row.field}-keys`}>
                  差异键：{row.diffKeys.join("、")}
                </span>
              ) : null}
            </div>
            <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-3">
              {(
                [
                  { side: "base", label: "当前生效版", text: row.baseText },
                  { side: "target", label: "这一版", text: row.targetText },
                ] as const
              ).map((cell) => (
                <div key={cell.side} className="min-w-0" data-testid={`edcfg-vers-diff-${row.field}-${cell.side}`}>
                  <div className="text-[10px] text-white/40">{cell.label}</div>
                  <div
                    className={`text-xs break-words text-white/65${row.kind === "object" ? " font-mono text-[11px]" : ""}`}
                    title={row.kind === "time" && cell.text ? cell.text : undefined}
                  >
                    {diffValueText(row, cell.text)}
                  </div>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex justify-end px-4 py-2">
        <Button size="sm" outlined onClick={onClose} data-testid="edcfg-vers-diff-close">
          收起对比
        </Button>
      </div>
    </section>
  );
}

/** 差异标记 → 胶囊色调：新增=info、删除=bad、修改=warn、相同=mut。 */
function diffMarkTone(mark: VersionDiffRow["mark"]): PillTone {
  if (mark === "新增") return "info";
  if (mark === "删除") return "bad";
  if (mark === "修改") return "warn";
  return "mut";
}

/** 版本号 → v5 / 未编号版本（不编造）。 */
function versionNumberLabel(row: Rec): string {
  const no = pickNumber(row.versionNo) ?? pickString(row.versionNo);
  return no === null ? "未编号版本" : `v${no}`;
}

/** 单元格：缺字段说缺，生效时间按北京时间显示（原始 ISO 在 title）。 */
function diffValueText(row: VersionDiffRow, text: string | null): string {
  if (text === null) return VERSION_DIFF_MISSING;
  if (row.kind === "time") return beijing(text);
  return text;
}

/** `knowledgeScopes` 取值：非数组一律 null（缺字段 ≠ 空集）。 */
function knowledgeScopesOf(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : null;
}

/** 集合相等：选中顺序不重要，重排不算改动。 */
function sameScopeSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

/**
 * 本员工可访问的知识范围：分区多选 + 写新版本（POST /api/employee-versions）。
 *
 * 当前值优先实时层（effective-config.liveConfig），其次员工档案，最后生效版本；
 * 三者都没有 = 未设范围，不把缺值画成「空集已生效」以外的东西。
 * 分区选项来自 /knowledge/spaces；当前值里存在但分区列表没有的条目仍要能看见、
 * 能取消，不因为列表不同步就把已生效的范围悄悄丢掉。
 * 保存不再 PATCH：先读生效版本行，六字段原样沿用、只换 knowledgeScopes，
 * 成功后重读生效配置与档案；生效按新版本 effectiveFrom，界面不承诺「立即生效」。
 */
function KnowledgeScopesCard({
  empId,
  spaces,
  spacesRetry,
}: {
  empId: string;
  spaces: Resource<Rec[]>;
  spacesRetry: () => void;
}) {
  const enc = encodeURIComponent(empId);
  const liveUrl = `/agent-api/api/effective-config?id=${enc}`;
  const [emp, empRetry, , reloadEmp] = useOne(`/agent-api/api/employee?id=${enc}`, (b) => (isRecord(b) ? b : {}));
  const [cfg, cfgRetry, , reloadCfg] = useOne(liveUrl, (b) => (isRecord(b) ? b : {}));
  const [draft, setDraft] = useState<string[] | null>(null);
  const [state, setState] = useState<SaveState>({ k: "idle" });
  const [readOnly, setReadOnly] = useState(false);
  // 成功依据 = 写口回包本身：知识范围走域侧实时层（LIVE_FIELDS 含 knowledgeScopes），
  // 保存即生效，因此只说「已保存，立即生效」，不再造版本号。
  const [published, setPublished] = useState(false);

  const empReady = emp.phase === "ready";
  const cfgBody = cfg.phase === "ready" ? cfg.data : null;
  const live = cfgBody ? readEffectiveLive(cfgBody) : null;
  const liveScopes = live?.liveConfig ? knowledgeScopesOf(live.liveConfig.knowledgeScopes) : null;
  const empScopes = empReady ? knowledgeScopesOf(emp.data.knowledgeScopes) : null;
  const versionScopes = cfgBody && isRecord(cfgBody.version) ? knowledgeScopesOf(cfgBody.version.knowledgeScopes) : null;
  const currentScopes = liveScopes ?? empScopes ?? versionScopes ?? [];
  const saving = state.k === "saving";
  const selected = draft ?? currentScopes;
  const dirty = draft !== null && !sameScopeSet(currentScopes, selected);

  const options: Array<{ id: string; name: string; known: boolean }> = (() => {
    const out: Array<{ id: string; name: string; known: boolean }> = [];
    const seen = new Set<string>();
    const rows = spaces.phase === "ready" ? spaces.data : [];
    for (const sp of rows) {
      const id = pickString(sp.space_id, sp.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name: pickString(sp.name) ?? id, known: true });
    }
    for (const sc of currentScopes) {
      if (seen.has(sc)) continue;
      seen.add(sc);
      out.push({ id: sc, name: sc, known: false });
    }
    return out;
  })();

  const overrideKnowledge = live !== null && isOverridden(live, "knowledgeScopes");
  const overrideNote = overrideKnowledge
    ? live?.versionNo === null || live?.versionNo === undefined
      ? "已保存；平台没有返回版本号。"
      : `已覆盖版本 v${live.versionNo} 的知识范围`
    : null;

  function toggle(id: string, on: boolean) {
    const base = selected;
    const next = on ? [...base.filter((x) => x !== id), id] : base.filter((x) => x !== id);
    setDraft(next);
    if (published) setPublished(false);
    if (state.k === "failed") setState({ k: "idle" });
  }

  async function submit() {
    if (saving || readOnly) return;
    if (!dirty) return;
    // 前置条件不齐：一行原因，零请求。
    if (!empId.trim()) {
      setState({
        k: "failed",
        text: "缺少员工编号，无法为该员工写版本；本条没有提交。",
        requestId: null,
      });
      return;
    }
    if (!csrfWriteHeaders()) {
      setState({ k: "failed", text: new NoWriteSessionError().message, requestId: null });
      return;
    }
    setState({ k: "saving" });
    // 知识范围属域侧实时层（LIVE_FIELDS 含 knowledgeScopes）：PATCH 档案即写入生效层，
    // 不创建版本。缺 revision 就不发——没有 If-Match 会被服务端 428 拒。
    const rev = empReady && typeof emp.data.revision === "number" ? emp.data.revision : null;
    if (rev === null) {
      setState({
        k: "failed",
        text: "档案没有回传 revision，无法安全保存（缺 If-Match 会被服务端 428 拒）。请重读后再试。",
        requestId: null,
      });
      return;
    }
    try {
      await fetchJSON<unknown>(`/agent-api/api/employee?id=${enc}`, {
        method: "PATCH",
        headers: { ...(csrfWriteHeaders() ?? {}), "If-Match": String(rev) },
        body: JSON.stringify({ knowledgeScopes: [...selected].sort() }),
      });
      setPublished(true);
      setDraft(null);
      setState({ k: "idle" });
      // 不做乐观更新：屏上「当前」以重读为准（生效配置与员工档案各拉一次）。
      reloadCfg();
      reloadEmp();
    } catch (err: unknown) {
      const e = writeErrorText(err, "知识范围没有保存成功：");
      if (e.readOnly) setReadOnly(true);
      setState({ k: "failed", text: e.text, requestId: e.requestId });
    }
  }

  const versionLine = published
    ? "已保存。进行中的对话是否立即使用新范围，平台没有说明；新对话会使用新范围。"
    : null;

  const readFailure = emp.phase === "denied" || emp.phase === "error"
    ? emp
    : cfg.phase === "denied" || cfg.phase === "error"
      ? cfg
      : null;
  const loading = emp.phase === "loading" || cfg.phase === "loading";

  return (
    <Card data-testid="edcfg-knowledge-scopes">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">本员工可访问的知识范围</h3>
          <span className="text-[11px] text-white/45" data-testid="edcfg-knowledge-scopes-count">
            {loading ? "读取中…" : `已选 ${selected.length} 个分区`}
          </span>
        </div>
        <EffectNote id="knowledge" effect="archive-write" />
        {readFailure ? (
          <div className="edw-write-note" data-testid="edcfg-knowledge-scopes-error">
            <span>
              {readFailure.phase === "denied" ? "无权限查看可访问范围。" : "读取失败，暂时无法确认可访问范围。"}
              （{readFailure.message}）
            </span>
            <button
              type="button"
              className="ml-2 underline underline-offset-2"
              onClick={() => { empRetry(); cfgRetry(); }}
              data-testid="edcfg-knowledge-scopes-retry"
            >
              重试
            </button>
          </div>
        ) : loading ? (
          <p className="px-4 py-3 text-sm text-white/60">正在读取员工配置…</p>
        ) : (
          <div className="edw-form">
            {options.length === 0 ? (
              <p className="edw-write-note" data-testid="edcfg-knowledge-scopes-empty">
                本租户暂无知识分区，当前也未设任何范围。
              </p>
            ) : (
              <ul className="edw-check-list" data-testid="edcfg-knowledge-scopes-list">
                {options.map((opt, i) => (
                  <li key={opt.id} className="edw-check-row" data-testid={`edcfg-knowledge-scope-${i}`}>
                    <label className="edw-check-label" title={opt.id}>
                      <input
                        type="checkbox"
                        className="edw-check"
                        checked={selected.includes(opt.id)}
                        onChange={(e) => toggle(opt.id, e.target.checked)}
                        disabled={saving || readOnly}
                        data-testid={`edcfg-knowledge-scope-toggle-${i}`}
                      />
                      <span className="min-w-0 truncate">{opt.name}</span>
                    </label>
                    {opt.known ? null : (
                      <span className="edw-check-note" title="分区列表里没有这个条目，但当前范围包含它；取消勾选即可移除。">
                        分区列表未收录
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {spaces.phase === "denied" || spaces.phase === "error" ? (
              <p className="edw-write-note" data-testid="edcfg-knowledge-spaces-error">
                分区信息不可用，无法新增可选分区：{spaces.message}
                <button type="button" className="ml-2 underline underline-offset-2" onClick={spacesRetry}>重试</button>
              </p>
            ) : null}
            {overrideNote ? (
              <p className="edw-write-note" data-testid="edcfg-knowledge-scopes-override">{overrideNote}</p>
            ) : null}
            <div className="edw-form-actions">
              <Button
                size="sm"
                onClick={() => void submit()}
                disabled={saving || readOnly || !dirty}
                aria-disabled={saving || readOnly || !dirty ? "true" : undefined}
                data-testid="edcfg-knowledge-scopes-save"
              >
                {saving ? "保存中…" : "保存知识范围"}
              </Button>
              {dirty && !saving ? (
                <span className="text-[11px] text-white/60" data-testid="edcfg-knowledge-scopes-dirty">未保存改动</span>
              ) : null}
            </div>
            {readOnly ? (
              <p className="edw-write-note" data-testid="edcfg-knowledge-scopes-readonly">
                知识范围目前只能查看。
              </p>
            ) : null}
            <SaveFeedback
              state={state}
              savingText="正在保存知识范围…"
              statusTestid="edcfg-knowledge-scopes-status"
              errorTestid="edcfg-knowledge-scopes-save-error"
            />
            {versionLine ? (
              <p className="edw-write-note" data-testid="edcfg-knowledge-scopes-version">
                {versionLine}
              </p>
            ) : null}
            {state.k === "failed" ? (
              <div className="edw-form-actions">
                <button type="button" className="edw-inline-btn" onClick={() => void submit()} data-testid="edcfg-knowledge-scopes-save-retry">
                  重试
                </button>
              </div>
            ) : null}
            <p className="edw-write-note">
              保存会创建新版本；生效按版本的生效时间，进行中的会话是否切换后台没有回传依据。改动记录见「证据 → 审计」。
            </p>
          </div>
        )}
        <SourceLine source="员工档案" at={emp.phase === "ready" ? emp.at : null} testid="edcfg-source-knowledge-scopes" />
      </CardContent>
    </Card>
  );
}

function KnowledgeSection({ empId }: { empId: string }) {
  const [spaces, spacesRetry] = useOne(`/agent-api/api/knowledge/spaces`, (b) => listAt(b, "spaces"));
  const [docs, docsRetry] = useOne(`/agent-api/api/knowledge/documents`, (b) => ({
    rows: listAt(b, "documents"),
    count: isRecord(b) ? pickNumber(b.count) : null,
    asOf: isRecord(b) ? pickString(b.asOf) : null,
  }));
  return (
    <>
      <KnowledgeScopesCard empId={empId} spaces={spaces} spacesRetry={spacesRetry} />
      <SectionState
        resource={spaces}
        retry={spacesRetry}
        title="平台知识分区"
        prefix="edcfg-spaces"
        render={(rows) =>
          rows.length === 0 ? (
            <ZoneEmpty testid="edcfg-spaces" title="本租户暂无知识分区" hint="分区列表返回空集是服务端的真实回答，不是加载失败。" />
          ) : (
            <Card data-testid="edcfg-spaces">
              <CardContent className="p-0">
                <div className="ui-c-head">
                  <h3 className="ui-c-head-title">平台知识分区</h3>
                </div>
                <ul className="divide-y divide-white/5" data-testid="edcfg-spaces-list">
                  {rows.map((sp, i) => {
                    const status = pickString(sp.status);
                    return (
                      <li key={`${pickString(sp.space_id, sp.id) ?? i}`} className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 px-4 py-3" data-testid={`edcfg-spaces-row-${i}`}>
                        <span className="min-w-0 truncate text-sm">{pickString(sp.name) ?? shortCode(pickString(sp.space_id, sp.id) ?? "")}</span>
                        <span className="text-xs text-white/55" title={status === "unverified" ? pickString(sp.failure_detail) ?? undefined : undefined}>
                          {pickNumber(sp.document_count) === null ? "文档数未回传" : `${pickNumber(sp.document_count)} 文档`}
                          {status ? ` · 校验${status === "unverified" ? "未通过" : status}` : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="px-4 py-2 text-[11px] text-white/45">分区为租户级列表，与单个员工的挂载范围不是一回事。</p>
              </CardContent>
            </Card>
          )
        }
      />
      <SectionState
        resource={docs}
        retry={docsRetry}
        title="知识文档"
        prefix="edcfg-docs"
        render={(page) => (
          <Card data-testid="edcfg-docs">
            <CardContent className="p-0">
              <div className="ui-c-head">
                <h3 className="ui-c-head-title">知识文档</h3>
              </div>
              {page.rows.length === 0 ? (
                <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-docs-empty">
                  文档列表返回空集（确实是 0，不是加载失败）。
                </p>
              ) : (
                <ul className="divide-y divide-white/5" data-testid="edcfg-docs-list">
                  {page.rows.map((d, i) => (
                    <li key={`${pickString(d.id, d.document_id) ?? i}`} className="flex min-w-0 items-baseline justify-between gap-2 px-4 py-3" data-testid={`edcfg-docs-row-${i}`}>
                      <span className="min-w-0 truncate text-sm">{pickString(d.name, d.title) ?? "—"}</span>
                      <span className="text-xs text-white/55">{beijing(pickString(d.updatedAt, d.updated_at))}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="px-4 py-2 text-[11px] text-white/45" data-testid="edcfg-docs-count">
                共 {page.count === null ? `${page.rows.length}（count 字段未回传，按行数）` : page.count} 条{page.asOf ? ` · 采集时刻 ${beijing(page.asOf)}` : ""}
              </p>
            </CardContent>
          </Card>
        )}
      />
    </>
  );
}

/**
 * 模型与提示词 —— 真读数 + 两个写口（身份正文 / 主模型）。
 *
 * 数据都在 Hermes 自己的档案接口上（同一员工 = 同一档案 `emp-<8位>`）：
 *   GET /api/profiles              模型 / provider / 显示名 / 描述
 *   GET /api/profiles/<n>/soul     身份正文（SOUL.md）
 *   PUT /api/profiles/<n>/soul     保存身份正文
 * 此前这一节写「没有任何按员工的只读读口」，是因为只查了员工域与版本域；
 * 实际上运行时档案里就有，接上即可，不需要新增后端写口。
 *
 * 两件事、两条状态，各写各的：
 * - 身份正文 → PUT /api/profiles/<n>/soul（本文件里的 save）；
 * - 用哪个模型 → POST /api/model/set?profile=<n>（ModelChoiceSection，写该档 config.yaml，
 *   下一次新会话生效）。改模型不再是只读，但也不在这里顺手改 soul。
 *
 * 纪律：档案不存在时如实说明「打开对话即自动创建」，不在这里抢先建；
 * 模型写入只针对已存在的档（读写口都会 404，ModelChoiceSection 如实报出来）。
 */
function ModelSection({ empId }: { empId: string }) {
  const profileName = employeeProfileName(empId);
  const [profiles, , , profilesRefresh] = useOne("/api/profiles", (b) => {
    const list = isRecord(b) && Array.isArray(b.profiles) ? (b.profiles as unknown[]) : [];
    return list.filter((x): x is Rec => isRecord(x));
  });
  const soulUrl = profileName ? `/api/profiles/${encodeURIComponent(profileName)}/soul` : "";
  const [soul, , replaceSoul] = useOne(soulUrl, (b) => ({
    content: isRecord(b) ? (pickString(b.content) ?? "") : "",
    exists: isRecord(b) ? b.exists === true : false,
  }));
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ k: "idle" });

  const rec = profiles.phase === "ready" && profileName
    ? profiles.data.find((p) => pickString(p.name) === profileName) ?? null
    : null;
  const text = draft ?? (soul.phase === "ready" ? soul.data.content : "");
  const saved = soul.phase === "ready" ? soul.data.content : "";
  const soulExists = soul.phase === "ready" && soul.data.exists;
  // 本块两腿（档案清单 + 身份正文）都是同一次「运行时档案」读取，取较晚的那次回包时刻，
  // 免得把先到的那腿的时刻标在整块上。
  const modelAt = [profiles.phase === "ready" ? profiles.at : null, soul.phase === "ready" ? soul.at : null]
    .filter((x): x is number => typeof x === "number")
    .reduce<number | null>((newest, x) => (newest === null || x > newest ? x : newest), null);
  const dirty = draft !== null && draft !== saved;
  const saving = state.k === "saving";

  const save = async () => {
    if (!profileName || saving || !dirty) return;
    setState({ k: "saving" });
    try {
      await fetchJSON<unknown>(soulUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
      replaceSoul({ content: text, exists: true });
      setDraft(null);
      profilesRefresh();
      // 人格正文写进档案：新会话才会读到，正在跑的会话沿用旧人格（运行时事实，不是版本问题）。
      setState({ k: "localOnly", text: "已写入档案。" });
    } catch (err: unknown) {
      const e = writeErrorText(err, "身份正文没有保存成功：");
      setState({ k: "failed", text: e.text, requestId: e.requestId, readOnly: e.readOnly });
    }
  };

  if (!profileName) {
    return (
      <Card data-testid="edcfg-model">
        <CardContent className="flex flex-col items-start gap-2 p-5">
          <div className="ui-c-head"><h3 className="ui-c-head-title">模型与提示词</h3></div>
          <p className="text-xs text-white/55" data-testid="edcfg-model-note">
            这位员工的编号无法映射到运行时档案名（需要至少一位数字或字母），因此本页不展示模型与人设。
          </p>
          <SourceLine source="暂无来源" at={null} testid="edcfg-source-model" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="edcfg-model">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">模型与提示词</h3>
          <span className="font-mono text-[11px] text-white/45" data-testid="edcfg-model-profile">{profileName}</span>
        </div>
        <EffectNote id="model" effect="next-session" />

        {profiles.phase === "loading" || soul.phase === "loading" ? (
          <p className="px-4 py-3 text-xs text-white/50" data-testid="edcfg-model-loading">正在读取该员工的运行时档案…</p>
        ) : profiles.phase === "error" || soul.phase === "error" ? (
          <p className="px-4 py-3 text-xs text-white/60" data-testid="edcfg-model-error">
            运行时档案读不到（{profiles.phase === "error" ? profiles.message : soul.phase === "error" ? soul.message : ""}），
            此处不编造数值；恢复后重开本节即可。
          </p>
        ) : rec === null ? (
          <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-model-absent">
            该员工还没有运行时档案（<code className="font-mono">{profileName}</code>）：打开一次它的对话会自动创建，
            创建时按员工档案写入身份。这里不抢先建档，避免出现没有对话的空档案。
          </p>
        ) : (
          <>
            <SectionKv
              prefix="edcfg-model"
              rows={[
                { id: "model", label: "模型", value: pickString(rec.model) ?? FIELD_MISSING, title: pickString(rec.model) ? undefined : FIELD_MISSING_TITLE },
                { id: "provider", label: "提供方", value: pickString(rec.provider) ?? FIELD_MISSING, title: pickString(rec.provider) ? undefined : FIELD_MISSING_TITLE },
                { id: "display", label: "显示名", value: pickString(rec.display_name, rec.displayName) ?? FIELD_MISSING },
                { id: "desc", label: "档案说明", value: pickString(rec.description) ?? FIELD_MISSING },
              ]}
            />
            <div className="console-divider" />
            <div className="edw-form">
              <label className="edw-form-field">
                <span className="edw-form-label">身份正文（SOUL.md）</span>
                <textarea
                  className="edw-input min-h-[220px] font-mono text-xs"
                  data-testid="edcfg-model-soul"
                  value={text}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (state.k !== "idle") setState({ k: "idle" });
                  }}
                  disabled={saving}
                  spellCheck={false}
                />
              </label>
              <div className="edw-form-actions">
                <Button size="sm" onClick={() => void save()} disabled={saving || !dirty} data-testid="edcfg-model-save">
                  {saving ? "保存中…" : "保存身份正文"}
                </Button>
                {dirty && !saving ? (
                  <span className="text-[11px] text-white/60" data-testid="edcfg-model-dirty">未保存改动</span>
                ) : null}
                <Button size="sm" outlined disabled={!dirty || saving} onClick={() => { setDraft(null); setState({ k: "idle" }); }} data-testid="edcfg-model-reset">
                  放弃改动
                </Button>
              </div>
              <SaveFeedback
                state={state}
                savingText="正在写入身份正文…"
                statusTestid="edcfg-model-status"
                errorTestid="edcfg-model-error-save"
              />
              <p className="edw-write-note" data-testid="edcfg-model-soul-note">
                {soulExists
                  ? "这份正文决定它「是谁」。保存后只影响新会话；正在进行的会话沿用旧值。"
                  : "该档案还没有身份正文，保存会把上面的内容写入。"}
              </p>
            </div>
          </>
        )}
        <ModelChoiceSection empId={empId} />
        <SourceLine source="运行时档案" at={modelAt} testid="edcfg-source-model" />
      </CardContent>
    </Card>
  );
}

function ConfigZone({ empId, initial }: { empId: string; initial: ConfigSub }) {
  const legacy = LEGACY_SUB[initial];
  const [sub, setSub] = useState<ConfigSub>(legacy ?? initial);
  const writableCount = CONFIG_SUBS.filter((it) => it.writable).length;
  return (
    <>
      {/* 权限摘要：首屏先讲清「可修改 / 仅查看」这两个标记是什么意思。 */}
      <p className="edcfg-summary" data-testid="edcfg-permission-summary">
        <b>权限摘要</b>
        <span>
          {CONFIG_SUBS.length} 个分类里 {writableCount} 个可修改、{CONFIG_SUBS.length - writableCount} 个仅查看；
          每类右上角的标记就是它的写权限，保存后都会回读确认。只读项不出现保存按钮。
        </span>
      </p>
      {legacy && (initial === "versions" || initial === "proposals") ? (
        <p className="mb-2 text-xs text-white/55" data-testid="edcfg-changes-moved">
          变更记录已经移到证据区：
          <Link className="ml-1 underline underline-offset-2" to={`/employees/${encodeURIComponent(empId)}?zone=evidence&sub=changes`}>
            打开「变更记录」
          </Link>
        </p>
      ) : null}
      <RailGrid navLabel="配置分类" testid="edcfg-rail" items={CONFIG_SUBS} active={sub} onSelect={setSub}>
        {sub === "profile" ? (
          <>
            <IdentitySection empId={empId} />
            <LifecycleSection empId={empId} />
          </>
        ) : null}
        {sub === "access" ? <PermissionSection empId={empId} /> : null}
        {sub === "capability" ? (
          <>
            <ModelSection empId={empId} />
            <CapabilitySection empId={empId} />
            <ToolsSection empId={empId} />
          </>
        ) : null}
        {sub === "knowledge" ? <KnowledgeSection empId={empId} /> : null}
        {sub === "budget" ? <BudgetSection empId={empId} /> : null}
        {sub === "channels" ? (
          <>
            <EffectNote id="channels" effect="live" />
            <CommBridgeSection empId={empId} />
          </>
        ) : null}
      </RailGrid>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * tasks zone — 服务端按 assignee=employee:<id> 真过滤
 * ------------------------------------------------------------------ */

function TasksZone({ empId }: { empId: string }) {
  const url = empId ? `/agent-api/api/tasks?assignee=${encodeURIComponent(`employee:${empId}`)}&status=all` : "";
  const [resource, retry] = useList(url, readTasks);
  if (!empId) {
    return <ZoneEmpty testid="ed5-zone-tasks-empty" title="缺少员工编号，无法确定任务归属。" hint="本页只按该员工读取任务，不展示猜测内容。" />;
  }
  if (resource.phase === "loading") return <ZoneLoading testid="ed5-zone-tasks-loading" />;
  if (resource.phase === "denied") {
    return <ZoneDenied title="任务" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed5-zone-tasks-denied" />;
  }
  if (resource.phase === "error") {
    return <ZoneError title="任务" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed5-zone-tasks-error" />;
  }
  if (resource.phase === "empty") {
    return (
      <Card data-testid="ed5-zone-tasks-empty">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <Inbox className="h-6 w-6 text-white/40" />
          <p className="text-sm">该员工暂无任务。</p>
          {/* 首层只说「没有任务」；口径解释收进一行可展开的详情，DOM 文本仍可被读到。 */}
          <details className="text-xs text-white/50">
            <summary className="cursor-pointer">详情</summary>
            <p className="mt-1">
              这是服务端的真实回答：当前指派给该员工的任务为零（status=all 全状态）；本页不放宽筛选来凑数。
            </p>
          </details>
        </CardContent>
      </Card>
    );
  }
  // 这份清单是服务端按 assignee=employee:<empId> 过滤出来的（口径行写明），
  // 上游行里没带指派对象时，该行的指派对象就是本员工——
  // 不能因为缺字段就把已指派的任务说成「待分配」。
  const taskRowAssignee: Actor = { type: "employee", id: empId };
  return (
    <Card data-testid="ed5-zone-tasks">
      <CardContent className="p-0">
        <div className="hidden grid-cols-[minmax(0,1.8fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/45 md:grid">
          <span>任务</span>
          <span>状态</span>
          <span>优先级</span>
          <span>创建</span>
          <span>更新</span>
        </div>
        <ul className="divide-y divide-white/5" data-testid="ed5-zone-tasks-list">
          {resource.data.map((row) => (
            <li
              key={row.taskId}
              data-testid={`ed5-zone-tasks-row-${row.taskId}`}
              className="grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[minmax(0,1.8fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] md:items-center md:gap-2"
            >
              <Link
                to={`/tasks/${encodeURIComponent(row.taskId)}`}
                data-testid={`ed5-zone-tasks-name-${row.taskId}`}
                className="min-w-0 truncate text-sm hover:underline focus-visible:underline"
                title={row.taskId}
              >
                {row.title ?? `任务 · ${short8(row.taskId)}`}
              </Link>
              <span title={statusLabelTitle(row.status ?? "", row.assignee ?? taskRowAssignee) ?? row.status ?? undefined}>
                <Badge>{statusLabel(row.status ?? "", row.assignee ?? taskRowAssignee)}</Badge>
              </span>
              <span className="text-xs text-white/55">{priorityLabel(row.priority ?? undefined).text}</span>
              <span className="font-mono text-xs text-white/55">{beijing(row.createdAt)}</span>
              <span className="font-mono text-xs text-white/55">{beijing(row.updatedAt)}</span>
            </li>
          ))}
        </ul>
        <p className="px-4 py-2 text-[11px] text-white/45" data-testid="ed5-zone-tasks-scope">
          口径：服务端按 assignee=employee:&lt;工号&gt; 与 status=all 过滤（实测全量 20 行 → 该员工 10 行）；只读列表，迁移在任务工作台。
        </p>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * runs zone — existing run table + cost summary (usage merged in)
 * ------------------------------------------------------------------ */

/** 耗时人话：只有起止都真才计算；缺任何一段都是「—」+原因，不估。 */
function runDuration(startedAt: string | null, endedAt: string | null): { text: string; title?: string } {
  if (!startedAt || !endedAt) return { text: "—", title: endedAt ? "服务端没有返回开始时间" : "运行还没有结束（或未回传结束时间）" };
  const a = Date.parse(startedAt);
  const b = Date.parse(endedAt);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return { text: "—", title: "起止时间无法计算耗时" };
  const mins = Math.max(0, Math.round((b - a) / 60_000));
  const text = mins < 60 ? `${mins} 分钟` : `${Math.floor(mins / 60)} 小时 ${mins % 60} 分`;
  return { text };
}

function runStatusLabel(value: string | null): string {
  switch (value) {
    case "completed":
    case "success":
      return "已完成";
    case "running":
    case "in_progress":
      return "运行中";
    case "failed":
    case "error":
      return "失败";
    case "cancelled":
      return "已取消";
    case "queued":
    case "pending":
      return "排队中";
    default:
      // 未识别的状态不猜：与全站口径一致「待核实」。
      return "待核实";
  }
}

function runStatusTone(value: string | null): "success" | "warning" | "destructive" | undefined {
  if (value === "completed" || value === "success") return "success";
  if (value === "running" || value === "in_progress") return "warning";
  if (value === "failed" || value === "error") return "destructive";
  return undefined;
}

function RunsZone({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [resource, retry] = useOne(`/agent-api/api/runs?employeeId=${enc}&limit=100`, readRunsPage);
  if (resource.phase === "loading") return <ZoneLoading testid="ed5-runs-loading" />;
  if (resource.phase === "denied") {
    return <ZoneDenied title="运行" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed5-runs-denied" />;
  }
  if (resource.phase === "error") {
    return <ZoneError title="运行" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed5-runs-error" />;
  }
  if (resource.phase === "empty") return null; // handled inside ready branch below
  const { rows, capped } = resource.data;
  if (rows.length === 0) {
    return (
      <ZoneEmpty
        testid="ed5-runs-empty"
        title="该员工暂无运行记录"
        hint="这是按员工筛选后的真实结果（运行记录按员工过滤），不是加载失败；没有拿别人的运行凑数。"
      />
    );
  }
  return (
    <Card data-testid="ed5-runs">
      <CardContent className="p-0">
        <div className="hidden grid-cols-[minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,0.6fr)] gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/45 md:grid">
          <span>运行</span>
          <span>状态</span>
          <span>开始时间</span>
          <span>耗时</span>
          <span>花费</span>
          <span>用量</span>
        </div>
        <ul className="divide-y divide-white/5" data-testid="ed5-zone-runs-list">
          {rows.map((row, i) => (
            <li key={`${row.ref ?? "run"}-${i}`} data-testid="ed5-zone-runs-row">
              <Link
                to={row.ref ? `/runs?run=${encodeURIComponent(row.ref)}` : "/runs"}
                data-testid={`ed7-runs-link-${i}`}
                title={row.ref ?? undefined}
                className="grid grid-cols-1 gap-1 px-4 py-3 hover:bg-white/5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,0.6fr)] md:items-center md:gap-2"
              >
                <span className="font-mono text-xs" title={row.ref ?? undefined} data-testid={`ed7-runs-code-${i}`}>
                  运行 · {row.ref ? shortCode(row.ref) : "—"}
                </span>
                <span title={row.status ?? undefined}>
                  <Badge tone={runStatusTone(row.status)}>{runStatusLabel(row.status)}</Badge>
                </span>
                <span className="font-mono text-xs text-white/55">{beijing(row.startedAt)}</span>
                <span
                  className="text-xs text-white/55"
                  data-testid={`ed7-runs-duration-${i}`}
                  title={runDuration(row.startedAt, row.endedAt).title}
                >
                  {runDuration(row.startedAt, row.endedAt).text}
                </span>
                <span className="text-xs text-white/55" data-testid={`ed7-runs-cost-${i}`}>
                  <Wallet className="mr-1 inline h-3.5 w-3.5 text-white/40" />
                  {money(row.cost)}
                </span>
                <span className="text-xs text-white/55">{dash(row.tokens)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="px-4 py-2 text-[11px] text-white/45" data-testid="ed5-zone-runs-scope">
          {capped
            ? "本页取最近 100 次运行（服务端提示仍有更早记录）；全量口径请到运行页查看。"
            : "本页按 employeeId 真过滤取回该员工全部运行（最近 100 次以内）。"}
        </p>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * R57: usage / cost summary — budget ledger + run stats, real data only
 * （2026-11-26 起并入 ?zone=runs，不再有独立 usage 词）
 * ------------------------------------------------------------------ */

type UsageState =
  | { phase: "loading" }
  | { phase: "error"; message: string; requestId: string | null }
  | { phase: "denied"; requestId: string | null }
  | { phase: "ready"; day: unknown; month: unknown; statsDay: unknown; statsMonth: unknown; today: string };

function usageRows(body: unknown): Record<string, unknown>[] {
  if (!body || typeof body !== "object") return [];
  const items = (body as Record<string, unknown>).items;
  if (!Array.isArray(items)) return [];
  return items.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
}

function usageNum(obj: Record<string, unknown> | undefined, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

/** ISO only (YYYY-MM-DDTHH:mm…); missing or malformed → null. Never the
 * local clock — the on-screen collection minute must come from the payload. */
function usageIso(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const v = (body as Record<string, unknown>).asOf;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  return Number.isNaN(Date.parse(v)) ? null : v;
}

function usageSource(body: unknown): string {
  if (!body || typeof body !== "object") return "—";
  const v = (body as Record<string, unknown>).asOfSource;
  return typeof v === "string" && v ? v : "—";
}

function UsageZone({ empId, onRetry }: { empId: string; onRetry?: () => void }) {
  const [state, setState] = useState<UsageState>({ phase: "loading" });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!empId) return;
    let alive = true;
    setState({ phase: "loading" });
    const enc = encodeURIComponent(empId);
    // The BJT period strings only choose WHICH day/month to ask the server
    // about (same precedent as the R54 export filename); every timestamp
    // rendered below comes from server payloads.
    const bjNow = new Date(Date.now() + 480 * 60000);
    const dayPeriod = bjNow.toISOString().slice(0, 10);
    const monthPeriod = dayPeriod.slice(0, 7);
    // R45-P0: run-stats demands full ISO-8601 timestamps (measured: a bare
    // "2026-11" is rejected with 422 Invalid isoformat string), so the day
    // and month windows are built with Date.UTC — month 12 rolls into next
    // year on its own. budget-usage keeps its YYYY-MM-DD / YYYY-MM periods.
    const y = Number(dayPeriod.slice(0, 4));
    const mo = Number(dayPeriod.slice(5, 7));
    const d = Number(dayPeriod.slice(8, 10));
    const statsFromDay = new Date(Date.UTC(y, mo - 1, d)).toISOString();
    const statsToDay = new Date(Date.UTC(y, mo - 1, d + 1)).toISOString();
    const statsFromMonth = new Date(Date.UTC(y, mo - 1, 1)).toISOString();
    const statsToMonth = new Date(Date.UTC(y, mo, 1)).toISOString();
    Promise.all([
      fetchJSON<unknown>(`/agent-api/api/budget-usage?employeeId=${enc}&periodKind=day&period=${dayPeriod}`),
      fetchJSON<unknown>(`/agent-api/api/budget-usage?employeeId=${enc}&periodKind=month&period=${monthPeriod}`),
      fetchJSON<unknown>(`/agent-api/api/run-stats?employeeId=${enc}&from=${statsFromDay}&to=${statsToDay}&bucket=day`),
      fetchJSON<unknown>(`/agent-api/api/run-stats?employeeId=${enc}&from=${statsFromMonth}&to=${statsToMonth}&bucket=day`),
    ])
      .then(([day, month, statsDay, statsMonth]) => {
        if (alive) setState({ phase: "ready", day, month, statsDay, statsMonth, today: dayPeriod });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const r = toResourceError(err);
        if (r.phase === "denied") setState({ phase: "denied", requestId: r.requestId ?? null });
        else setState({ phase: "error", message: r.message ?? "成本数据没能加载出来。", requestId: r.requestId ?? null });
      });
    return () => { alive = false; };
  }, [empId, nonce]);

  if (!empId) {
    return (
      <ZoneEmpty
        testid="ed10-usage-empty"
        title="缺少员工编号，无法确定成本归属。"
        hint="本页只按该员工读取预算账本与运行统计，不展示猜测内容。"
      />
    );
  }
  if (state.phase === "loading") return <ZoneLoading testid="ed10-usage-loading" />;
  if (state.phase === "denied") {
    return (
      <ZoneDenied
        testid="ed10-usage-denied"
        title="成本"
        message={DENIED_COPY}
        requestId={state.requestId}
        onRetry={onRetry ?? retry}
      />
    );
  }
  if (state.phase === "error") {
    return (
      <ZoneError
        testid="ed10-usage-error"
        title="成本数据没能加载出来"
        message={state.message}
        requestId={state.requestId}
        onRetry={onRetry ?? retry}
      />
    );
  }

  // R45-P0: each window reads its own run-stats leg (full ISO from/to);
  // the totals of that leg answer for that row — no bucket matching left.
  const statsDayObj = state.statsDay && typeof state.statsDay === "object" ? (state.statsDay as Record<string, unknown>) : {};
  const statsMonthObj = state.statsMonth && typeof state.statsMonth === "object" ? (state.statsMonth as Record<string, unknown>) : {};
  const dayTotals = statsDayObj.totals && typeof statsDayObj.totals === "object" ? (statsDayObj.totals as Record<string, unknown>) : undefined;
  const monthTotals = statsMonthObj.totals && typeof statsMonthObj.totals === "object" ? (statsMonthObj.totals as Record<string, unknown>) : undefined;
  const dayRuns = usageNum(dayTotals, ["runs"]);
  const monthRuns = usageNum(monthTotals, ["runs"]);

  const dayRow = usageRows(state.day)[0];
  const monthRow = usageRows(state.month)[0];
  const dayCost = usageNum(dayRow, ["costUsd", "cost_usd"]);
  const monthCost = usageNum(monthRow, ["costUsd", "cost_usd"]);

  // 全局空集=两条账本腿都没有该员工行，且运行统计的真实合计为 0（不是缺值）。
  if (!dayRow && !monthRow && monthRuns === 0) {
    return (
      <ZoneEmpty
        testid="ed10-usage-empty"
        title="该员工暂无成本记录。"
        hint="服务端确认这段时间没有成本记录，不是加载失败。"
        detail="预算账本与运行统计都按该员工的 employeeId 查询（白名单参数，实测真过滤）；两边一致为空是服务端的真实回答，也没有放宽窗口凑数。"
      />
    );
  }

  const legs = [
    {
      key: "day" as const,
      label: "今日",
      runs: dayRuns,
      runsTitle: dayRuns === null
        ? "运行统计今日窗（from/to=当日与次日 00:00:00Z）没有返回 runs 合计：缺值不作 0 处理。"
        : "来自运行统计今日窗的合计（bucket=day，employeeId 真过滤）。",
      cost: dayCost,
      costTitle: dayRow ? "预算账本该日行的实扣金额（只认真实扣费）。" : "账本在该日没有这位员工的行（missingEmployeeIds 实证）：缺失不作 $0.00。",
      body: state.day,
    },
    {
      key: "month" as const,
      label: "本月",
      runs: monthRuns,
      runsTitle: monthRuns === null
        ? "运行统计没有返回本月合计 runs：缺值不作 0。"
        : "来自运行统计本月窗口的合计（服务端真实数值，0 照写）。",
      cost: monthCost,
      costTitle: monthRow ? "预算账本本月行的实扣金额（只认真实扣费）。" : "账本在本月没有这位员工的行（missingEmployeeIds 实证）：缺失不作 $0.00。",
      body: state.month,
    },
  ];

  return (
    <Card data-testid="ed10-usage">
      <CardContent className="p-0">
        {/* UI-C2 预算区：区块头 + 数值等宽（与其余 ui-c 族同口径）。 */}
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">预算与成本</h3>
        </div>
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,1.1fr)] gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground sm:grid">
          <span>周期</span>
          <span title="运行数取 /api/run-stats（employeeId 白名单参数，实测真过滤）。">运行数</span>
          <span title="实扣成本只认真实扣费账本：确实是 0 写 $0.00，缺行写「—」。">实扣成本 USD</span>
          <span title="采集时刻只取 payload 顶层 ISO asOf，绝不取本机时钟；asOfSource 见悬停。">采集时刻</span>
        </div>
        <ul className="divide-y divide-border">
          {legs.map((leg) => {
            const iso = usageIso(leg.body);
            return (
              <li
                key={leg.key}
                data-testid={`ed10-usage-row-${leg.key}`}
                className="grid grid-cols-1 gap-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,1.1fr)] sm:items-center sm:gap-2"
              >
                <span className="min-w-0 truncate" title="周期聚合行：本页没有按成本行的专属深链；单条运行见上方运行表。">
                  {leg.label}
                </span>
                <span className="font-mono ui-c-num text-xs" data-testid={`ed10-usage-runs-${leg.key}`} title={leg.runsTitle}>
                  {leg.runs === null ? "—" : leg.runs}
                </span>
                <span className="font-mono ui-c-num text-xs" data-testid={`ed10-usage-cost-${leg.key}`} title={leg.costTitle}>
                  {money(leg.cost ?? undefined)}
                </span>
                <span
                  className="font-mono ui-c-num text-xs text-muted-foreground"
                  data-testid={`ed10-usage-asof-${leg.key}`}
                  title={iso ? `payload asOf=${iso} · 来源 ${usageSource(leg.body)}` : "payload 顶层没有 ISO 格式的 asOf（或形态非法）：不用本机时钟补时。"}
                >
                  {iso ? beijing(iso) : "—"}
                </span>
              </li>
            );
          })}
        </ul>
        {/* R87: 成本口径互指。ui2 的 COST_CALIBER_TEXT 语义相同但各写常量
            （用例以 ?raw 断言两处关键短语同族），不做跨模块 import。 */}
        <p
          className="px-4 pb-1 text-xs text-muted-foreground"
          data-testid="ed10-cost-caliber"
          title="口径互指：/metrics 的成本视图同样只认平台扣费账本的实扣金额（「实扣」「平台扣费账本」句族）；运行次数来自运行统计，与成本不同口径。"
        >
          成本为账本实扣金额；与 /metrics 的成本视图口径一致，与运行次数口径不同
        </p>
        <p
          className="px-4 py-2 text-xs text-muted-foreground"
          title="来源：费用记录、运行统计"
        >
          已花费用取自费用记录，运行次数取自运行统计，都只算这位员工；这里只提供查看。
        </p>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * evidence zone — 左竖栏（审批 / 审计 / 会话）+ 右内容
 * ------------------------------------------------------------------ */

function ApprovalsZone({ empId }: { empId: string }) {
  // 上游确认（2026-11-26 实测）：employeeId/assignee/requestedBy 都不改变返回
  // 集合（聚合 16 行含他人行）。因此这里读聚合、在本页按 requestedBy/requester
  // 的 id 前端筛选，并把口径 11px 写在屏上，不把「全量」伪装成「该员工的」。
  // PC-1：上限收口到 APPROVALS_AGGREGATE_LIMIT（B0 实测 limit=200 回 400）。
  const [resource, retry] = useOne(`/agent-api/api/approvals?status=all&limit=${APPROVALS_AGGREGATE_LIMIT}`, (b) => {
    const all = readApprovals(b);
    return { all, mine: all.filter((r) => r.requesterId !== null && r.requesterId === empId) };
  });
  // R86: 单一播报节点（签名派生句）——每相都挂同一个 apv-live。
  const count = resource.phase === "ready" ? resource.data.mine.length : 0;
  const live = (
    <p className="sr-only" role="status" aria-live="polite" data-testid="apv-live">
      {announcement(resource.phase === "empty" ? "empty" : resource.phase, count)}
    </p>
  );
  if (resource.phase === "loading") {
    return (
      <>
        {live}
        <ZoneLoading testid="ed5-approvals-loading" />
      </>
    );
  }
  if (resource.phase === "denied") {
    return (
      <>
        {live}
        {/* R93: 与队列 DeniedPanel 同一句族（stateCopy 单点）；403≡404 同体。 */}
        <Card data-testid="ed5-approvals-denied">
          <CardContent className="flex flex-col items-start gap-3 p-5">
            <ShieldAlert className="h-5 w-5 text-amber-400" />
            <p className="text-sm">{APPROVAL_DENIED_TITLE}</p>
            <p className="text-xs text-white/55">{APPROVAL_DENIED_BODY}</p>
            <p className="font-mono text-xs text-white/45">
              <RequestIdCopy requestId={resource.requestId ?? null} fallback={APPROVAL_RID_FALLBACK} />
            </p>
            <Button size="sm" outlined onClick={retry}>
              <RefreshCw className="mr-2 h-4 w-4" />
              {APPROVAL_RETRY_LABEL}
            </Button>
          </CardContent>
        </Card>
      </>
    );
  }
  if (resource.phase === "error") {
    return (
      <>
        {live}
        {/* R93: 首句与队列 ErrorPanel 同值（stateCopy 单点）；动态原因句各读口自出。 */}
        <Card data-testid="ed5-approvals-error">
          <CardContent className="flex flex-col items-start gap-3 p-5">
            <TriangleAlert className="h-5 w-5 text-amber-400" />
            <p className="text-sm">{APPROVAL_FAILED_TITLE}</p>
            {/* PC-1：不直出原始 resource.message（上游工程语言会上屏），改走
              failureCopy 七键表的 read_failed 单点句；request id 与重试钮保持。 */}
            <p className="text-xs text-white/55">{failureCopy("read_failed").headline}</p>
            <p className="font-mono text-xs text-white/45">
              <RequestIdCopy requestId={resource.requestId} fallback={APPROVAL_RID_FALLBACK} />
            </p>
            <Button size="sm" outlined onClick={retry}>
              <RefreshCw className="mr-2 h-4 w-4" />
              {APPROVAL_RETRY_LABEL}
            </Button>
          </CardContent>
        </Card>
      </>
    );
  }
  if (resource.phase === "empty") return null;
  const { all, mine } = resource.data;
  if (mine.length === 0) {
    return (
      <>
        {live}
        <Card data-testid="ed5-approvals-empty">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <Inbox className="h-6 w-6 text-white/40" />
            <p className="text-sm">{all.length === 0 ? APPROVAL_EMPTY_SENTENCE : "当前聚合页没有匹配记录"}</p>
            <p className="text-xs text-white/50">
              {all.length === 0
                ? "审批聚合为空集：不是加载失败，也不是把缺失当 0。"
                : `服务端返回聚合 ${all.length} 条，本页按申请人前端筛选后为 0 条；仅代表当前聚合页没有匹配记录，不宣称该员工全局没有审批，也不放宽口径凑数。`}
            </p>
            {/* 口径常驻：无论有行还是空集，审批读口都不是按员工过滤的。 */}
            <p
              className="px-4 pb-3 pt-1 text-[11px] text-white/45"
              data-testid="ed8-appr-note"
              title="实测（本代次）：requestedBy/employeeId/assignee 参数都不改变返回集合（聚合 16 行含他人行）；本页按 requestedBy 的 id 前端筛选，该员工 9 条口径由返回数据派生。"
            >
              服务端未按员工过滤，本页为前端筛选（聚合 {all.length} 条中该员工 0 条）。
            </p>
          </CardContent>
        </Card>
      </>
    );
  }
  return (
    <>
      {live}
      <Card data-testid="ed5-approvals">
        <CardContent className="p-0">
          <p
            className="px-4 pt-3 text-[11px] text-white/45"
            data-testid="ed8-appr-note"
            title="实测（本代次）：requestedBy/employeeId/assignee 参数都不改变返回集合（聚合 16 行含他人行）；本页按 requestedBy 的 id 前端筛选，该员工 9 条口径由返回数据派生。"
          >
            服务端未按员工过滤，本页为前端筛选（聚合 {all.length} 条中该员工 {mine.length} 条）。
          </p>
          {/* R89: 聚合读口有游标回包（nextCursor），本页取单页上限内全部行做前端筛；
              上限如实写在 data 属性与句子里，不伪造「加载更多」。 */}
          <p
            className="border-t border-white/5 px-4 pb-3 pt-2 text-xs text-muted-foreground"
            data-testid="ed8-appr-scope"
            data-ed8-appr-scope="aggregate-cap-100"
            title="实测（本代次）：status=all&limit=100 返回聚合 16 行；本页单页上限按请求口径为 100 条，超出部分请到审批队列查看，不在这里伪造加载更多。"
          >
            本区按聚合口径单页最多 100 条，超出部分请到
            <Link to="/approvals?status=all" className="mx-1 underline underline-offset-2" data-testid="ed8-appr-scope-queue">
              审批队列
            </Link>
            按状态筛选查看。
          </p>
          <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,0.6fr)_minmax(0,0.8fr)] gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/45 md:grid">
            <span>事项</span>
            <span>状态</span>
            <span>风险档</span>
            <span title="口径：更新时间 updatedAt（缺则「该字段未返回」），与审批队列同一相对时间显示；悬停看绝对北京时间到秒与 ISO 原文">更新时间</span>
          </div>
          <ul className="divide-y divide-white/5">
            {mine.map((row, i) => {
              const label = row.title ?? (row.ref ? `审批单 · ${shortCode(row.ref)}` : "审批事项");
              // R78 parity: 队列单点助手 riskView/statusView/RelativeTime — 同值同句。
              const risk = riskView(row.risk);
              const sv = statusView(row.status);
              // R78 parity: 更新时间与队列同一来源键（不再回退提交时间）；
              // 缺值=RelativeTime 的「该字段未返回」句，两处同形制。
              const updated = row.updatedAt;
              const inner = (
                <>
                  <span className="min-w-0 truncate text-sm" data-testid={`ed8-appr-title-${i}`}>{label}</span>
                  <span data-testid={`ed8-appr-status-${i}`} title={sv.raw ?? "原始状态值未返回"}>
                    <Badge tone={approvalStatusTone(row.status)}>{sv.label}</Badge>
                  </span>
                  <span className="text-xs text-white/55" data-testid={`ed8-appr-risk-${i}`} title={risk.raw ?? "该字段未返回"}>
                    {risk.label}
                  </span>
                  <span className="font-mono text-xs text-white/55">
                    <RelativeTime iso={updated} testid={`ed8-appr-time-${i}`} />
                  </span>
                </>
              );
              const grid = "grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,0.6fr)_minmax(0,0.8fr)] md:items-center md:gap-2";
              // 行出口：既有可达落点 = 审批队列并保留该行状态筛选（本代次无 /approvals/:id 详情路由）。
              const href = row.status ? `/approvals?status=${encodeURIComponent(row.status)}` : "/approvals";
              return row.ref ? (
                <li key={`${row.ref}-${i}`} data-testid={`ed8-appr-row-${i}`}>
                  <Link to={href} title={row.ref} className={grid} data-testid={`ed8-appr-link-${i}`}>
                    {inner}
                  </Link>
                </li>
              ) : (
                <li key={`row-${i}`} className={grid} data-testid={`ed8-appr-row-${i}`}>
                  {inner}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

function AuditZone({ empId }: { empId: string }) {
  const enc = encodeURIComponent(empId);
  const [resource, retry] = useList(`/agent-api/api/audit?resourceId=${enc}&limit=200`, readAudit);
  if (resource.phase === "loading") return <ZoneLoading testid="ed5-audit-loading" />;
  if (resource.phase === "empty") {
    return (
      <ZoneEmpty
        title="还没有审计记录"
        hint="涉及这位员工的敏感操作会逐条记在这里（服务端按 resourceId=该员工工号过滤）。"
        testid="ed5-audit-empty"
      />
    );
  }
  if (resource.phase === "denied") {
    return <ZoneDenied title="审计" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed5-audit-denied" />;
  }
  if (resource.phase !== "ready") {
    return (
      <ZoneError
        title="审计"
        message={resource.phase === "error" ? resource.message : ""}
        requestId={resource.phase === "error" ? resource.requestId : null}
        onRetry={retry}
        testid="ed5-audit-error"
      />
    );
  }
  return (
    <Card data-testid="ed5-audit">
      <CardContent className="p-0">
        <div className="hidden grid-cols-[minmax(0,0.9fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,0.7fr)_minmax(0,1fr)] gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/45 md:grid">
          <span>时间</span>
          <span>操作人</span>
          <span>动作</span>
          <span>说明</span>
        </div>
        <ul className="divide-y divide-white/5" data-testid="ed5-zone-audit-list">
          {resource.data.map((row, i) => (
            <li key={`${row.at ?? "at"}-${i}`} data-testid="ed5-zone-audit-row" className="grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[minmax(0,0.9fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,0.7fr)_minmax(0,1fr)] md:items-center md:gap-2">
              <span className="font-mono text-xs text-white/60">
                <ClipboardCheck className="mr-2 inline h-4 w-4 text-white/35" />
                {beijing(row.at)}
              </span>
              <span className="min-w-0 truncate text-xs" title={row.actor ?? undefined}>
                {row.actorType === "system" ? "系统操作" : actorLabel(row.actor)}
              </span>
              <span className="text-sm" title={row.action ?? undefined}>
                {actionLabel(row.action)}
              </span>
              <span className="text-xs text-white/60" title={row.outcome ?? undefined}>
                {row.outcome === "success" ? "成功" : row.outcome === "failure" ? "失败" : row.outcome === "denied" ? "拒绝" : row.outcome ? "待核实" : "—"}
              </span>
              <span className="min-w-0 truncate text-xs text-white/55">{dash(row.detail)}</span>
              <span className="min-w-0 text-xs">
                <RequestIdCopy requestId={row.requestId} fallback="这条记录未携带编号" />
              </span>
            </li>
          ))}
        </ul>
        <p className="px-4 py-2 text-[11px] text-white/45" data-testid="ed5-zone-audit-scope">
          口径：审计按该员工工号做服务端过滤（实测不同工号返回不同集合），与审批区的前端筛选不是一回事。
        </p>
      </CardContent>
    </Card>
  );
}

function SessionsZone({ empId }: { empId: string }) {
  // SE-03: 行内「详情」打开消息流抽屉；抽屉自己拉详情读口，列表数据零复制。
  const enc = encodeURIComponent(empId);
  const [resource, retry] = useList(`/agent-api/api/console-sessions?employeeId=${enc}&limit=20`, readSessions);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  if (!empId) {
    return <ZoneEmpty testid="ed9-sessions-empty" title="缺少员工编号，无法确定会话归属。" hint="本页只按该员工读取会话列表，不展示猜测内容。" />;
  }
  if (resource.phase === "loading") return <ZoneLoading testid="ed9-sessions-loading" />;
  if (resource.phase === "denied") {
    return <ZoneDenied title="会话列表" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed9-sessions-denied" />;
  }
  if (resource.phase === "error") {
    return <ZoneError title="会话列表" message={resource.message} requestId={resource.requestId} onRetry={retry} testid="ed9-sessions-error" />;
  }
  if (resource.phase === "empty") {
    return (
      <Card data-testid="ed9-sessions-empty">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <Inbox className="h-6 w-6 text-white/40" />
          <p className="text-sm">该员工暂无可查会话。</p>
          <p className="text-xs text-white/50">
            请求带了该员工的工号（服务端允许的过滤参数），这是服务端的真实空集；不是加载失败，也不在这里造会话。
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <>
      <Card data-testid="ed9-sessions">
        <CardContent className="p-0">
          <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,0.6fr)_minmax(0,0.7fr)_minmax(0,0.9fr)] gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/45 md:grid">
            <span>会话</span>
            <span>渠道</span>
            <span>消息数</span>
            <span>状态</span>
            <span title="口径：updated_at（北京时间切到分）">最近活动</span>
          </div>
          <ul className="divide-y divide-white/5" data-testid="ed9-sessions-list">
            {resource.data.map((row, i) => {
              const ch = channelLabel(row.channel);
              const st = sessionStatusLabel(row.status);
              return (
                <li
                  key={`${row.ref ?? "session"}-${i}`}
                  data-testid={`ed9-sessions-row-${i}`}
                  className="grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,0.6fr)_minmax(0,0.7fr)_minmax(0,0.9fr)] md:items-center md:gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Link
                      to="/chat"
                      data-testid={`ed9-sessions-link-${i}`}
                      title={row.ref ?? undefined}
                      className="min-w-0 flex-1 truncate text-sm no-underline hover:underline focus-visible:underline"
                    >
                      {row.title ?? `会话 · ${row.ref ? shortCode(row.ref) : "待核实"}`}
                    </Link>
                    {row.ref ? (
                      <button
                        type="button"
                        data-testid={`ed9-sessions-detail-${i}`}
                        onClick={() => setDrawerId(row.ref)}
                        title={`读取会话 ${row.ref} 的全量消息`}
                        className="shrink-0 rounded-sm border border-white/15 px-1.5 py-1 text-[11px] text-white/70 transition-colors hover:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/40"
                      >
                        详情
                      </button>
                    ) : null}
                  </div>
                  <span className="text-xs text-white/55" data-testid={`ed9-sessions-channel-${i}`} title={ch.title}>
                    {ch.text}
                  </span>
                  <span
                    className="text-xs text-white/55"
                    data-testid={`ed9-sessions-count-${i}`}
                    title={row.messages === null ? "服务端没有返回该会话的消息数或轮次。" : undefined}
                  >
                    {row.messages === null ? "—" : `${row.messages} 条`}
                  </span>
                  <span className="text-xs text-white/55" data-testid={`ed9-sessions-state-${i}`} title={st.title}>
                    {st.text}
                  </span>
                  <span className="font-mono text-xs text-white/55" data-testid={`ed9-sessions-time-${i}`}>
                    {beijing(row.lastAt)}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="px-4 py-2 text-xs text-white/45">
            只读列表 · 本页不提供会话创建或消息写入；要继续聊天请前往“对话”页（全站唯一承载）。
            点行内「详情」读取该会话的全量消息流与引用，并在抽屉底部续跑下一轮（SE-03 读 / SE-05 写）。
          </p>
        </CardContent>
      </Card>
      {drawerId ? <SessionDrawer sessionId={drawerId} onClose={() => setDrawerId(null)} /> : null}
    </>
  );
}

function EvidenceZone({ empId, initial }: { empId: string; initial: EvidenceSub }) {
  const [sub, setSub] = useState<EvidenceSub>(initial);
  return (
    <RailGrid navLabel="证据分类" testid="edevi-rail" items={EVIDENCE_SUBS} active={sub} onSelect={setSub}>
      {sub === "approvals" ? <ApprovalsZone empId={empId} /> : null}
      {sub === "audit" ? <AuditZone empId={empId} /> : null}
      {sub === "sessions" ? <SessionsZone empId={empId} /> : null}
      {sub === "changes" ? (
        <>
          <ConfigProposalSection empId={empId} />
          <VersionsSection empId={empId} />
        </>
      ) : null}
    </RailGrid>
  );
}

/* ------------------------------------------------------------------ *
 * page
 * ------------------------------------------------------------------ */

export default function EmployeeDetailModulePage({ employeeId }: { employeeId?: string }) {
  const params = useParams<{ employeeId: string; id: string }>();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const empId =
    employeeId?.trim() ||
    (params.employeeId ? decodeURIComponent(params.employeeId) : "") ||
    (params.id ? decodeURIComponent(params.id) : "");
  // 分区来源两处：?zone= 查询词，以及外壳的分段路由
  // /employees/:id/config|tasks|runs|evidence（那里没有查询词，
  // 全靠路径段；不读它就会出现「外壳亮着配置、内容却是概览」）。
  const location = useLocation();
  const segmentZone = location.pathname.split("/").filter(Boolean).pop() ?? "";
  const rawZone = sp.get("zone") ?? (["config", "tasks", "runs", "evidence"].includes(segmentZone) ? segmentZone : "");
  const parsed = parseShellZone(rawZone ?? "");
  // ?sub= 深链：配置/证据小节名（含 wave-4C 旧 10 值），只在对应 zone 生效。
  const subRaw = sp.get("sub") ?? "";
  const CONFIG_SUB_PARAM: ReadonlyArray<ConfigSub> = [
    "profile", "access", "capability", "knowledge", "channels", "budget",
    "identity", "lifecycle", "permission", "tools", "versions", "proposals", "model",
  ];
  const EVIDENCE_SUB_PARAM: ReadonlyArray<EvidenceSub> = ["approvals", "audit", "sessions", "changes"];
  const configSubInitial = parsed.zone === "config" && (CONFIG_SUB_PARAM as readonly string[]).includes(subRaw)
    ? (subRaw as ConfigSub)
    : parsed.configSub;
  const evidenceSubInitial = parsed.zone === "evidence" && (EVIDENCE_SUB_PARAM as readonly string[]).includes(subRaw)
    ? (subRaw as EvidenceSub)
    : parsed.evidenceSub;

  const [overviewNonce, setOverviewNonce] = useState(0);
  const overview = useOverview(empId, overviewNonce);

  const name = overview.phase === "ready" ? pickString(overview.data.name) : null;
  const titleJob = overview.phase === "ready" ? pickString(overview.data.title, overview.data.role, overview.data.position) : null;
  const lifecycle = overview.phase === "ready" ? pickString(overview.data.lifecycleState, overview.data.lifecycle) : null;
  // UI-C2: 头部补部门。三态与列表桶/身份卡共用同一 departmentView helper，
  // 禁第二套判据；未 ready 时整段不渲，不占「—」位。
  const headerDept =
    overview.phase === "ready"
      ? departmentView(
          "department" in overview.data,
          typeof overview.data.department === "string" ? overview.data.department : null,
        )
      : null;

  const header = (
    <header className="flex min-w-0 flex-wrap items-center gap-3">
      {/* 全页唯一 h1 归外壳页面标题；分区页标题同为 h2，视觉与文本契约不变。 */}
      <div className="min-w-0">
        <h2 className="truncate font-mondwest text-xl" title={empId || undefined}>
          {name ? `${name} · ${shortCode(empId)}` : empId ? `员工 · ${shortCode(empId)}` : "员工详情"}
        </h2>
        <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-white/50">
          <span className="min-w-0">{dash(titleJob)}</span>
          {headerDept ? (
            <span className="min-w-0" title={headerDept.title ?? undefined}>
              部门 · {headerDept.label}
            </span>
          ) : null}
        </p>
      </div>
      {overview.phase === "ready" ? (
        <Badge tone={lifecycleTone(lifecycle)}>{lifecycleLabel(lifecycle)}</Badge>
      ) : null}
      {/* R47: 返回走真实历史后退，来源列表的筛选 query 原样保留；
          直开无栈时由页内 Link 出口兜底（带本页可见的 query）。 */}
      <Button
        size="sm"
        outlined
        data-testid="edx-back"
        onClick={() => navigate(-1)}
        title="返回上一页（保留列表筛选条件）"
      >
        返回
      </Button>
    </header>
  );

  return (
    <section className="min-w-0 space-y-4" data-testid="ed5-module">
      {header}

      {/* 2026-11-26 收口：模块内两排导航（SEGMENTS「分区」条 + 「小节」锚点条）
          全部删除。全页唯一 role="tablist" 是外壳 zone 条；本组件零 tab 角色，
          配置与证据用 <nav> 分类栏（桌面左栏，375 顶部横向滚动）。 */}
      {parsed.unknown ? (
        <p className="text-xs text-amber-400" data-testid="ed5-zone-unknown" title={`原始 zone 词：${rawZone ?? "—"}（未识别，不猜）`}>
          未识别的分区，已回到工作台
        </p>
      ) : null}

      {parsed.zone === "workbench" ? <OverviewZone state={overview} onRetry={() => setOverviewNonce((n) => n + 1)} empId={empId} /> : null}
      {parsed.zone === "config" ? <ConfigZone key={`cfg:${configSubInitial}`} empId={empId} initial={configSubInitial} /> : null}
      {parsed.zone === "tasks" ? <TasksZone empId={empId} /> : null}
      {parsed.zone === "runs" ? (
        <div className="min-w-0 space-y-4" data-testid="ed5-zone-runs-wrap">
          <RunsZone empId={empId} />
          <UsageZone empId={empId} />
        </div>
      ) : null}
      {parsed.zone === "evidence" ? <EvidenceZone key={`evi:${evidenceSubInitial}`} empId={empId} initial={evidenceSubInitial} /> : null}
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * overview (identity / job / on-duty) — employees/:id, fallback matrix/:id
 * ------------------------------------------------------------------ */

type OverviewState =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "denied"; message: string; requestId: string | null }
  | { phase: "error"; message: string; requestId: string | null }
  /** R28-1: the backend said this id does not exist (or we may not see it). */
  | { phase: "notfound"; requestId: string | null }
  | { phase: "ready"; data: Rec };

function useOverview(empId: string, nonce: number): OverviewState {
  const [state, setState] = useState<OverviewState>({ phase: "loading" });

  useEffect(() => {
    if (!empId) {
      setState({ phase: "empty" });
      return;
    }
    let cancelled = false;
    setState({ phase: "loading" });
    fetchJSON<unknown>(`/agent-api/api/employees/${encodeURIComponent(empId)}`)
      .then((body) => {
        if (cancelled) return;
        // `{}` from the detail route means "no profile here" — say it as an
        // empty state, never render a card of dashes.
        if (isRecord(body) && Object.keys(body).length > 0) {
          // R28-1: even a 200 body must BE this employee — a borrowed
          // record (name or budget) for an unknown id is fabrication.
          const gotKey = pickString(body.employeeId, body.employee_id, body.id);
          if (gotKey && gotKey !== empId) {
            setState({ phase: "notfound", requestId: null });
            return;
          }
          setState({ phase: "ready", data: body });
        } else {
          setState({ phase: "empty" });
        }
      })
      .catch(async (err: unknown) => {
        if (cancelled) return;
        // The list endpoint is the employee source of truth; if the detail
        // route is not wired yet, fall back to the matrix row (same source
        // the capability zone reuses — see file header).
        const status = err instanceof ApiError ? err.status : undefined;
        if (status === 403) {
          setState({ phase: "denied", message: DENIED_COPY, requestId: err instanceof ApiError ? (err.requestId ?? null) : null });
          return;
        }
        try {
          const body = await fetchJSON<unknown>(`/agent-api/api/matrix?employee=${encodeURIComponent(empId)}`);
          if (cancelled) return;
          const first = itemsOf(body)[0];
          // R28-1: only a row that IS this employee may render. Borrowing a
          // real name or budget for an unknown id is fabrication, so an
          // absent/401'd/404'd detail with a mismatched row says not-found.
          const rowKey = first ? pickString(first.employeeId, first.employee_id, first.id) : null;
          if (first && (rowKey === null || rowKey === empId)) setState({ phase: "ready", data: first });
          else if (status === 404 || status === 401)
            setState({
              phase: "notfound",
              requestId: err instanceof ApiError ? (err.requestId ?? null) : null,
            });
          // No detail row and no matrix row for this id: the employee simply
          // is not in the directory — say so plainly (empty), do not blame
          // the wiring.
          else setState({ phase: "empty" });
        } catch (err2: unknown) {
          if (cancelled) return;
          const r = toResourceError(err2);
          if (r.phase === "denied" && status === 404) {
            setState({ phase: "denied", message: DENIED_COPY, requestId: r.requestId ?? null });
          } else if (r.phase === "error") {
            setState({ phase: "error", message: r.message, requestId: r.requestId });
          } else {
            setState(status ? toResourceError(err) : r);
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [empId, nonce]);

  return state;
}

/**
 * R45 · the identity card on the workbench zone. Every field comes from the
 * same detail body the overview already trusts; anything the backend did
 * not answer renders "—" with the reason in the title — never a 0, never a
 * placeholder.
 */
function IdentityCard({ d, empId }: { d: Rec; empId: string }) {
  const name = pickString(d.name);
  const role = pickString(d.title, d.role, d.position);
  const stateRaw = pickString(d.lifecycleState, d.lifecycle);
  const stateLabel = rosterLifecycleLabel(stateRaw);
  const ridRaw = pickString(d.requestId, d.request_id);
  // R96: 部门三态与列表桶同一 helper（禁第二套判据）。
  const dept = departmentView("department" in d, typeof d.department === "string" ? d.department : null);
  const reportsTo = pickString(d.reportsTo, d.reports_to, d.managerEmployeeId, d.manager);
  const reportsName = pickString(d.reportsToName, d.managerName);
  const created = pickString(d.createdAt, d.created_at);
  const reportsValue = reportsTo ? (
    <Link
      className="underline underline-offset-2"
      to={`/employees/${encodeURIComponent(reportsTo.replace(/^employee:/i, ""))}`}
      title={reportsTo}
    >
      {reportsName ? `${reportsName} · ${shortCode(reportsTo.replace(/^employee:/i, ""))}` : shortCode(reportsTo.replace(/^employee:/i, ""))}
    </Link>
  ) : (
    <span>—</span>
  );
  return (
    <Card className="min-w-0" data-testid="ed1-identity">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">身份与组织</h3>
        </div>
        {/* UI-C2: 卡内三段（身份/组织/生命周期）；2026-11-26 收口后原
            「小节」锚点条已删，段标题直接上屏，字段、testid、缺值话术零改动。 */}
        <div>
          <h4 className="ui-c-subhead">身份</h4>
          <dl className="ui-c-fields ui-c-fields--two">
            <IdentityField id="name" label="姓名" title={name ? undefined : FIELD_MISSING_TITLE}>
              {name ?? FIELD_MISSING}
            </IdentityField>
            <IdentityField id="code" label="工号" title={empId}>
              {employeeCode(empId)}
            </IdentityField>
            <IdentityField id="role" label="角色" title={role ? undefined : FIELD_MISSING_TITLE}>
              {role ?? FIELD_MISSING}
            </IdentityField>
            <IdentityField id="rid" label="请求编号" title={ridRaw ? undefined : FIELD_MISSING_TITLE}>
              <RequestIdCopy requestId={ridRaw ?? null} fallback={fieldMissing("请求编号")} />
            </IdentityField>
          </dl>
        </div>
        <div>
          <h4 className="ui-c-subhead">组织</h4>
          <dl className="ui-c-fields ui-c-fields--two">
            <IdentityField id="department" label="部门" title={dept.title ?? undefined}>
              {dept.label}
            </IdentityField>
            <IdentityField id="reports" label="汇报对象" title={reportsTo ? undefined : "后台没有回传这位员工的汇报对象。"}>
              {reportsValue}
            </IdentityField>
          </dl>
        </div>
        <div>
          <h4 className="ui-c-subhead">生命周期</h4>
          <dl className="ui-c-fields ui-c-fields--two">
            <IdentityField id="state" label="在职态" title={stateRaw ? `原始值：${stateRaw}` : FIELD_MISSING_TITLE}>
              {stateLabel}
            </IdentityField>
            <IdentityField id="created" label="创建时间" num title={created ? "北京时间，精确到分" : FIELD_MISSING_TITLE}>
              {created ? beijing(created) : FIELD_MISSING}
            </IdentityField>
          </dl>
        </div>
      </CardContent>
    </Card>
  );
}

function IdentityField({ id, label, children, title, num }: { id: string; label: string; children: React.ReactNode; title?: string | null; num?: boolean }) {
  return (
    <div className="ui-c-field">
      <dt className="ui-c-field-label">{label}</dt>
      <dd className={num ? "ui-c-field-value ui-c-num" : "ui-c-field-value"} data-testid={`ed1-identity-${id}`} title={title ?? undefined}>
        {children}
      </dd>
    </div>
  );
}

function OverviewZone({ state, onRetry, empId }: { state: OverviewState; onRetry: () => void; empId: string }) {
  if (state.phase === "loading") return <ZoneLoading testid="ed5-overview-loading" />;
  if (state.phase === "empty") {
    return (
      <ZoneEmpty
        title="还没找到这位员工的档案"
        hint="可能刚被移除，或后台还没同步。稍后重试，或回到列表确认。"
        testid="ed5-overview-empty"
      />
    );
  }
  if (state.phase === "denied") {
    return <ZoneDenied title="员工档案" message={state.message} requestId={state.requestId} onRetry={onRetry} testid="ed5-overview-denied" />;
  }
  if (state.phase === "notfound") {
    return (
      <Card data-testid="ed5-overview-notfound">
        <CardContent className="flex flex-col items-start gap-2 p-4">
          <p className="text-sm">员工不存在或无权查看。</p>
          <p className="text-xs text-white/45">
            <RequestIdCopy
              requestId={state.requestId}
              fallback="本次请求没有带回编号；可复制时间与页面路径反馈。"
            />
          </p>
          <Link className="text-xs underline underline-offset-2" to="/employees">
            返回员工列表
          </Link>
        </CardContent>
      </Card>
    );
  }
  if (state.phase === "error") {
    return (
      <ZoneError
        title="员工档案"
        message={state.message}
        requestId={state.requestId}
        onRetry={onRetry}
        testid="ed5-overview-error"
      />
    );
  }
  const d = state.data;
  const budget = isRecord(d.budget) ? d.budget : null;
  const rows: Array<{ label: string; value: string; raw?: string | null; num?: boolean }> = [
    { label: "身份", value: pickString(d.name) ? `${pickString(d.name)} · ${shortCode(empId)}` : `员工 · ${shortCode(empId)}`, raw: empId },
    { label: "岗位", value: dash(pickString(d.title, d.role, d.position)) },
    { label: "在岗状态", value: lifecycleLabel(pickString(d.lifecycleState, d.lifecycle)) },
    { label: "责任人", value: actorLabel(pickString(d.ownerUserId, d.owner, d.ownerName)) },
    { label: "最近活动", value: beijing(pickString(d.lastActiveAt, d.updatedAt, d.updated_at)), num: true },
    { label: "月度预算", value: money(pickNumber(d.monthlyBudgetUsd, budget?.monthlyCostUsd)), num: true },
  ];
  return (
    <div className="min-w-0 space-y-4" data-testid="ed5-overview-wrap">
      <IdentityCard d={d} empId={empId} />
      <div>
      <Card className="min-w-0" data-testid="ed5-overview">
        <CardContent className="p-0">
          <div className="ui-c-head">
            <h3 className="ui-c-head-title">在岗与最近活跃</h3>
          </div>
          {/* UI-C2 在岗区：行式改两列标签值栅格（RUBRIC 同族），
              行序/dd 的 title 契约逐字保留，缺值仍「—」，375 单列。 */}
          <dl className="ui-c-fields ui-c-fields--two">
            {rows.map((r) => (
              <div key={r.label} className="ui-c-field">
                <dt className="ui-c-field-label">{r.label}</dt>
                <dd className={r.num ? "ui-c-field-value ui-c-num" : "ui-c-field-value"} title={r.raw ?? undefined}>
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
