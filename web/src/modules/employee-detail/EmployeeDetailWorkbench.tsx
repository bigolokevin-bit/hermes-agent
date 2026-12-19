/**
 * employee-detail 工作台 pane — lane A stage 2 (PRD v4.1 §7 工作台).
 *
 * 2026-11-24 收口（用户投诉「三排 tab 叠在一起」）：
 *  - 本 pane 是裸 `/employees/:id` 的默认视图：左侧 Hermes 原生对话，
 *    右侧信息轨；页面不再出现第二个 role="tablist"。
 *  - 顶部标题固定「姓名 · 短码」；姓名来自详情读口，读不到就退成
 *    「员工 · 短码」，不把 uuid / run_id / CR-* 之类的工程串写进可见文本。
 *  - 分区入口仍是真 Link（概览 / 能力与权限 / 审批 / 运行 / 审计），
 *    只作 <nav> 普通链接，不写 tab 角色 —— 详情页唯一的 tablist 留给外壳。
 *  - 375：对话独占一列；侧栏（档案摘要轨）默认收起，头部「展开档案轨」唤出、
 *    侧栏内「关闭侧栏」收起；桌面默认展开；「对话全屏」仍可一键收起整条侧栏。
 *  - 头部之下：四门 chips（workbench-ia 2.3，判据取 readiness 纯函数，点击落
 *    配置分区「权限与授权」/审批分区）+ 四统计（2.2）+ 预算三行（2.4，缺行不写
 *    $0、无预算线写「未设定」）。
 *  - 2026-12-16 人话化改造：卡面只留业务标签 + 值 + 一句短状态；时间窗 / 来源
 *    API / 字段名 / 分母口径收进格子 title 与默认折叠的「数据口径」块，
 *    诚实信息一条不减，只换屏上位置。
 *
 * Structure fact kept:
 *  - 60/40 split (.wbshell 3fr/2fr), single column at narrow widths;
 *  - left = the ONLY chat-host cell. The element carrying the chat-host marker
 *    attribute is created in App.tsx and injected through `renderChatHost`
 *    (assert-ia scans shell/** + modules/** for the marker, where
 *    ChatModulePage's <ChatHost> mount is the single counted host — a
 *    second literal here would push chatHosts to 2);
 *  - right = wbrail：摘要轨 7 卡（EmployeeDetailRail：身份/预算/能力/最近运行
 *    四类摘要 + route/talk/soul 三张分区页暂无承载的卡），卡头一律 11px
 *    微标签；取不到的字段写 —，卡底 11px「缺读口：…」，不编数字、不吃
 *    别人员工的行（unknown ≠ pass，§4 duty law 在这里重复）。其余 13 类全量块
 *    只在分区页承载（workbench-ia 2.1）。
 *
 * When `renderChatHost` is absent (App wiring missing) or the employee id is
 * blank, the left cell degrades to the honest mount-point notice from the
 * skeleton ("生产环境在此 import Hermes ChatPage"), never a blank dead link.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";

import { ChatSessionsMini } from "./ChatSessionsMini";
import { fetchJSON } from "@/lib/api";
import { fetchApprovalsEvidence, fetchEffectiveConfig, fetchWorkstations } from "@/modules/duty/api";
import { GATE_READ_PORTS, v1Verdict, v2Verdict, v6Verdict, type GateVerdict } from "@/modules/duty/readiness";
import EmployeeDetailRail from "./EmployeeDetailRail";
import "./employee-detail.css";

export interface EmployeeDetailWorkbenchProps {
  employeeId: string;
  /** App-provided element wrapper carrying the chat-host contract. */
  renderChatHost?: (employeeId: string) => ReactNode;
}

