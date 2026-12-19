/**
 * 对外上线面（`/approvals?tab=pending&view=release`）。
 *
 * 3.0：上线面改为**服务端权威**。数据源与写口都是 BFF 实测接口：
 *  - 读口 `GET /agent-api/api/release/overview`：每员工的发布状态（published +
 *    lifecycleState + targets）、五项必过检查（pass/fail/unknown）、生效目标
 *    （active 工位）、发布动作历史（releases）与 asOf。
 *  - 写口 `POST /agent-api/api/release/publish`，体 `{employeeId}`；写门三头
 *    （x-console-write / X-Console-CSRF / Idempotency-Key）沿用仓内其它 BFF
 *    写口的形制（见 `api.ts` setActiveProfile / updateMessagingPlatform）。
 *
 * 2.3 的本地预检规则（usePrecheck 读三件拼结论）就此退役：检查由服务端权威
 * 计算，前端只渲染 pass/fail/unknown 三态；**unknown 同样阻断发布，不得显示
 * 成通过**，也不做任何本地补偿/降级合并冒充服务端结果。
 *
 * 诚实边界不变：一次「配置已保存」永远不说成「已上线」；「已上线」只认服务端
 * published 与发布写口回读；audit.recorded=false 时如实提示审计上报失败及原因，
 * 不假装已审计；releases 读不到时展示失败原因，不拿空列表冒充「没有记录」。
 * 对外上线的回滚写口仍然没有——回滚面板继续如实声明，不造假写口。
 *
 * Oracle P1-③（2026-12-17）：发布是写动作，「发布上线」按钮不再一点就发——
 * 先过共享 ConfirmDialog（与待处理队列的单笔/批量确认同形制），确认后才发
 * POST；取消 / Escape / 点遮罩都不发任何请求。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { fetchJSON } from "@/lib/api";
import { ApiError, errorMessage } from "@/lib/api-error";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { failureCopy } from "@/components/console/failureCopy";
import { ReadStateChip, type ReadPhase } from "@/components/console/StateChips";
import { NOT_LOGGED_IN_COPY, csrfFailureCopy, csrfWriteHeaders } from "@/lib/csrf";
import { rollbackEmployeeVersion, rollbackFailure } from "@/modules/employee-detail/employeeEdits";
import { ReleaseGateCard } from "./PendingCards";

export const RELEASE_OVERVIEW_URL = "/agent-api/api/release/overview";
export const RELEASE_PUBLISH_URL = "/agent-api/api/release/publish";

/* ------------------------------------------------------------------ *
 * overview 回包解析：只认服务端给的字段；缺形不猜，逐段如实降级。
 * ------------------------------------------------------------------ */

type CheckState = "pass" | "fail" | "unknown";

interface ReleaseCheck {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
}

interface ReleaseTarget {
  id: string;
  bindingType: string;
  channel: string;
  externalRef: string;
  status: string;
}

interface ReleaseEmployeeRow {
  employeeId: string;
  name: string;
  title: string;
  lifecycleState: string;
  published: boolean;
  currentVersionId: string | null;
  currentVersionNo: number | null;
  checks: ReleaseCheck[];
  targets: ReleaseTarget[];
}

interface ReleaseEventRow {
  eventId: string | null;
  occurredAt: string | null;
  actorType: string | null;
  actorId: string | null;
  responsibleHumanId: string | null;
  action: string;
  employeeId: string | null;
  employeeVersionRef: string | null;
  beforeLifecycleState: string | null;
  afterLifecycleState: string | null;
}

interface ReleaseReleases {
  state: "ok" | "unavailable";
  items: ReleaseEventRow[];
  detail: string | null;
}

interface ReleaseOverview {
  employees: ReleaseEmployeeRow[];
  releases: ReleaseReleases;
  asOf: string | null;
}

type Load<T> =
  | { phase: "loading" }
  | { phase: "ok"; value: T }
  | { phase: "fail"; kind: "login" | "unwired" | "error"; reason: string };

function statusOf(error: unknown): { kind: "login" | "unwired" | "error"; reason: string } {
  const status = (error as { status?: unknown } | null)?.status;
  const reason =
    (error instanceof Error && error.message.trim() !== "" ? error.message.trim() : "") ||
    "这次没能读到发布面数据。";
  if (status === 401) return { kind: "login", reason: "登录态已失效，重新登录后即可读取发布面。" };
  if (status === 403 || status === 404) return { kind: "unwired", reason };
  return { kind: "error", reason };
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function atText(at: string | null): string {
  if (!at) return "记录里没有给出发生时刻";
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) return "记录里没有给出发生时刻";
  return parsed.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
}

const LIFECYCLE_LABEL: Record<string, string> = {
  draft: "草稿",
  onboarding: "入职中",
  active: "在岗",
  paused: "暂停",
  offboarding: "离职中",
  archived: "已归档",
};

function lifecycleText(state: string | null): string {
  if (!state) return "服务端没有给出生命周期";
  return LIFECYCLE_LABEL[state] ?? state;
}

/** 发布事件的动作码 → 中文标签；认不出的码原样展示，不猜。 */
export const RELEASE_EVENT_LABEL: Record<string, string> = {
  "employee.release.published": "发布上线",
  "employee.lifecycle.transitioned": "生命周期切换",
};

function eventActionText(code: string): string {
  return RELEASE_EVENT_LABEL[code] ?? code;
}

/** 检查项 state 只认三态；认不出的值一律按「未能确认」处理，绝不显示成通过。 */
function readCheck(raw: unknown): ReleaseCheck | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const state = str(row.state);
  return {
    key: str(row.key) ?? "",
    label: str(row.label) ?? "（服务端没有给出检查项名称）",
    state: state === "pass" || state === "fail" ? (state as CheckState) : "unknown",
    detail: str(row.detail) ?? "",
  };
}

const CHECK_STATE_LABEL: Record<CheckState, string> = {
  pass: "通过",
  fail: "未通过",
  unknown: "未能确认",
};

function readTarget(raw: unknown): ReleaseTarget | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = str(row.id);
  if (id === null) return null;
  return {
    id,
    bindingType: str(row.bindingType) ?? "",
    channel: str(row.channel) ?? "",
    externalRef: str(row.externalRef) ?? "",
    status: str(row.status) ?? "",
  };
}

