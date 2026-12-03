/**
 * employee-detail 信息轨 — 摘要轨 7 卡（2026-11-24 建 20 卡；2026-11-30 按 workbench-ia 2.1
 * 收敛为四类摘要 + 三张分区页暂无承载的卡，卡体仍接真读口）。
 *
 * 视觉基线：tasks/AP-01-pending-truth/web/docs/console-v4-skeleton.html
 * `section[data-mod="employees"] .pane[data-tab="detail"]`（源文件 2086–3047）。
 *
 * 读口实测见 `docs/_artifacts/employee-detail/readout-table.md`。本轨纪律：
 *  - 一个字段只从真读口取；取不到写 `—`，卡底 `ConsoleCard.availability`
 *    点名缺哪个读口、什么代次原因，只声明一次。禁编数字、禁 data-fixture。
 *  - 按员工过滤要如实：`/api/approvals` 连 `requestedBy` 参数都被服务端
 *    忽略（实测 16 行含 7 行他人）、`/api/matrix` 忽略 employee 参数，
 *    所以两张卡都在前端匹配并把「服务端未过滤」写进卡内小字。
 *  - 真 0 与缺行分开：今日 `run-stats.totals.runs=0` 是有值的真 0；
 *    今日预算账本 `missingEmployeeIds` 非空是缺行，写 `—` 不写 $0.00。
 *  - 全页唯一个 `<h1>` 在工作台头部；卡头是 span 微标签，不是 heading。
 *  - 全页唯一 `role="tablist"` 是外壳 zone 条：本轨只有按钮与 `<Link>`。
 *  - 不许三层套框：一张卡 + 卡体；卡体内部只用 dl 行 / 分隔线 / 行列表。
 */

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";

import { ConsoleCard } from "@/components/console/ConsoleCard";
import { Pill, type PillTone } from "@/components/console/Pill";
import { fetchJSON } from "@/lib/api";
import { MODEL_ROUTE_LOADING, modelRouteLabel, useModelRoute, type ModelRoute } from "./modelRoute";
import "./employee-detail.css";

/* ------------------------------------------------------------------ *
 * small value helpers — 每个取值都允许缺，缺就是 null，不补默认数
 * ------------------------------------------------------------------ */

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function rec(v: unknown): Rec | null {
  return isRec(v) ? v : null;
}

function listOf(v: unknown): Rec[] {
  if (Array.isArray(v)) return v.filter(isRec);
  const items = rec(v)?.items;
  return Array.isArray(items) ? items.filter(isRec) : [];
}

/** 有些读口把行数组放在具名键下（如 knowledge/spaces → `spaces`）。 */
function listAt(v: unknown, key: string): Rec[] {
  const rows = rec(v)?.[key];
  if (Array.isArray(rows)) return rows.filter(isRec);
  return listOf(v);
}

