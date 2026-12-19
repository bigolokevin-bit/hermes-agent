import { useEffect, useState } from "react";

import { fetchDecidedAuditIndex } from "./ApprovalTrail";

/**
 * console-approvals-trail 3.1：历史决策 **编号列** 的审计索引。
 *
 * 一次建型（`action=approval.decided`，窗口 30 天、每页 limit=200），沿 `nextCursor` 分页取尽
 * （最多 25 页，到上限仍未取尽则 `truncated=true`）；列表行内**不做逐行请求**；
 * 命中才给 `ev_…` 供链接，未命中写「审计侧无此事件」（截断时不得这样断言）；整窗为空时整列只说明一次「本次窗口内未取到」+ 窗口日期。
 * 索引键与 2.2 的关系链同源（approvalId / resource.id / correlationId / subjectId）。
 */

export interface AuditIndex {
  state: "loading" | "ok" | "error";
  /** `approvalId → eventId`；仅 state=ok 时有意义。 */
  map: Map<string, string>;
  /** 读失败的人话原因。 */
  reason: string | null;
  /** 本次窗口（ISO），供整列说明使用。 */
  from: string;
  to: string;
  /** 是否只读到部分事件（到页数上限或游标异常）：此时未命中不等于审计侧无此事件。 */
  truncated: boolean;
  /** 本次实际读到的原始事件条数。 */
  eventsRead: number;
  /** 实际读取的页数。 */
  pagesRead: number;
}

const WINDOW_DAYS = 30;

function windowOf(now: Date): { from: string; to: string } {
  const to = new Date(now.getTime());
  const from = new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function useDecidedAuditIndex(): AuditIndex {
  const [index, setIndex] = useState<AuditIndex>(() => ({
    state: "loading",
    map: new Map(),
    reason: null,
    truncated: false,
    eventsRead: 0,
    pagesRead: 0,
    ...windowOf(new Date()),
  }));

  useEffect(() => {
    let alive = true;
    const now = new Date();
    const win = windowOf(now);
    fetchDecidedAuditIndex(now)
      .then((result) => {
        if (!alive) return;
        setIndex({
          state: "ok",
          map: result.map,
          reason: null,
          truncated: result.truncated,
          eventsRead: result.eventsRead,
          pagesRead: result.pagesRead,
          ...win,
        });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        // 只上屏人话原因：原始 TypeError 往往带着整条 URL 与 limit=200 这类工程读数，不能进页面。
        const raw = err instanceof Error ? err.message : "";
        const reason = /^审计数据源返回 \d{3}$/.test(raw) ? `审计数据源返回 ${raw.slice(-3)}，这次没有取到事件` : "审计数据源这次没有答上来";
        setIndex({
          state: "error",
          map: new Map(),
          reason,
          truncated: false,
          eventsRead: 0,
          pagesRead: 0,
          ...win,
        });
      });
    return () => {
      alive = false;
    };
  }, []);

  return index;
}

/** 窗口的屏上写法：`2026-11-01 → 2026-12-01`（到日，不含时分）。 */
export function windowLabel(index: AuditIndex): string {
  const day = (iso: string) => iso.slice(0, 10);
  return `${day(index.from)} → ${day(index.to)}`;
}