function readEmployee(raw: unknown): ReleaseEmployeeRow | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const employeeId = str(row.employeeId);
  // 没有员工 id 的行无法寻址，不猜、不摆。
  if (employeeId === null) return null;
  const versionNo = row.currentVersionNo;
  return {
    employeeId,
    name: str(row.name) ?? employeeId,
    title: str(row.title) ?? "",
    lifecycleState: str(row.lifecycleState) ?? "",
    published: row.published === true,
    currentVersionId: str(row.currentVersionId),
    currentVersionNo:
      typeof versionNo === "number" && Number.isFinite(versionNo) ? versionNo : null,
    checks: (Array.isArray(row.checks) ? row.checks : [])
      .map(readCheck)
      .filter((check): check is ReleaseCheck => check !== null),
    targets: (Array.isArray(row.targets) ? row.targets : [])
      .map(readTarget)
      .filter((target): target is ReleaseTarget => target !== null),
  };
}

function readEvent(raw: unknown): ReleaseEventRow | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const actor = (row.actor ?? null) as Record<string, unknown> | null;
  return {
    eventId: str(row.eventId),
    // 只认 occurredAt；记录里没有就写「没有给出发生时刻」，不拿其它时间冒充。
    occurredAt: str(row.occurredAt),
    actorType: actor === null ? null : str(actor.type),
    actorId: actor === null ? null : str(actor.id),
    responsibleHumanId: str(row.responsibleHumanId),
    action: str(row.action) ?? "",
    employeeId: str(row.employeeId),
    employeeVersionRef: str(row.employeeVersionRef),
    beforeLifecycleState: str(row.beforeLifecycleState),
    afterLifecycleState: str(row.afterLifecycleState),
  };
}

/** 整包不是对象 ⇒ null（上层落失败态）；逐段缺形各自如实降级，不互相掩盖。 */
export function readReleaseOverview(payload: unknown): ReleaseOverview | null {
  if (payload === null || typeof payload !== "object") return null;
  const body = payload as Record<string, unknown>;
  const employees = (Array.isArray(body.employees) ? body.employees : [])
    .map(readEmployee)
    .filter((row): row is ReleaseEmployeeRow => row !== null);

  const relRaw = body.releases;
  const relRec = relRaw !== null && typeof relRaw === "object" ? (relRaw as Record<string, unknown>) : null;
  let releases: ReleaseReleases;
  if (relRec !== null && (relRec.state === "ok" || relRec.state === "unavailable")) {
    releases = {
      state: relRec.state as "ok" | "unavailable",
      items: (Array.isArray(relRec.items) ? relRec.items : [])
        .map(readEvent)
        .filter((row): row is ReleaseEventRow => row !== null),
      detail: str(relRec.detail),
    };
  } else {
    // 没有可用的 releases 段：按「读不到」展示，不拿空列表冒充「没有记录」。
    releases = { state: "unavailable", items: [], detail: "接口返回里没有可用的 releases 段。" };
  }

  return { employees, releases, asOf: str(body.asOf) };
}

function useReleaseOverview(): { state: Load<ReleaseOverview>; reload: () => void } {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<Load<ReleaseOverview>>({ phase: "loading" });
  useEffect(() => {
    let alive = true;
    setState({ phase: "loading" });
    fetchJSON<unknown>(RELEASE_OVERVIEW_URL)
      .then((body) => {
        if (!alive) return;
        const parsed = readReleaseOverview(body);
        if (parsed === null) {
          setState({
            phase: "fail",
            kind: "error",
            reason: "接口返回里没有可解析的发布面数据；不拿空列表冒充。",
          });
          return;
        }
        setState({ phase: "ok", value: parsed });
      })
      .catch((error: unknown) => {
        if (alive) setState({ phase: "fail", ...statusOf(error) });
      });
    return () => {
      alive = false;
    };
  }, [nonce]);
  return { state, reload: () => setNonce((n) => n + 1) };
}

/* ------------------------------------------------------------------ *
 * 发布写口：POST /agent-api/api/release/publish（写门三头 + 幂等键）。
 * ------------------------------------------------------------------ */

interface PublishResponse {
  ok?: boolean;
  employeeId?: string;
  lifecycleState?: string;
  previousLifecycleState?: string | null;
  targets?: unknown[];
  checks?: unknown[];
  audit?: { recorded?: boolean; eventId?: string; reason?: string } | null;
}

type PublishOutcome =
  | {
      kind: "success";
      previousLifecycleState: string | null;
      auditPresent: boolean;
      auditRecorded: boolean;
      auditEventId: string | null;
      auditReason: string | null;
    }
  | { kind: "precheck_failed"; message: string; failures: ReleaseCheck[]; code: string | null; requestId: string | null }
  | { kind: "already_active"; message: string; code: string | null; requestId: string | null }
  | { kind: "not_publishable"; message: string; lifecycleState: string | null; code: string | null; requestId: string | null }
  | { kind: "partial"; message: string; lifecycleState: string | null; upstreamStatus: number | null; code: string | null; requestId: string | null }
  | { kind: "write_unverified"; message: string; observedLifecycleState: string | null; code: string | null; requestId: string | null }
  | { kind: "error"; sentence: string; code: string | null; requestId: string | null };

