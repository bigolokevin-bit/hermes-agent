/**
 * 人员目录「最近管理员操作」卡的纯逻辑。
 *
 * 读口事实（2026-12-04 01:0xZ 实测 9122 登录态，见
 * docs/_artifacts/plan-20261203/kb-port-truth-20261204.md 同批探针）：
 * - `GET /agent-api/api/audit?limit=20` 单独 ⇒ **400 `console.missing_filter`**：
 *   BFF 路由表 `require_any` 点名七个筛选器（runId/taskId/actorId/resourceId/
 *   action/from/to），没有「无过滤全表扫描」这条读口；
 * - `?from=<ISO>&to=<ISO>&limit=8` ⇒ 200，信封 `{events, limit, cursor, hasMore,
 *   total?, totalSource?}`（total 只在跨页时由 BFF 穷举计数，可能缺席）。
 *
 * 所以这张卡只声明「最近 N 天窗口」：窗口是过滤条件的一部分，不是给「最近 N 条」
 * 这个不存在的读口另起名字。窗口外的操作不列，也不假装列全。
 */
import { beijingSeconds, type AuditPage } from "@/modules/audit/model";
import type { PillTone } from "@/components/console/Pill";

/** 卡片取多大窗口。窗口越短，越不容易把「窗口内为空」读成「没有操作」。 */
export const RECENT_WINDOW_DAYS = 7;
/** 一屏最多列几行；超出的行去「审计事件」屏翻页，不在这里截断成假总数。 */
export const RECENT_ROW_LIMIT = 8;

export interface RecentWindow {
  /** ISO instant, 窗口起点（含）。 */
  from: string;
  /** ISO instant, 窗口终点（含）。 */
  to: string;
  days: number;
}

export function recentWindow(now: Date, days = RECENT_WINDOW_DAYS): RecentWindow {
  return {
    from: new Date(now.getTime() - days * 86_400_000).toISOString(),
    to: now.toISOString(),
    days,
  };
}

export interface RecentActionRow {
  key: string;
  /** 北京时间墙钟（秒级）；读不出时刻时为 null，由卡片写「时刻不可读」。 */
  at: string | null;
  /** 原始 instant，只进 title。 */
  atTitle: string | null;
  action: string;
  actor: string;
  resource: string;
  outcome: string;
  tone: PillTone;
}

const PILL_TONE: Record<string, PillTone> = {
  success: "ok",
  warning: "warn",
  destructive: "bad",
  default: "mut",
  outline: "mut",
  secondary: "mut",
};

/**
 * 审计页 → 卡片行。动作/操作者/对象/结果都用 audit model 已有的中文视图：
 * 未映射的动作码仍是「其他事件」（原始码只留 title），操作者名保持脱敏后的读法。
 */
export function recentActionRows(page: AuditPage | null, limit = RECENT_ROW_LIMIT): RecentActionRow[] {
  if (!page) return [];
  return page.rows.slice(0, limit).map((row) => ({
    key: row.key,
    at: beijingSeconds(row.occurredAtRaw ?? row.occurredAt) ?? row.occurredAt,
    atTitle: row.occurredAtRaw ?? null,
    action: row.action.label,
    actor: row.actor.label,
    // audit model 对「有类型无 id」的资源给的是 `—`；这一屏正文不铺破折号。
    resource: row.resource.label === "—" ? "对象未标注" : row.resource.label,
    outcome: row.outcome.label,
    tone: PILL_TONE[row.outcome.tone] ?? "mut",
  }));
}

/** 卡底口径行：说清为什么是「窗口」而不是「最近 N 条」。 */
export function recentWindowNote(days: number): string {
  return `只取最近 ${days} 天的审计事件：读口 /api/audit 不接受无过滤全表扫描（只带 limit 会回 400），窗口之外的操作不在此列。`;
}

/** 精确窗口进 title，不上正文：正文说「最近 N 天」，排障时才需要 instant。 */
export function recentWindowTitle(win: RecentWindow): string {
  return `from ${win.from} · to ${win.to}`;
}
