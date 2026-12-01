/**
 * 对外上线面（`/approvals?tab=pending&view=release`）。
 *
 * 深链 `?view=release` 过去与「待处理」完全同屏、无一句说明（console-release-surface 1.1）。
 * 这里渲染的是**上线面**：只列已经实测通过的上线动作入口，并把当前没有读口/写口的事
 * 逐一写明缺哪个口 —— 不造读口、不摆示例行、不把「已保存」说成「已上线」。
 *
 * 判据源：
 *  - 生命周期切换：`POST /agent-api/api/employee-transitions`（员工配置页「生命周期」节）
 *  - 访问三态：`PATCH /agent-api/api/employee` + `access-members`（配置页「权限与授权」节）
 *  - 实时配置：`PATCH` 六字段（配置页「身份与组织」/「模型与提示词」节）
 *  - 审批决策：`POST /agent-api/api/approval/decision`（待处理队列）
 *
 * 2.2：动作清单与详情只读审计事件（`docs/contracts/release-surface-observable-fields.md`）。
 * 四字段里只有「操作者」「生效时刻」可从审计真实拿到；「生效目标」「回滚基线」上游不可观察，
 * 一律写「不可观察 + 原因」，不补占位、不用「—」冒充取值。
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { fetchJSON } from "@/lib/api";
import { failureCopy } from "@/components/console/failureCopy";
import { saveEmployeeLiveField } from "@/modules/employee-detail/employeeEdits";
import { ReleaseGateCard } from "./PendingCards";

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
    port: "写口已实测：员工生命周期切换",
    where: "进员工详情 → 配置 → 生命周期",
  },
  {
    key: "access",
    label: "调访问三态（仅负责人 / 白名单 / 不限制）",
    to: "/employees",
    port: "写口已实测：员工访问设置",
    where: "进员工详情 → 配置 → 权限与授权",
  },
  {
    key: "live-config",
    label: "改实时配置（身份、模型与提示词）",
    to: "/employees",
    port: "写口已实测：员工实时配置六字段",
    where: "进员工详情 → 配置 → 身份与组织 / 模型与提示词",
  },
  {
    key: "decision",
    label: "做审批决定（通过 / 驳回）",
    to: "/approvals?tab=pending",
    port: "写口已实测：审批决策",
    where: "在待处理队列里对单张票做决定",
  },
];

/** 动作码写死为常量：契约 `docs/contracts/release-surface-observable-fields.md` 实测过这四个。 */
export const RELEASE_AUDIT_ACTIONS = [
  { key: "lifecycle", label: "切换 lifecycle", code: "employee.lifecycle.transitioned" },
  { key: "access", label: "调访问三态", code: "employee.access_mode_changed" },
  { key: "live-config", label: "改实时配置", code: "employee.live_config_changed" },
  { key: "decision", label: "做审批决定", code: "approval.decided" },
] as const;

export const RELEASE_AUDIT_WINDOW_DAYS = 7;
export const RELEASE_AUDIT_LIMIT = 20;

/**
 * 审计读口：必须带 `action` + `resourceId` + 时间窗（BFF 无过滤直接 400）。
 * `resourceId` 用**裸员工 id** —— 带 `employee:` 前缀实测回空集，所以这里禁止加前缀。
 */