/** 服务端失败码 → 如实分支；认不出的码落通用错误（简洁中文 + code + rid）。 */
export function parsePublishFailure(cause: unknown): PublishOutcome {
  if (!(cause instanceof ApiError)) {
    return { kind: "error", sentence: errorMessage(cause) || "这次发布没有提交成功。", code: null, requestId: null };
  }
  let rec: Record<string, unknown> = {};
  if (cause.body) {
    try {
      const parsed: unknown = JSON.parse(cause.body);
      if (parsed !== null && typeof parsed === "object") rec = parsed as Record<string, unknown>;
    } catch {
      /* 非 JSON 回包：落通用失败句 */
    }
  }
  const code = str(rec.code);
  const message = str(rec.message) ?? "";
  const requestId = cause.requestId ?? null;
  const csrfCopy = csrfFailureCopy(cause.status, cause.body, requestId);
  const ids = { code, requestId };
  switch (code) {
    case "release.precheck_failed":
      return {
        kind: "precheck_failed",
        message,
        failures: (Array.isArray(rec.failures) ? rec.failures : [])
          .map(readCheck)
          .filter((check): check is ReleaseCheck => check !== null),
        ...ids,
      };
    case "release.already_active":
      return { kind: "already_active", message, ...ids };
    case "release.not_publishable":
      return { kind: "not_publishable", message, lifecycleState: str(rec.lifecycleState), ...ids };
    case "release.publish_partial":
      return {
        kind: "partial",
        message,
        lifecycleState: str(rec.lifecycleState),
        upstreamStatus:
          typeof rec.upstreamStatus === "number" && Number.isFinite(rec.upstreamStatus)
            ? rec.upstreamStatus
            : null,
        ...ids,
      };
    case "release.write_unverified":
      return { kind: "write_unverified", message, observedLifecycleState: str(rec.observedLifecycleState), ...ids };
    default:
      break;
  }
  const sentence = csrfCopy?.sentence ?? (message !== "" ? message : cause.message);
  return { kind: "error", sentence, code, requestId: csrfCopy?.requestId ?? requestId };
}

/* ------------------------------------------------------------------ *
 * 发布按钮的可点性：只认服务端状态，不在本地重算判据。
 * ------------------------------------------------------------------ */

const PUBLISHABLE_STATES = new Set(["draft", "onboarding", "paused"]);

/** null = 可点；否则是给用户看的禁用说明。 */
function publishDisabledReason(emp: ReleaseEmployeeRow): string | null {
  if (emp.published) return "已上线（服务端 published=true），无需重复发布。";
  if (emp.lifecycleState === "active") {
    return "已在岗但没有生效目标；本页发布口只服务 草稿/入职中/暂停 三种状态，不在这里猜。";
  }
  if (emp.lifecycleState === "offboarding") return "离职中，不能发布上线。";
  if (emp.lifecycleState === "archived") return "已归档，不能发布上线。";
  if (PUBLISHABLE_STATES.has(emp.lifecycleState)) return null;
  return "生命周期状态读不出，不猜能否发布。";
}

function publishStateText(emp: ReleaseEmployeeRow): string {
  if (emp.published) return "已上线";
  switch (emp.lifecycleState) {
    case "active":
      return "已上岗但无生效目标";
    case "onboarding":
      return "待上岗（未上线）";
    case "draft":
      return "未上线（草稿）";
    case "paused":
      return "已暂停（未上线）";
    case "offboarding":
      return "离职中（未上线）";
    case "archived":
      return "已归档";
    default:
      return "发布状态未能确认";
  }
}

/** 五项必过检查的结论：fail / unknown 都阻断，缺检查项也不当作通过。 */
function checksVerdict(checks: ReleaseCheck[]): string {
  if (checks.length === 0) return "服务端没有回检查项：不拿「没有检查」当作「通过」。";
  if (checks.some((check) => check.state === "fail")) {
    return "有未通过项：现在执行上线会被服务端拒绝，先把未通过项补齐。";
  }
  if (checks.some((check) => check.state === "unknown")) {
    return "有未能确认项：同样会阻断上线，不当作通过。";
  }
  return "必过检查都已通过；发布时服务端仍会复验。";
}

/* 可执行的上线动作入口（写口在员工配置/队列里，本页只给入口）。 */
interface ActionRow {
  key: string;
  label: string;
  to: string;
  port: string;
  where: string;
}

const ACTION_ROWS: ActionRow[] = [
  {
    key: "lifecycle",
    label: "切换 lifecycle（上岗 / 停用）",
    to: "/employees",
    port: "写操作已实测：员工生命周期切换",
    where: "进员工详情 → 配置 → 生命周期",
  },
  {
    key: "access",
    label: "调访问三态（仅负责人 / 白名单 / 不限制）",
    to: "/employees",
    port: "写操作已实测：员工访问设置",
    where: "进员工详情 → 配置 → 权限与授权",
  },
  {
    key: "live-config",
    label: "改实时配置（身份、模型与提示词）",
    to: "/employees",
    port: "写操作已实测：员工实时配置六字段",
    where: "进员工详情 → 配置 → 身份与组织 / 模型与提示词",
  },
  {
    key: "decision",
    label: "做审批决定（通过 / 驳回）",
    to: "/approvals?tab=pending",
    port: "写操作已实测：审批决策",
    where: "在待处理队列里对单张票做决定",
  },
];

/* ------------------------------------------------------------------ *
 * 发布结局块：成功/被拒/部分/未确认/错误，各按服务端回包如实渲染。
 * ------------------------------------------------------------------ */

function FailureIds({ code, requestId }: { code: string | null; requestId: string | null }): ReactNode {
  if (code === null && requestId === null) return null;
  return (
    <span className="block text-muted-foreground">
      {code !== null ? <span>错误码 {code}</span> : null}
      {requestId !== null ? <span className="ml-2">请求编号 {requestId}</span> : null}
    </span>
  );
}