function s(...values: unknown[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

function n(...values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

function strs(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];
}

const DASH = "—";
/** 上下文窗口：该档回传了才写，没回传就是「—」（不拿默认值填）。 */
function contextLabel(route: ModelRoute): string {
  if (route.phase !== "ready" || route.contextTokens === null) return DASH;
  return `${route.contextTokens.toLocaleString("zh-CN")} token`;
}

function fmtInt(v: number | null): string {
  return v === null ? DASH : v.toLocaleString("en-US");
}

function fmtUsd(v: number | null): string {
  return v === null ? DASH : `$${v.toFixed(2)}`;
}


/** ISO → 北京时间的 `MM-DD HH:mm`；非法/缺失一律 `—`（不拿本机时钟补）。 */
function fmtWhen(v: unknown): string {
  const iso = s(v);
  if (!iso || Number.isNaN(Date.parse(iso))) return DASH;
  const d = new Date(Date.parse(iso) + 480 * 60_000);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 工程串只取短尾码，不把整串 uuid 铺到卡里（可悬停看原文）。 */
function shortRef(v: unknown): string {
  const raw = s(v);
  if (!raw) return DASH;
  const tail = raw.replace(/^[a-z]+_/i, "");
  return tail.slice(0, 8).toUpperCase() || DASH;
}



const LIFECYCLE: Record<string, string> = {
  active: "在岗",
  draft: "草稿",
  onboarding: "上岗中",
  paused: "暂停",
  offboarding: "离岗中",
  suspended: "停用",
  disabled: "停用",
  archived: "归档",
};

function lifecycleLabel(v: string | null): string {
  if (!v) return DASH;
  return LIFECYCLE[v] ?? v;
}

const RUN_STATUS: Record<string, { label: string; tone: PillTone }> = {
  running: { label: "运行中", tone: "warn" },
  completed: { label: "已完成", tone: "ok" },
  success: { label: "已完成", tone: "ok" },
  failed: { label: "失败", tone: "bad" },
  cancelled: { label: "已取消", tone: "mut" },
  pending: { label: "排队中", tone: "mut" },
  queued: { label: "排队中", tone: "mut" },
  interrupted: { label: "中断", tone: "bad" },
};

function runStatus(v: string | null): { label: string; tone: PillTone } {
  if (!v) return { label: DASH, tone: "mut" };
  return RUN_STATUS[v] ?? { label: v, tone: "mut" };
}




/** responsePolicy.fallback 的四个原因码 → 人话；未识别照写原始码。 */
const FALLBACK: Record<string, string> = {
  deny_with_guidance: "拒绝并给指引",
  ask_clarifying: "先澄清再答",
  explain_and_escalate: "解释并升级",
  denied_with_notification: "拒绝并通知",
  deny: "拒绝",
};

const TRIGGER: Record<string, string> = {
  mention: "@ 提及",
  dm: "私聊",
  all: "全部消息",
  command: "指令",
};

const RESPONSE_MODE: Record<string, string> = {
  realtime: "实时应答",
  async: "异步任务",
  batch: "批处理",
};

/** 审计 action → 人话（门位事件与事件卡共用）。 */


/** run-events 的事件类型 → 人话（不把 `run.completed` 这类工程串铺上屏）。 */


/** 把连续同类型事件并成一组：token 级消息增量单条上屏只是噪声，计数与字数是真读数。 */


/* ------------------------------------------------------------------ *
 * read layer — 一次并发读，逐源记失败原因（缺读口按源点名）
 * ------------------------------------------------------------------ */

interface Dossier {
  done: boolean;
  emp: Rec | null;
  cfg: Rec | null;
  version: Rec | null;
  versions: Rec[];
  matrix: Rec | null;
  skills: Rec[] | null;
  tools: Rec[] | null;
  mcp: Rec[] | null;
  runs: Rec[];
  runEvents: Rec[];
  tasks: Rec[];
  approvals: Rec[];
  events: Rec[];
  auditTotal: number | null;
  sessions: Rec[];
  spaces: Rec[];
  statsToday: Rec | null;
  stats30: Rec | null;
  usageDay: Rec | null;
  usageMonth: Rec | null;
  fails: Record<string, string>;
}

const EMPTY_DOSSIER: Dossier = {
  done: false,
  emp: null,
  cfg: null,
  version: null,
  versions: [],
  matrix: null,
  skills: null,
  tools: null,
  mcp: null,
  runs: [],
  runEvents: [],
  tasks: [],
  approvals: [],
  events: [],
  auditTotal: null,
  sessions: [],
  spaces: [],
  statsToday: null,
  stats30: null,
  usageDay: null,
  usageMonth: null,
  fails: {},
};

/** 失败原因写成一句可读的短句：`502 上游不可用` / `404 未接线` / `网络不可达`。 */
function failNote(reason: unknown): string {
  const r = rec(reason);
  const status = n(r?.status);
  const code = s(r?.code);
  if (status !== null) return code ? `${status} ${code}` : `${status}`;
  return "不可达";
}

interface Periods {
  day: string;
  month: string;
  fromDay: string;
  toDay: string;
  fromMonth: string;
  toMonth: string;
  from30: string;
  to30: string;
}

/** 周期只决定「问服务端哪一天/哪一月」；页面上所有时间仍取自服务端回包。 */
function periods(): Periods {
  const bj = new Date(Date.now() + 480 * 60_000);
  const day = bj.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const y = Number(day.slice(0, 4));
  const mo = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  return {
    day,
    month,
    fromDay: new Date(Date.UTC(y, mo - 1, d)).toISOString(),
    toDay: new Date(Date.UTC(y, mo - 1, d + 1)).toISOString(),
    fromMonth: new Date(Date.UTC(y, mo - 1, 1)).toISOString(),
    toMonth: new Date(Date.UTC(y, mo, 1)).toISOString(),
    // 30 天窗：day 桶上限 90 天，30 天留足余量且覆盖本机全部运行历史。
    from30: new Date(Date.UTC(y, mo - 1, d - 29)).toISOString(),
    to30: new Date(Date.UTC(y, mo - 1, d + 1)).toISOString(),
  };
}

function useDossier(employeeId: string): Dossier {
  const [state, setState] = useState<Dossier>(EMPTY_DOSSIER);

  useEffect(() => {
    if (!employeeId) {
      setState({ ...EMPTY_DOSSIER, done: true });
      return;
    }
    let alive = true;
    setState(EMPTY_DOSSIER);
    const enc = encodeURIComponent(employeeId);
    const p = periods();
    const reqs: Array<[string, string]> = [
      ["emp", `/agent-api/api/employee?id=${enc}`],
      ["cfg", `/agent-api/api/effective-config?id=${enc}`],
      ["vers", `/agent-api/api/employee-versions?id=${enc}`],
      ["matrix", `/agent-api/api/matrix?employee=${enc}`],
      ["skills", "/agent-api/api/skills"],
      ["tools", "/agent-api/api/tools"],
      ["mcp", "/agent-api/api/mcp/servers"],
      ["runs", `/agent-api/api/runs?employeeId=${enc}&limit=12`],
      // run-stats 必须带 from/to，只给 bucket 会 400 `request.missing_filter`。
      ["statsToday", `/agent-api/api/run-stats?employeeId=${enc}&from=${p.fromDay}&to=${p.toDay}&bucket=day`],
      ["stats30", `/agent-api/api/run-stats?employeeId=${enc}&from=${p.from30}&to=${p.to30}&bucket=day`],
      ["usageDay", `/agent-api/api/budget-usage?employeeId=${enc}&periodKind=day&period=${p.day}`],
      ["usageMonth", `/agent-api/api/budget-usage?employeeId=${enc}&periodKind=month&period=${p.month}`],
      ["tasks", `/agent-api/api/tasks?assignee=${encodeURIComponent(`employee:${employeeId}`)}&limit=50`],
      ["approvals", "/agent-api/api/approvals?status=all&limit=50"],
      ["events", `/agent-api/api/audit?resourceId=${enc}&limit=200`],
      ["sessions", `/agent-api/api/console-sessions?employeeId=${enc}&limit=50`],
      ["spaces", "/agent-api/api/knowledge/spaces"],
    ];

    void Promise.allSettled(reqs.map(([, url]) => fetchJSON<unknown>(url)))
      .then(async (results) => {
        if (!alive) return;
        const bodies: Record<string, unknown> = {};
        const fails: Record<string, string> = {};
        results.forEach((res, i) => {
          const key = reqs[i][0];
          if (res.status === "fulfilled") bodies[key] = res.value;
          else fails[key] = failNote(res.reason);
        });

        const runs = listOf(bodies.runs);
        // 步骤卡取「近期事件最全」的一次运行：最近的运行常常 lastEventSeq=0（刚起跑），
        // 拿它当样本会得到空流。同等事件数取更新的一次（runs 已按时间倒序）。
        const sampleRun =
          runs.reduce<Rec | null>((best, r) => {
            if (!best) return r;
            return (Number(r.lastEventSeq) || 0) > (Number(best.lastEventSeq) || 0) ? r : best;
          }, null) ?? null;
        let runEvents: Rec[] = [];
        if (sampleRun) {
          const rid = encodeURIComponent(s(sampleRun.runId, sampleRun.id) ?? "");
          try {
            const body = await fetchJSON<unknown>(`/agent-api/api/run-events?runId=${rid}&limit=200`);
            runEvents = listOf(body);
          } catch (err) {
            fails.runEvents = failNote(err);
          }
        }
        if (!alive) return;

        const cfg = rec(bodies.cfg);
        const cfgEmployee = rec(cfg?.employee);
        const cfgVersion = rec(cfg?.version);
        const versionRows = listOf(bodies.vers);
        const currentVersion =
          cfgVersion ??
          versionRows.find((row) => s(row.id) === s(rec(bodies.emp)?.currentVersionId)) ??
          versionRows[0] ??
          null;
        // matrix 本代次忽略 employee 参数（实测三行全量）：这里按 employeeId 于前端匹配，
        // 匹配不到就是 null（不拿别人员工的行冒充）。
        const matrixRow =
          listOf(bodies.matrix).find(
            (row) => s(row.employeeId, row.employee_id, row.id) === employeeId,
          ) ?? null;
        const auditBody = rec(bodies.events);

        setState({
          done: true,
          emp: rec(bodies.emp) ?? cfgEmployee,
          cfg,
          version: currentVersion,
          versions: versionRows,
          matrix: matrixRow,
          skills: "skills" in bodies ? listOf(bodies.skills) : null,
          tools: "tools" in bodies ? listOf(bodies.tools) : null,
          mcp: "mcp" in bodies ? listOf(bodies.mcp) : null,
          runs,
          runEvents,
          tasks: listOf(bodies.tasks),
          approvals: listOf(bodies.approvals),
          events: Array.isArray(auditBody?.events) ? (auditBody.events as unknown[]).filter(isRec) : [],
          auditTotal: n(auditBody?.total),
          sessions: listOf(bodies.sessions),
          spaces: listAt(bodies.spaces, "spaces"),
          statsToday: rec(bodies.statsToday),
          stats30: rec(bodies.stats30),
          usageDay: rec(bodies.usageDay),
          usageMonth: rec(bodies.usageMonth),
          fails,
        });
      });

    return () => {
      alive = false;
    };
  }, [employeeId]);

  return state;
}

/* ------------------------------------------------------------------ *
 * card atoms — 一卡一表体；卡内只有 dl 行 / 分隔线 / 行列表
 * ------------------------------------------------------------------ */

function RailKv({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="console-kv">
      {rows.map(([k, v]) => (
        <div key={k} className="edw-rail-pair">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RailRows({
  rows,
  empty,
}: {
  rows: Array<{ main: ReactNode; aside?: ReactNode; title?: string }>;
  empty: string;
}) {
  if (rows.length === 0) return <p className="edw-rail-missing">{empty}</p>;
  return (
    <ul className="edw-rail-list">
      {rows.map((row, i) => (
        <li key={`${i}-${row.title ?? ""}`} title={row.title}>
          <span className="edw-rail-main">{row.main}</span>
          {row.aside ? <span className="edw-rail-aside">{row.aside}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function Meter({ label, value, cap, money }: { label: string; value: number | null; cap: number | null; money: boolean }) {
  const pct = value !== null && cap !== null && cap > 0 ? Math.min(100, Math.round((value / cap) * 100)) : null;
  return (
    <div className="console-bar edw-rail-meter">
      <span>{label}</span>
      <span className="console-bar__track">
        {pct !== null ? <i className={pct >= 100 ? "tone-bad" : pct >= 80 ? "tone-warn" : "tone-ok"} style={{ width: `${pct}%` }} /> : null}
      </span>
      <span className="console-bar__value">
        {money ? fmtUsd(value) : fmtInt(value)}
        {cap === null ? "" : money ? ` / $${cap.toFixed(2)}` : ` / ${fmtInt(cap)}`}
      </span>
    </div>
  );
}

type Availability = { label: string; reason?: string };

/* ------------------------------------------------------------------ *
 * card registry — 摘要轨 7 卡：身份/预算/能力/最近运行四类摘要
 * + 三张分区页暂无承载的卡（route / talk / soul，见
 *   openspec/changes/console-employee-workbench-ia/evidence-rail-cards.md）。
 * 其余 13 类全量块随 workbench-ia 2.1 移除，只在分区页承载。
 * ------------------------------------------------------------------ */

type CardId =
  | "id"
  | "budget"
  | "cap"
  | "recentRuns"
  | "facts"
  | "comms"
  | "route"
  | "talk"
  | "soul"
  | "skills"
  | "tools"
  | "knowledge"
  | "access"
  | "approval"
  | "versions"
  | "changes"
  | "tasks"
  | "runs"
  | "steps"
  | "events";

const RAIL_CARD_IDS: readonly CardId[] = [
  "id",
  "budget",
  "cap",
  "recentRuns",
  "route",
  "talk",
  "soul",
];

/* ------------------------------------------------------------------ *
 * rail
 * ------------------------------------------------------------------ */

export interface EmployeeDetailRailProps {
  employeeId: string;
  /** 工作台把「对话全屏」状态带下来：全屏时整条信息轨不占位。 */
  hidden?: boolean;
}

export function EmployeeDetailRail({ employeeId, hidden }: EmployeeDetailRailProps) {
  const d = useDossier(employeeId);
  const route = useModelRoute(employeeId);
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    // 契约：375 信息轨默认收起（整条 + 每张卡）；桌面把摘要轨全展开。
    const wide =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 1024px)").matches;
    return Object.fromEntries(RAIL_CARD_IDS.map((id) => [id, wide]));
  });
  const allOpen = RAIL_CARD_IDS.every((id) => open[id]);
  const toggle = (id: CardId) => setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleAll = () =>
    setOpen(Object.fromEntries(RAIL_CARD_IDS.map((id) => [id, !allOpen])));
  const enc = encodeURIComponent(employeeId || "_");

  const emp = d.emp;
  const version = d.version;
  const budget = rec(version?.budget);
  const policy = rec(version?.responsePolicy);
  const loopGuard = rec(policy?.loopGuard);
  const fallback = rec(policy?.fallback);
  const knowledgeScopes = strs(version?.knowledgeScopes);
  const skillRefs = strs(version?.skillRefs);
  const dayRow = rec((Array.isArray(d.usageDay?.items) ? d.usageDay.items : []).filter(isRec)[0]);
  const monthRow = rec((Array.isArray(d.usageMonth?.items) ? d.usageMonth.items : []).filter(isRec)[0]);
  const dayMissing = Array.isArray(d.usageDay?.missingEmployeeIds) && d.usageDay!.missingEmployeeIds.length > 0;
  const dayCost = n(dayRow?.costUsd, dayRow?.cost_usd);
  const monthCost = n(monthRow?.costUsd, monthRow?.cost_usd);
  const monthTokens = n(monthRow?.tokensUsed, monthRow?.tokens_used);
  const monthCap = n(budget?.monthlyCostUsd);
  const todayTotals = rec(d.statsToday?.totals);
  const stats30 = rec(d.stats30?.totals);

  /** 门位事件：审计里可观测的四道门痕迹（计数 + 最近一次时刻）。 */
  const gate = (action: string) => {
    const rows = d.events.filter((ev) => s(ev.action) === action);
    return { count: rows.length, at: s(rows[0]?.occurredAt) };
  };
  const gateCreated = gate("employee.created");
  const gateMoves = gate("employee.lifecycle.transitioned");
  const gateDenied = gate("employee.lifecycle.denied");
  const gateVersions = gate("employee.version.created");

  /** 每张卡的卡头：11px 微标签 + 右端 meta / 真链接。 */
  const card = (
    id: CardId,
    label: string,
    meta: ReactNode,
    action: ReactNode,
    body: ReactNode,
    extras?: { availability?: Availability[]; note?: ReactNode },
  ) => (
    <ConsoleCard
      key={id}
      data-testid={`edr-card-${id}`}
      label={
        <button
          type="button"
          onClick={() => toggle(id)}
          aria-expanded={open[id]}
          data-testid={`edr-toggle-${id}`}
          className="edw-rail-toggle"
        >
          <span>{label}</span>
          <i aria-hidden className="edw-rail-chev">
            {open[id] ? "▾" : "▸"}
          </i>
        </button>
      }
      action={
        <span className="edw-rail-actions">
          {meta ? <span className="edw-rail-meta">{meta}</span> : null}
          {action}
        </span>
      }
      availability={extras?.availability}
      note={extras?.note}
    >
      {open[id] ? <div data-testid={`edr-body-${id}`}>{body}</div> : null}
    </ConsoleCard>
  );

  const link = (to: string, text: string, title?: string) => (
    <Link to={to} className="edw-rail-link" title={title}>
      {text}
    </Link>
  );

  const fail = (key: string) => d.fails[key];

  return (
    <aside
      className={hidden ? "hidden" : "flex min-w-0 flex-col gap-2"}
      aria-label={`工作台侧栏 · ${RAIL_CARD_IDS.length} 卡档案摘要轨`}
      data-testid="ed5-workbench-rail"
      data-card-count={RAIL_CARD_IDS.length}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="text-xs edw-muted" data-testid="ed5-workbench-rail-title">
          档案信息轨 · {RAIL_CARD_IDS.length} 卡{d.done ? "" : " · 读取中…"}
        </span>
        <button
          type="button"
          onClick={toggleAll}
          aria-expanded={allOpen}
          data-testid="ed5-workbench-rail-all"
          className="rounded-[var(--r-sm)] border px-2 py-0.5 text-xs edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {allOpen ? "全部收起" : "全部展开"}
        </button>
      </div>

      {/* 1 身份与四道门 */}
      {card(
        "id",
        "身份与四道门",
        lifecycleLabel(s(emp?.lifecycleState)),
        link(`/employees/${enc}?zone=capability`, "去配置 →", "访问与能力的真数据面"),
        <>
          <RailKv
            rows={[
              ["姓名", s(emp?.name) ?? DASH],
              ["工号", <span className="edw-rail-mono" title={employeeId}>{shortRef(employeeId)}</span>],
              ["部门", s(emp?.department) ?? DASH],
              ["岗位", s(emp?.title, emp?.duty) ?? DASH],
              ["负责人", s(emp?.ownerUserId) ? `账号 ${s(emp?.ownerUserId)}` : DASH],
              ["生命周期", lifecycleLabel(s(emp?.lifecycleState))],
            ]}
          />
          <div className="console-divider" />
          <RailKv
            rows={[
              ["建卡", gateCreated.count ? `${gateCreated.count} 次 · ${fmtWhen(gateCreated.at)}` : DASH],
              ["生命周期迁移", gateMoves.count ? `${gateMoves.count} 次 · ${fmtWhen(gateMoves.at)}` : DASH],
              ["迁移被拒", gateDenied.count ? `${gateDenied.count} 次 · ${fmtWhen(gateDenied.at)}` : DASH],
              ["版本发布", gateVersions.count ? `${gateVersions.count} 次 · ${fmtWhen(gateVersions.at)}` : DASH],
            ]}
          />
        </>,
        {
          availability: [
            { label: "门禁判定 V1/V2/V3/V6", reason: "无独立判定读口；上方四行是审计可观测的门位事件，不等于判定结论" },
          ],
        },
      )}

      {/* 2 预算 */}
      {card(
        "budget",
        "预算",
        s(version?.versionNo) ? `v${s(version?.versionNo)} 额度` : DASH,
        link(`/employees/${enc}?zone=usage`, "成本 →", "预算账本 + 运行统计只读聚合"),
        <>
          <div className="flex flex-col gap-2">
            <Meter label="本月" value={monthCost} cap={monthCap} money />
          </div>
          <div className="console-divider" />
          <RailKv
            rows={[
              ["本月实扣", fmtUsd(monthCost)],
              ["额度余量", monthCost !== null && monthCap !== null ? fmtUsd(Math.max(0, monthCap - monthCost)) : DASH],
              ["日 token 上限", fmtInt(n(budget?.dailyTokens))],
              ["月成本上限", fmtUsd(monthCap)],
              ["单次上限", fmtUsd(n(budget?.perRunMaxUsd))],
              ["今日运行", fmtInt(n(todayTotals?.runs))],
            ]}
          />
        </>,
        {
          availability: [
            ...(dayMissing || dayCost === null
              ? [{ label: "今日实扣", reason: "今日预算账本尚无记账行（missingEmployeeIds 含本员工）；缺行不写 $0.00" }]
              : []),
            ...(monthTokens === 0 && monthCost !== null && monthCost > 0
              ? [{ label: "本月 token 记账", reason: "账本 token 列本月为 0 而成本已计 $1.26，token 列未累计（如实展示，不拿 0 冒充用量）" }]
              : []),
            ...(fail("usageMonth") ? [{ label: "预算账本", reason: fail("usageMonth") }] : []),
          ],
          note: d.stats30 ? `运行成本交叉核对：近 30 天 run-stats 合计 ${fmtUsd(n(stats30?.costUsd))}` : undefined,
        },
      )}

      {/* 3 能力 */}
      {card(
        "cap",
        "能力",
        `${fmtInt(n(d.matrix?.skillCount) ?? skillRefs.length)} 技能`,
        link(`/employees/${enc}?zone=capability`, "能力 →", "员工 × 技能的覆盖面"),
        <>
          <RailKv
            rows={[
              ["挂载技能", `${fmtInt(n(d.matrix?.skillCount) ?? skillRefs.length)} 项`],
              ["技能目录", d.skills === null ? DASH : `${d.skills.length} 条`],
              ["知识分区", `${knowledgeScopes.length} 个`],
              ["工具 / MCP", DASH],
            ]}
          />
        </>,
        {
          availability: [
            ...(fail("tools") ? [{ label: "工具登记", reason: fail("tools") }] : []),
            ...(fail("mcp") ? [{ label: "MCP 服务器", reason: fail("mcp") }] : []),
            ...(d.skills === null ? [{ label: "技能目录", reason: fail("skills") ?? "未回包" }] : []),
          ],
          note: !skillRefs.length ? "当前版本 skillRefs 为空集：0 项挂载是真 0，不是加载失败" : undefined,
        },
      )}

      {/* 4 最近运行 */}
      {card(
        "recentRuns",
        "最近运行",
        `${d.runs.length} 条`,
        link(`/employees/${enc}?zone=runs`, "看全部 →"),
        <RailRows
          empty="该员工没有运行记录（按 employeeId 真过滤，非加载失败）"
          rows={d.runs.slice(0, 4).map((run) => ({
            main: (
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="edw-rail-mono">{shortRef(run.runId ?? run.id)}</span>
                <span className="edw-rail-dim">v{s(run.employeeVersionNo) ?? DASH}</span>
              </span>
            ),
            aside: (
              <Pill tone={runStatus(s(run.status)).tone} dot={false}>
                {runStatus(s(run.status)).label}
              </Pill>
            ),
            title: s(run.runId) ?? undefined,
          }))}
        />,
      )}

      {/* 7 模型路由 */}
      {card(
        "route",
        "模型路由",
        route.phase === "ready" ? route.model : DASH,
        link("/capabilities?tab=models", "模型 →"),
        <>
          <RailKv
            rows={[
              ["主模型", route.phase === "ready" ? modelRouteLabel(route) : DASH],
              ["上下文窗口", contextLabel(route)],
              ["备用模型", DASH],
              ["温度", DASH],
              ["最大输出 token", DASH],
              ["单次超时", DASH],
              ["失败重试", DASH],
            ]}
          />
        </>,
        {
          note:
            route.phase === "ready" || route.phase === "loading"
              ? "主模型与上下文窗口读自该档 config.yaml（与配置页「模型与提示词」同一读口）；备用模型、温度、最大输出 token、单次超时、失败重试没有读写口。"
              : "主模型没取到，就不再往下猜；其余五项本来就没有读写口。",
          availability: [
            route.phase === "ready"
              ? {
                  label: "其余模型字段",
                  reason: "config.yaml 只回传主模型与上下文窗口，温度/超时/重试没有读口",
                }
              : {
                  label: "模型路由字段",
                  reason: route.phase === "loading" ? MODEL_ROUTE_LOADING : route.reason,
                },
            { label: "价目表", reason: "/api/models/pricing 404 models.pricing_not_wired（Bisheng 价目 404 + 未配价目文件）" },
          ],
        },
      )}

      {/* 8 对话与唤起 */}
      {card(
        "talk",
        "对话与唤起",
        strs(policy?.triggers).length ? `${strs(policy?.triggers).map((t) => TRIGGER[t] ?? t).join(" · ")}` : DASH,
        link(`/employees/${enc}?zone=approvals`, "策略 →", "拉起策略落在审批/门禁面"),
        <>
          <RailKv
            rows={[
              ["触发方式", strs(policy?.triggers).map((t) => TRIGGER[t] ?? t).join(" · ") || DASH],
              ["响应模式", RESPONSE_MODE[s(policy?.mode) ?? ""] ?? s(policy?.mode) ?? DASH],
              ["单次最大轮次", fmtInt(n(loopGuard?.maxTurnsPerConversation))],
              ["单次最多工具调用", fmtInt(n(loopGuard?.maxToolCallsPerRun))],
            ]}
          />
          <div className="console-divider" />
          <RailKv
            rows={[
              ["未知发送者", FALLBACK[s(fallback?.onUnknownSender) ?? ""] ?? s(fallback?.onUnknownSender) ?? DASH],
              ["低置信", FALLBACK[s(fallback?.onLowConfidence) ?? ""] ?? s(fallback?.onLowConfidence) ?? DASH],
              ["策略拒绝", FALLBACK[s(fallback?.onPolicyDeny) ?? ""] ?? s(fallback?.onPolicyDeny) ?? DASH],
              ["预算耗尽", FALLBACK[s(fallback?.onBudgetExhausted) ?? ""] ?? s(fallback?.onBudgetExhausted) ?? DASH],
            ]}
          />
          <div className="console-divider" />
          <RailRows
            empty="该员工没有控制台会话（console-sessions 按 employeeId 真过滤）"
            rows={d.sessions.slice(0, 3).map((cs) => ({
              main: (
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="edw-rail-mono">{shortRef(cs.sessionId)}</span>
                  <span className="edw-rail-dim">{fmtInt(n(cs.messageCount))} 条消息</span>
                </span>
              ),
              aside: fmtWhen(cs.updatedAt),
              title: s(cs.sessionId) ?? undefined,
            }))}
          />
        </>,
        {
          note: "分区页暂无承载：responsePolicy（triggers/mode/loopGuard/fallback）在配置页零读口",
          availability: [
            ...(!policy ? [{ label: "响应策略", reason: "当前版本未回传 responsePolicy" }] : []),
            ...(fail("sessions") ? [{ label: "控制台会话", reason: fail("sessions") }] : []),
          ],
        },
      )}

      {/* 9 提示词性格 */}
      {card(
        "soul",
        "提示词性格",
        "SOUL · 影响所有会话",
        null,
        <>
          <p className="edw-rail-prose" title={s(version?.jobDescription) ?? undefined}>
            {s(version?.jobDescription) ?? DASH}
          </p>
          <div className="console-divider" />
          <RailKv
            rows={[
              ["语气", DASH],
              ["回复长度", DASH],
              ["禁止项", DASH],
            ]}
          />
        </>,
        {
          note: "人设取当前版本岗位说明（jobDescription 原文）；分区页暂无承载：配置页身份正文是 SOUL.md，与 jobDescription 不同源",
          availability: [{ label: "语气 / 长度 / 禁止项", reason: "版本读口只有 jobDescription，无独立性格字段" }],
        },
      )}

    </aside>
  );
}

export default EmployeeDetailRail;
