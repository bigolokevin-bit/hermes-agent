// @vitest-environment jsdom
// 侧栏两枚读数（2026-12-01 数据真实性审计 P0）：
// - 今日成本：run-stats 退化成逐桶求和时，任一桶缺 costUsd 就整项 null（不拿部分和冒充）。
// - 数字员工：items.length 只是单页长度；nextCursor 不空即 null，不当总数报。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchJSON }));

import { useSidebarBadges, useSidebarUsage } from './sidebar-data';
import { mustText } from '../test/must';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  fetchJSON.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Probe() {
  const badges = useSidebarBadges();
  const usage = useSidebarUsage();
  return (
    <div>
      <span data-testid="badges">{`${badges.employees}|${badges.work}|${badges.approvals}`}</span>
      <span data-testid="today-cost">{usage.todaySettled ? String(usage.todayCostUsd) : 'pending'}</span>
    </div>
  );
}

/** 按 URL 分派读口；默认 today 的 run-stats 回包可被覆盖。 */
function serve(overrides: { employees?: unknown; todayRunStats?: unknown } = {}) {
  fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes('/employees')) {
      return overrides.employees ?? { items: [], nextCursor: null };
    }
    if (url.includes('/tasks')) return { items: [], nextCursor: null };
    if (url.includes('/approval-stats')) return { pending: 0 };
    if (url.includes('/matrix')) return { items: [], nextCursor: null };
    if (url.includes('/run-stats')) {
      return overrides.todayRunStats ?? { buckets: [], nextCursor: null };
    }
    throw new Error(`未预期的读口：${url}`);
  });
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render() {
  await act(async () => {
    root.render(<Probe />);
  });
  await settle();
}

describe('侧栏今日成本：缺桶不折成部分和', () => {
  it('任一桶缺 costUsd → 今日成本 null（显示 —），不跳过它凑部分和', async () => {
    serve({ todayRunStats: { buckets: [{ costUsd: 1 }, { runs: 4 }] } });
    await render();
    expect(mustText('today-cost')).toBe('null');
  });

  it('对照：所有桶都有 costUsd 时如实相加（否则上面那条「null」可能只是读口失败）', async () => {
    serve({ todayRunStats: { buckets: [{ costUsd: 1 }, { costUsd: 2 }] } });
    await render();
    expect(mustText('today-cost')).toBe('3');
  });

  it('totals.costUsd 在时优先用它（逐桶缺口不影响 totals 口径）', async () => {
    serve({ todayRunStats: { totals: { costUsd: 2.5 }, buckets: [{ costUsd: 1 }, { runs: 4 }] } });
    await render();
    expect(mustText('today-cost')).toBe('2.5');
  });
});

describe('侧栏数字员工：游标未取尽就不是总数', () => {
  it('nextCursor 非空 → 徽标 null（不拿单页长度当总数）', async () => {
    serve({
      employees: {
        items: [{ employeeId: 'emp_1' }, { employeeId: 'emp_2' }],
        nextCursor: 'cursor-2',
      },
    });
    await render();
    expect(mustText('badges')).toBe('null|0|0');
  });

  it('对照：取尽（nextCursor null）才报 items.length', async () => {
    serve({
      employees: {
        items: [{ employeeId: 'emp_1' }, { employeeId: 'emp_2' }],
        nextCursor: null,
      },
    });
    await render();
    expect(mustText('badges')).toBe('2|0|0');
  });
});
