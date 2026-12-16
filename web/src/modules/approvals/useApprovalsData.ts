/**
 * approvals data hooks — the four states, driven by what the BFF actually did.
 *
 *   loading  the request is outstanding (skeleton; stale rows are cleared first)
 *   empty    the service answered with a list of zero — the page adds the reason
 *   error    the answer failed in a nameable way (human sentence + trace id + retry)
 *   denied   403 or 404 — ONE body, and no rows are drawn before it
 *   ready    rows exist
 *
 * `forced` is the shell's `?state=` QA repro (web/src/shell/fixtures.ts): it
 * short-circuits the request so a reviewer can open a state the live backend
 * will not produce right now. It never fabricates a row.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { failureInfo, fetchAllApprovals, fetchApprovalStats, fetchDetail, fetchList, isDenied, type ApprovalsListFilters, type ApprovalStats } from "./api";
import { readFailure, type FailureCopy } from "./copy";
import { APPROVAL_DENIED_BODY } from "./stateCopy";
import type { ApprovalDetail, ApprovalRow } from "./model";

export type ForcedState = "loading" | "empty" | "error" | "denied" | null;
export type Phase = "loading" | "ready" | "empty" | "error" | "denied";

export interface ListApi {
  phase: Phase;
  rows: ApprovalRow[];
  /** Rows the answer carried but that could not be read — counted, never shown as data. */
  unreadable: number;
  next: string | null;
  total: number | null;
  failure: FailureCopy | null;
  /** A later page failed while the loaded rows stay on screen. */
  pageFailure: FailureCopy | null;
  loadingMore: boolean;
  /** True when the state came from `?state=` rather than from the service. */
  forced: boolean;
  reload: () => void;
  loadMore: () => void;
}

interface ListState {
  phase: Phase;
  rows: ApprovalRow[];
  unreadable: number;
  next: string | null;
  total: number | null;
  failure: FailureCopy | null;
  pageFailure: FailureCopy | null;
  loadingMore: boolean;
  forced: boolean;
}

const INITIAL: ListState = {
  phase: "loading",
  rows: [],
  unreadable: 0,
  next: null,
  total: null,
  failure: null,
  pageFailure: null,
  loadingMore: false,
  forced: false,
};

/** The answer arrived but is not a list at all: that is a failure, not an empty queue. */
class UnreadableList extends Error {
  constructor() {
    super("approvals: answer is not a list");
    this.name = "UnreadableList";
  }
}

function shapeFailure(): FailureCopy {
  return {
    sentence: "服务回的内容不是一份审批列表，这里没能读出任何记录。",
    requestId: null,
    technical: "unexpected payload shape",
  };
}

function copyOf(err: unknown): FailureCopy {
  if (err instanceof UnreadableList) return shapeFailure();
  return readFailure(err, failureInfo(err));
}

/**
 * AP-06 ③：`?state=` 是 QA 复现开关，不是服务的回答——但它**必须是同一具形体**：
 * 面板渲染的是 stateCopy 单点常量（真 403 走的也是那两个），这里若自造半句，
 * 强制态与真答就不同形，验收会拿到一个只有复现态才有的版面。
 * 单点取自 ./stateCopy，禁在本文件字面量化（原「这块内容要么尚未对你开放…」
 * 那句是 APPROVAL_DENIED_BODY 的截断副本＝分叉词汇，已删）。
 */
function forcedCopy(kind: "error" | "denied", forced: ForcedState): FailureCopy {
  return {
    sentence: kind === "denied" ? APPROVAL_DENIED_BODY : "（复现）审批服务在处理时出了错，请稍后重试。",
    requestId: null,
    technical: `?state=${forced}`,
  };
}

/**
 * Order-insensitive but value-sensitive key for the filter set. Two renders
 * with equal filter values must produce the same key, otherwise the effect
 * below would refetch on every render.
 */
function filtersKey(filters: ApprovalsListFilters | undefined): string {
  if (!filters) return "";
  return [
    filters.q ?? "",
    filters.actor ?? "",
    filters.risk ?? "",
    filters.since ?? "",
    filters.withTotal ? "1" : "0",
  ].join("\u0000");
}

