/**
 * 总览模块自带读数腿（只读 BFF 现成端点，不造接口）：
 * - GET /api/hermes-summary：服务探针（gateway.status/updated_at），健康芯片用。
 * - GET /api/health/sources：骨架阻塞条的「服务数」来源（sources.length）。
 * - GET /api/overview/summary：BFF 聚合的今日成本/待批等真读数，给主数字位兜底。
 */
import { fetchJSON } from '@/lib/api';
import { BFF } from '../duty/api';
import { beijingDayWindow } from '../duty/format';
import type { RunStatsBody } from '../duty/types';

export interface HermesSummaryBody {
  schema?: string | null;
  gateway?: {
    status?: unknown;
    updated_at?: unknown;
    active_agents?: unknown;
    gateway_state?: unknown;
    platforms?: unknown;
  } | null;
  sources?: unknown;
  system?: unknown;
  sessions_stats?: unknown;
}

export interface HealthSourceRow {
  id?: string;
  name?: string;
  state?: string;
  asOf?: string;
}

export interface HealthSourcesBody {
  schema?: string | null;
  ok?: boolean;
  asOf?: string | null;
  sources?: HealthSourceRow[];
  note?: string | null;
}

export interface OverviewSummaryMetric {
  value?: unknown;
  source?: string | null;
  asOf?: string | null;
}

export interface OverviewSummaryBody {
  employeeTotal?: OverviewSummaryMetric;
  activeTotal?: OverviewSummaryMetric;
  todayRuns?: OverviewSummaryMetric;
  todayCostUsd?: OverviewSummaryMetric;
  pendingApprovals?: OverviewSummaryMetric;
  healthStatus?: OverviewSummaryMetric;
  asOf?: string | null;
}

export function fetchHermesSummary(): Promise<HermesSummaryBody> {
  return fetchJSON<HermesSummaryBody>(`${BFF}/hermes-summary`);
}

export function fetchHealthSources(): Promise<HealthSourcesBody> {
  return fetchJSON<HealthSourcesBody>(`${BFF}/health/sources`);
}

export function fetchOverviewSummary(): Promise<OverviewSummaryBody> {
  return fetchJSON<OverviewSummaryBody>(`${BFF}/overview/summary`);
}

/**
 * 今日逐时热力的单页上限 = BFF `/api/runs` 的 limit 上限，**不是我们想要的条数**。
 *
 * 2026-12-01 实机取证：`GET /agent-api/api/runs?since=…&limit=200` 回 **422**
 * `{"code":"request.invalid_query","message":"limit must be between 1 and 100"}`。
 * 这里曾写 200（误以为与 /api/audit 的 50/200 同规），于是这个块每一次读取都必失败，
 * 首页显示「读取失败」而不是数据。改回 100 并由下面的用例钉住：把常量调回 >100，
 * `runs.behaviour.today.test.tsx` 的「请求形制」用例即红。
 */
export const TODAY_RUNS_LIMIT = 100;
/** 今日逐时热力最多翻几页：10 页 × 100 条 = 1000 条，防止游标异常时无限翻。 */
export const TODAY_RUNS_MAX_PAGES = 10;
/** 今日逐时热力的条数硬上限；触顶即 truncated，页面不得再声称「今日合计」。 */
export const TODAY_RUNS_MAX_ITEMS = TODAY_RUNS_LIMIT * TODAY_RUNS_MAX_PAGES;

const SH_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

/**
 * Asia/Shanghai 的今日 00:00。北京全年 UTC+8（无夏令时），所以固定偏移的整数
 * 算术与 Intl 结果恒等——不依赖浏览器本机时区，也不引入日期库。
 */
export function shanghaiDayStart(now: Date = new Date()): Date {
  const ms = now.getTime();
  return new Date(Math.floor((ms + SH_OFFSET_MS) / DAY_MS) * DAY_MS - SH_OFFSET_MS);
}

/** 今日逐时热力的读口结果：翻页取尽或触顶封存，页面据此决定能否说「合计」。 */
export interface TodayRunsPage {
  items: unknown[];
  /** 游标没取尽（页数/条数触顶）时为 true：items 只是今日的前一段，不是全量。 */
  truncated: boolean;
}

function itemsOf(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items)) {
    return (body as { items: unknown[] }).items;
  }
  return null;
}

/** 下一页游标：BFF 用 nextCursor，snake_case 同理兼容；非字符串或空串即取尽。 */
function nextCursorOf(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const rec = body as { nextCursor?: unknown; next_cursor?: unknown };
  const raw = rec.nextCursor ?? rec.next_cursor;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

/**
 * 今日 24 小时专用读口：`/api/runs` 只能按 since 过滤，没有按日期的小时粒度
 * （run-activity 只给星期不给日期）。以**北京**今日 00:00 为界翻页取原始 run 行，
 * 逐时落桶的事留在前端纯函数 todayHourly 里做。
 *
 * 游标必须读：单页 200 条只是下限，读不尽时 truncated=true，页面改说「已加载前
 * N 条」而不是「今日合计」。翻页上限 5 页 / 1000 条，游标异常也不会无限翻。
 */
export async function fetchTodayRuns(now: Date = new Date()): Promise<TodayRunsPage> {
  const since = shanghaiDayStart(now).toISOString();
  const items: unknown[] = [];
  let cursor: string | null = null;
  let truncated = false;
  for (let page = 0; page < TODAY_RUNS_MAX_PAGES; page += 1) {
    const q = new URLSearchParams({
      since,
      limit: String(TODAY_RUNS_LIMIT),
    });
    if (cursor) q.set('cursor', cursor);
    const body = await fetchJSON<unknown>(`${BFF}/runs?${q.toString()}`);
    const rows = itemsOf(body);
    // 结构不可读＝读口没答，不当成「今日零 run」；抛给 load() 走失败态与重试。
    if (rows === null) throw new Error('今日运行回包没有可读的 items 数组');
    for (const row of rows) {
      if (items.length >= TODAY_RUNS_MAX_ITEMS) {
        truncated = true;
        break;
      }
      items.push(row);
    }
    if (truncated) break;
    cursor = nextCursorOf(body);
    if (cursor === null) return { items, truncated: false };
  }
  return { items, truncated: cursor !== null || truncated };
}

/**
 * 趋势块专用读口：`/api/run-stats` 按北京日窗返回逐日桶 + totals。
 * 与 workbench/timeseries 的差别只有一个：这里保留 totals，于是「未返回的日子」
 * 可以用「各桶之和＝totals」算术闭合证明为 0（provenZeroFill），不必把折线
 * 画成一串虚线断口；证不出来（缺 totals / 桶无读数）就仍按缺读数断开。
 */
export function fetchTrendRuns(days: number): Promise<RunStatsBody> {
  const win = beijingDayWindow();
  const dayStart = Date.parse(win.from);
  const span = Math.max(0, Math.trunc(days) - 1) * 24 * 3600 * 1000;
  const q = new URLSearchParams({
    from: new Date(dayStart - span).toISOString(),
    to: win.to,
    bucket: 'day',
  });
  return fetchJSON<RunStatsBody>(`${BFF}/run-stats?${q.toString()}`);
}