export function releaseAuditUrl(code: string, employeeId: string, now: Date = new Date()): string {
  const params = new URLSearchParams({
    action: code,
    resourceId: employeeId,
    from: new Date(now.getTime() - RELEASE_AUDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    to: now.toISOString(),
    limit: String(RELEASE_AUDIT_LIMIT),
  });
  return `/agent-api/api/audit?${params.toString()}`;
}

interface AuditRow {
  eventId: string | null;
  action: string;
  actor: string;
  at: string | null;
  employeeId: string;
}

type Load<T> =
  | { phase: "loading" }
  | { phase: "ok"; value: T }
  | { phase: "fail"; kind: "login" | "unwired" | "error"; reason: string };

type PickerRow = { id: string; name: string };

function statusOf(error: unknown): { kind: "login" | "unwired" | "error"; reason: string } {
  const status = (error as { status?: unknown } | null)?.status;
  const reason =
    (error instanceof Error && error.message.trim() !== ""
      ? error.message.trim()
      : "") || "这次没能读到审计事件。";
  if (status === 401) return { kind: "login", reason: "登录态已失效，重新登录后即可读取上线动作。" };
  if (status === 403 || status === 404) return { kind: "unwired", reason };
  return { kind: "error", reason };
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function readAuditRows(payload: unknown, employeeId: string): AuditRow[] {
  const events = (payload as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return [];
  const rows: AuditRow[] = [];
  for (const raw of events) {
    if (raw === null || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const actorRaw = (row.actor ?? null) as Record<string, unknown> | null;
    const resource = (row.resource ?? null) as Record<string, unknown> | null;
    rows.push({
      eventId: str(row.eventId),
      action: str(row.action) ?? "",
      actor:
        str(actorRaw?.id) ??
        str(actorRaw?.type) ??
        "记录里没有给出操作者",
      // 只认 occurredAt；recordedAt 仅作事后录入时间，不冒充生效时刻。
      at: str(row.occurredAt),
      employeeId: str(resource?.id) ?? employeeId,
    });
  }
  return rows.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
}

function atText(at: string | null): string {
  if (!at) return "记录里没有给出发生时刻";
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) return "记录里没有给出发生时刻";
  return parsed.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
}

function useEmployees(): Load<PickerRow[]> {
  const [state, setState] = useState<Load<PickerRow[]>>({ phase: "loading" });
  useEffect(() => {
    let alive = true;
    fetchJSON<unknown>("/agent-api/api/employees?limit=50")
      .then((body) => {
        if (!alive) return;
        const items = ((body as { items?: unknown } | null)?.items ?? []) as unknown;
        const rows = (Array.isArray(items) ? items : [])
          .map((raw) => {
            const row = (raw ?? {}) as Record<string, unknown>;
            // 实测 GET /agent-api/api/employees 的行键是 employeeId（不是 id）；
            // 两个都认，免得再次出现「台账 200 却一枚 chip 都渲染不出来」。
            return { id: str(row.employeeId) ?? str(row.id) ?? "", name: str(row.name) ?? "" };
          })
          .filter((row) => row.id !== "");
        setState({ phase: "ok", value: rows });
      })
      .catch((error: unknown) => {
        if (alive) setState({ phase: "fail", ...statusOf(error) });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function useReleaseActions(employeeId: string): Load<AuditRow[]> {
  const [state, setState] = useState<Load<AuditRow[]>>({ phase: "loading" });
  useEffect(() => {
    if (employeeId === "") return;
    let alive = true;
    setState({ phase: "loading" });
    const now = new Date();
    Promise.all(
      RELEASE_AUDIT_ACTIONS.map((action) =>
        fetchJSON<unknown>(releaseAuditUrl(action.code, employeeId, now)).then((body) =>
          readAuditRows(body, employeeId),
        ),
      ),
    )
      .then((groups) => {
        if (!alive) return;
        const rows = groups.flat().sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
        setState({ phase: "ok", value: rows });
      })
      .catch((error: unknown) => {
        if (alive) setState({ phase: "fail", ...statusOf(error) });
      });
    return () => {
      alive = false;
    };
  }, [employeeId]);
  return state;
}

/** 与域侧 `services/domain/lifecycle.py` 的 LEGAL 表同口径（2.3 只读镜像，不新增判定）。 */
const LEGAL_NEXT: Record<string, string[]> = {
  draft: ["onboarding"],
  onboarding: ["active"],
  active: ["paused", "offboarding"],
  paused: ["active", "offboarding"],
  offboarding: ["archived"],
  archived: [],
};

const LIFECYCLE_LABEL: Record<string, string> = {
  draft: "草稿",
  onboarding: "入职中",
  active: "在岗",
  paused: "暂停",
  offboarding: "离职中",
  archived: "已归档",
};

type CheckState = "pass" | "fail" | "hint" | "loading" | "unknown";

interface CheckItem {
  key: string;
  label: string;
  state: CheckState;
  detail: string;
  /** 取证方式：读哪个口 / 哪张表；无读口的项写「无读口」。 */
  evidence: string;
  /** true = 参与「上线前检查」结论（服务端闸会因此拒）；false = 只提示。 */
  blocks: boolean;
}

function usePrecheck(employeeId: string): Load<CheckItem[]> {
  const [state, setState] = useState<Load<CheckItem[]>>({ phase: "loading" });
  useEffect(() => {
    if (employeeId === "") return;
    let alive = true;
    setState({ phase: "loading" });
    const id = encodeURIComponent(employeeId);
    Promise.allSettled([
      fetchJSON<unknown>(`/agent-api/api/employee?id=${id}`),
      fetchJSON<unknown>(`/agent-api/api/employee-versions?id=${id}&limit=1`),
      fetchJSON<unknown>(`/agent-api/api/workstations?id=${id}`),
    ])
      .then(([empRes, verRes, wsRes]) => {
        if (!alive) return;
        const emp =
          empRes.status === "fulfilled"
            ? ((empRes.value as Record<string, unknown> | null) ?? null)
            : null;
        const verItems =
          verRes.status === "fulfilled"
            ? (((verRes.value as { items?: unknown } | null)?.items ?? []) as unknown)
            : null;
        const wsItems =
          wsRes.status === "fulfilled"
            ? (((wsRes.value as { items?: unknown } | null)?.items ?? []) as unknown)
            : null;

        const lifecycle = emp ? (str(emp.lifecycleState) ?? null) : null;
        const versions = verItems === null ? null : Array.isArray(verItems) ? verItems.length : null;
        const activeWorkstation =
          wsItems === null
            ? null
            : Array.isArray(wsItems)
              ? wsItems.some((raw) => str((raw as Record<string, unknown>)?.status) === "active")
              : null;

        const items: CheckItem[] = [
          {
            key: "lifecycle",
            label: "生命周期可迁移",
            state:
              lifecycle === null
                ? "unknown"
                : (LEGAL_NEXT[lifecycle] ?? []).length > 0
                  ? "pass"
                  : "fail",
            detail:
              lifecycle === null
                ? "生命周期读不到，不猜当前态。"
                : `当前「${LIFECYCLE_LABEL[lifecycle] ?? lifecycle}」，可迁移到：${
                    (LEGAL_NEXT[lifecycle] ?? []).map((s) => LIFECYCLE_LABEL[s] ?? s).join(" / ") ||
                    "无处可去（已归档）"
                  }。`,
            evidence: "读口：GET /agent-api/api/employee?id=（字段 lifecycleState）+ 域侧 LEGAL 表同源镜像（同一张状态迁移表）。",
            blocks: true,
          },
          {
            key: "version",
            label: "有生效版本",
            state: versions === null ? "unknown" : versions > 0 ? "pass" : "fail",
            detail:
              versions === null
                ? "版本读口没有返回可用行。"
                : versions > 0
                  ? `已有 ${versions} 个版本行。`
                  : "还没有版本；服务端在「入职中」迁移时会拒。",
            evidence: "读口：GET /agent-api/api/employee-versions?id=（行数 > 0 为过）。",
            blocks: true,
          },
          {
            key: "workstation",
            label: "有活跃工位",
            state: activeWorkstation === null ? "unknown" : activeWorkstation ? "pass" : "fail",
            detail:
              activeWorkstation === null
                ? "工位读口没有返回可用行。"
                : activeWorkstation
                  ? "已有 active 工位。"
                  : "没有 active 工位；服务端在「入职中」「在岗」迁移时会拒。",
            evidence: "读口：GET /agent-api/api/workstations?id=（任一 status=active 为过）。",
            blocks: true,
          },
          {
            key: "identity",
            label: "身份绑定有效",
            state: "hint",
            detail:
              "无读口：控制台只有身份绑定的写口（建立 / 撤销），没有列出绑定的读口；服务端在「在岗」迁移时仍会校验并可能拒。",
            evidence: "无读口（写口：POST/DELETE /api/employees/{id}/identity-links）。",
            blocks: false,
          },
          {
            key: "approval",
            label: "未决审批已清",
            state: "hint",
            detail:
              "无服务端闸：没有「未决审批必须清零才能上线」的判定点，本项只提示，不代表可以跳过审批。",
            evidence: "无读口也无闸（审批决策只作用于自身单据）。",
            blocks: false,
          },
        ];
        setState({ phase: "ok", value: items });
      })
      .catch((error: unknown) => {
        if (alive) setState({ phase: "fail", ...statusOf(error) });
      });
    return () => {
      alive = false;
    };
  }, [employeeId]);
  return state;
}

const IMMUTABLE_FIELDS: { key: string; label: string; reason: string }[] = [
  {
    key: "target",
    label: "生效目标（渠道 / 对客面）",
    reason: "不可观察：上游没有渠道或对客面实体，审计的资源只能指到员工、授权、任务，指不到「对外面」。",
  },
  {
    key: "baseline",
    label: "回滚基线（上一生效版本）",
    reason: "不可观察：版本读口只有当前版本与历史列表，没有「上一生效版本」指针；也没有对外上线的回滚写口。",
  },
];


/* ------------------------------------------------------------------ *
 * 2.4 回滚：上线回滚（无写口，阻塞声明）+ 配置回滚（走既有实时配置写口）
 * ------------------------------------------------------------------ */

const LIVE_ROLLBACK_FIELDS: { key: string; label: string }[] = [
  { key: "knowledgeScopes", label: "知识范围" },
  { key: "budget", label: "预算" },
  { key: "responsePolicy", label: "响应策略" },
  { key: "memoryScope", label: "记忆范围" },
  { key: "skillRefs", label: "技能引用" },
  { key: "grantIds", label: "授权引用" },
];

type FieldValue = { value: unknown; text: string };

interface RollbackField {
  current: FieldValue;
  /** 「live」= 实时配置覆盖；否则 `version vN`。 */
  source: string;
  history: ({ versionNo: number | null } & FieldValue)[];
}

interface RollbackData {
  revision: number | null;
  fields: Record<string, RollbackField>;
}

function brief(value: unknown): string {
  const text = JSON.stringify(value ?? null) ?? "null";
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

function readVersionRows(payload: unknown): Record<string, unknown>[] {
  const items = (payload as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? items.filter((row): row is Record<string, unknown> => !!row && typeof row === "object") : [];
}

function buildRollback(emp: unknown, versions: unknown, effective: unknown): RollbackData {
  const revision = (() => {
    const rev = (emp as { revision?: unknown } | null)?.revision;
    return typeof rev === "number" && Number.isFinite(rev) ? rev : null;
  })();
  const live = ((effective as { liveConfig?: unknown } | null)?.liveConfig ?? null) as Record<string, unknown> | null;
  const overrides = (effective as { overrides?: unknown } | null)?.overrides;
  const liveKeys = Array.isArray(overrides) ? overrides.filter((k): k is string => typeof k === "string") : [];
  const version = ((effective as { version?: unknown } | null)?.version ?? null) as Record<string, unknown> | null;
  const versionNo = typeof version?.versionNo === "number" ? version.versionNo : null;
  const effectiveVersion = versionNo === null ? "当前版本" : `version v${versionNo}`;
  const rows = readVersionRows(versions);
  const fields: Record<string, RollbackField> = {};
  for (const field of LIVE_ROLLBACK_FIELDS) {
    const isLive = liveKeys.includes(field.key) && live !== null;
    const liveValue = isLive ? (live as Record<string, unknown>)[field.key] : undefined;
    const currentValue = isLive ? liveValue : version?.[field.key];
    fields[field.key] = {
      current: { value: currentValue ?? null, text: brief(currentValue) },
      source: isLive ? "实时配置覆盖" : effectiveVersion,
      history: rows.map((row) => {
        const value = row[field.key];
        const no = typeof row.versionNo === "number" ? row.versionNo : null;
        return { versionNo: no, value: value ?? null, text: brief(value) };
      }),
    };
  }
  return { revision, fields };
}

function useRollback(employeeId: string, nonce: number): Load<RollbackData> {
  const [state, setState] = useState<Load<RollbackData>>({ phase: "loading" });
  useEffect(() => {
    if (employeeId === "") return;
    let alive = true;
    setState({ phase: "loading" });
    const id = encodeURIComponent(employeeId);
    Promise.all([
      fetchJSON<unknown>(`/agent-api/api/employee?id=${id}`),
      fetchJSON<unknown>(`/agent-api/api/employee-versions?id=${id}&limit=20`),
      fetchJSON<unknown>(`/agent-api/api/effective-config?id=${id}`),
    ])
      .then(([emp, versions, effective]) => {
        if (alive) setState({ phase: "ok", value: buildRollback(emp, versions, effective) });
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
  const [field, setField] = useState<string>(LIVE_ROLLBACK_FIELDS[0].key);
  const [pending, setPending] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = async (key: string, versionNo: number | null, value: unknown, beforeText: string) => {
    const revision = data.phase === "ok" ? data.value.revision : null;
    if (revision === null) {
      setError("员工档案没有回传 revision，缺 If-Match 会被服务端 428 拒；这不是回退成功。");
      setResult(null);
      return;
    }
    setPending(`${key}-${versionNo ?? "na"}`);
    setError(null);
    setResult(null);
    try {
      await saveEmployeeLiveField(employeeId, revision, key, value);
      // 写后读回：以真实生效值为准，不拿「保存成功」当「已回滚」
      const after = await fetchJSON<unknown>(`/agent-api/api/effective-config?id=${encodeURIComponent(employeeId)}`);
      const live = ((after as { liveConfig?: unknown } | null)?.liveConfig ?? null) as Record<string, unknown> | null;
      const afterText = brief(live ? live[key] : (after as { version?: Record<string, unknown> } | null)?.version?.[key]);
      setResult(
        `已写入实时配置覆盖：${key} 写前 ${beforeText} → 写后 ${afterText}（v${versionNo ?? "?"} 的历史值）。` +
          "这是配置回滚，不是对外上线回滚；对外上线仍不可回滚。",
      );
      onApplied();
    } catch (cause) {
      const failure = statusOf(cause);
      setError(`回退没有成功：${failure.reason}。当前生效值未变，不要当作已回退。`);
    } finally {
      setPending(null);
    }
  };

  const selected = data.phase === "ok" ? data.value.fields[field] : null;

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
          原因：没有对外上线的回滚写口，也没有「上一生效版本」指针（2.1 契约已逐项取证）。这里不给按钮——
          点了没反应的按钮等于假装能回滚。
        </p>
      </div>

      <div className="min-w-0 rounded border border-border p-3" data-testid="apr5-release-rollback-config">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <span className="text-sm">配置回滚</span>
          <span className="text-xs text-muted-foreground" data-testid="apr5-release-rollback-config-note">
            这是配置回滚：把某个字段写回历史版本的值，走实时配置写口并留审计。它不是对外上线回滚，两者不混为一谈。
          </span>
        </div>

        {data.phase === "loading" ? (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="apr5-release-rollback-config-loading">
            正在读版本历史与当前生效值…
          </p>
        ) : data.phase === "fail" ? (
          <p className="mt-2 text-xs" data-testid="apr5-release-rollback-config-unreadable">
            {failureCopy("read_failed").headline}（{data.reason}）不拿「没有历史」当作「无需回滚」。
          </p>
        ) : (
          <>
            <div className="mt-2 flex min-w-0 flex-wrap gap-2" data-testid="apr5-release-rb-fields">
              {LIVE_ROLLBACK_FIELDS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`rounded border px-2 py-1 text-xs ${
                    field === item.key ? "border-foreground" : "border-border text-muted-foreground"
                  }`}
                  data-testid={`apr5-release-rb-field-${item.key}`}
                  aria-pressed={field === item.key}
                  onClick={() => {
                    setField(item.key);
                    setError(null);
                    setResult(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {selected ? (
              <div className="mt-2 min-w-0 space-y-1">
                <p className="text-xs text-muted-foreground" data-testid="apr5-release-rb-current">
                  当前生效 {selected.current.text}（来源：{selected.source}）
                </p>
                {selected.history.length === 0 ? (
                  <p className="text-xs" data-testid="apr5-release-rb-nohistory">
                    版本读口没有回传历史行：不清楚这个字段的历史值，不猜。
                  </p>
                ) : (
                  <ul className="min-w-0 space-y-1" data-testid="apr5-release-rb-history">
                    {selected.history.map((row) => {
                      const same = row.text === selected.current.text;
                      const pendingKey = `${field}-${row.versionNo ?? "na"}`;
                      return (
                        <li
                          key={row.versionNo ?? row.text}
                          className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1"
                          data-testid={`apr5-release-rb-row-${field}-${row.versionNo ?? "na"}`}
                        >
                          <span className="text-xs">
                            v{row.versionNo ?? "?"} · {row.text}
                          </span>
                          <button
                            type="button"
                            className="rounded border border-border px-2 py-0.5 text-xs disabled:opacity-50"
                            data-testid={`apr5-release-rb-apply-${field}-${row.versionNo ?? "na"}`}
                            disabled={same || pending !== null}
                            title={same ? "与当前生效值相同，不必写。" : undefined}
                            onClick={() => void apply(field, row.versionNo, row.value, selected.current.text)}
                          >
                            {pending === pendingKey ? "回退中…" : same ? "与当前相同" : "回退到此值"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : null}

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

export function ReleaseSurface(): ReactNode {
  const [params, setParams] = useSearchParams();
  const employeeId = (params.get("employeeId") ?? "").trim();
  const pickedAction = (params.get("action") ?? "").trim();
  const employees = useEmployees();
  const actions = useReleaseActions(employeeId);
  const precheck = usePrecheck(employeeId);
  const [rollbackNonce, setRollbackNonce] = useState(0);
  const rollback = useRollback(employeeId, rollbackNonce);
  const now = new Date();
  const windowFrom = new Date(now.getTime() - RELEASE_AUDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  // 从值班台「去上线」跳进来时，标题要能看出是哪个员工（上下文走 URL 参数，这里只做展示）。
  const pickedName =
    employeeId !== "" && employees.phase === "ok"
      ? employees.value.find((row) => row.id === employeeId)?.name ?? ""
      : "";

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
      <p className="max-w-prose min-w-0 break-words text-xs text-muted-foreground" data-testid="apr5-release-sub">
        这里是「对外上线」面，不是待处理队列：队列里的审批决定仍在待处理里做。下面只列已经实测可用的上线动作入口，
        以及三件当前没有读口或写口的事 —— 缺什么就写明缺哪个口，不摆示例行。
      </p>

      <section className="min-w-0 space-y-2" data-testid="apr5-release-actions" aria-label="可执行的上线动作">
        <h3 className="text-sm font-medium">可执行的上线动作</h3>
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

      <section
        className="min-w-0 space-y-2"
        data-testid="apr5-release-precheck"
        data-precheck={precheck.phase}
        aria-label="上线前检查"
      >
        <h3 className="text-sm font-medium">上线前检查</h3>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-precheck-gate">
          拦截由服务端迁移闸执行：条件不满足时服务端以 409 守卫失败拒绝，生命周期不写、审计不落；本块只提前
          提示，不代替服务端拒绝。
        </p>
        {precheck.phase === "loading" ? (
          <p className="text-xs text-muted-foreground" data-testid="apr5-release-precheck-loading">
            正在核对可取证的前置项…
          </p>
        ) : precheck.phase === "fail" ? (
          <p className="text-xs" data-testid="apr5-release-precheck-fail" data-fail-kind={precheck.kind}>
            前置项读不到：{precheck.reason}。不拿「未检查」当作「通过」。
          </p>
        ) : (
          <>
            <ul className="space-y-1" data-testid="apr5-release-precheck-list">
              {precheck.value.map((item) => (
                <li
                  key={item.key}
                  className="text-xs"
                  data-testid={`apr5-release-check-${item.key}`}
                  data-check={item.state}
                  data-blocks={item.blocks ? "1" : "0"}
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="ml-2" data-testid={`apr5-release-check-state-${item.key}`}>
                    {item.state === "pass"
                      ? "通过"
                      : item.state === "fail"
                        ? "未通过（服务端会拒）"
                        : "提示，不参与拦截"}
                  </span>
                  <span className="block text-muted-foreground" data-testid={`apr5-release-check-detail-${item.key}`}>
                    {item.detail}
                  </span>
                  <span className="block text-muted-foreground" data-testid={`apr5-release-check-evidence-${item.key}`}>
                    取证方式：{item.evidence}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground" data-testid="apr5-release-precheck-verdict">
              {precheck.value.some((item) => item.blocks && item.state === "fail")
                ? "有可取证的前置项未通过：按当前条件执行上线会被服务端拒绝，先把未通过项补齐。"
                : precheck.value.some((item) => item.blocks && item.state === "unknown")
                  ? "有前置项读不到：不当作通过，执行前请先核实。"
                  : "可取证的前置项都已通过；服务端仍会在写入时复验（含身份绑定等无读口项）。"}
            </p>
          </>
        )}
      </section>

      <RollbackPanel employeeId={employeeId} data={rollback} onApplied={() => setRollbackNonce((n) => n + 1)} />

      <section className="min-w-0 space-y-2" data-testid="apr5-release-log" aria-label="上线动作记录">
        <h3 className="text-sm font-medium">上线动作记录</h3>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-log-scope">
          范围：按员工读取审计事件（最近 {RELEASE_AUDIT_WINDOW_DAYS} 天窗口，每次最多 {RELEASE_AUDIT_LIMIT} 条）。
          只显示契约里可观察的两列（操作者 / 生效时刻）；生效目标与回滚基线在下方写明不可观察。
        </p>

        <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="apr5-release-picker">
          <span className="text-xs text-muted-foreground">按员工看：</span>
          {employees.phase === "ok" && employees.value.length > 0 ? (
            employees.value.map((row) => {
              const active = row.id === employeeId;
              return (
                <button
                  key={row.id}
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs"
                  data-testid={`apr5-release-pick-${row.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    if (active) next.delete("employeeId");
                    else next.set("employeeId", row.id);
                    setParams(next, { replace: true });
                  }}
                >
                  {row.name || row.id}
                </button>
              );
            })
          ) : employees.phase === "fail" ? (
            <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-fail">
              员工台账这次没有读到：{employees.reason}（未选员工前不读审计）
            </span>
          ) : employees.phase === "ok" ? (
            <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-empty">
              员工台账里没有可选的员工。
            </span>
          ) : (
            <span className="text-xs text-muted-foreground" data-testid="apr5-release-picker-loading">
              正在读取员工台账…
            </span>
          )}
        </div>

        {employeeId === "" ? (
          <p className="text-xs text-muted-foreground" data-testid="apr5-release-needs-scope">
            先选一位员工：上线动作按员工归属，没有员工就查不到动作，本页不凭想象列行。
          </p>
        ) : actions.phase === "loading" ? (
          <p className="text-xs text-muted-foreground" data-testid="apr5-release-log-loading">
            正在读取所选员工的上线动作…
          </p>
        ) : actions.phase === "fail" ? (
          <p
            className="rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-log-fail"
            data-fail-kind={actions.kind}
          >
            {actions.kind === "login" ? "需重新登录：" : actions.kind === "unwired" ? "读口未接通：" : "这次没能读到："}
            {actions.reason}
          </p>
        ) : actions.value.length === 0 ? (
          <p className="rounded border border-dashed border-border p-3 text-xs" data-testid="apr5-release-log-empty">
            所选窗口内没有上线动作。
            <span className="block text-muted-foreground" data-testid="apr5-release-log-empty-cond">
              窗口 {windowFrom.toISOString()} → {now.toISOString()}；过滤：动作码{" "}
              {RELEASE_AUDIT_ACTIONS.map((action) => action.code).join(" / ")}；员工 {employeeId}。
            </span>
          </p>
        ) : (
          <div
            className="overflow-x-auto"
            data-testid="apr5-release-log-scroll"
            data-scroll="x"
            tabIndex={0}
            aria-label="上线动作记录表格（容器内横向滚动，窄屏不把列压成单字）"
          >
          <table className="w-full min-w-[520px] text-xs" data-testid="apr5-release-log-table">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="p-1">动作</th>
                <th className="p-1">操作者</th>
                <th className="p-1">生效时刻</th>
                <th className="p-1">审计编号</th>
              </tr>
            </thead>
            <tbody>
              {actions.value.map((row, index) => (
                <tr key={`${row.eventId ?? "na"}-${index}`} data-testid={`apr5-release-log-row-${index}`}>
                  <td className="p-1">
                    <span>{RELEASE_AUDIT_ACTIONS.find((action) => action.code === row.action)?.label ?? row.action}</span>
                    <span className="block text-muted-foreground">员工 {row.employeeId}</span>
                  </td>
                  <td className="p-1" data-testid={`apr5-release-log-actor-${index}`}>
                    {row.actor}
                  </td>
                  <td className="p-1" data-testid={`apr5-release-log-at-${index}`}>
                    {atText(row.at)}
                  </td>
                  <td className="p-1">
                    {row.eventId ? (
                      <Link
                        className="underline"
                        to={`/audit?detail=${encodeURIComponent(row.eventId)}`}
                        data-testid={`apr5-release-log-link-${index}`}
                      >
                        {row.eventId}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">记录里没有给出事件编号</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}

        <ul className="min-w-0 space-y-2" data-testid="apr5-release-unobservable">
          {IMMUTABLE_FIELDS.map((field) => (
            <li
              key={field.key}
              className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
              data-testid={`apr5-release-unobservable-${field.key}`}
            >
              <b className="mr-2">{field.label}</b>
              <span className="text-muted-foreground">{field.reason}</span>
            </li>
          ))}
        </ul>
      </section>

      <ReleaseGateCard />

      <section className="min-w-0 space-y-2" data-testid="apr5-release-gaps" aria-label="暂无读口或写口的上线环节">
        <h3 className="text-sm font-medium">暂无读口或写口的上线环节</h3>
        <ul className="min-w-0 space-y-2">
          <li
            className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-gap-history"
          >
            <b className="mr-2">上线记录</b>
            <span className="text-muted-foreground">
              部分可读：上面只列四个已实测动作码在窗口内的审计事件；更早的历史与其它动作码需另翻审计，本页不拼台账。
            </span>
          </li>
          <li
            className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-gap-rollback"
          >
            <b className="mr-2">回滚</b>
            <span className="text-muted-foreground">
              缺写口：没有回滚写口，也就没有「上一生效版本」可回；本页不给回滚按钮，避免点了没反应。
            </span>
          </li>
          <li
            className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
            data-testid="apr5-release-gap-channel"
          >
            <b className="mr-2">通道绑定</b>
            <span className="text-muted-foreground">
              缺读口也缺写口：渠道绑定不属于本 change，渠道可达性只能作上线前检查项，本页不展示绑定状态。
            </span>
          </li>
        </ul>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-no-fixtures">
          本页不写示例行，也不把一次「已保存」说成一次「已上线」；三者补口后另立 change。
        </p>
      </section>
    </div>
  );
}