export function useApprovalsList(status: string | null, forced: ForcedState, filters?: ApprovalsListFilters): ListApi {
  const [state, setState] = useState<ListState>(INITIAL);
  const seq = useRef(0);
  const nextRef = useRef<string | null>(null);
  // filters live in a ref so `run` reads the latest set without becoming a
  // new callback on every render; `filtersKey` below is the reactive leg.
  const filtersRef = useRef<ApprovalsListFilters | undefined>(filters);
  filtersRef.current = filters;
  const fkey = filtersKey(filters);
  // The filter set this hook last fetched page one for. When the URL filters
  // change we go back to page one (no cursor) and drop the previous rows, so
  // a stale filter's rows are never mixed into the new filter's answer.
  const lastFkey = useRef(fkey);

  const run = useCallback(
    (cursor: string | null, append: boolean): void => {
      const ticket = ++seq.current;
      void (async () => {
        try {
          const page = await fetchList(status, cursor, filtersRef.current);
          if (ticket !== seq.current) return;
          if (!page) throw new UnreadableList();
          nextRef.current = page.next && page.next !== cursor ? page.next : null;
          setState((prev) => ({
            phase: !append && page.rows.length === 0 && page.unreadable === 0 ? "empty" : "ready",
            // R79: 追加按行键去重——游标失效被服务端回退到第一页时禁重复行。
            // console-approvals-trail 3.3：续读去重只认稳定单据标识（rawId＝approvalId）。
            // 旧法按 row.key 去重，而无 id 的行 key 是 `approval-<序号>` 的兜底值，
            // 两页各自的「第 1 条」会撞成同一条、把真行吞掉。现在：有 id 的去重，
            // 没有 id 的无法判重，如实累加，并在界面上注明「含可能重复」。
            rows: append
              ? [
                  ...prev.rows,
                  ...page.rows.filter(
                    (row) => row.rawId === null || !prev.rows.some((old) => old.rawId === row.rawId),
                  ),
                ]
              : page.rows,
            unreadable: append ? prev.unreadable + page.unreadable : page.unreadable,
            next: nextRef.current,
            // AP-01 清点结论：这是「跨页保住读口给过的真 total」，不是按条数推算——
            // 两个分支的值都来自服务端顶层键（page.total / prev.total，prev 同样只可能
            // 来自 page.total）；读口没给时恒 null，UI 侧只报「已加载 n 条（非全量）」。
            total: page.total ?? (append ? prev.total : null),
            failure: null,
            pageFailure: append ? prev.pageFailure : null,
            loadingMore: false,
            forced: false,
          }));
        } catch (err) {
          if (ticket !== seq.current) return;
          const failure = copyOf(err);
          if (append) {
            setState((prev) => ({ ...prev, pageFailure: failure, loadingMore: false }));
            return;
          }
          // R70: denied/error keep the loaded rows in state (filters, the URL
          // and the queue survive the panel); the render layer still shows
          // only the panel, never stale rows above it.
          nextRef.current = null;
          setState((prev) => ({
            ...INITIAL,
            phase: isDenied(failureInfo(err).status) ? "denied" : "error",
            failure,
            rows: prev.rows,
            unreadable: prev.unreadable,
          }));
        }
      })();
    },
    [status],
  );

  useEffect(() => {
    if (forced === "loading" || forced === "empty" || forced === "denied" || forced === "error") {
      ++seq.current; // an in-flight answer must not overwrite the repro
      if (forced === "loading") {
        setState({ ...INITIAL, forced: true });
        return;
      }
      if (forced === "empty") {
        setState({ ...INITIAL, phase: "empty", forced: true });
        return;
      }
      setState({ ...INITIAL, phase: forced, failure: forcedCopy(forced, forced), forced: true });
      return;
    }
    if (lastFkey.current !== fkey) {
      // Filter change (URL q/risk/since…): back to page one. Clear the rows of
      // the previous filter set and any cursor with them — the ticket mechanism
      // in `run` already drops the in-flight answer of the old set, so it can
      // never overwrite the new one.
      lastFkey.current = fkey;
      nextRef.current = null;
      setState({ ...INITIAL });
    }
    run(null, false);
  }, [forced, fkey, run]);

  const reload = useCallback(
    () => {
      setState((prev) => ({ ...prev, phase: "loading", rows: [], forced: false }));
      run(null, false);
    },
    [run],
  );

  const loadMore = useCallback(() => {
    const cursor = nextRef.current;
    if (!cursor) return;
    setState((prev) => ({ ...prev, loadingMore: true }));
    run(cursor, true);
  }, [run]);

  return { ...state, reload, loadMore };
}

export type DetailPhase = "idle" | "loading" | "ready" | "error" | "denied";

export interface DetailApi {
  phase: DetailPhase;
  detail: ApprovalDetail | null;
  failure: FailureCopy | null;
  forced: boolean;
  reload: () => void;
}

/** One ticket for the drawer. A new id resets the body before the answer arrives. */
export function useApprovalDetail(id: string | null, forced: ForcedState): DetailApi {
  const [phase, setPhase] = useState<DetailPhase>(id ? "loading" : "idle");
  const [detail, setDetail] = useState<ApprovalDetail | null>(null);
  const [failure, setFailure] = useState<FailureCopy | null>(null);
  const [isForced, setIsForced] = useState(false);
  const seq = useRef(0);

  const load = useCallback(() => {
    if (!id) return;
    const ticket = ++seq.current;
    void (async () => {
      setPhase("loading");
      setDetail(null);
      setFailure(null);
      try {
        const next = await fetchDetail(id);
        if (ticket !== seq.current) return;
        if (!next) {
          setFailure(shapeFailure());
          setPhase("error");
          return;
        }
        setDetail(next);
        setPhase("ready");
      } catch (err) {
        if (ticket !== seq.current) return;
        setFailure(copyOf(err));
        setPhase(isDenied(failureInfo(err).status) ? "denied" : "error");
      }
    })();
  }, [id]);

  useEffect(() => {
    if (!id) {
      ++seq.current;
      setPhase("idle");
      setDetail(null);
      setFailure(null);
      setIsForced(false);
      return;
    }
    if (forced === "loading" || forced === "empty") {
      ++seq.current;
      setPhase("loading");
      setDetail(null);
      setFailure(null);
      setIsForced(true);
      return;
    }
    if (forced === "denied" || forced === "error") {
      ++seq.current;
      setPhase(forced);
      setDetail(null);
      setFailure(forcedCopy(forced, forced));
      setIsForced(true);
      return;
    }
    setIsForced(false);
    load();
  }, [id, forced, load]);

  return { phase, detail, failure, forced: isForced, reload: load };
}

