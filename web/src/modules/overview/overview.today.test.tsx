// @vitest-environment jsdom
// 今日 24 小时：卡画的必须是「北京今天这一个历日」的逐时计数，而不是
// 近 N 周里读数最多的那个星期的剖面，也不是浏览器本机时区的今天。
// 判据：北京日界（含系统时区为 UTC 时）、逐时读数与合计、零 run 的真 0、
// 读失败不冒充 0、游标没取尽时改口径（不说「今日合计」）、缺 createdAt 计数披露。
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { OverviewView } from './OverviewPage';
import { todayHourly } from './overview';
import type { DutyData } from '../duty/useDutyData';
import type { Loadable } from '../duty/types';
import { must, mustText } from '../../test/must';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(node: ReactNode, path = '/overview') {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
  });
  await act(async () => {});
}

const ready = <T,>(data: T) => ({ k: 'ready' as const, data });

/** 北京今日的 YYYY-MM-DD（与页面同一条日界口径）。 */
function beijingToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** 北京今日某小时第 n 分钟的 run（显式 +08:00，跨本机时区也落在同一北京小时）。 */
function todayRun(hour: number, n: number): { createdAt: string } {
  const hh = String(hour).padStart(2, '0');
  const mm = String(n).padStart(2, '0');
  return { createdAt: `${beijingToday()}T${hh}:${mm}:00+08:00` };
}

function todayBody(counts: Record<number, number>): { items: Array<{ createdAt: string }> } {
  const items: Array<{ createdAt: string }> = [];
  for (const [hour, n] of Object.entries(counts)) {
    for (let i = 0; i < n; i += 1) items.push(todayRun(Number(hour), i));
  }
  return { items };
}

function dutyFixture(): DutyData {
  return {
    employees: ready([]),
    stats: ready({}),
    todayStats: ready({ totals: {} }),
    stats14: ready({ asOf: '2026-11-23T12:00:00Z', buckets: [] }),
    activity: ready({ cells: [] }),
    budgetDay: ready({ items: [], missingEmployeeIds: [] }),
    budgetMonth: ready({ items: [], missingEmployeeIds: [] }),
    approvalStats: ready({ pending: 0 }),
    approvals: ready([]),
    todayRuns: ready([]),
    recentRuns: ready([]),
    failedRuns: ready([]),
    blockedTasks: ready([]),
  } as unknown as DutyData;
}

function overview(todayHours: Loadable<unknown>, onRetryToday: () => void = () => {}) {
  return (
    <OverviewView
      data={dutyFixture()}
      matrix={ready({ items: [] })}
      todayHours={todayHours}
      loading={false}
      onRetry={() => {}}
      onRetryToday={onRetryToday}
    />
  );
}

function heatCard(): HTMLElement {
  return must(container.querySelector<HTMLElement>('[data-testid="ov6-heat"]'), '[data-testid="ov6-heat"]');
}

function heatGrid(): SVGSVGElement {
  return must(heatCard().querySelector<SVGSVGElement>('svg.ov5-heat-svg'), '今日 24 小时逐时热力 svg');
}

/** 24 格的 title 串（形如 `09:00 · 2 次`），逐格取，缺失即抛。 */
function cellTitles(): string[] {
  return Array.from(heatGrid().querySelectorAll('rect.ov5-heat-cell')).map((rect) => {
    const title = must(rect.querySelector('title'), '逐时热力格的 title');
    return must(title.textContent, '逐时热力格 title 文本');
  });
}

