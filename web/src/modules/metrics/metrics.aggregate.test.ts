// metN — 员工账本折叠：SUM 仍按可读行相加（表体与卡片合计的算术闭合不能破），
// 但缺行必须被数出来并在员工行上说出来，量不能读成整份（2026-12-04）。
import { describe, expect, it } from 'vitest';

import { aggregateByEmployee, employeeSpendNote, type LedgerRow } from './metrics';

const DAY = '2026-12-01';
const row = (employeeId: string, costUsd: number | null, runs: number | null = null): LedgerRow => ({
  employeeId,
  period: DAY,
  tokensUsed: null,
  costUsd,
  limitUsd: null,
  runs,
  updatedAt: null,
});

describe('aggregateByEmployee 缺行要数出来、求和口径不变', () => {
  it('每行都有金额：照旧求和，且没有 caveat', () => {
    const [spent] = aggregateByEmployee([row('emp_a', 0.2), row('emp_a', 0.3)], {});
    expect(spent.costUsd).toBeCloseTo(0.5, 10);
    expect(spent.missingCostRows).toBe(0);
    expect(employeeSpendNote(spent)).toBeNull();
  });

  it('缺一行金额：成本仍是可读行之和，但缺行被计数并出 caveat', () => {
    const [spent] = aggregateByEmployee([row('emp_a', 0.05), row('emp_a', null)], {});
    expect(spent.costUsd).toBeCloseTo(0.05, 10);
    expect(spent.missingCostRows).toBe(1);
    expect(spent.ledgerRows).toBe(2);
    expect(employeeSpendNote(spent)).toBe('该员工有 1 行没有金额，这一列只是可读行之和');
  });

  it('缺行计数不牵连另一名员工', () => {
    const spent = aggregateByEmployee([row('emp_a', null), row('emp_b', 0.9)], {});
    const a = spent.find((s) => s.employeeId === 'emp_a');
    const b = spent.find((s) => s.employeeId === 'emp_b');
    expect(a?.missingCostRows).toBe(1);
    expect(b?.missingCostRows).toBe(0);
    expect(employeeSpendNote(b!)).toBeNull();
  });

  it('缺运行数单独计数（金额齐也不能掩盖）', () => {
    const [spent] = aggregateByEmployee([row('emp_a', 1, 3), row('emp_a', 1, null)], {});
    expect(spent.runs).toBe(3);
    expect(spent.missingRunsRows).toBe(1);
    expect(spent.missingCostRows).toBe(0);
  });
});
