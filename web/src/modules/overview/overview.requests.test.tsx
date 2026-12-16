// @vitest-environment jsdom
/**
 * /overview 首屏的请求预算（2026-12-01：6 组重复读口合并，29→23 条）。
 *
 * 这里把侧栏两个 hook 与总览页挂在同一棵树里，按 URL 记账：
 * ① 总量 ≤ 23（改回 29 就红）；
 * ② 每组共用读口只出现一次，且没有任何 URL 被发两次；
 * ③ 趋势回落腿：首选腿成功时一次都不发；首选腿失败/空时才补一次；
 * ④ 失败保真：首选与回落都失败时，趋势块仍是一条错误（不是「没有记录」）。
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OverviewPage } from './OverviewPage';
import { shanghaiDayStart } from './api';
import { useSidebarBadges, useSidebarUsage } from '../../shell/sidebar-data';
import { must, mustText } from '../../test/must';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMPLOYEES = [
  { employeeId: 'emp_1', name: '甲', lifecycleState: 'active' },
  { employeeId: 'emp_2', name: '乙', lifecycleState: 'active' },
];

let container: HTMLDivElement;
let root: Root;
let urls: string[];

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  urls = [];
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function SidebarProbe() {
  const badges = useSidebarBadges();
  const usage = useSidebarUsage();
  return (
    <div>
      <span data-testid="badges">{`${badges.employees}|${badges.work}|${badges.approvals}`}</span>
      <span data-testid="today-cost">{usage.todaySettled ? String(usage.todayCostUsd) : 'pending'}</span>
    </div>
  );
}

/** 14 天的日桶（run-stats 首选腿的回包）。 */
function fourteenBuckets() {
  const dayMs = 86_400_000;
  const start = shanghaiDayStart(new Date()).getTime() - 13 * dayMs;
  return Array.from({ length: 14 }, (_, i) => ({
    bucketStart: new Date(start + i * dayMs).toISOString(),
    runs: i + 1,
    failed: 0,
  }));
}

/** 30 个点（workbench/timeseries 回落腿的回包，形状同现场）。 */
function thirtyPoints() {
  return Array.from({ length: 30 }, (_, i) => ({
    ts: new Date(Date.now() - (29 - i) * 86_400_000).toISOString(),
    value: i,
  }));
}

interface StubOpts {
  /** 趋势首选腿（run-stats 的非今日窗口）与回落腿（timeseries）分别成功/失败。 */
  trend?: 'ok' | 'fail';
  timeseries?: 'ok' | 'fail';
}

function stubFetch(opts: StubOpts = {}) {
  const todayFrom = shanghaiDayStart(new Date()).toISOString();
  const jsonFor = (url: URL): unknown => {
    const p = url.pathname;
    if (p.endsWith('/employees')) return { items: EMPLOYEES, nextCursor: null };
    if (p.endsWith('/employee-stats')) return {};
    if (p.endsWith('/workbench/summary')) return { kpis: [] };
    if (p.endsWith('/workbench/timeseries')) return { points: thirtyPoints(), asOf: null };
    if (p.endsWith('/workbench/queue')) return { items: [] };
    if (p.endsWith('/budget-usage')) return { items: [], missingEmployeeIds: [] };
    if (p.endsWith('/workstations')) return [];
    if (p.endsWith('/effective-config')) return {};
    if (p.endsWith('/approvals')) return [];
    if (p.endsWith('/knowledge/citations')) return { count: 0 };
    if (p.endsWith('/approval-stats')) return { pending: 0 };
    if (p.endsWith('/tasks')) return { items: [], nextCursor: null };
    if (p.endsWith('/matrix')) return { items: [] };
    if (p.endsWith('/hermes-summary')) return { gateway: { status: 'running', platforms: {} } };
    if (p.endsWith('/health/sources')) return { sources: [] };
    if (p.endsWith('/overview/summary')) return {};
    if (p.endsWith('/runs')) {
      return {
        items: [{ runId: 'run_1', status: 'completed', startedAt: new Date().toISOString() }],
        nextCursor: null,
      };
    }
    if (p.endsWith('/run-stats')) {
      // 今日窗口与趋势窗口用同一形状：totals + 14 桶。侧栏今日/本月成本都读 totals。
      return { totals: { runs: 6, failed: 1, costUsd: 1.5 }, buckets: fourteenBuckets() };
    }
    return {};
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const raw = String(input);
    urls.push(raw);
    const url = new URL(raw, 'http://x');
    const isTrendWindow =
      url.pathname.endsWith('/run-stats') && url.searchParams.get('from') !== todayFrom;
    const isFallbackLeg = url.pathname.endsWith('/workbench/timeseries');
    const fail =
      (isTrendWindow && opts.trend === 'fail') || (isFallbackLeg && opts.timeseries === 'fail');
    if (fail) {
      return {
        ok: false,
        status: 500,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: 'upstream down' }),
        text: async () => JSON.stringify({ message: 'upstream down' }),
      } as Response;
    }
    const body = jsonFor(url);
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
}

async function render(node: ReactNode) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={['/overview']}>{node}</MemoryRouter>);
  });
  // 首读 + 「首选腿失败才回落」这条链要多落两拍。
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const parsed = () => urls.map((u) => new URL(u, 'http://x'));
const pick = (pred: (u: URL) => boolean) => parsed().filter(pred);
const countOf = (pred: (u: URL) => boolean) => pick(pred).length;

