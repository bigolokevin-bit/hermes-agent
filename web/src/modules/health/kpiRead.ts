/**
 * KPI 读数（骨架 health pane 的顶部四格）。
 *
 * 数据来源只有一处：本页三条探针里 `runtime` 那一条已经在打的
 * `/api/hermes-summary`。这里只把它「已经拿到的」payload 读成四格读数，
 * **不新开请求** —— HealthPage 的请求笔数是既有契约（多条测试按 4 笔断言）。
 *
 * 三条纪律：
 * 1. 拿不到就是 null，渲染成 `—`，不补 0、不拿浏览器时间顶替。
 * 2. 内存拿不到时返回 null，并说清是**读源降级**（运行时摘要的 dashboard 系统源
 *    自己报了 degraded/unreachable/auth 之类）还是摘要压根没回报；「更新」这一格才是
 *    本环境真的没有读口（检查点已由 `checkpoints.ts` 自己接上 `/api/ops/checkpoints`，
 *    那是页面上第五笔独立读，不经过这里）。三者都不补值。
 * 3. 工程串（ISO、端口、内部键名）只进 title，不上屏。
 */

export interface HealthKpi {
  /** 网关结论字：在线 / 降级 / 离线 / null（没读到）。 */
  gateway: string | null;
  /** 网关副行的口径串（状态键 + 版本），missing 时 null。 */
  gatewayDetail: string | null;
  /** 进程内活跃运行数；null = 上游没给。 */
  agents: number | null;
  /** 内存百分比 / 已用 / 上限（MB）；三者同为 null 表示上游这次没回报。 */
  memoryPercent: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  /** 内存为什么是空的：读源降级（含原因）或摘要未回报；有读数时 null。 */
  memoryGap: string | null;
  /** 上游顶层更新时刻（ISO）；null = 未提供。 */
  asOf: string | null;
}

export const EMPTY_KPI: HealthKpi = {
  gateway: null,
  gatewayDetail: null,
  agents: null,
  memoryPercent: null,
  memoryUsedMb: null,
  memoryTotalMb: null,
  memoryGap: null,
  asOf: null,
};

/** 「更新」这一格没有读口，卡片自带缺口声明（禁编数字）。 */
export const KPI_GAP = {
  update: "版本更新检查：上游没有可用的更新读口，本页不显示可用版本。",
} as const;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function bytesToMb(value: number | null): number | null {
  if (value === null) return null;
  // 上游是字节；小于 1 MB 的余量按 1 位小数保留，不四舍五入成 0。
  return Math.round((value / 1024 / 1024) * 10) / 10;
}

/** 网关结论只由上游自己的状态字决定：ok + running 才说在线。 */
function gatewayWord(status: string | null, state: string | null): string | null {
  if (status === null && state === null) return null;
  if (status === "ok" && (state === null || state === "running")) return "在线";
  if (state === "running") return "在线";
  if (state === "draining" || state === "drainable") return "排空中";
  if (state === "stopped" || state === "down" || status === "down") return "离线";
  if (status === "degraded") return "降级";
  return null;
}

/** 读源自报的降级原因 → 一句人话；工程键名（timeout/auth/...）只在这里翻一次，不上屏原串。 */
const SOURCE_REASON_WORD: Record<string, string> = {
  timeout: "超时",
  unreachable: "连不上",
  auth: "鉴权被拒",
  not_found: "接口不存在",
  token_unconfigured: "未配令牌",
  malformed: "回包不可解析",
};

function sourceGapWord(state: string | null, reason: string | null): string | null {
  if (state === null && reason === null) return null;
  if (state === "ok") return null;
  const head = state === "degraded" ? "读源降级" : `读源${state ?? "未报状态"}`;
  const tail = reason === null
    ? null
    : SOURCE_REASON_WORD[reason] ?? (reason.startsWith("http_") ? `上游 HTTP ${reason.slice(5)}` : null);
  return tail === null ? head : `${head}（${tail}）`;
}

export function readHealthKpi(payload: unknown): HealthKpi {
  const root = record(payload);
  if (root === null) return { ...EMPTY_KPI };
  const gateway = record(root.gateway);
  const system = record(root.system);
  const memory = system ? record(system.memory) : null;
  // 摘要是聚合出来的：`sources.dashboard_system` 记着 dashboard 那一跳的结果。
  // 内存空着而这一跳 degraded/timeout 时，真因是读源降级，不是「没有读口」。
  const sources = record(root.sources);
  const systemSource = sources ? record(sources.dashboard_system) : null;

  const status = gateway ? str(gateway.status) : null;
  const state = gateway ? str(gateway.gateway_state) : null;
  const version = gateway ? str(gateway.version) : null;
  const word = gatewayWord(status, state);
  const detailParts = [state, version && version !== "unknown" ? version : null].filter(
    (part): part is string => part !== null,
  );

  const usedBytes = memory ? num(memory.used) : null;
  const totalBytes = memory ? num(memory.total) : null;
  const percent = memory ? num(memory.percent) : null;
  const memoryGap = percent !== null
    ? null
    // payload 里没有 summary 的形状（连 system 都没有）时不编原因，交给空形状兜住。
    : system === null && systemSource === null
      ? null
      : sourceGapWord(
          systemSource ? str(systemSource.state) : null,
          systemSource ? str(systemSource.reason) : null,
        ) ?? "摘要未回报内存";

  return {
    gateway: word,
    gatewayDetail: detailParts.length > 0 ? detailParts.join(" · ") : null,
    agents: gateway ? num(gateway.active_agents) : null,
    memoryPercent: percent,
    memoryUsedMb: bytesToMb(usedBytes),
    memoryTotalMb: bytesToMb(totalBytes),
    memoryGap,
    asOf: gateway ? str(gateway.updated_at) : null,
  };
}