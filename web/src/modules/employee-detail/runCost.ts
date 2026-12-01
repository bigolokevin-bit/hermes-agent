/**
 * 运行成本合计（审计 2026-12-01 B-07）。
 *
 * 只有真带 `costUsd` 的行进合计：把「没有金额」当 $0.00 相加，会让部分和
 * 被读成全量合计。缺值行由调用方单独计数上屏。
 */
export interface RunCostSummary {
  /** 真带金额、已计入合计的行数。 */
  pricedRows: number;
  /** 没有 costUsd 字段、被排除在合计之外的行数。 */
  missingRows: number;
  /** 已计入行的金额和；pricedRows === 0 时这个 0 不是合计，调用方写「—」。 */
  sum: number;
}

export function runCostSummary(rows: ReadonlyArray<{ cost: number | null }>): RunCostSummary {
  let sum = 0;
  let pricedRows = 0;
  for (const row of rows) {
    if (row.cost === null) continue;
    sum += row.cost;
    pricedRows += 1;
  }
  return { pricedRows, missingRows: rows.length - pricedRows, sum };
}
