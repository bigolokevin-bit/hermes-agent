// @vitest-environment jsdom
// 今日 24 小时：卡片画的必须是「本机今日这一个历日」的逐时计数，而不是
// 近 N 周里读数最多的那个星期的剖面。四个判据：有 run 的逐时读数与合计、
// 零 run 的真 0 与「暂无运行记录」、读失败不冒充 0、本地日界外的 run 不计入。
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

/** 本机今日某小时的第 n 条 run（createdAt 用本地时刻写成 ISO）。 */
function todayRun(hour: number, n: number): { createdAt: string } {
  const now = new Date();
  return { createdAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, n).toISOString() };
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

describe('今日 24 小时：读的是本机今天这一个历日', () => {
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

  it('跨时区边界：本地昨日 23:59 与明日 00:01 的 run 都不计入今日', () => {
    const now = new Date(2026, 11, 1, 10, 30);
    const at = (day: number, hour: number, minute: number) =>
      new Date(2026, 11, day, hour, minute).toISOString();
    const view = todayHourly(
      {
        items: [
          { createdAt: at(0, 23, 59) },
          { createdAt: at(1, 0, 5) },
          { createdAt: at(1, 10, 0) },
          { createdAt: at(2, 0, 1) },
        ],
      },
      now,
    );
    expect(view.hasRead).toBe(true);
    expect(view.windowTotal).toBe(2);
    expect(view.cells[0].count).toBe(1);
    expect(view.cells[10].count).toBe(1);
    expect(view.cells[23].count).toBe(0);
    expect(view.cells.reduce((sum, cell) => sum + (cell.count ?? 0), 0)).toBe(2);
    expect(view.peak).toEqual({ hour: 0, count: 1 });
  });
});