function PublishOutcomeBlock({ employeeId, outcome }: { employeeId: string; outcome: PublishOutcome }): ReactNode {
  switch (outcome.kind) {
    case "success":
      return (
        <div
          className="min-w-0 rounded border border-border p-2 text-xs"
          role="status"
          data-testid={`apr5-release-publish-success-${employeeId}`}
        >
          <p data-testid={`apr5-release-publish-success-line-${employeeId}`}>
            已上线：生命周期 {outcome.previousLifecycleState === null ? "（前态未回传）" : `${lifecycleText(outcome.previousLifecycleState)} → `}
            在岗；页面已重读服务端发布面。
          </p>
          {outcome.auditPresent ? (
            outcome.auditRecorded ? (
              <p className="text-muted-foreground" data-testid={`apr5-release-publish-audit-ok-${employeeId}`}>
                审计已记录{outcome.auditEventId === null ? "" : `（事件 ${outcome.auditEventId}）`}。
              </p>
            ) : (
              <p
                className="text-warning"
                data-testid={`apr5-release-publish-audit-fail-${employeeId}`}
              >
                审计上报失败{outcome.auditReason === null ? "" : `：${outcome.auditReason}`}。
                上线以服务端回读为准，但不假装已审计。
              </p>
            )
          ) : (
            <p className="text-muted-foreground" data-testid={`apr5-release-publish-audit-unknown-${employeeId}`}>
              服务端没有回传审计结果；不假装已审计。
            </p>
          )}
        </div>
      );
    case "precheck_failed":
      return (
        <div
          className="min-w-0 rounded border border-border p-2 text-xs"
          data-testid={`apr5-release-publish-failures-${employeeId}`}
        >
          <p data-testid={`apr5-release-publish-failures-line-${employeeId}`}>
            上线被服务端拒绝：没有上线。未通过 / 未能确认的项如下：
          </p>
          {outcome.message !== "" ? (
            <p className="text-muted-foreground" data-testid={`apr5-release-publish-failures-msg-${employeeId}`}>
              {outcome.message}
            </p>
          ) : null}
          {outcome.failures.length === 0 ? (
            <p className="text-muted-foreground" data-testid={`apr5-release-publish-failures-none-${employeeId}`}>
              服务端没有回具体未通过项清单；请对照上方五项必过检查核实。
            </p>
          ) : (
            <ul className="mt-1 min-w-0 space-y-1">
              {outcome.failures.map((check) => (
                <li
                  key={check.key}
                  className="min-w-0 break-words"
                  data-check={check.state}
                  data-testid={`apr5-release-publish-failure-${employeeId}-${check.key}`}
                >
                  <span className="font-medium">{check.label}</span>
                  <span className="ml-2" data-testid={`apr5-release-publish-failure-state-${employeeId}-${check.key}`}>
                    {CHECK_STATE_LABEL[check.state]}
                  </span>
                  {check.detail !== "" ? (
                    <span className="block text-muted-foreground" data-testid={`apr5-release-publish-failure-detail-${employeeId}-${check.key}`}>
                      {check.detail}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
    case "already_active":
      return (
        <div className="min-w-0 rounded border border-border p-2 text-xs" data-testid={`apr5-release-publish-already-${employeeId}`}>
          <p data-testid={`apr5-release-publish-already-line-${employeeId}`}>
            服务端说该员工已经在岗，本次没有重复上线{outcome.message === "" ? "" : `：${outcome.message}`}。发布面已重读。
          </p>
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
    case "not_publishable":
      return (
        <div className="min-w-0 rounded border border-border p-2 text-xs" data-testid={`apr5-release-publish-not-publishable-${employeeId}`}>
          <p data-testid={`apr5-release-publish-not-publishable-line-${employeeId}`}>
            服务端说现在不可发布{outcome.message === "" ? "" : `：${outcome.message}`}
            {outcome.lifecycleState === null ? "" : `（当前生命周期：${lifecycleText(outcome.lifecycleState)}）`}。
          </p>
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
    case "partial":
      return (
        <div
          className="min-w-0 rounded border border-border p-2 text-xs"
          data-testid={`apr5-release-publish-partial-${employeeId}`}
        >
          <p data-testid={`apr5-release-publish-partial-line-${employeeId}`}>
            已进入待上岗（{outcome.lifecycleState === null ? "状态未回传" : lifecycleText(outcome.lifecycleState)}），
            但正式上线未通过——没有上线。发布面已重读。
          </p>
          {outcome.message !== "" ? (
            <p className="text-muted-foreground" data-testid={`apr5-release-publish-partial-msg-${employeeId}`}>
              {outcome.message}
            </p>
          ) : null}
          {outcome.upstreamStatus !== null ? (
            <p className="text-muted-foreground">平台状态 {outcome.upstreamStatus}。</p>
          ) : null}
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
    case "write_unverified":
      return (
        <div
          className="min-w-0 rounded border border-border p-2 text-xs"
          data-testid={`apr5-release-publish-unverified-${employeeId}`}
        >
          <p data-testid={`apr5-release-publish-unverified-line-${employeeId}`}>
            上线后回读未确认{outcome.message === "" ? "" : `：${outcome.message}`}。不当作已上线，也不盲目重发。
          </p>
          <p className="text-muted-foreground" data-testid={`apr5-release-publish-unverified-observed-${employeeId}`}>
            {outcome.observedLifecycleState === null
              ? "服务端没有回传观察到的生命周期。"
              : `观察到的生命周期：${lifecycleText(outcome.observedLifecycleState)}。`}
          </p>
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
    case "error":
    default:
      return (
        <div className="min-w-0 rounded border border-border p-2 text-xs" data-testid={`apr5-release-publish-error-${employeeId}`}>
          <p data-testid={`apr5-release-publish-error-line-${employeeId}`}>{outcome.sentence}</p>
          <FailureIds code={outcome.code} requestId={outcome.requestId} />
        </div>
      );
  }
}

/* ------------------------------------------------------------------ *
 * 员工卡：发布状态 / 五项必过检查 / 生效目标 / 发布记录 / 发布按钮。
 * ------------------------------------------------------------------ */

interface EmployeeCardProps {
  emp: ReleaseEmployeeRow;
  selected: boolean;
  releases: ReleaseReleases;
  events: ReleaseEventRow[];
  outcome: PublishOutcome | null;
  pending: boolean;
  onPublish: (employeeId: string) => void;
}

function EmployeeReleaseCard({ emp, selected, releases, events, outcome, pending, onPublish }: EmployeeCardProps): ReactNode {
  const disabledReason = publishDisabledReason(emp);
  const disabled = disabledReason !== null || pending;
  return (
    <section
      className="min-w-0 max-w-full rounded border border-border p-3"
      data-testid={`apr5-release-emp-${emp.employeeId}`}
      data-selected={selected ? "1" : undefined}
      aria-label={`员工 ${emp.name} 的发布面`}
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="min-w-0 break-words text-sm font-medium" data-testid={`apr5-release-emp-name-${emp.employeeId}`}>
          {emp.name}
          {emp.title === "" ? "" : ` · ${emp.title}`}
        </h4>
        <span className="text-xs text-muted-foreground">
          生命周期：{lifecycleText(emp.lifecycleState === "" ? null : emp.lifecycleState)}
        </span>
        <span
          className="rounded border border-border px-1.5 py-0.5 text-xs"
          data-published={emp.published ? "true" : "false"}
          data-testid={`apr5-release-emp-state-${emp.employeeId}`}
        >
          {publishStateText(emp)}
        </span>
      </div>

      <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid={`apr5-release-emp-version-${emp.employeeId}`}>
        {emp.currentVersionNo === null
          ? "服务端没有回传当前版本。"
          : `当前版本 v${emp.currentVersionNo}${emp.currentVersionId === null ? "" : `（${emp.currentVersionId}）`}。`}
      </p>

      <div className="mt-2 min-w-0" data-testid={`apr5-release-checks-${emp.employeeId}`} aria-label="五项必过检查（服务端权威）">
        <p className="text-xs text-muted-foreground">
          必过检查由服务端权威计算；「未能确认」同样阻断上线，不当作通过。
        </p>
        <ul className="mt-1 min-w-0 space-y-1">
          {emp.checks.map((check) => (
            <li
              key={check.key}
              className="min-w-0 break-words text-xs"
              data-check={check.state}
              data-testid={`apr5-release-check-${emp.employeeId}-${check.key}`}
            >
              <span className="font-medium">{check.label}</span>
              <span className="ml-2" data-testid={`apr5-release-check-state-${emp.employeeId}-${check.key}`}>
                {CHECK_STATE_LABEL[check.state]}
              </span>
              {check.detail !== "" ? (
                <span className="block text-muted-foreground" data-testid={`apr5-release-check-detail-${emp.employeeId}-${check.key}`}>
                  {check.detail}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-muted-foreground" data-testid={`apr5-release-checks-verdict-${emp.employeeId}`}>
          {checksVerdict(emp.checks)}
        </p>
      </div>

      <div className="mt-2 min-w-0" data-testid={`apr5-release-targets-${emp.employeeId}`} aria-label="生效目标">
        <p className="text-xs text-muted-foreground">生效目标（服务端返回的 active 工位）：</p>
        {emp.targets.length === 0 ? (
          <p className="mt-1 text-xs" data-testid={`apr5-release-targets-empty-${emp.employeeId}`}>
            没有生效目标（服务端回 0 个 active 工位）。
          </p>
        ) : (
          <ul className="mt-1 min-w-0 space-y-1">
            {emp.targets.map((target, index) => (
              <li
                key={target.id}
                className="min-w-0 break-words text-xs"
                data-testid={`apr5-release-target-${emp.employeeId}-${index}`}
              >
                {target.channel === "" ? "渠道未回传" : target.channel} · {target.bindingType === "" ? "绑定类型未回传" : target.bindingType} ·{" "}
                {target.externalRef === "" ? "外部引用未回传" : target.externalRef}
                {target.status === "" ? "" : `（${target.status}）`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-2 min-w-0" data-testid={`apr5-release-rel-${emp.employeeId}`} aria-label="发布记录">
        <p className="text-xs text-muted-foreground">发布记录：</p>
        {releases.state === "unavailable" ? (
          <p className="mt-1 text-xs" data-testid={`apr5-release-rel-unavailable-${emp.employeeId}`}>
            发布记录读取失败：{releases.detail ?? "服务端没有给出原因。"}——不拿空列表冒充「没有记录」。
          </p>
        ) : events.length === 0 ? (
          <p className="mt-1 text-xs" data-testid={`apr5-release-rel-empty-${emp.employeeId}`}>
            该员工没有发布动作记录。
          </p>
        ) : (
          <ul className="mt-1 min-w-0 space-y-1">
            {events.map((event, index) => (
              <li
                key={event.eventId ?? `no-${index}`}
                className="min-w-0 break-words text-xs"
                data-testid={`apr5-release-rel-row-${emp.employeeId}-${index}`}
              >
                <span data-testid={`apr5-release-rel-at-${emp.employeeId}-${index}`}>{atText(event.occurredAt)}</span>
                <span className="ml-2" data-testid={`apr5-release-rel-actor-${emp.employeeId}-${index}`}>
                  {event.actorId === null
                    ? event.responsibleHumanId === null
                      ? "记录里没有给出操作者"
                      : `责任人 ${event.responsibleHumanId}`
                    : `${event.actorType === null ? "" : `${event.actorType} · `}${event.actorId}`}
                </span>
                <span className="ml-2" data-testid={`apr5-release-rel-action-${emp.employeeId}-${index}`}>
                  {eventActionText(event.action)}
                </span>
                <span className="block text-muted-foreground" data-testid={`apr5-release-rel-transition-${emp.employeeId}-${index}`}>
                  {event.beforeLifecycleState === null && event.afterLifecycleState === null
                    ? "前后状态未回传"
                    : `${lifecycleText(event.beforeLifecycleState)} → ${lifecycleText(event.afterLifecycleState)}`}
                </span>
                {event.eventId !== null ? (
                  <Link
                    className="underline"
                    to={`/audit?detail=${encodeURIComponent(event.eventId)}`}
                    data-testid={`apr5-release-rel-link-${emp.employeeId}-${index}`}
                  >
                    {event.eventId}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded border border-border px-2 py-1 text-xs disabled:opacity-50"
          data-testid={`apr5-release-publish-${emp.employeeId}`}
          disabled={disabled}
          title={pending ? "正在提交发布请求…" : (disabledReason ?? undefined)}
          onClick={() => onPublish(emp.employeeId)}
        >
          {pending ? "发布中…" : "发布上线"}
        </button>
        {pending ? (
          <span className="text-xs text-muted-foreground" data-testid={`apr5-release-publish-pending-${emp.employeeId}`}>
            正在提交发布请求…
          </span>
        ) : disabledReason !== null ? (
          <span className="text-xs text-muted-foreground" data-testid={`apr5-release-publish-note-${emp.employeeId}`}>
            {disabledReason}
          </span>
        ) : null}
      </div>
      {outcome === null ? null : <div className="mt-2 min-w-0">
        <PublishOutcomeBlock employeeId={emp.employeeId} outcome={outcome} />
      </div>}
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * 版本内容回滚（POST /api/employee-version-rollback：用旧版内容新建一个版本）。
 * 对外上线的回滚写口仍然没有——下方如实声明，不造假写口。
 * ------------------------------------------------------------------ */

/** 回滚列表的一行：只取 id / 编号 / 生效时间 / 变更说明，不猜其它字段。 */
interface RollbackVersion {
  id: string | null;
  versionNo: number | null;
  effectiveFrom: string | null;
  changeNote: string | null;
}

interface RollbackData {
  /** 生效配置里回传的当前版本号；缺失即 null（绝不补 0）。 */
  currentVersionNo: number | null;
  versions: RollbackVersion[];
}

function readVersionRows(payload: unknown): Record<string, unknown>[] {
  const items = (payload as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? items.filter((row): row is Record<string, unknown> => !!row && typeof row === "object") : [];
}

function buildRollback(versions: unknown, effective: unknown): RollbackData {
  const version = ((effective as { version?: unknown } | null)?.version ?? null) as Record<string, unknown> | null;
  const currentVersionNo = typeof version?.versionNo === "number" && Number.isFinite(version.versionNo) ? version.versionNo : null;
  const rows = readVersionRows(versions);
  return {
    currentVersionNo,
    versions: rows.map((row) => ({
      id: typeof row.id === "string" && row.id.trim() ? row.id.trim() : null,
      versionNo: typeof row.versionNo === "number" && Number.isFinite(row.versionNo) ? row.versionNo : null,
      effectiveFrom: typeof row.effectiveFrom === "string" && row.effectiveFrom.trim() ? row.effectiveFrom.trim() : null,
      changeNote: typeof row.changeNote === "string" && row.changeNote.trim() ? row.changeNote.trim() : null,
    })),
  };
}

function useRollback(employeeId: string, nonce: number): Load<RollbackData> {
  const [state, setState] = useState<Load<RollbackData>>({ phase: "loading" });
  useEffect(() => {
    if (employeeId === "") return;
    let alive = true;
    setState({ phase: "loading" });
    const id = encodeURIComponent(employeeId);
    Promise.all([
      fetchJSON<unknown>(`/agent-api/api/employee-versions?id=${id}&limit=20`),
      fetchJSON<unknown>(`/agent-api/api/effective-config?id=${id}`),
    ])
      .then(([versions, effective]) => {
        if (alive) setState({ phase: "ok", value: buildRollback(versions, effective) });
      })
      .catch((error: unknown) => {
        if (alive) setState({ phase: "fail", ...statusOf(error) });
      });
    return () => {
      alive = false;
    };
  }, [employeeId, nonce]);
  return state;
}

interface RollbackProps {
  employeeId: string;
  data: Load<RollbackData>;
  onApplied: () => void;
}

function RollbackPanel({ employeeId, data, onApplied }: RollbackProps): ReactNode {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rollback = async (row: RollbackVersion) => {
    const versionId = row.id;
    const label = row.versionNo === null ? versionId : `v${row.versionNo}`;
    if (!versionId) {
      setConfirmId(null);
      setError("这一行没有回传版本 id，无法回滚；本条没有提交。");
      setResult(null);
      return;
    }
    setConfirmId(null);
    setPending(versionId);
    setError(null);
    setResult(null);
    try {
      const published = await rollbackEmployeeVersion(employeeId, versionId);
      setResult(
        `已创建新版本 ${published.versionNo === null ? "（版本编号未回传）" : `v${published.versionNo}`}，` +
          (published.effectiveFrom ? `生效时间 ${atText(published.effectiveFrom)}。` : "生效时机未知。") +
          "历史版本没有被改写；版本列表与生效配置已重读。",
      );
      onApplied();
    } catch (cause) {
      const failure = rollbackFailure(cause, label);
      setError(failure.requestId ? `${failure.text}（请求编号 ${failure.requestId}）` : failure.text);
    } finally {
      setPending(null);
    }
  };

  return (
    <section className="min-w-0 space-y-2" data-testid="apr5-release-rollback" aria-label="回滚">
      <h3 className="text-sm font-medium">回滚</h3>

      <div
        className="min-w-0 rounded border border-border p-3"
        data-testid="apr5-release-rollback-launch"
        data-blocked="1"
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <span className="text-sm">对外上线回滚</span>
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-rollback-launch-state">
            当前不可回滚
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground" data-testid="apr5-release-rollback-launch-reason">
          原因：没有对外上线（发布）的回滚写操作，也没有「上一上线版本」指针（契约已逐项取证）。
          下面能回滚的是员工版本内容，不是对外上线记录；两者不混为一谈。
        </p>
      </div>

      <div className="min-w-0 rounded border border-border p-3" data-testid="apr5-release-rollback-config">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <span className="text-sm">版本内容回滚</span>
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-rollback-config-note">
            回滚=用这个版本的内容新建一个版本，历史版本不会被改写。走
            POST /api/employee-version-rollback；它不是对外上线回滚。
          </span>
        </div>

        {data.phase === "loading" ? (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="apr5-release-rb-loading">
            正在读版本历史与当前生效值…
          </p>
        ) : data.phase === "fail" ? (
          <p className="mt-2 text-xs" data-testid="apr5-release-rb-readfail">
            {failureCopy("read_failed").headline}（{data.reason}）不拿「没有历史」当作「无需回滚」。
          </p>
        ) : (
          <>
            {data.value.versions.length === 0 ? (
              <p className="mt-2 text-xs" data-testid="apr5-release-rb-nohistory">
                版本数据源没有回传历史行：不清楚有哪些版本，不猜。
              </p>
            ) : (
              <ul className="mt-2 min-w-0 space-y-1" data-testid="apr5-release-rb-versions">
                {data.value.versions.map((row, index) => {
                  const key = row.id ?? `no-${row.versionNo ?? index}`;
                  const isCurrent = row.versionNo !== null && row.versionNo === data.value.currentVersionNo;
                  const confirming = row.id !== null && confirmId === row.id;
                  return (
                    <li
                      key={key}
                      className="min-w-0 rounded border border-border px-2 py-1"
                      data-testid={`apr5-release-rb-row-${key}`}
                    >
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-xs">
                          {row.versionNo === null ? "v?" : `v${row.versionNo}`}
                          {row.changeNote ? ` · ${row.changeNote}` : ""}
                          {isCurrent ? "（当前生效）" : ""}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          生效时间 {row.effectiveFrom ? atText(row.effectiveFrom) : "未知（生效时机未知）"}
                        </span>
                        <button
                          type="button"
                          className="rounded border border-border px-2 py-0.5 text-xs disabled:opacity-50"
                          data-testid={`apr5-release-rb-apply-${key}`}
                          aria-expanded={confirming ? "true" : "false"}
                          disabled={row.id === null || pending !== null}
                          title={row.id === null ? "这一行没有版本 id，无法回滚。" : undefined}
                          onClick={() => {
                            setError(null);
                            setResult(null);
                            setConfirmId(confirming ? null : row.id);
                          }}
                        >
                          {pending === row.id ? "回滚中…" : "回滚到此版本"}
                        </button>
                      </div>
                      {confirming ? (
                        <div className="mt-1" data-testid={`apr5-release-rb-confirm-${key}`}>
                          <p className="text-xs">
                            回滚=用这个版本的内容新建一个版本，历史版本不会被改写。
                          </p>
                          <div className="mt-1 flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="rounded border border-border px-2 py-0.5 text-xs disabled:opacity-50"
                              data-testid={`apr5-release-rb-confirm-go-${key}`}
                              disabled={pending !== null}
                              onClick={() => void rollback(row)}
                            >
                              确认回滚
                            </button>
                            <button
                              type="button"
                              className="rounded border border-border px-2 py-0.5 text-xs"
                              data-testid={`apr5-release-rb-confirm-cancel-${key}`}
                              onClick={() => setConfirmId(null)}
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {error ? (
              <p className="mt-2 text-xs" data-testid="apr5-release-rb-fail">
                {error}
              </p>
            ) : null}
            {result ? (
              <p className="mt-2 text-xs text-muted-foreground" data-testid="apr5-release-rb-result">
                {result}
              </p>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * 页面主体。
 * ------------------------------------------------------------------ */

export function ReleaseSurface(): ReactNode {
  const [params, setParams] = useSearchParams();
  const employeeId = (params.get("employeeId") ?? "").trim();
  const pickedAction = (params.get("action") ?? "").trim();
  const overview = useReleaseOverview();
  const [rollbackNonce, setRollbackNonce] = useState(0);
  const rollback = useRollback(employeeId, rollbackNonce);
  const [publishing, setPublishing] = useState<string | null>(null);
  // Oracle P1-③：「发布上线」是写动作，先开确认框，确认后才发 POST。
  const [publishConfirming, setPublishConfirming] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, PublishOutcome>>({});
  const publishSeq = useRef(0);

  const overviewState = overview.state;
  const employees = overviewState.phase === "ok" ? overviewState.value.employees : [];
  // 从值班台「去上线」跳进来时，标题要能看出是哪个员工（上下文走 URL 参数，这里只做展示）。
  const pickedName = employees.find((row) => row.employeeId === employeeId)?.name ?? "";

  const publish = async (id: string): Promise<void> => {
    const csrf = csrfWriteHeaders();
    if (!csrf) {
      // 无会话不发送写请求（与仓内其它 BFF 写口同例）：如实落失败态。
      setOutcomes((prev) => ({
        ...prev,
        [id]: { kind: "error", sentence: NOT_LOGGED_IN_COPY, code: null, requestId: null },
      }));
      return;
    }
    setPublishing(id);
    setOutcomes((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    publishSeq.current += 1;
    try {
      const res = await fetchJSON<PublishResponse>(RELEASE_PUBLISH_URL, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-console-write": "1",
          "Idempotency-Key": `release-publish-${Date.now()}-${publishSeq.current}`,
          ...csrf,
        },
        body: JSON.stringify({ employeeId: id }),
      });
      const audit = res?.audit ?? null;
      setOutcomes((prev) => ({
        ...prev,
        [id]: {
          kind: "success",
          previousLifecycleState: str(res?.previousLifecycleState),
          auditPresent: audit !== null,
          auditRecorded: audit?.recorded === true,
          auditEventId: audit === null ? null : str(audit.eventId),
          auditReason: audit === null ? null : str(audit.reason),
        },
      }));
      // 成功不乐观改屏：重读服务端发布面，屏上说的是服务说的。
      overview.reload();
    } catch (cause) {
      const outcome = parsePublishFailure(cause);
      setOutcomes((prev) => ({ ...prev, [id]: outcome }));
      // 改变了服务端状态的失败（已在岗/部分成功/未确认/不可发布）也要重读，
      // 让卡片反映服务当前状态，而不是停在点击前的旧读数。
      if (
        outcome.kind === "already_active" ||
        outcome.kind === "not_publishable" ||
        outcome.kind === "partial" ||
        outcome.kind === "write_unverified"
      ) {
        overview.reload();
      }
    } finally {
      setPublishing(null);
    }
  };

  // wave-4F：把「发布面读数」的四态收成一枚标签，未接线不写成失败。
  const releasePhase: ReadPhase =
    overviewState.phase === "ok"
      ? "ready"
      : overviewState.phase === "loading"
        ? "loading"
        : overviewState.kind === "unwired"
          ? "missing"
          : overviewState.kind === "login"
            ? "denied"
            : "error";
  return (
    <div className="min-w-0 max-w-full space-y-4" data-testid="apr5-release-surface">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold" data-testid="apr5-release-title">
          {employeeId === "" ? "对外上线" : `对外上线 · ${pickedName || employeeId}`}
        </h2>
        <Link to="/approvals?tab=pending" className="text-xs underline" data-testid="apr5-release-back">
          ← 回到待处理队列
        </Link>
      </div>
      {/* P2-12：这句口径默认收起——375 首屏先给出检查项与主操作，需要时再展开。 */}
      <details className="apr5-release-about" data-testid="apr5-release-about">
        <summary>这一面是做什么的</summary>
        <p className="max-w-prose min-w-0 break-words text-xs text-muted-foreground" data-testid="apr5-release-sub">
          这里是「对外上线」面，不是待处理队列：队列里的审批决定仍在待处理里做。发布状态、五项必过检查、
          生效目标与发布记录都以服务端发布读数与发布记录为准；发布动作由服务端在写入时复验。
          一次「配置已保存」不会被说成「已上线」。
        </p>
      </details>
      <div className="pb-1" data-testid="apr5-release-source-states">
        <ReadStateChip
          label="发布状态"
          phase={releasePhase}
          detail={overviewState.phase === "fail" ? overviewState.reason : undefined}
          testid="apr5-release-source-chip"
        />
      </div>

      {overviewState.phase === "ok" && overviewState.value.asOf !== null ? (
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-asof">
          数据截至 {atText(overviewState.value.asOf)}（服务端时刻）。
        </p>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="apr5-release-picker">
        <span className="text-xs text-muted-foreground">按员工看：</span>
        {overviewState.phase === "ok" && employees.length > 0 ? (
          employees.map((row) => {
            const active = row.employeeId === employeeId;
            return (
              <button
                key={row.employeeId}
                type="button"
                className="rounded border border-border px-2 py-0.5 text-xs"
                data-testid={`apr5-release-pick-${row.employeeId}`}
                aria-pressed={active}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  if (active) next.delete("employeeId");
                  else next.set("employeeId", row.employeeId);
                  setParams(next, { replace: true });
                }}
              >
                {row.name || row.employeeId}
              </button>
            );
          })
        ) : overviewState.phase === "fail" ? (
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-fail">
            发布面这次没有读到：{overviewState.reason}
          </span>
        ) : overviewState.phase === "ok" ? (
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-empty">
            服务端没有回可选的员工行。
          </span>
        ) : (
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-loading">
            正在读取发布面…
          </span>
        )}
      </div>

      {overviewState.phase === "loading" ? (
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-overview-loading">
          正在读取服务端发布面…
        </p>
      ) : overviewState.phase === "fail" ? (
        <p
          className="rounded border border-dashed border-border p-3 text-xs"
          data-testid="apr5-release-overview-fail"
          data-fail-kind={overviewState.kind}
        >
          {overviewState.kind === "login"
            ? "需重新登录："
            : overviewState.kind === "unwired"
              ? "数据源未接通："
              : "这次没能读到："}
          {overviewState.reason}
        </p>
      ) : employees.length === 0 ? (
        <p
          className="rounded border border-dashed border-border p-3 text-xs"
          data-testid="apr5-release-overview-empty"
        >
          服务端没有回员工行：不凭想象列员工。
        </p>
      ) : (
        <section className="min-w-0 max-w-full space-y-3" data-testid="apr5-release-employees" aria-label="员工发布面">
          {employees.map((emp) => (
            <EmployeeReleaseCard
              key={emp.employeeId}
              emp={emp}
              selected={emp.employeeId === employeeId}
              releases={overviewState.phase === "ok" ? overviewState.value.releases : { state: "unavailable", items: [], detail: null }}
              events={
                overviewState.phase === "ok"
                  ? overviewState.value.releases.items.filter((event) => event.employeeId === emp.employeeId)
                  : []
              }
              outcome={outcomes[emp.employeeId] ?? null}
              pending={publishing === emp.employeeId}
              onPublish={(id) => setPublishConfirming(id)}
            />
          ))}
        </section>
      )}

      {employeeId === "" ? (
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-rb-needs-scope">
          版本内容回滚按员工走：先在上方选一位员工，再读它的版本历史。
        </p>
      ) : (
        <RollbackPanel employeeId={employeeId} data={rollback} onApplied={() => setRollbackNonce((n) => n + 1)} />
      )}

      <section className="min-w-0 space-y-2" data-testid="apr5-release-actions" aria-label="可执行的上线动作">
        <h3 className="text-sm font-medium">可执行的上线动作</h3>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-actions-note">
          发布上线在本页直接走服务端写操作（上方员工卡）；下面这些写操作仍在员工配置 / 待处理队列里做。
        </p>
        <ul className="min-w-0 space-y-2">
          {ACTION_ROWS.map((row) => (
            <li
              key={row.key}
              className="min-w-0 rounded border border-border p-3"
              data-testid={`apr5-release-action-${row.key}`}
              data-picked={pickedAction === row.key ? "1" : undefined}
            >
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link to={row.to} className="text-sm underline">
                  {row.label}
                </Link>
                <span className="text-xs text-muted-foreground" data-testid={`apr5-release-port-${row.key}`}>
                  {row.port}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{row.where}</p>
            </li>
          ))}
        </ul>
      </section>

      <ReleaseGateCard />

      <section className="min-w-0 space-y-2" data-testid="apr5-release-gaps" aria-label="暂无写操作的上线环节">
        <h3 className="text-sm font-medium">暂无写操作的上线环节</h3>
        <ul className="min-w-0 space-y-2">
          <li
            className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-gap-rollback"
          >
            <b className="mr-2">发布回滚</b>
            <span className="text-muted-foreground">
              缺写操作：没有对外上线（发布）的回滚写操作，也没有「上一上线版本」指针可回；本页不给发布回滚按钮，
              避免点了没反应。上方回滚面板里的版本内容回滚是另一件事，两者不混为一谈。
            </span>
          </li>
          <li
            className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-gap-channel"
          >
            <b className="mr-2">渠道绑定</b>
            <span className="text-muted-foreground">
              数据源已接、保存能力仍未提供：生效目标现在可观察（发布面数据源返回 active 工位，渠道可达性也是五项必过检查之一）；
              渠道绑定的写操作还没有，本页不给绑定编辑入口。
            </span>
          </li>
        </ul>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-no-fixtures">
          本页不写示例行；「已上线」只认服务端的 published 与发布写操作回读，一次「配置已保存」不会被说成「已上线」。
        </p>
      </section>

      <ul className="min-w-0 space-y-2" data-testid="apr5-release-unobservable">
        <li
          className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
          data-testid="apr5-release-unobservable-baseline"
        >
          <b className="mr-2">回滚基线（上一生效版本）</b>
          <span className="text-muted-foreground">
            不可观察：版本数据源只有当前版本与历史列表，没有「上一生效版本」指针；也没有对外上线的回滚写操作。
          </span>
        </li>
      </ul>

      <ConfirmDialog
        open={publishConfirming !== null}
        title={
          publishConfirming === null
            ? "确认发布上线？"
            : `确认发布「${
                employees.find((row) => row.employeeId === publishConfirming)?.name
                ?? publishConfirming
              }」上线？`
        }
        description={
          publishConfirming === null
            ? undefined
            : "确认后才发出发布请求。服务端会在写入时复验发布条件，结果以服务端回执为准，本页不乐观改屏；取消则什么都不发。"
        }
        confirmLabel="确认发布"
        cancelLabel="取消"
        onCancel={() => setPublishConfirming(null)}
        onConfirm={() => {
          const id = publishConfirming;
          setPublishConfirming(null);
          if (id !== null) void publish(id);
        }}
      />
    </div>
  );
}
