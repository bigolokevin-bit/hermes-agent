// @vitest-environment jsdom
/**
 * 工作台首屏契约（原 Oracle P1-13 / UI-02，改用队列口径）：
 * - 首屏是「需要我处理」队列，页头只说队列与读数状态；
 * - confirmed=0 且可判定分母 >0（如 0/2）⇒ 队列必须出现「没有可上岗的数字员工」行，
 *   带可判定分母 / 阻断门的人话，标题不得再说「平稳」；
 * - 全员可服务且无失败/待审批 ⇒ 标题「现在没有需要你处理的事」，不出现就绪队列行；
 * - 交集判不出但已有员工被显式拦下 ⇒ 队列照实写「N 名员工暂不可上岗」，不写 0 / N；
 * - readiness 腿缺失 / 读取中 / 失败 ⇒ 不假 0、不误报。
 * 门数学本身由 duty 的 duty.readiness.test.ts 钉住；本文件只钉首屏队列与卡面的一致性。
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OverviewView } from './OverviewPage';
import type { DutyData } from '../duty/useDutyData';
import type { ApprovalEvidence, ConfigView, ReadinessEvidence, StationBinding } from '../duty/readiness';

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

const ready = <T,>(data: T) => ({ k: 'ready' as const, data });

async function render(node: ReactNode) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={['/overview']}>{node}</MemoryRouter>);
  });
  await act(async () => {});
}

const groupStation: StationBinding = { bindingType: 'group', channel: 'feishu', status: 'active' };
const dmStation: StationBinding = { bindingType: 'dm', channel: 'feishu', status: 'active' };
const cfg: ConfigView = { scopes: ['product_assistant'], grants: [{ expiresAt: null }], resolvedAt: null };

/** 0/2 形态：两人各被一道可判定门显式拦下（emp_2 无群绑定；两人审批决策都无效）。
 *  status='expired'/'denied' 不依赖时钟，审批门恒 fail；grant expiresAt=null 恒未过期。 */
const blockedEvidence: ReadinessEvidence = {
  stations: { emp_1: ready([groupStation]), emp_2: ready([dmStation]) },
  configs: { emp_1: ready(cfg), emp_2: ready(cfg) },
  approvals: ready([
    { subjectId: 'emp_1', status: 'expired', expiresAt: null, hasApprover: true },
    { subjectId: 'emp_2', status: 'denied', expiresAt: null, hasApprover: true },
  ] as ApprovalEvidence[]),
  knowledge: ready({ wired: false, count: null, asOf: null }),
  coverage: { covered: 2, requested: 2 },
};

/** 全员可服务形态：三门（V1/V2/V6）逐人全过；V3 无读口整门不进交集。 */
const allPassEvidence: ReadinessEvidence = {
  stations: { emp_1: ready([groupStation]), emp_2: ready([groupStation]) },
  configs: { emp_1: ready(cfg), emp_2: ready(cfg) },
  approvals: ready([
    { subjectId: 'emp_1', status: 'approved', expiresAt: null, hasApprover: true },
    { subjectId: 'emp_2', status: 'approved', expiresAt: null, hasApprover: true },
  ] as ApprovalEvidence[]),
  knowledge: ready({ wired: false, count: null, asOf: null }),
  coverage: { covered: 2, requested: 2 },
};

/** 干净底座：今日 0 失败、0 待审批、矩阵空 ⇒ 队列若出现只可能来自就绪口径。 */
function data(over: Partial<DutyData> = {}): DutyData {
  return {
    employees: ready([
      { employeeId: 'emp_1', name: '陈可', lifecycleState: 'active' },
      { employeeId: 'emp_2', name: '林一舟', lifecycleState: 'active' },
    ]),
    stats: ready({ byLifecycle: { active: 2, paused: 0, offboarding: 0 }, asOf: '2026-11-24T04:20:00Z' }),
    todayStats: ready({ totals: { runs: 6, failed: 0, succeeded: 6 }, asOf: '2026-11-24T04:21:00Z' }),
    stats14: ready({ asOf: '2026-11-24T04:22:00Z', buckets: [] }),
    activity: ready({ cells: [] }),
    budgetDay: ready({ items: [], missingEmployeeIds: [] }),
    budgetMonth: ready({ items: [], missingEmployeeIds: [] }),
    approvalStats: ready({ pending: 0 }),
    approvals: ready([]),
    todayRuns: ready([]),
    recentRuns: ready([]),
    failedRuns: ready([]),
    blockedTasks: ready([]),
    ...over,
  } as DutyData;
}

const head = () => container.querySelector('[data-testid="ov6-summary-head"]')?.textContent ?? '';
const queueRow = (key: string) =>
  container.querySelector(`[data-testid="ov6-queue-${key}"]`)?.textContent ?? '';
const kpiValue = () =>
  container.querySelector('[data-testid="ov6-kpi-employees"] .ov5-kpi-value')?.textContent ?? '';
