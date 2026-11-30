/**
 * /api/run-stats 读口（运行构成卡）。只做两件事：把窗口内的分桶与合计读成
 * 界面要的四个数，缺字段就留空——不拿 0 顶替读不到的值。
 *
 * 约束：`to > from`（同日区间会被 BFF 422），所以 from 直接取列表窗口的
 * since（「全部时间」= 纪元），to 取本次读取时刻；bucket=day。
 * `?state=` 复现腿不发起任何请求：enabled=false 时 hook 直接返回 error，
 * 由卡面写明「没有读数」。
 */
import { useEffect, useState } from "react";

import { fetchJSON } from "@/lib/api";
import { sinceIso, type SinceKey } from "./runs";

/**
 * 3.1 起分状态计数改成可空：`totals` 里缺哪一项就是「上游未提供」，
 * 不能补 0（补 0 会把「没给」读成「一个都没有」）。
 */
export interface RunStatsTotals {
  runs: number | null;
  succeeded: number | null;
  failed: number | null;
  cancelled: number | null;
  interrupted: number | null;
  running: number | null;
  pending: number | null;
  /** 成功率的可用样本数；它决定百分比能不能报。 */
  sampleCount: number | null;
  costUsd: number | null;
  p95: number | null;
  successRate: number | null;
}

export interface RunStatsData {
  phase: "loading" | "ready" | "error";
  totals: RunStatsTotals | null;
  /** 今天（北京时间）这一桶的成本；没有今日分桶时是 null。 */
  todayCostUsd: number | null;
  /** 读不到时的原因句，直接上屏。 */
  reason: string | null;
  /**
   * 统计窗口被读口上限收窄时的说明句（3.1 实测：day bucket 超过 90 天
   * 上游回 400 `run.stats_range_too_large`）。为 null 表示没有收窄。
   */
  rangeNote: string | null;
}

const EMPTY: RunStatsData = { phase: "loading", totals: null, todayCostUsd: null, reason: null, rangeNote: null };

/** 复现腿的静态读数：不发请求，首次渲染就是这句。 */
const DISABLED: RunStatsData = {
  phase: "error",
  totals: null,
  todayCostUsd: null,
  reason: "复现腿不发起真实请求，这里不给统计读数。",
  rangeNote: null,
};

/** 读口的 day 分桶上限（实测 90 天，超过回 400 `run.stats_range_too_large`）。 */
const MAX_STATS_DAYS = 90;

function record(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** 北京时间的 YYYY-MM-DD，用来认「今天」这一桶。 */
export function beijingDayKey(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export function parseRunStats(
  body: unknown,
  todayKey: string,
): { totals: RunStatsTotals; todayCostUsd: number | null } | null {
  if (!record(body)) return null;
  const raw = record(body.totals) ? body.totals : null;
  if (raw === null) return null;
  const totals: RunStatsTotals = {
    runs: num(raw.runs),
    succeeded: num(raw.succeeded),
    failed: num(raw.failed),
    cancelled: num(raw.cancelled),
    interrupted: num(raw.interrupted),
    running: num(raw.running),
    pending: num(raw.pending),
    sampleCount: num(raw.sampleCount),
    costUsd: num(raw.costUsd),
    p95: num(raw.p95),
    successRate: num(raw.successRate),
  };
  let todayCostUsd: number | null = null;
  if (Array.isArray(body.buckets)) {
    for (const bucket of body.buckets) {
      if (!record(bucket)) continue;
      const start = typeof bucket.bucketStart === "string" ? Date.parse(bucket.bucketStart) : NaN;
      if (!Number.isFinite(start)) continue;
      if (beijingDayKey(new Date(start)) !== todayKey) continue;
      todayCostUsd = num(bucket.costUsd);
    }
  }
  return { totals, todayCostUsd };
}

export interface RunStatsHook extends RunStatsData {
  /** 重新读一次；失败态用它给重试，不让整卡随一次超时消失。 */
  reload: () => void;
}

export function useRunStats(sinceKey: SinceKey, enabled: boolean): RunStatsHook {
  const [state, setState] = useState<RunStatsData>(() => (enabled ? EMPTY : DISABLED));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const to = new Date();
    const requested = new Date(sinceIso(sinceKey));
    const floor = new Date(to.getTime() - MAX_STATS_DAYS * 86400_000);
    const clamped = requested.getTime() < floor.getTime();
    const from = clamped ? floor : requested;
    const rangeNote = clamped
      ? `统计读口单次最多 ${MAX_STATS_DAYS} 天：本卡按近 ${MAX_STATS_DAYS} 天统计，上面的列表窗口仍按所选范围。`
      : null;
    const qs = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
      bucket: "day",
    });
    setState((prev) => ({ ...prev, phase: "loading", reason: null }));
    fetchJSON<unknown>(`/agent-api/api/run-stats?${qs.toString()}`)
      .then((body) => {
        if (!alive) return;
        const parsed = parseRunStats(body, beijingDayKey(to));
        if (parsed === null) {
          setState({
            phase: "error",
            totals: null,
            todayCostUsd: null,
            reason: "这次读到的运行统计形状不完整，数字留空。",
            rangeNote,
          });
          return;
        }
        setState({ phase: "ready", ...parsed, reason: null, rangeNote });
      })
      .catch(() => {
        if (!alive) return;
        setState({
          phase: "error",
          totals: null,
          todayCostUsd: null,
          reason: "运行统计这次没读到，数字留空，不按 0 算。",
          rangeNote,
        });
      });
    return () => {
      alive = false;
    };
  }, [sinceKey, enabled, attempt]);

  return { ...state, reload: () => setAttempt((n) => n + 1) };
}