/** 与模块页同一口径：emp_A3F1B2C4… → "A3F1B2C4"；取不出码就「—」。 */
function shortCode(value: string): string {
  const tail = value
    .replace(/^(emp|run|rn|task|apr|aud|cs|session)_/i, "")
    .replace(/[^0-9a-z]/gi, "")
    .slice(0, 8)
    .toUpperCase();
  return tail || "—";
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

interface HeaderInfo {
  name: string | null;
  role: string | null;
  department: string | null;
  /** 生命周期原值（active / draft / suspended …）；读不到就是 null，不猜。 */
  lifecycle: string | null;
}

const EMPTY_HEADER: HeaderInfo = { name: null, role: null, department: null, lifecycle: null };

/**
 * 生命周期词表：只用于「为什么这一屏全是 —」的说明句，不替换字段原值。
 * 未在册的值一律显示原值本身（待核实），不硬翻译。
 */
const LIFECYCLE_COPY: Record<string, string> = {
  draft: "草稿",
  pending: "待启用",
  active: "在岗",
  suspended: "已停用",
  offboarded: "已离职",
  retired: "已归档",
};

/** 标题只用详情读口回传的字段；任何失败都静默退到「员工 · 短码」。 */
function useHeaderInfo(employeeId: string): HeaderInfo {
  // 用 id 一起存：换了员工就自动回到空档位，effect 里只处理异步回调。
  const [entry, setEntry] = useState<{ id: string; info: HeaderInfo }>({
    id: "",
    info: EMPTY_HEADER,
  });
  useEffect(() => {
    if (!employeeId) return;
    let alive = true;
    fetchJSON<unknown>(`/agent-api/api/employees/${encodeURIComponent(employeeId)}`)
      .then((body) => {
        if (!alive || !body || typeof body !== "object") return;
        const rec = body as Record<string, unknown>;
        setEntry({
          id: employeeId,
          info: {
            name: pickString(rec.name),
            role: pickString(rec.title, rec.role, rec.position),
            department: pickString(rec.department),
            lifecycle: pickString(rec.lifecycleState, rec.lifecycle),
          },
        });
      })
      .catch(() => {
        // 读口不可达时标题退回「员工 · 短码」，不编造姓名。
      });
    return () => {
      alive = false;
    };
  }, [employeeId]);
  return entry.id === employeeId ? entry.info : EMPTY_HEADER;
}

/**
 * 头部四统计（workbench-ia 2.2）。四项各带「时间窗」与「来源」微标注，
 * 缺读口时写「未接入」+ 原因，**不拿 0 / 破折号冒充**：
 *  - 近 7 天运行：/api/run-stats（8103 /v1/runs/stats），窗按北京日、`to` 排他
 *    （含今天须取明天），回包 from/to 是 UTC ISO（1.2 实测）。
 *  - 成功率：同一回包现算 succeeded ÷ (succeeded + failed)；分母 0 写「—」
 *    并注明「窗口内无成功/失败样本」，不写 0%。分子/分母与「不含取消、中断与
 *    运行中」进格子 title 与「数据口径」块——这个比率不是全部运行的占比。
 *  - 今日成本：/api/budget-usage（BFF 把 GET 合成上游只读 POST），
 *    `missingEmployeeIds` 命中或 items 为空 ⇒「今日无台账行」，不写 $0。
 *  - 待办：/api/tasks?assignee=employee:<id>&status=all，前端按非终态
 *    （open / in_progress / blocked）计数。
 */
type StatPhase =
  | { phase: "loading" }
  | { phase: "ok"; value: string; detail?: string; caliber?: string }
  | { phase: "missing"; reason: string };

interface HeaderStats {
  runs: StatPhase;
  success: StatPhase;
  cost: StatPhase;
  todo: StatPhase;
}

const STAT_LOADING: StatPhase = { phase: "loading" };

/** 北京日的 YYYY-MM-DD（offsetDays 用于取「明天」以满足 to 排他）。 */
function beijingDay(offsetDays = 0): string {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m, d] = formatted.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d) + offsetDays * 86_400_000);
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${mm}-${dd}`;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.trim() || "数据不可达";
}

function useHeaderStats(employeeId: string): HeaderStats {
  const [state, setState] = useState<{ id: string; stats: HeaderStats }>({
    id: "",
    stats: { runs: STAT_LOADING, success: STAT_LOADING, cost: STAT_LOADING, todo: STAT_LOADING },
  });

  useEffect(() => {
    if (!employeeId) return;
    let alive = true;
    const enc = encodeURIComponent(employeeId);
    const from = beijingDay(-6);
    const to = beijingDay(1);
    const today = beijingDay(0);

    const runsP = fetchJSON<unknown>(
      `/agent-api/api/run-stats?from=${from}&to=${to}&employeeId=${enc}&bucket=day`,
    )
      .then((body): { runs: StatPhase; success: StatPhase } => {
        const totals =
          body && typeof body === "object"
            ? (body as Record<string, unknown>).totals
            : null;
        const rec = totals && typeof totals === "object" ? (totals as Record<string, unknown>) : {};
        const runs = num(rec.runs);
        const succeeded = num(rec.succeeded);
        const failed = num(rec.failed);
        const runsPhase: StatPhase =
          runs === null
            ? { phase: "missing", reason: "返回数据缺 totals.runs" }
            : { phase: "ok", value: String(runs) };
        const denom = (succeeded ?? 0) + (failed ?? 0);
        const successPhase: StatPhase =
          succeeded === null || failed === null
            ? { phase: "missing", reason: "返回数据缺 totals.succeeded / totals.failed" }
            : denom === 0
              ? {
                  phase: "ok",
                  value: "—",
                  detail: "窗口内无成功/失败样本",
                  caliber: "成功率＝成功÷(成功＋失败)，不含取消、中断与运行中",
                }
              : {
                  phase: "ok",
                  value: `${((succeeded / denom) * 100).toFixed(1)}%`,
                  // 审计 C-04：标签叫「成功率」就必须写清分母——取消/中断/运行中不进
                  // 分母，否则读者会把它当成「全部运行里成功的比例」。2026-12-16 起
                  // 这句进 title 与「数据口径」块，不再铺在卡面上。
                  caliber: `成功 ${succeeded} / 失败 ${failed}（样本 ${denom}）；成功率＝成功÷(成功＋失败)，不含取消、中断与运行中`,
                };
        return { runs: runsPhase, success: successPhase };
      })
      .catch((error): { runs: StatPhase; success: StatPhase } => ({
        runs: { phase: "missing", reason: reasonOf(error) },
        success: { phase: "missing", reason: reasonOf(error) },
      }));

    const costP = fetchJSON<unknown>(
      `/agent-api/api/budget-usage?employeeId=${enc}&periodKind=day&period=${today}`,
    )
      .then((body): StatPhase => {
        const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        const missing = Array.isArray(rec.missingEmployeeIds) ? rec.missingEmployeeIds : [];
        const items = Array.isArray(rec.items) ? rec.items : [];
        if (missing.includes(employeeId) || items.length === 0) {
          return { phase: "ok", value: "今日无台账行", detail: "没有真实扣费记录，不是 $0" };
        }
        let sum = 0;
        let seen = false;
        for (const item of items) {
          const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
          const cost = num(row.costUsd);
          if (cost !== null) {
            sum += cost;
            seen = true;
          }
        }
        return seen
          ? { phase: "ok", value: `$${sum.toFixed(4)}` }
          : { phase: "missing", reason: "台账行缺 costUsd 字段" };
      })
      .catch((error): StatPhase => ({ phase: "missing", reason: reasonOf(error) }));

    const todoP = fetchJSON<unknown>(
      `/agent-api/api/tasks?assignee=${encodeURIComponent(`employee:${employeeId}`)}&status=all`,
    )
      .then((body): StatPhase => {
        const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        const items = Array.isArray(rec.items) ? rec.items : null;
        if (!items) return { phase: "missing", reason: "返回数据无 items 数组" };
        const open = items.filter((item) => {
          const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
          const status = typeof row.status === "string" ? row.status : "";
          return status === "open" || status === "in_progress" || status === "blocked";
        }).length;
        return { phase: "ok", value: String(open) };
      })
      .catch((error): StatPhase => ({ phase: "missing", reason: reasonOf(error) }));

    Promise.all([runsP, costP, todoP]).then(([runsResult, cost, todo]) => {
      if (!alive) return;
      setState({
        id: employeeId,
        stats: { runs: runsResult.runs, success: runsResult.success, cost, todo },
      });
    });

    return () => {
      alive = false;
    };
  }, [employeeId]);

  if (state.id !== employeeId) {
    return { runs: STAT_LOADING, success: STAT_LOADING, cost: STAT_LOADING, todo: STAT_LOADING };
  }
  return state.stats;
}

interface StatCell {
  key: "runs" | "success" | "cost" | "todo";
  label: string;
  window: string;
  source: string;
  value: StatPhase;
}

const RUN_STAT_WINDOW = "近 7 天（北京日）";
const DAY_STAT_WINDOW = "今日（北京日）";

function StatStrip({ stats }: { stats: HeaderStats }) {
  const cells: StatCell[] = [
    { key: "runs", label: "近 7 天运行", window: RUN_STAT_WINDOW, source: "/api/run-stats", value: stats.runs },
    { key: "success", label: "成功率", window: RUN_STAT_WINDOW, source: "/api/run-stats", value: stats.success },
    { key: "cost", label: "今日成本", window: DAY_STAT_WINDOW, source: "/api/budget-usage", value: stats.cost },
    { key: "todo", label: "待办", window: "当前未结", source: "/api/tasks", value: stats.todo },
  ];
  const caliberOf = (phase: StatPhase): string | undefined =>
    phase.phase === "ok" ? phase.caliber : undefined;
  return (
    <>
      <dl
        className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 text-xs"
        data-testid="ed5-workbench-stats"
        aria-label="工作台四统计"
      >
        {cells.map((cell) => {
          const shown =
            cell.value.phase === "loading"
              ? "读取中"
              : cell.value.phase === "missing"
                ? "平台未提供"
                : cell.value.value;
          // 卡面短状态：读取中 / 缺读原因 / ok 时的一句短说明（如「不是 $0」）；
          // 窗口、来源 API、分母口径不进这里（在 title 与「数据口径」块）。
          const short =
            cell.value.phase === "loading"
              ? "读取中"
              : cell.value.phase === "missing"
                ? cell.value.reason
                : cell.value.detail;
          const caliber = caliberOf(cell.value);
          return (
            <div
              key={cell.key}
              className="min-w-0"
              data-testid={`ed5-stat-${cell.key}`}
              title={`${cell.label}：窗口 ${cell.window} · 来源 ${cell.source}${caliber ? ` · ${caliber}` : ""}`}
            >
              <dt className="edw-muted">{cell.label}</dt>
              <dd
                className="m-0 edw-title"
                data-testid={`ed5-stat-${cell.key}-value`}
                data-phase={cell.value.phase}
              >
                {shown}
              </dd>
              {short ? (
                <dd className="m-0 text-xs edw-muted" data-testid={`ed5-stat-${cell.key}-meta`}>
                  {short}
                </dd>
              ) : null}
            </div>
          );
        })}
      </dl>
      <details className="edw-caliber" data-testid="ed5-workbench-stats-caliber">
        <summary>数据口径</summary>
        {cells.map((cell) => {
          const caliber = caliberOf(cell.value);
          return (
            <p key={cell.key} data-testid={`ed5-stat-${cell.key}-caliber`}>
              {cell.label}：窗口 {cell.window} · 来源 {cell.source}
              {caliber ? ` · ${caliber}` : ""}
            </p>
          );
        })}
      </details>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * 2.4 预算行：今日 / 本月 / 预算线（比例 + 预警，未设写「未设定」）
 *
 * 口径（见 workbench-ia evidence-four-stats-ports.md）：
 *  - 今日/本月都只认 /api/budget-usage 的真实扣费台账；missingEmployeeIds
 *    命中或 items 为空 ⇒ 写「今日/本月无台账行」，不写 $0.00。
 *  - 今日没有美元上限：上游只给 dailyTokens（token 预算，不折算成钱），
 *    所以今日行只报已花，不编一个上限出来。
 *  - 预算线取 /api/effective-config 的 version.budget.monthlyCostUsd；缺字段
 *    写「未设定」，不拿 matrix 的预算冒充。
 * ------------------------------------------------------------------ */

type BudgetPhase =
  | { phase: "loading" }
  | { phase: "ok"; value: string; detail?: string; caliber?: string; amount?: number }
  | { phase: "missing"; reason: string };

interface HeaderBudget {
  today: BudgetPhase;
  month: BudgetPhase;
  cap: BudgetPhase;
}

const BUDGET_LOADING: HeaderBudget = {
  today: { phase: "loading" },
  month: { phase: "loading" },
  cap: { phase: "loading" },
};

function usd(value: number): string {
  return `$${value.toFixed(Math.abs(value) < 1 ? 4 : 2)}`;
}

function ledgerSum(body: unknown, employeeId: string): { missing: boolean; amount: number | null } {
  const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const items = Array.isArray(rec.items) ? rec.items : [];
  const missingIds = Array.isArray(rec.missingEmployeeIds) ? rec.missingEmployeeIds : [];
  if (missingIds.includes(employeeId) || items.length === 0) return { missing: true, amount: null };
  let amount = 0;
  let seen = false;
  for (const item of items) {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const cost = num(row.costUsd);
    if (cost !== null) {
      amount += cost;
      seen = true;
    }
  }
  return { missing: false, amount: seen ? amount : null };
}

function effectiveMonthCap(body: unknown): number | null {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const version = root.version && typeof root.version === "object" ? (root.version as Record<string, unknown>) : {};
  const budget = version.budget && typeof version.budget === "object" ? (version.budget as Record<string, unknown>) : {};
  return num(budget.monthlyCostUsd);
}

function useHeaderBudget(employeeId: string): HeaderBudget {
  const [state, setState] = useState<{ id: string; budget: HeaderBudget } | null>(null);

  useEffect(() => {
    let alive = true;
    const enc = encodeURIComponent(employeeId);
    const day = beijingDay(0);
    const month = day.slice(0, 7);

    const ledger = (periodKind: "day" | "month", period: string, missingText: string) =>
      fetchJSON<unknown>(
        `/agent-api/api/budget-usage?employeeId=${enc}&periodKind=${periodKind}&period=${period}`,
      )
        .then((body): BudgetPhase => {
          const sum = ledgerSum(body, employeeId);
          if (sum.missing) {
            return { phase: "ok", value: missingText, detail: "没有真实扣费记录，不是 $0" };
          }
          if (sum.amount === null) {
            return { phase: "missing", reason: "台账行缺 costUsd 字段" };
          }
          return { phase: "ok", value: usd(sum.amount), amount: sum.amount };
        })
        .catch((error): BudgetPhase => ({ phase: "missing", reason: reasonOf(error) }));

    const todayP = ledger("day", day, "今日无台账行");
    const monthP = ledger("month", month, "本月无台账行");
    const capP = fetchJSON<unknown>(`/agent-api/api/effective-config?id=${enc}`)
      .then((body): BudgetPhase => {
        const cap = effectiveMonthCap(body);
        if (cap === null) {
          return {
            phase: "ok",
            value: "未设定",
            caliber: "有效配置未回传 version.budget.monthlyCostUsd",
          };
        }
        return { phase: "ok", value: usd(cap), amount: cap };
      })
      .catch((error): BudgetPhase => ({ phase: "missing", reason: reasonOf(error) }));

    Promise.all([todayP, monthP, capP]).then(([today, monthResult, cap]) => {
      if (!alive) return;
      setState({ id: employeeId, budget: { today, month: monthResult, cap } });
    });

    return () => {
      alive = false;
    };
  }, [employeeId]);

  if (!state || state.id !== employeeId) return BUDGET_LOADING;
  return state.budget;
}

type BudgetLevel = "unset" | "normal" | "watch" | "near" | "over";

const BUDGET_LEVEL_COPY: Record<BudgetLevel, string> = {
  unset: "未设预算线",
  normal: "正常",
  watch: "偏高",
  near: "临近上限",
  over: "已超支",
};

function budgetLevel(used: number, cap: number): BudgetLevel {
  if (!(cap > 0)) return "unset";
  const ratio = used / cap;
  if (ratio >= 1) return "over";
  if (ratio >= 0.85) return "near";
  if (ratio >= 0.6) return "watch";
  return "normal";
}

function BudgetLines({ budget }: { budget: HeaderBudget }) {
  const used = budget.month.phase === "ok" ? budget.month.amount : undefined;
  const cap = budget.cap.phase === "ok" ? budget.cap.amount : undefined;
  const level: BudgetLevel = used !== undefined && cap !== undefined ? budgetLevel(used, cap) : "unset";
  const ratio = used !== undefined && cap !== undefined && cap > 0 ? (used / cap) * 100 : null;

  const rows: { key: "today" | "month" | "cap"; label: string; value: BudgetPhase; note: string }[] = [
    {
      key: "today",
      label: "今日",
      value: budget.today,
      note: "北京日扣费台账 · 来源 /api/budget-usage",
    },
    {
      key: "month",
      label: "本月",
      value: budget.month,
      note: `北京月 ${beijingDay(0).slice(0, 7)} · 来源 /api/budget-usage`,
    },
    {
      key: "cap",
      label: "预算线",
      value: budget.cap,
      note: "来源 /api/effective-config · version.budget.monthlyCostUsd",
    },
  ];

  return (
    <div
      className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1 text-xs"
      data-testid="ed5-workbench-budget"
      role="group"
      aria-label="预算三行"
    >
      {rows.map((row) => {
        const shown =
          row.value.phase === "loading"
            ? "读取中"
            : row.value.phase === "missing"
              ? "平台未提供"
              : row.value.value;
        // 卡面短状态：缺读原因 / ok 时的一句短说明（如「不是 $0」）；
        // 台账窗口、来源 API、字段名不进这里（在 title 与「数据口径」块）。
        const short =
          row.value.phase === "missing"
            ? row.value.reason
            : row.value.phase === "ok"
              ? row.value.detail
              : undefined;
        const caliber =
          row.value.phase === "ok" ? (row.value.detail ?? row.value.caliber) : undefined;
        return (
          <div
            key={row.key}
            className="min-w-0"
            data-testid={`ed5-budget-${row.key}`}
            title={`${row.label}：${row.note}${caliber ? ` · ${caliber}` : ""}`}
          >
            <span className="edw-muted">{row.label} </span>
            <span
              className="edw-title"
              data-testid={`ed5-budget-${row.key}-value`}
              data-phase={row.value.phase}
            >
              {shown}
            </span>
            {short ? (
              <span className="edw-muted" data-testid={`ed5-budget-${row.key}-note`}>
                {" "}
                · {short}
              </span>
            ) : null}
          </div>
        );
      })}
      <div className="min-w-0" data-testid="ed5-budget-ratio" data-level={level}>
        <span className="edw-muted">用掉 </span>
        <span className="edw-title">{ratio === null ? "—" : `${ratio.toFixed(1)}%`}</span>
        <span className="edw-muted">
          {" "}
          · {ratio === null ? "缺预算线或本月台账，不估算比例" : BUDGET_LEVEL_COPY[level]}
        </span>
      </div>
      <details className="edw-caliber basis-full" data-testid="ed5-budget-caliber">
        <summary>数据口径</summary>
        {rows.map((row) => {
          const caliber =
            row.value.phase === "ok" ? (row.value.detail ?? row.value.caliber) : undefined;
          return (
            <p key={row.key} data-testid={`ed5-budget-${row.key}-caliber`}>
              {row.label}：{row.note}
              {caliber ? ` · ${caliber}` : ""}
            </p>
          );
        })}
        <p data-testid="ed5-budget-footnote">
          今日无美元上限：服务端只回 dailyTokens（token 预算，不折算成钱），本页不编今日金额上限。
        </p>
      </details>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * 2.3 上岗四门 chips（头部直显，状态可取，点击进对应分区）
 * ------------------------------------------------------------------ */

type GateChipVerdict = GateVerdict | "policy";

interface GateLeg {
  verdict: GateChipVerdict;
  /** 判定依据原文；进 chip 的 title，不塞进可见文本。 */
  source: string;
  pending?: boolean;
}

interface HeaderGates {
  V1: GateLeg;
  V2: GateLeg;
  V3: GateLeg;
  V6: GateLeg;
}

/** 门名逐字取值班台/矩阵口径（V1 群@ / V2 ReBAC / V3 引用 / V6 审批）。 */
const GATE_CHIP_NAMES: Array<{ key: keyof HeaderGates; name: string }> = [
  { key: "V1", name: "V1 群@" },
  { key: "V2", name: "V2 ReBAC" },
  { key: "V3", name: "V3 引用" },
  { key: "V6", name: "V6 审批" },
];

const GATE_STATE_COPY: Record<GateChipVerdict, string> = {
  pass: "通过",
  fail: "未通过",
  unknown: "待核实",
  policy: "未接策略",
};

const GATE_PENDING: HeaderGates = {
  V1: { verdict: "unknown", source: "工位信息读取中…", pending: true },
  V2: { verdict: "unknown", source: "有效配置读取中…", pending: true },
  V3: { verdict: "policy", source: GATE_READ_PORTS.V3.reason ?? "强制引用策略平台未提供", pending: true },
  V6: { verdict: "unknown", source: "发送审批证据读取中…", pending: true },
};

/**
 * 四门状态一律来自 readiness 纯函数（与值班台/矩阵同一判据），不在这里另造口径：
 *  - V1 群@：工位存在「群绑定 + active」（单腿，第二腿渠道事件读口 BFF 有意不代理）；
 *  - V2 ReBAC：知识分区非空 且 存在未过期授权；
 *  - V3 引用：GATE_READ_PORTS 登记为不可判定，整门标「未接策略」，不给 pass/fail；
 *  - V6 审批：该员工的 message_send 审批证据齐且未过期。
 * 任一条腿读口失败 → 该门 unknown + 失败原因，绝不落成「未通过」。
 */
function useHeaderGates(employeeId: string): HeaderGates {
  const [snap, setSnap] = useState<{ id: string; gates: HeaderGates }>({ id: "", gates: GATE_PENDING });
  // 判定「现在」只在挂载时取一次（渲染期禁读时钟：react-hooks/purity）。
  const [now] = useState(() => Date.now());
  useEffect(() => {
    if (!employeeId) return;
    let alive = true;
    setSnap({ id: employeeId, gates: GATE_PENDING });
    Promise.allSettled([
      fetchWorkstations(employeeId),
      fetchEffectiveConfig(employeeId),
      // PC-1：cap 收口到 fetchApprovalsEvidence 默认（APPROVALS_AGGREGATE_LIMIT=100），
      // 不再手写 200（B0 实测超上限回 400）。
      fetchApprovalsEvidence(),
    ]).then(([stations, config, approvals]) => {
      if (!alive) return;
      setSnap({
        id: employeeId,
        gates: {
          V1:
            stations.status === "fulfilled"
              ? {
                  verdict: v1Verdict(stations.value),
                  source: `工位信息 ${stations.value.length} 条；单腿＝群绑定 + active`,
                }
              : { verdict: "unknown", source: `工位信息不可用：${reasonOf(stations.reason)}` },
          V2:
            config.status === "fulfilled"
              ? {
                  verdict: v2Verdict(config.value, now),
                  source: `有效配置：知识分区 ${config.value.scopes.length} 个 · 授权 ${config.value.grants.length} 条`,
                }
              : { verdict: "unknown", source: `有效配置不可用：${reasonOf(config.reason)}` },
          V3: { verdict: "policy", source: GATE_READ_PORTS.V3.reason ?? "强制引用策略平台未提供" },
          V6:
            approvals.status === "fulfilled"
              ? {
                  verdict: v6Verdict(approvals.value, employeeId, now),
                  source: `发送审批证据 ${approvals.value.length} 条`,
                }
              : { verdict: "unknown", source: `审批证据不可用：${reasonOf(approvals.reason)}` },
        },
      });
    });
    return () => {
      alive = false;
    };
  }, [employeeId, now]);
  return snap.id === employeeId ? snap.gates : GATE_PENDING;
}

function GateChips({ employeeId, gates }: { employeeId: string; gates: HeaderGates }) {
  const enc = encodeURIComponent(employeeId);
  return (
    <nav
      className="flex min-w-0 flex-wrap items-center gap-2 text-xs"
      data-testid="ed5-workbench-gates"
      aria-label="上岗四门"
    >
      {GATE_CHIP_NAMES.map(({ key, name }) => {
        const leg = gates[key];
        // 四门判定实体在配置分区「权限与授权」节（edcfg-perm-gates）；
        // V6 的审批证据另有审批分区，点它落到审批队列。
        const to =
          key === "V6"
            ? `/employees/${enc}?zone=approvals`
            : `/employees/${enc}?zone=permission`;
        const state = leg.pending ? "读取中" : GATE_STATE_COPY[leg.verdict];
        return (
          <Link
            key={key}
            to={to}
            title={`${name}：${leg.source}`}
            data-testid={`ed5-gate-${key}`}
            data-verdict={leg.verdict}
            data-pending={leg.pending ? "true" : "false"}
            className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] border px-2 py-1 no-underline edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="edw-muted">{name}</span>
            <span>{state}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export default function EmployeeDetailWorkbench({
  employeeId,
  renderChatHost,
}: EmployeeDetailWorkbenchProps) {
  const [chatOnly, setChatOnly] = useState(false);
  // workbench-ia 3.1：窄屏（<1024px）侧栏默认收起，由头部「展开档案轨」唤出、
  // 侧栏内「关闭侧栏」收起；桌面保持展开，与摘要轨「桌面全展开」的既有契约一致。
  const [railOpen, setRailOpen] = useState<boolean>(() => {
    const wide =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 1024px)").matches;
    return wide;
  });
  // 2026-11-26：上游 ChatPage 的桌面直排分支不带会话列表（只有移动抽屉里
  // 才有 ChatSessionList），所以我们把同一个组件挂到工作台右栏：它自己读写
  // `?resume=<id>`，选中即让对话宿主重开该会话。「新会话」清空该参数。
  const header = useHeaderInfo(employeeId);
  const stats = useHeaderStats(employeeId);
  const gates = useHeaderGates(employeeId);
  const budget = useHeaderBudget(employeeId);
  const code = employeeId ? shortCode(employeeId) : "—";
  const title = header.name ? `${header.name} · ${code}` : `员工 · ${code}`;

  const chatCell: ReactNode =
    employeeId !== "" && renderChatHost !== undefined ? (
      renderChatHost(employeeId)
    ) : (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[16rem] flex-1 flex-col items-start justify-center gap-2 rounded-[var(--r)] border p-5 text-sm edw-panel"
        data-testid="ed5-workbench-chat-placeholder"
      >
        <span className="edw-title">Hermes 对话</span>
        <span>
          {employeeId === ""
            ? "缺少员工编号，无法确定对话对象。"
            : "接入后，这里会打开与该员工的对话；本页不自行绘制消息流。"}
        </span>
        <span className="font-mono text-xs edw-muted">
          对话服务平台未提供
        </span>
      </div>
    );

  return (
    <section
      className="flex min-w-0 flex-col gap-3"
      data-testid="ed5-workbench"
      data-chat-only={chatOnly ? "1" : undefined}
    >
      <header className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0">
          {/* 全页唯一 h1 是外壳的页面标题「数字员工」；本页标题降为 h2，
              视觉不变（同一组类），标题文本契约仍是「姓名 · 短码」。 */}
          <h2
            className="truncate font-mondwest text-xl"
            data-testid="ed5-workbench-title"
            title={employeeId || undefined}
          >
            {title}
          </h2>
          <p className="flex min-w-0 flex-wrap gap-x-2 text-xs edw-muted">
            <span className="min-w-0">{header.role ?? "岗位待核实"}</span>
            {header.department ? (
              <span className="min-w-0">部门 · {header.department}</span>
            ) : null}
          </p>
        </div>
        {employeeId ? (
          <Link
            className="rounded-[var(--r-sm)] border px-3 py-1.5 text-sm no-underline edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            to="/employees"
            data-testid="ed5-workbench-back"
          >
            返回列表
          </Link>
        ) : null}
      </header>

      <GateChips employeeId={employeeId} gates={gates} />

      <StatStrip stats={stats} />

      <BudgetLines budget={budget} />

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs edw-muted">
        {chatOnly ? null : (
          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            aria-expanded={railOpen}
            aria-controls="ed5-workbench-rail-slot"
            data-testid="ed5-workbench-rail-toggle"
            className="rounded-[var(--r-sm)] border px-2.5 py-1 text-xs edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {railOpen ? "收起档案轨" : "展开档案轨"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setChatOnly((v) => !v)}
          aria-pressed={chatOnly}
          data-testid="ed5-workbench-fullscreen"
          className="ml-auto rounded-[var(--r-sm)] border px-2.5 py-1 text-xs edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {chatOnly ? "退出全屏" : "对话全屏"}
        </button>
      </div>

      {/* 未上岗员工的「空」要说清楚：名册里第一条常常是草稿态员工，
          点进来右侧大半是「—」。那不是加载失败，是还没有任何记账与运行。
          这句话只在生命周期不是 active 时出现，在岗员工不受影响。
          2026-12-16 人话化：屏上只留一句短说明，完整解释进 title。 */}
      {header.lifecycle && header.lifecycle !== "active" ? (
        <p
          className="edw-write-note"
          data-testid="ed5-workbench-lifecycle-note"
          title={`该员工当前是「${LIFECYCLE_COPY[header.lifecycle] ?? header.lifecycle}」状态：运行、费用、任务等记录尚未产生，右侧的「—」代表已确认没有，不是加载失败。到「配置 → 生命周期」切换到在岗后，这些分区才会开始记账。`}
        >
          {LIFECYCLE_COPY[header.lifecycle] ?? header.lifecycle}
          状态：尚无运行、费用与任务记录；在「配置 → 生命周期」上岗后开始记账
        </p>
      ) : null}

      <div
        className={
          chatOnly || !railOpen
            ? "grid min-w-0 grid-cols-1 gap-3"
            : "grid min-w-0 gap-3 lg:grid-cols-[3fr_2fr]"
        }
      >
        <div
          className={
            chatOnly
              ? "flex min-w-0 flex-col h-[calc(100dvh-11rem)] min-h-[24rem]"
              : "flex min-w-0 flex-col h-[65dvh] min-h-[20rem] lg:h-[calc(100dvh-15rem)]"
          }
          data-testid="ed5-workbench-chat"
        >
          {chatCell}
        </div>
        <aside
          id="ed5-workbench-rail-slot"
          className={chatOnly || !railOpen ? "hidden" : "min-w-0"}
          aria-label="工作台侧栏"
          data-testid="ed5-workbench-rail-slot"
          data-rail-open={railOpen ? "1" : "0"}
        >
          <div className="mb-2 flex min-w-0 items-center justify-between gap-2 text-xs edw-muted">
            <span className="truncate">档案摘要轨</span>
            <button
              type="button"
              onClick={() => setRailOpen(false)}
              data-testid="ed5-workbench-rail-close"
              className="shrink-0 rounded-[var(--r-sm)] border px-2 py-0.5 text-xs edw-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              关闭侧栏
            </button>
          </div>
          <ChatSessionsMini />
          <EmployeeDetailRail employeeId={employeeId} hidden={chatOnly || !railOpen} />
        </aside>
      </div>
    </section>
  );
}