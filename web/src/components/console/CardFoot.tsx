import type { ReactNode } from "react";

/**
 * 卡脚：一行说明 + 右端一个等宽小读数。
 *
 * 合并前有两套（capabilities 用 `cap-foot*`、身份页用 `id-foot__*`）。身份页那份
 * 随 `modules/employees/detail/` 一起删除后已零调用点，故不再保留 prefix 维度——
 * 类名固定 `cap-*`，与线上正在渲染的 DOM 逐字相同。
 */
export function CardFoot({ note, right }: { note: ReactNode; right?: ReactNode }) {
  return (
    <div className="cap-foot">
      <span className="cap-foot-note">{note}</span>
      {right === undefined || right === null ? null : <span className="cap-foot-right">{right}</span>}
    </div>
  );
}

/** 表体整行：一行真读数都没有时，用这一行说清为什么没有。 */
export function GapRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr className="cap-gap-row">
      <td colSpan={colSpan}>
        <span className="cap-gap-cell">{children}</span>
      </td>
    </tr>
  );
}