const facts = () => container.querySelector('.ov5-facts')?.textContent ?? '';

describe('工作台首屏队列与就绪口径', () => {
  it('0/2 受限：标题不再说「平稳」，队列带可判定分母 / 阻断门，且不上屏工程码', async () => {
    await render(
      <OverviewView data={data({ readiness: ready(blockedEvidence) })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    // 与卡一同一口径：主数字 0 / 2，队列句里的数就是卡上的数。
    expect(kpiValue()).toBe('0 / 2');
    expect(head()).not.toContain('平稳');
    expect(head()).toContain('需要你处理');
    const row = queueRow('readiness');
    expect(row).toContain('现在没有可上岗的数字员工');
    expect(row).toContain('2 人里 0 人过关');
    // 阻断原因用人话门名（审批），不出现 API 路径或 GAP 编号。
    expect(row).toContain('审批');
    expect(row).not.toContain('GAP-');
    expect(row).not.toContain('/api/');
    // 页头事实同一口径：总数 + 可服务数一处说清。
    expect(facts()).toContain('2 名数字员工');
    expect(facts()).toContain('（0 可服务）');
    // summary detail 文本形制保持原样（今日运行 / 失败 / 待审批 / 今日成本）。
    const detail = container.querySelector('[data-testid="ov6-summary-line"]')?.textContent ?? '';
    expect(detail).toContain('今日运行 6 次');
    expect(detail).toContain('失败 0 次');
    expect(detail).toContain('待审批 0 项');
  });

  it('全员可服务且无失败/待审批：标题「没有需要处理的事」，不出现就绪队列行', async () => {
    await render(
      <OverviewView data={data({ readiness: ready(allPassEvidence) })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    expect(kpiValue()).toBe('2 / 2');
    expect(head()).toContain('现在没有需要你处理的事');
    expect(container.querySelector('[data-testid="ov6-queue-readiness"]')).toBeNull();
    expect(facts()).toContain('（2 可服务）');
  });

  it('有人显式受限但交集判不出（confirmed=null）：不写 0 / N，受限数按 buckets 真读数', async () => {
    // 审批腿没回答 ⇒ 谁都凑不齐「每道可判定门都有判定」⇒ confirmed=null、卡一主数字「—」；
    // 但 emp_2 无群绑定是可证明的未达 ⇒ buckets.failing=1 仍是真读数，必须上屏。
    const partial: ReadinessEvidence = {
      stations: { emp_1: ready([groupStation]), emp_2: ready([dmStation]) },
      configs: { emp_1: ready(cfg), emp_2: ready(cfg) },
      approvals: { k: 'error', status: 0, message: '审批腿没回答', requestId: null },
      knowledge: ready({ wired: false, count: null, asOf: null }),
      coverage: { covered: 2, requested: 2 },
    };
    await render(
      <OverviewView data={data({ readiness: ready(partial) })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    expect(kpiValue()).toBe('—');
    expect(head()).not.toContain('平稳');
    const row = queueRow('readiness');
    expect(row).toContain('1 名员工暂不可上岗');
    expect(row).toContain('群内触发');
    expect(row).not.toContain('0 / 2');
    expect(row).not.toContain('受限');
    expect(facts()).not.toContain('可服务）');
  });

  it('readiness 腿缺失：不假造「0/2 受限」误报，也不冒出就绪队列行', async () => {
    await render(<OverviewView data={data()} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />);
    // 证据缺席 ⇒ confirmed=null ⇒ 卡一「—」。
    expect(kpiValue()).toBe('—');
    expect(container.querySelector('[data-testid="ov6-queue-readiness"]')).toBeNull();
    // 首屏层面不得出现就绪话术（KPI 卡自身的「受限 0」三段计数不在本断言范围）。
    expect(head()).not.toContain('受限');
    expect(head()).not.toContain('可服务员工');
    expect(facts()).not.toContain('可服务）');
  });

  it('readiness 腿读取中：标题保持「正在读取」，不合并三态、不误报', async () => {
    await render(
      <OverviewView data={data({ readiness: { k: 'loading' } })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    expect(head()).toContain('正在读取今天的待办');
    expect(container.querySelector('[data-testid="ov6-queue-readiness"]')).toBeNull();
  });

  it('readiness 腿失败：不当成「0 人受限」也不并入「平稳」误报，卡一保持「—」', async () => {
    await render(
      <OverviewView
        data={data({ readiness: { k: 'error', status: 503, message: '四门证据没有返回', requestId: 'req-r1' } })}
        matrix={ready({ items: [] })}
        loading={false}
        onRetry={() => {}}
      />,
    );
    expect(kpiValue()).toBe('—');
    expect(container.querySelector('[data-testid="ov6-queue-readiness"]')).toBeNull();
    // 首屏层面不得出现就绪话术（KPI 卡自身的「受限 0」三段计数不在本断言范围）。
    expect(head()).not.toContain('受限');
    expect(head()).not.toContain('可服务员工');
  });
});
