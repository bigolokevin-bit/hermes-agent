// @vitest-environment jsdom
/**
 * Oracle P1-13 / UI-02 行为契约：首屏摘要结论与 KPI 卡一「可服务员工」同一口径。
 * - confirmed=0 且可判定分母 >0（如 0/2），或存在受限员工 ⇒「需要关注」必须出现
 *   业务话（可服务数 / 受限数 / 阻断门），标题不得再说「今日运营平稳」；
 * - 全员可服务且无失败/待审批 ⇒ 保持「平稳」；
 * - readiness 腿缺失 / 读取中 / 失败 ⇒ 不假 0、不误报，保持原有诚实结论。
 * 门数学本身由 duty 的 duty.readiness.test.ts 钉住；本文件只钉摘要与卡面的一致性。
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

/** 干净底座：今日 0 失败、0 待审批、矩阵空 ⇒ attention 若出现只可能来自就绪口径。 */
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
const attention = () =>
  container.querySelector('[data-testid="ov6-summary-attention"]')?.textContent ?? '';
const kpiValue = () =>
  container.querySelector('[data-testid="ov6-kpi-employees"] .ov5-kpi-value')?.textContent ?? '';

describe('Oracle P1-13：摘要结论与 KPI 卡一同一口径', () => {
  it('0/2 受限：标题不再说「平稳」，需要关注带可服务数 / 受限数 / 阻断门，且不上屏工程码', async () => {
    await render(
      <OverviewView data={data({ readiness: ready(blockedEvidence) })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    // 与卡一同一口径：主数字 0 / 2，摘要句里的数就是卡上的数。
    expect(kpiValue()).toBe('0 / 2');
    expect(head()).not.toContain('平稳');
    expect(head()).toContain('需要关注');
    const attn = attention();
    expect(attn).toContain('可服务员工 0 / 2');
    expect(attn).toContain('2 人受限');
    // 阻断原因用人话门名（审批），不出现 API 路径或 GAP 编号。
    expect(attn).toContain('审批');
    expect(attn).not.toContain('GAP-');
    expect(attn).not.toContain('/api/');
    // summary detail 文本形制保持原样（今日运行 / 失败 / 待审批 / 今日成本），与现有测试兼容。
    const detail = container.querySelector('[data-testid="ov6-summary-line"]')?.textContent ?? '';
    expect(detail).toContain('今日运行 6 次');
    expect(detail).toContain('失败 0 次');
    expect(detail).toContain('待审批 0 项');
  });

  it('全员可服务且无失败/待审批：仍显「平稳」，不出现受限误报', async () => {
    await render(
      <OverviewView data={data({ readiness: ready(allPassEvidence) })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    expect(kpiValue()).toBe('2 / 2');
    expect(head()).toContain('今日运营平稳，暂无待处理事项');
    expect(container.querySelector('[data-testid="ov6-summary-attention"]')).toBeNull();
  });

  it('有人显式受限但交集判不出（confirmed=null）：仍不说「平稳」，受限数按 buckets 真读数', async () => {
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
    const attn = attention();
    expect(attn).toContain('1 名员工受限，暂不可上岗');
    expect(attn).toContain('群内触发');
  });

  it('readiness 腿缺失：不假造「0/2 受限」误报，摘要保持原有诚实结论', async () => {
    await render(<OverviewView data={data()} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />);
    // 证据缺席 ⇒ confirmed=null ⇒ 卡一「—」，摘要不得冒出受限/可服务员工句。
    expect(kpiValue()).toBe('—');
    expect(container.querySelector('[data-testid="ov6-summary-attention"]')).toBeNull();
    expect(attention()).not.toContain('受限');
    expect(attention()).not.toContain('可服务员工');
  });

  it('readiness 腿读取中：标题保持「正在读取」，不合并三态、不误报', async () => {
    await render(
      <OverviewView data={data({ readiness: { k: 'loading' } })} matrix={ready({ items: [] })} loading={false} onRetry={() => {}} />,
    );
    expect(head()).toContain('正在读取今日运营数据');
    expect(container.querySelector('[data-testid="ov6-summary-attention"]')).toBeNull();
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
    expect(container.querySelector('[data-testid="ov6-summary-attention"]')).toBeNull();
    expect(attention()).not.toContain('受限');
    expect(attention()).not.toContain('可服务员工');
  });
});