describe('今日 24 小时：读的是北京今天这一个历日', () => {
  it('今日有 run：对应小时有数、合计＝各小时之和、峰值是最大小时', async () => {
    await render(overview(ready(todayBody({ 9: 2, 14: 5, 20: 1 }))));
    const cells = heatGrid().querySelectorAll('rect.ov5-heat-cell');
    expect(cells).toHaveLength(24);
    const titles = cellTitles();
    expect(titles[9]).toContain('2 次');
    expect(titles[14]).toContain('5 次');
    expect(titles[20]).toContain('1 次');
    expect(titles[3]).toContain('0 次');
    // 合计必须等于 24 格逐项之和（2+5+1），不是某一部分和。
    const summed = titles.reduce((sum, title) => sum + Number(/· (\d+) 次/.exec(title)?.[1] ?? NaN), 0);
    expect(summed).toBe(8);
    // 峰值＝今日最大小时：大字 14:00，句里 5 次/时。
    expect(
      must(heatCard().querySelector('.ov5-hnum-v'), '今日峰值大字').textContent,
    ).toBe('14:00');
    const say = must(
      must(heatCard().querySelector('.ov5-hsay'), '今日峰值句').textContent,
      '今日峰值句文本',
    );
    expect(say).toContain('峰值 5 次/时');
    expect(say).toContain('今日合计 8 次');
    // 峰值格只描边一格，且是 14 点那一格。
    const peakCells = heatGrid().querySelectorAll('rect.ov5-heat-cell.is-peak');
    expect(peakCells).toHaveLength(1);
    expect(peakCells[0].getAttribute('x')).toBe(String(14 * 20));
  });

  it('今日零 run：24 格全是真 0（不画斜线），只说「今日暂无运行记录」，不出现假读数', async () => {
    await render(overview(ready(todayBody({}))));
    const cells = heatGrid().querySelectorAll('rect.ov5-heat-cell');
    expect(cells).toHaveLength(24);
    // 真 0＝有格子、0 档；不是「未发生/无读数」的斜线格。
    expect(heatGrid().querySelectorAll('rect.ov5-heat-cell.is-void')).toHaveLength(0);
    expect(heatGrid().querySelectorAll('rect.ov5-heat-cell.is-peak')).toHaveLength(0);
    expect(heatGrid().querySelectorAll('rect.ov5-heat-lv0')).toHaveLength(24);
    for (const title of cellTitles()) expect(title).toContain('0 次');
    // 零 run 不显示峰值大字，句子里不写「0 次」冒充读数。
    expect(heatCard().querySelector('.ov5-hnum')).toBeNull();
    const text = mustText('ov6-heat');
    expect(text).toContain('今日暂无运行记录');
    expect(text).not.toContain('次/时');
    expect(text).not.toContain('取窗口内最活跃的一天');
    expect(text).not.toContain('NaN');
    expect(text).not.toContain('Infinity');
  });

  it('读取失败：给重试钮、不画 24 格热力、不说 0 次', async () => {
    let retries = 0;
    await render(
      overview({ k: 'error' as const, status: 502, message: '网关超时', requestId: 'req-today-1' }, () => {
        retries += 1;
      }),
    );
    const card = heatCard();
    expect(card.querySelector('svg.ov5-heat-svg')).toBeNull();
    expect(mustText('ov6-heat')).not.toContain('0 次');
    expect(mustText('ov6-heat')).toContain('没有读出来');
    expect(mustText('ov6-heat')).toContain('req-today-1');
    const retry = must(card.querySelector<HTMLButtonElement>('[data-testid="ov6-heat-retry"]'), '今日热力重试钮');
    retry.click();
    expect(retries).toBe(1);
  });

  it('游标没取尽：24 格照画，但不说「今日合计」，改说已加载前 N 条、还有更多未计入', async () => {
    await render(overview(ready({ ...todayBody({ 14: 2, 20: 1 }), truncated: true })));
    expect(heatGrid().querySelectorAll('rect.ov5-heat-cell')).toHaveLength(24);
    const text = mustText('ov6-heat');
    expect(text).toContain('已加载前');
    expect(text).toContain('还有更多未计入');
    expect(text).toContain('不是全天合计');
    expect(text).not.toContain('今日合计');
  });

  it('缺 createdAt 的行不再静默丢弃：卡底披露被排除的条数', async () => {
    const items = [...todayBody({ 9: 1 }).items, { id: 'no-stamp' }, { createdAt: null }];
    await render(overview(ready({ items, truncated: false })));
    expect(mustText('ov6-heat')).toContain('2 条运行缺开始时间，未计入本图');
  });
});

describe('北京日界：系统时区是 UTC 也按 Asia/Shanghai 切日', () => {
  const originalTz = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'UTC';
  });

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('UTC 20:00 的 run 落在北京次日 04 点桶，北京前一日 23:59 不在当日', () => {
    // 先钉住本进程的本地时区确实是 UTC：否则下面这条用例失去判别力（会假绿）。
    expect(new Date('2026-12-01T20:00:00Z').getHours()).toBe(20);
    const now = new Date('2026-12-02T01:00:00Z'); // 北京 12-02 09:00
    const view = todayHourly(
      {
        items: [
          { createdAt: '2026-12-01T16:00:00Z' }, // 北京 12-02 00:00 → 0 点桶
          { createdAt: '2026-12-01T20:00:00Z' }, // 北京 12-02 04:00 → 4 点桶
          { createdAt: '2026-12-02T00:30:00Z' }, // 北京 12-02 08:30 → 8 点桶
          { createdAt: '2026-12-01T15:59:00Z' }, // 北京 12-01 23:59 → 昨日，界外
          { createdAt: '2026-12-02T16:01:00Z' }, // 北京 12-03 00:01 → 次日，界外
        ],
      },
      now,
    );
    expect(view.hasRead).toBe(true);
    expect(view.windowTotal).toBe(3);
    expect(view.cells[0].count).toBe(1);
    expect(view.cells[4].count).toBe(1);
    expect(view.cells[8].count).toBe(1);
    // 本机（UTC）小时 20 那一格不得有数：日界与小时都不是本机时区。
    expect(view.cells[20].count).toBe(0);
    expect(view.peak).toEqual({ hour: 0, count: 1 });
  });
});
