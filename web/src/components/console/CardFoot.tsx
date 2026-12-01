import type { ReactNode } from "react";

/**
 * 卡脚：一行说明 + 右端一个等宽小读数。
 *
 * 两个模块各有一套自己的 CSS 前缀（capabilities 用 `cap-foot*`，身份页用
 * `id-foot__*`，连分隔符都不一样），所以类名由 `prefix` 选，不拼字符串——
 * 渲染出来的 DOM 与合并前逐字相同。
 */
const FOOT: Record<CardFootPrefix, { root: string; note: string; right: string }> = {
  cap: { root: "cap-foot", note: "cap-foot-note", right: "cap-foot-right" },
  id: { root: "id-foot", note: "id-foot__note", right: "id-foot__right" },
};

const GAP: Record<CardFootPrefix, { root: string; cell: string }> = {
  cap: { root: "cap-gap-row", cell: "cap-gap-cell" },
  id: { root: "id-gap-row", cell: "id-gap-cell" },
};

export type CardFootPrefix = "cap" | "id";

export function CardFoot({
  prefix,
  note,
  right,
}: {
  prefix: CardFootPrefix;
  note: ReactNode;
  right?: ReactNode;
}) {
  const c = FOOT[prefix];
  return (
    <div className={c.root}>
      <span className={c.note}>{note}</span>
      {right === undefined || right === null ? null : <span className={c.right}>{right}</span>}
    </div>
  );
}

/** 表体整行：一行真读数都没有时，用这一行说清为什么没有。 */
export function GapRow({
  prefix,
  colSpan,
  children,
}: {
  prefix: CardFootPrefix;
  colSpan: number;
  children: ReactNode;
}) {
  const c = GAP[prefix];
  return (
    <tr className={c.root}>
      <td colSpan={colSpan}>
        <span className={c.cell}>{children}</span>
      </td>
    </tr>
  );
}