/* ------------------------------------------------------------------ *
 * 骨架页头/右栏的只读总览腿（2026-11-24 卡式密度第二轮）。
 *
 * 两个既有读口各取一次：`/api/approval-stats`（待批/将到期）与无状态列表
 * `/api/approvals`（近 7 天通过/驳回、今日办结、谁在等、近 7 天申请）。
 * `?state=` 复现态一条都不发——复现不是服务的回答，免得把真读数混进
 * 强制出来的版面里。两个读口各自失败只让对应版面缺席，不合成一次「整页错」。
 * ------------------------------------------------------------------ */

/**
 * 每条腿的三态必须可分（审计 D-03）：`error` 是「这次没答成」（带原因与请求编号），
 * `absent` 是「读口没接上」（答了但没有这份数），`idle` 是「本页没问」（队列非空，
 * 沿用队列自己的行）——屏上三种文案各不相同，禁止统一写成「缺读口」。
 */
export type OverviewLegState = "idle" | "loading" | "ok" | "absent" | "error";

export interface OverviewLeg {
  state: OverviewLegState;
  /** 只在 state==="error" 时非 null。 */
  failure: FailureCopy | null;
}

const OVERVIEW_IDLE: OverviewLeg = { state: "idle", failure: null };

export interface OverviewApi {
  stats: ApprovalStats | null;
  rows: ApprovalRow[] | null;
  /** loading＝还没回话；ready＝两个读口都问过。 */
  phase: "loading" | "ready";
  statsLeg: OverviewLeg;
  rowsLeg: OverviewLeg;
  reload: () => void;
}

function legOf<T>(value: T | null, failure: FailureCopy | null): OverviewLeg {
  if (failure) return { state: "error", failure };
  return value === null ? { state: "absent", failure: null } : { state: "ok", failure: null };
}

export function useApprovalOverview(forced: ForcedState, enabled: boolean): OverviewApi {
  const [stats, setStats] = useState<ApprovalStats | null>(null);
  const [rows, setRows] = useState<ApprovalRow[] | null>(null);
  const [statsLeg, setStatsLeg] = useState<OverviewLeg>(OVERVIEW_IDLE);
  const [rowsLeg, setRowsLeg] = useState<OverviewLeg>(OVERVIEW_IDLE);
  const [phase, setPhase] = useState<OverviewApi["phase"]>("loading");
  const seq = useRef(0);

  const load = useCallback((): void => {
    const ticket = ++seq.current;
    setStatsLeg({ state: "loading", failure: null });
    setRowsLeg({ state: "loading", failure: null });
    void (async () => {
      // 两读口分开收集：抛错＝这条腿「读取失败」，答了却是 null＝读口没接上。
      const [statsResult, rowsResult] = await Promise.all([
        fetchApprovalStats().then(
          (value): { value: ApprovalStats | null; failure: FailureCopy | null } => ({ value, failure: null }),
          (error: unknown) => ({ value: null, failure: copyOf(error) }),
        ),
        fetchAllApprovals().then(
          (value): { value: ApprovalRow[] | null; failure: FailureCopy | null } => ({ value, failure: null }),
          (error: unknown) => ({ value: null, failure: copyOf(error) }),
        ),
      ]);
      if (ticket !== seq.current) return;
      setStats(statsResult.value);
      setRows(rowsResult.value);
      setStatsLeg(legOf(statsResult.value, statsResult.failure));
      setRowsLeg(legOf(rowsResult.value, rowsResult.failure));
      setPhase("ready");
    })();
  }, []);

  useEffect(() => {
    // 只在待办队列读完且为空时才补这两口读数：队列有条目时右栏与页头
    // 用队列自己的行就够，不再多发取数（既有「进页一次读」契约）。
    if (forced !== null || !enabled) {
      ++seq.current;
      setStats(null);
      setRows(null);
      setStatsLeg(OVERVIEW_IDLE);
      setRowsLeg(OVERVIEW_IDLE);
      setPhase("ready");
      return;
    }
    setPhase("loading");
    load();
  }, [forced, enabled, load]);

  return { stats, rows, phase, statsLeg, rowsLeg, reload: load };
}