// 预算随日期分两档，别写死一个数（2026-12-01 写的 23 在 12-02 就红了：那天是月初，
// 「本月至今」与「今日」恰好同日窗，两条被并成一条；月中起它们是两段真实不同的窗口，
// 多发一条是应该的，不是重复读口）。
const SH_OFFSET_MS = 8 * 3600 * 1000;
const shanghaiMonthStart = (d: Date): Date => {
  const sh = new Date(d.getTime() + SH_OFFSET_MS);
  return new Date(Date.UTC(sh.getUTCFullYear(), sh.getUTCMonth(), 1) - SH_OFFSET_MS);
};
const FIRST_SCREEN_BUDGET =
  shanghaiMonthStart(new Date()).toISOString() === shanghaiDayStart(new Date()).toISOString() ? 23 : 24;

describe('首屏请求预算：6 组合并后 ≤23（月初）/≤24（月中），且每组只发一次', () => {
  it('侧栏 + 总览同挂一棵树：总请求 ≤23、无重复 URL、六组各一条', async () => {
    stubFetch();
    await render(
      <>
        <SidebarProbe />
        <OverviewPage />
      </>,
    );

    // ① 验收硬指标（月初 23 / 月中 24，见上方常量）。
    expect(urls.length, `实际请求：\n${urls.join('\n')}`).toBeLessThanOrEqual(FIRST_SCREEN_BUDGET);
    // ② 同一个 URL 不该被发两次（重复读口被并掉的直接证据）。
    expect(new Set(urls).size).toBe(urls.length);

    const todayFrom = shanghaiDayStart(new Date()).toISOString();
    // A 今日 runs：逐时热力 + 今日卡共用一条 limit=100（原来的 limit=3 不再单独发）。
    expect(countOf((u) => u.pathname.endsWith('/runs') && u.searchParams.get('limit') === '100')).toBe(1);
    expect(countOf((u) => u.pathname.endsWith('/runs') && u.searchParams.get('limit') === '3')).toBe(2); // 7d + 1d failed 两条仍是各自的窗
    // B 今日 run-stats：侧栏今日成本 + 总览今日明细共用一条 ISO 日窗。
    expect(
      countOf((u) => u.pathname.endsWith('/run-stats') && u.searchParams.get('from') === todayFrom),
    ).toBe(1);
    // 窗口形制只有一种：全部 ISO（date-only 那套已并掉，否则今天会多发一条）。
    expect(
      countOf((u) => u.pathname.endsWith('/run-stats') && !u.searchParams.get('from')?.includes('T')),
    ).toBe(0);
    // C 趋势：首选腿有桶 ⇒ 回落腿一次都不发。
    expect(countOf((u) => u.pathname.endsWith('/workbench/timeseries'))).toBe(0);
    // D 员工目录、E 矩阵、F 任务：各一条 limit=200。
    expect(countOf((u) => u.pathname.endsWith('/employees'))).toBe(1);
    expect(countOf((u) => u.pathname.endsWith('/matrix'))).toBe(1);
    expect(countOf((u) => u.pathname.endsWith('/tasks'))).toBe(1);
    for (const p of ['/employees', '/matrix', '/tasks'] as const) {
      const hit = pick((u) => u.pathname.endsWith(p));
      expect(hit[0].searchParams.get('limit'), p).toBe('200');
    }

    // 消费处读数不变：侧栏徽标 2 人；今日成本取 totals.costUsd。
    expect(mustText('badges', container)).toBe('2|0|0');
    expect(mustText('today-cost', container)).toBe('1.5');
    // 趋势卡画的是首选腿的 14 桶（合并后仍是 14 根）。
    expect(must(container.querySelector('[data-testid="ov6-trend"]'), '趋势卡')).toBeTruthy();
    expect(container.querySelectorAll('.ov5-bar')).toHaveLength(14);
  });
});

describe('趋势回落腿（C）：首选腿不可用才补一次，读到即画', () => {
  it('首选腿 500 ⇒ 回落腿补一次并画出 14 根柱', async () => {
    stubFetch({ trend: 'fail' });
    await render(
      <>
        <SidebarProbe />
        <OverviewPage />
      </>,
    );

    expect(countOf((u) => u.pathname.endsWith('/workbench/timeseries'))).toBe(1);
    const trend = must(container.querySelector('[data-testid="ov6-trend"]'), '趋势卡');
    expect(trend.textContent).not.toContain('趋势数据没有读出来');
    expect(container.querySelectorAll('.ov5-bar')).toHaveLength(14);
    // 回落只在首选腿不可用时补这一次：常态预算 + 1，不是两条常态腿都发。
    expect(urls.length).toBeLessThanOrEqual(FIRST_SCREEN_BUDGET + 1);
  });

  it('失败态不再挂 20 秒整页自动重试计时器', async () => {
    const timeoutSpy = vi.spyOn(window, 'setTimeout');
    stubFetch({ trend: 'fail', timeseries: 'fail' });
    await render(
      <>
        <SidebarProbe />
        <OverviewPage />
      </>,
    );
    const periodic = timeoutSpy.mock.calls.filter(
      ([, delay]) => typeof delay === 'number' && delay >= 15_000,
    );
    expect(periodic).toHaveLength(0);
    timeoutSpy.mockRestore();
  });

  it('首选腿与回落腿都 500 ⇒ 趋势块仍是一条错误，不是「没有记录」', async () => {
    stubFetch({ trend: 'fail', timeseries: 'fail' });
    await render(
      <>
        <SidebarProbe />
        <OverviewPage />
      </>,
    );

    expect(countOf((u) => u.pathname.endsWith('/workbench/timeseries'))).toBe(1);
    const text = mustText('ov6-trend', container);
    expect(text).toContain('趋势数据没有读出来');
    // 失败保真：不许把读不到画成「空/没有运行记录」。
    expect(text).not.toContain('还没有运行记录');
    expect(text).not.toContain('没有返回');
  });
});
