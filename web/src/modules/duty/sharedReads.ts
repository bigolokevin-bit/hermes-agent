/**
 * /overview 首屏的共享读口（2026-12-01：6 组重复读合并，29→23 条）。
 *
 * 同一次首屏里侧栏与总览页读的是同一份数据（员工目录 / 任务 / 风险矩阵 /
 * 今日 run-stats / 今日 runs）。这里把「同一份读数」收成一条：并发调用者共享
 * **同一个在飞的 promise**，落定即从表里摘掉——
 * - 并发仍并行（不是串行），只发一次；
 * - 失败按每个调用者各自的 load() 判：谁消费谁报错，不会一块失败被连坐成
 *   「无数据」，也不会有人拿到别人的零；
 * - 手动重试 / 刷新都发生在落定之后 ⇒ 表已空，照原样重发，不会被旧结果顶掉。
 *
 * 这里**不做 TTL 缓存**：跨批次复用会把「刚才的读数」冒充成「这次的读数」，
 * 而 `truncated` / `nextCursor` / `NO_COUNT` 三处判据都靠响应自证。
 */
import { fetchJSON } from '@/lib/api';
import { beijingDayWindow } from './format';
import { EMPLOYEES_PAGE_LIMIT } from './types';
import type { MatrixBody, RunStatsBody } from './types';

const BFF = '/agent-api/api';

/** 任务与矩阵的单页上限：与侧栏一直用的 200 同一口径（侧栏先按它读、总览跟上）。 */
export const SHARED_PAGE_LIMIT = 200;

const inflight = new Map<string, Promise<unknown>>();

/** 同一 key 的并发调用共用一条请求；落定（成功或失败）后立刻摘除。 */
function once<T>(key: string, start: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const started = start();
  inflight.set(key, started);
  // 只负责摘表；rejection 仍原样交给每个调用者（这里不吞）。
  void started
    .catch(() => undefined)
    .then(() => {
      if (inflight.get(key) === started) inflight.delete(key);
    });
  return started;
}

/** 数字员工目录（侧栏徽标与总览的员工腿共用）。 */
export function readEmployeesPageBody(): Promise<unknown> {
  return once(`employees:${EMPLOYEES_PAGE_LIMIT}`, () =>
    fetchJSON<unknown>(`${BFF}/employees?limit=${EMPLOYEES_PAGE_LIMIT}`),
  );
}

/** 任务列表（侧栏「任务与运行」与总览阻塞卡共用）。 */
export function readTasksPageBody(): Promise<unknown> {
  return once(`tasks:${SHARED_PAGE_LIMIT}`, () =>
    fetchJSON<unknown>(`${BFF}/tasks?limit=${SHARED_PAGE_LIMIT}`),
  );
}

/** 风险矩阵（侧栏本月配额与总览矩阵/成本块共用）。 */
export function readMatrixPageBody(): Promise<MatrixBody> {
  return once(`matrix:${SHARED_PAGE_LIMIT}`, async () => {
    const body = await fetchJSON<unknown>(`${BFF}/matrix?limit=${SHARED_PAGE_LIMIT}`);
    return body && typeof body === 'object' ? (body as MatrixBody) : {};
  });
}

/** 北京「明日 00:00」的 UTC ISO：窗口右端点取日界，不取调用瞬间，便于跨消费者共用。 */
function beijingTomorrow(win: { date: string }): string {
  return new Date(Date.parse(`${win.date}T00:00:00+08:00`) + 86_400_000).toISOString();
}

/**
 * 北京某一时间点到「明日 00:00」的 run-stats 合计（侧栏今日/本月、总览今日明细共用）。
 * 右端点钉在日界而不是 `now`，于是同一天里不同消费者拼出同一条 URL、共用一次请求；
 * 月初那天的「本月至今」与「今日」本就是同一个窗口，自然并成一条。
 */
export function readRunStatsWindowBody(from: string): Promise<RunStatsBody> {
  const win = beijingDayWindow();
  const to = beijingTomorrow(win);
  return once(`run-stats:${from}:${to}`, async () => {
    const body = await fetchJSON<unknown>(
      `${BFF}/run-stats?from=${from}&to=${to}&bucket=day`,
    );
    return body && typeof body === 'object' ? (body as RunStatsBody) : {};
  });
}

/** 北京今日的 run-stats（侧栏今日成本与总览今日运行明细共用）。 */
export function readTodayRunStatsBody(): Promise<RunStatsBody> {
  return readRunStatsWindowBody(beijingDayWindow().from);
}

/** 北京本月至今（月初 00:00 → 明日 00:00）的 run-stats，与今日共用窗口推导。 */
export function readMonthToDateRunStatsBody(): Promise<RunStatsBody> {
  const win = beijingDayWindow();
  const monthStart = new Date(Date.parse(`${win.date.slice(0, 7)}-01T00:00:00+08:00`)).toISOString();
  return readRunStatsWindowBody(monthStart);
}

/* ── 今日 runs：逐时热力与「今日运行」卡共用同一次翻页读 ── */

/**
 * 今日逐时热力的单页上限 = BFF `/api/runs` 的 limit 上限，**不是我们想要的条数**。
 *
 * 2026-12-01 实机取证：`GET /agent-api/api/runs?since=…&limit=200` 回 **422**
 * `{"code":"request.invalid_query","message":"limit must be between 1 and 100"}`。
 * 改回 100 并由 `overview.todayRuns.test.ts` 钉住：把常量调回 >100 即红。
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

/** 今日 runs 的读口结果：翻页取尽或触顶封存，页面据此决定能否说「合计」。 */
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
 * （run-activity 只给星期不给日期）。以**北京**今日 00:00 为界翻页取原始 run 行。
 *
 * 游标必须读：单页 100 条只是下限，读不尽时 truncated=true，页面改说「已加载前
 * N 条」而不是「今日合计」。
 */
export function readTodayRunsPage(now: Date = new Date()): Promise<TodayRunsPage> {
  const since = shanghaiDayStart(now).toISOString();
  return once(`runs:today:${since}`, async () => {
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
      // 结构不可读＝读口没答，不当成「今日零 run」；抛给调用方走失败态与重试。
      if (rows === null) throw new Error('今日运行接口返回没有可读的 items 数组');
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
  });
}
