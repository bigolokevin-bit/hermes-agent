// @vitest-environment jsdom
// OM-06 趋势数据契约：缺读数桶画「未返回」形且逐桶对齐；全缺/全真零各走空态不画骨架；
// 失败数只进悬停 title；max(1,…) 除零防线。
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OverviewView } from './OverviewPage';
import { Trend } from './OverviewPage_sections';
import { trendWindow } from './overview';
import type { RunStatsBody } from '../duty/types';
import type { DutyData } from '../duty/useDutyData';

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

type BucketSpec = { runs: number | null; failed?: number | null };

/** 用给定逐桶形状搭一份最小 DutyData（其余腿就绪空值，不干扰趋势卡断言）。 */
function fixtureBuckets(specs: BucketSpec[]): DutyData {
  return {
    employees: ready([]),
    stats: ready({}),
    todayStats: ready({ totals: {} }),
    stats14: ready({
      asOf: '2026-11-23T12:00:00Z',
      buckets: specs.map((s, i) => ({
        bucketStart: `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
        runs: s.runs,
        failed: s.failed === undefined ? 0 : s.failed,
      })),
    }),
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

function view(specs: BucketSpec[], days: 7 | 14 | 30 = 14) {
  return (
    <OverviewView
      data={fixtureBuckets(specs)}
      matrix={ready({ items: [] })}
      loading={false}
      onRetry={() => {}}
      rangeId={days === 7 ? '7d' : days === 30 ? '30d' : '14d'}
    />
  );
}

describe('曲线形制（monotone + 面积 + 断口）', () => {
  it('连续七天有读数 → 一条三次贝塞尔，且没有断口标记', async () => {
    await render(view([1, 5, 3, 9, 2, 4, 6].map((runs) => ({ runs, failed: 0 })), 7));
    const svg = container.querySelector('[data-testid="ov6-trend-svg"]');
    expect(svg).toBeTruthy();
    const lines = Array.from(svg?.querySelectorAll('.tc-line') ?? []);
    expect(lines).toHaveLength(1);
    expect((lines[0].getAttribute('d') ?? '').includes('C')).toBe(true);
    expect(svg?.querySelectorAll('.tc-gap')).toHaveLength(0);
    expect(svg?.querySelectorAll('.tc-area')).toHaveLength(1);
  });

  it('中间断一天 → 两段曲线、一个断口，且没有任何段跨越缺日', async () => {
    await render(view([1, 5, null, 9, 2].map((runs) => ({ runs, failed: runs === null ? null : 0 })), 7));
    const svg = container.querySelector('[data-testid="ov6-trend-svg"]');
    const lines = Array.from(svg?.querySelectorAll('.tc-line') ?? []);
    expect(lines).toHaveLength(2);
    expect(svg?.querySelectorAll('.tc-gap').length).toBeGreaterThanOrEqual(1);
    for (const line of lines) expect((line.getAttribute('d') ?? '').includes('NaN')).toBe(false);
  });
});

describe('x 轴日格与三标', () => {
  it('首/中/末三标取自窗口首日/中间日/末日，末日=响应 to，不越窗出现未来日期', () => {
    const points = trendWindow(
      {
        to: '2026-11-24T03:58:13Z',
        buckets: [
          { bucketStart: '2026-11-12T00:00:00Z', runs: 1, failed: 0 },
          { bucketStart: '2026-11-14T00:00:00Z', runs: 13, failed: 0 },
          { bucketStart: '2026-11-20T00:00:00Z', runs: 44, failed: 0 },
          { bucketStart: '2026-11-21T00:00:00Z', runs: 24, failed: 0 },
          { bucketStart: '2026-11-22T00:00:00Z', runs: 4, failed: 0 },
        ],
      } as never,
      14,
    );
    expect(points).toHaveLength(14);
    // 三标＝首日 / 中间日 / 末日（连字符，避免斜杠在缩略图里被读成 12/24）。
    expect([points[0].label, points[6].label, points[13].label]).toEqual(['11-11', '11-17', '11-24']);
    expect(points[13].label).not.toMatch(/^12-/);
    expect(points.every((point) => point.label <= '11-24')).toBe(true);
  });
});

describe('OM-06 趋势柱与读口逐桶对齐', () => {
  it('12 桶含 2 个 null：柱子总数 12，is-missing 恰 2，缺桶 title 说「未返回」', async () => {
    const specs: BucketSpec[] = Array.from({ length: 12 }, (_, i) =>
      i === 3 || i === 9 ? { runs: null } : { runs: i + 1, failed: 0 },
    );
    await render(view(specs));
    const bars = container.querySelectorAll('.ov5-bar');
    expect(bars.length).toBe(12);
    const missing = container.querySelectorAll('.ov5-bar.is-missing');
    expect(missing.length).toBe(2);
    // 缺桶不画内芯柱（不以 0 高柱冒充「没有」，也不以缺值冒充 0 次运行）。
    for (const m of Array.from(missing)) {
      expect(m.querySelector('.ov5-bar-track i')).toBeNull();
      expect(m.getAttribute('title')).toContain('未返回');
    }
    // 逐桶对齐：第 4、第 10 根（0 基 3、9）是缺桶。
    expect(bars[3].classList.contains('is-missing')).toBe(true);
    expect(bars[9].classList.contains('is-missing')).toBe(true);
    expect(bars[4].classList.contains('is-missing')).toBe(false);
  });

  it('悬停 title 含「失败 n」，失败数不进柱高（只进说明）', async () => {
    const specs: BucketSpec[] = [
      { runs: 10, failed: 3 },
      { runs: 20, failed: null },
    ];
    await render(view(specs));
    const bars = container.querySelectorAll('.ov5-bar');
    expect(bars[0].getAttribute('title')).toContain('失败 3');
    expect(bars[1].getAttribute('title')).toContain('失败 —');
    const trendText = container.querySelector('[data-testid="ov6-trend"]')?.textContent ?? '';
    expect(trendText).toContain('失败次数见悬停提示');
  });

  it('全 null 桶：不画骨架（bars=0），空态说「没有返回」而不是「还没有运行记录」', async () => {
    await render(view(Array.from({ length: 5 }, () => ({ runs: null }))));
    expect(container.querySelectorAll('.ov5-bar').length).toBe(0);
    expect(container.querySelector('[data-testid="ov6-trend-missing"]')).toBeTruthy();
    const trendText = container.querySelector('[data-testid="ov6-trend"]')?.textContent ?? '';
    expect(trendText).toContain('没有返回');
    expect(trendText).not.toContain('还没有运行记录');
  });

  it('loading：骨架带一句人话（不画无文案的假骨架）', async () => {
    await render(
      <Trend stats={{ k: 'loading' }} label="近 14 天" days={14} onRetry={() => {}} />,
    );
    const caption = container.querySelector('[data-testid="ov6-trend-loading-copy"]');
    expect(caption?.textContent).toContain('正在读取近 14 天运行趋势');
    const panel = container.querySelector('.ov5-skeleton');
    expect(panel?.getAttribute('aria-busy')).toBe('true');
  });

  it('全 0 桶（真零）：bars=0，走「还没有运行记录」空态，不以 4px  stub 冒充读数', async () => {
    await render(view(Array.from({ length: 7 }, () => ({ runs: 0, failed: 0 }))));
    expect(container.querySelectorAll('.ov5-bar').length).toBe(0);
    const trendText = container.querySelector('[data-testid="ov6-trend"]')?.textContent ?? '';
    expect(trendText).toContain('还没有运行记录');
    expect(container.querySelector('[data-testid="ov6-trend-missing"]')).toBeNull();
  });

  it('桶上限随档位：30 桶输入 → 30d 画 30 根、14d 画 14 根、7d 画 7 根', async () => {
    const specs: BucketSpec[] = Array.from({ length: 30 }, (_, i) => ({ runs: i + 1 }));
    await render(view(specs, 30));
    expect(container.querySelectorAll('.ov5-bar').length).toBe(30);
    await act(async () => {
      root.unmount();
    });
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render(view(specs, 14));
    expect(container.querySelectorAll('.ov5-bar').length).toBe(14);
    await act(async () => {
      root.unmount();
    });
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render(view(specs, 7));
    expect(container.querySelectorAll('.ov5-bar').length).toBe(7);
  });

  it('除零防线与混合窗：0/正数/null 混排不崩，柱高全是合法百分比（无 NaN）', async () => {
    await render(view([{ runs: 0 }, { runs: 10 }, { runs: null }]));
    const bars = container.querySelectorAll('.ov5-bar');
    expect(bars.length).toBe(3);
    const heights = Array.from(container.querySelectorAll('.ov5-bar-track i')).map(
      (el) => (el as HTMLElement).style.height,
    );
    expect(heights.length).toBe(2); // null 桶没有内芯柱
    for (const h of heights) expect(h).toMatch(/^\d+(\.\d+)?%$/);
    expect(heights[0]).toBe('4%'); // 0 次运行 → 最小可视 4%，不是 NaN、不是 0 不可见
    expect(heights[1]).toBe('100%'); // 峰值归一
  });
});

describe('pass2 P2-02：趋势卡四态共用定高状态容器，高度不随读口跳', () => {
  const state = () => container.querySelector('[data-trend-state]')?.getAttribute('data-trend-state');
  const stamp = () => container.querySelector('[data-testid="ov6-trend-stamp"]');

  it('loading → 状态容器 loading + 骨架，不画曲线，脚注恒在', async () => {
    await render(<Trend stats={{ k: 'loading' }} onRetry={() => {}} />);
    expect(state()).toBe('loading');
    expect(container.querySelector('.ov5-trend-state .ov5-skeleton')).toBeTruthy();
    expect(container.querySelector('[data-testid="ov6-trend-svg"]')).toBeNull();
    expect(stamp()).toBeTruthy();
  });

  it('空态（全零桶）与缺态（全 null 桶）各进自己的状态容器，脚注恒在', async () => {
    await render(
      <Trend
        stats={ready({ asOf: '2026-11-23T12:00:00Z', buckets: [] } as unknown as RunStatsBody)}
        onRetry={() => {}}
      />,
    );
    expect(state()).toBe('empty');
    expect(stamp()).toBeTruthy();
    await act(async () => {
      root.unmount();
    });
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render(
      <Trend
        stats={ready({
          asOf: '2026-11-23T12:00:00Z',
          buckets: [
            { bucketStart: '2026-11-22T00:00:00Z', runs: null, failed: null },
            { bucketStart: '2026-11-23T00:00:00Z', runs: null, failed: null },
          ],
        } as unknown as RunStatsBody)}
        onRetry={() => {}}
      />,
    );
    expect(state()).toBe('missing');
    expect(container.querySelector('[data-testid="ov6-trend-missing"]')).toBeTruthy();
    expect(stamp()).toBeTruthy();
  });

  it('ready → 不挂状态容器，曲线与脚注照旧', async () => {
    await render(
      <Trend
        stats={ready({
          asOf: '2026-11-23T12:00:00Z',
          buckets: [
            { bucketStart: '2026-11-22T00:00:00Z', runs: 3, failed: 0 },
            { bucketStart: '2026-11-23T00:00:00Z', runs: 5, failed: 1 },
          ],
        } as unknown as RunStatsBody)}
        onRetry={() => {}}
      />,
    );
    expect(container.querySelector('[data-trend-state]')).toBeNull();
    expect(container.querySelector('[data-testid="ov6-trend-svg"]')).toBeTruthy();
    expect(stamp()).toBeTruthy();
  });
});
