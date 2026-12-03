/**
 * 配置变更提案面板（员工详情 → 配置 → 配置变更提案）。
 *
 * 语义（后端已定，前端不另造）：提案只是意图；批准 = 服务端把 payload
 * 叠到基准版本后走现有版本写口新建版本（基准被推进、且同字段无冲突时叠到
 * 当前生效版本；同字段冲突回 409 `employee.proposal_conflict_base_version`），
 * 生效时间以回包 effectiveFrom 为准；驳回只改提案状态，不动生效配置。字段级 diff 只展示服务端在提案
 * 投影里给的 `diff.before/after`，拿不到就如实写「服务端未返回 diff」。
 *
 * 失败口径：列表/详情失败走 `failureCopy` 七键，工程字段（code、
 * 请求编号）只进 title；批准/驳回的 409 `employee.proposal_not_pending`
 * 与提权错误 `employee.version_requires_approval` 按要求在正文点名，
 * 且失败块里不出现任何成功字样。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import { Button, Card, CardContent } from "@nous-research/ui";
import { failureCopy } from "@/components/console/failureCopy";
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { NoWriteSessionError, parseBudgetLimitInput, readEffectiveVersionRow, writeFailure } from "./employeeEdits";
import {
  PROPOSALS_PAGE_LIMIT,
  PROPOSALS_MAX_LIMIT,
  PROPOSAL_STATUS_FILTERS,
  approveConfigProposal,
  buildBudgetProposal,
  createConfigProposal,
  diffValueText,
  fetchProposalDetail,
  fetchProposalPage,
  proposalIdOf,
  proposalFieldLabel,
  proposalReadFailure,
  proposalStatusLabel,
  readConflictFields,
  readServerDiff,
  rejectConfigProposal,
  type ProposalStatusFilter,
  type ServerDiffRow,
} from "./configProposals";

type Rec = Record<string, unknown>;

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** ISO → 北京时间到分；无效值「—」（与本页其它节同口径）。 */
function beijing(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const t = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

type Failure = {
  kind: "denied" | "error" | "timeout" | "shape";
  /** 正文那一句：全部来自 failureCopy，不自造失败话术。 */
  headline: string;
  /** 工程字段只在这里（title），不上正文。 */
  title: string;
  retryable: boolean;
};

function failureOf(err: unknown, what: string): Failure {
  if (!(err instanceof ApiError)) {
    const copy = failureCopy("bad_shape", { segment: "items", field: what });
    return {
      kind: "shape",
      headline: copy.headline,
      title: err instanceof Error ? err.message : String(err),
      retryable: false,
    };
  }
  const f = proposalReadFailure(err);
  const title = [f.code, f.message, f.requestId ? `请求编号 ${f.requestId}` : null]
    .filter((v): v is string => Boolean(v))
    .join(" · ");
  if (f.kind === "denied") {
    const copy = failureCopy("forbidden", { subject: what });
    return { kind: "denied", headline: copy.headline, title, retryable: false };
  }
  if (f.status === 0) {
    const copy = failureCopy("timeout");
    return { kind: "timeout", headline: copy.headline, title, retryable: true };
  }
  const copy = failureCopy("read_failed");
  return { kind: "error", headline: copy.headline, title, retryable: true };
}

type ListState =
  | { k: "loading" }
  | { k: "ready"; items: Rec[]; nextCursor: string | null }
  | { k: "failed"; failure: Failure };

type DetailState =
  | { k: "loading" }
  | { k: "ready"; data: Rec }
  | { k: "failed"; failure: Failure };

type DecisionMode = "approve" | "reject";

type RowNotice =
  | { kind: "ok"; text: string }
  | { kind: "error"; text: string; title: string };

const ERROR_TEXT_CLASS = "text-xs text-[#ff8f8f]";
const NOTE_TEXT_CLASS = "text-xs text-white/60";

export function ConfigProposalSection({ empId }: { empId: string }) {
  const [filter, setFilter] = useState<ProposalStatusFilter>("all");
  const filterLabel = PROPOSAL_STATUS_FILTERS.find((o) => o.value === filter)?.label ?? filter;
  const [list, setList] = useState<ListState>({ k: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState>({ k: "loading" });
  const [panel, setPanel] = useState<{ id: string; mode: DecisionMode } | null>(null);
  const [approvalRef, setApprovalRef] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notices, setNotices] = useState<Record<string, RowNotice>>({});
  const [reread, setReread] = useState<{ id: string; text: string } | null>(null);
  const [submitLimit, setSubmitLimit] = useState("");
  const [submitNote, setSubmitNote] = useState("");
  const [submitState, setSubmitState] = useState<{ k: "idle" | "busy" } | { k: "ok"; text: string } | { k: "error"; text: string; title: string }>({ k: "idle" });

  const listGen = useRef(0);
  const detailGen = useRef(0);
  /** 已渲染的条数：刷新重读要按这个数取回，否则翻过页再操作会把列表缩回第一页。 */
  const loadedRef = useRef(0);
  useEffect(() => {
    loadedRef.current = list.k === "ready" ? list.items.length : 0;
  }, [list]);

  const load = useCallback(
    async (cursor: string | null, append: boolean) => {
      const gen = ++listGen.current;
      if (append) setLoadingMore(true);
      else setList({ k: "loading" });
      try {
        const page = await fetchProposalPage(empId, filter, cursor);
        if (gen !== listGen.current) return;
        setList((prev) => {
          const base = append && prev.k === "ready" ? prev.items : [];
          const seen = new Set(base.map((row) => proposalIdOf(row) ?? ""));
          const merged = [...base];
          for (const row of page.items) {
            const id = proposalIdOf(row);
            if (id && seen.has(id)) continue;
            merged.push(row);
          }
          return { k: "ready", items: merged, nextCursor: page.nextCursor };
        });
      } catch (err: unknown) {
        if (gen !== listGen.current) return;
        if (append) {
          setList((prev) => {
            if (prev.k !== "ready") return prev;
            return { ...prev, nextCursor: null };
          });
          setNotices((prev) => ({
            ...prev,
            __more__: {
              kind: "error",
              text: failureOf(err, "提案列表").headline,
              title: failureOf(err, "提案列表").title,
            },
          }));
        } else {
          setList({ k: "failed", failure: failureOf(err, "提案列表") });
        }
      } finally {
        if (gen === listGen.current) setLoadingMore(false);
      }
    },
    [empId, filter],
  );

  useEffect(() => {
    if (!empId.trim()) return;
    void load(null, false);
  }, [empId, load]);

  async function loadDetail(id: string): Promise<void> {
    const gen = ++detailGen.current;
    setDetail({ k: "loading" });
    try {
      const data = await fetchProposalDetail(empId, id);
      if (gen === detailGen.current) setDetail({ k: "ready", data });
    } catch (err: unknown) {
      if (gen === detailGen.current) setDetail({ k: "failed", failure: failureOf(err, "提案详情") });
    }
  }

  function toggleDetail(id: string): void {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    void loadDetail(id);
  }

  /**
   * 重读回来后复核已写下的成功条：成功文案是「服务端回包说成功」，
   * 列表是「服务端现在的状态」，两者不一致时不能让成功条继续挂着——
   * 批准后这行仍是「待审批」，就说明本次操作还没在列表里成立，
   * 而页面上那颗「批准」钮还点得动。
   */
  const reconcileNotices = useCallback((rows: Rec[]) => {
    const statusById = new Map<string, string>();
    for (const row of rows) {
      const id = pickString(row.proposalId, row.id);
      if (id) statusById.set(id, pickString(row.status) ?? "");
    }
    setNotices((prev) => {
      let changed = false;
      const next: typeof prev = { ...prev };
      for (const [id, notice] of Object.entries(prev)) {
        if (id.startsWith("__") || notice.kind !== "ok") continue;
        if (statusById.get(id) !== "pending") continue;
        next[id] = {
          kind: "error",
          text: "列表重读后这条仍显示为「待审批」：本次操作结果未在列表里成立，请点「重新读取」核对后再决定，不要重复提交。",
          title: "",
        };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  /** 批准/驳回成功后的静默重读：不卸已渲染列表，不做乐观更新。
   *  取回条数按已加载条数（上限 PROPOSALS_MAX_LIMIT/页），避免操作一次就从第 3 页缩回 20 条。 */
  const refreshList = useCallback(async () => {
    const gen = ++listGen.current;
    const target = Math.max(PROPOSALS_PAGE_LIMIT, loadedRef.current);
    try {
      const items: Rec[] = [];
      const seen = new Set<string>();
      let cursor: string | null = null;
      do {
        const want = Math.min(PROPOSALS_MAX_LIMIT, Math.max(1, target - items.length));
        const page = await fetchProposalPage(empId, filter, cursor, want);
        if (gen !== listGen.current) return;
        for (const row of page.items) {
          const id = proposalIdOf(row) ?? "";
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          items.push(row);
        }
        cursor = page.nextCursor;
      } while (cursor && items.length < target);
      setList({ k: "ready", items, nextCursor: cursor });
      reconcileNotices(items);
    } catch {
      if (gen !== listGen.current) return;
      setNotices((prev) => ({
        ...prev,
        __refresh__: { kind: "error", text: "列表已写入，但重读列表失败；请点「重新读取」核对。", title: "" },
      }));
    }
  }, [empId, filter, reconcileNotices]);

  async function rereadEffective(id: string, expectedVersionId: string): Promise<void> {
    try {
      const cfg = await fetchJSON<unknown>(`/agent-api/api/effective-config?id=${encodeURIComponent(empId)}`);
      const row = readEffectiveVersionRow(cfg);
      const no = row && typeof row.versionNo === "number" ? row.versionNo : null;
      const headId = row ? pickString(row.id, row.versionId) : null;
      const head = no === null ? "当前版本编号未回传" : `当前 v${no}`;
      // 回包带了 versionId 就把它和生效版本对上：「已创建新版本」与「当前 vN」
      // 是两句独立读数，不比对就等于让读者自己猜 N 是不是刚刚那一版。
      const same =
        headId && expectedVersionId ? (headId === expectedVersionId ? "same" : "other") : "unknown";
      const tail =
        same === "same"
          ? "，即本次生成的版本。"
          : same === "other"
            ? "，但不是本次生成的版本（可能尚未到生效时点，或另有版本）。"
            : "。";
      setReread({
        id,
        text: row
          ? `已重读员工生效配置：${head}${tail}`
          : "已重读员工生效配置，但回包没有版本行：生效状态未知。",
      });
    } catch (err: unknown) {
      const f = failureOf(err, "员工生效配置");
      setReread({ id, text: `列表已刷新，但重读员工生效配置失败：${f.headline}` });
    }
  }

  function openPanel(id: string, mode: DecisionMode): void {
    setPanel({ id, mode });
    setApprovalRef("");
    setDecisionNote("");
    setNotices((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function decisionFailureText(err: unknown, mode: DecisionMode): RowNotice {
    const action = mode === "approve" ? "本次批准" : "本次驳回";
    if (err instanceof NoWriteSessionError) {
      return { kind: "error", text: err.message, title: "" };
    }
    const f = writeFailure(err);
    const title = [f.code, f.message, f.requestId ? `请求编号 ${f.requestId}` : null]
      .filter((v): v is string => Boolean(v))
      .join(" · ");
    if (f.code === "employee.proposal_not_pending") {
      return {
        kind: "error",
        text: `这条提案已不是待审状态，${action}没有发生：employee.proposal_not_pending。`,
        title,
      };
    }
    if (f.code === "employee.proposal_conflict_base_version") {
    const fields = readConflictFields(err).map(proposalFieldLabel);
    return {
      kind: "error",
      text:
        (fields.length
          ? `基准版本之后已有人改过这些字段：${fields.join("、")}。`
          : "这条提案的基准版本之后已有人改过同一批字段。") +
        `${action}没有发生；请基于当前生效版本重新提交提案（employee.proposal_conflict_base_version）。`,
      title,
    };
  }
  if (f.code === "employee.version_requires_approval") {
      return {
        kind: "error",
        text: "这次批准包含提权，但缺少审批引用：请填写 approvalRef 后再提交（employee.version_requires_approval）。",
        title,
      };
    }
    if (f.code === "employee.proposal_base_version_missing") {
      return {
        kind: "error",
        text: "这条提案的基准版本已不在服务端（employee.proposal_base_version_missing）；本次批准没有发生，请重新提交提案。",
        title,
      };
    }
    return { kind: "error", text: `${action}没有发生：${f.message}`, title };
  }

  async function submitDecision(id: string, mode: DecisionMode): Promise<void> {
    if (busy) return;
    if (mode === "reject" && !decisionNote.trim()) {
      setNotices((prev) => ({
        ...prev,
        [id]: { kind: "error", text: "驳回需要填写理由（服务端 decisionNote 必填）；本条没有提交。", title: "" },
      }));
      return;
    }
    setBusy(true);
    try {
      const res =
        mode === "approve"
          ? await approveConfigProposal(empId, id, approvalRef)
          : await rejectConfigProposal(empId, id, decisionNote.trim());
      setPanel(null);
      setApprovalRef("");
      setDecisionNote("");
      if (mode === "approve") {
        const effectiveFrom = pickString(res.effectiveFrom);
        // 生成的是哪一版必须点名：回包带 versionId 就写出来，不带就明说没有
        // 回传（不许让读者以为「已创建」等于知道落在哪一版）。
        const versionId = pickString(res.versionId);
        setNotices((prev) => ({
          ...prev,
          [id]: {
            kind: "ok",
            text:
              "已创建新版本，按 effectiveFrom 生效" +
              (effectiveFrom ? `：生效时间 ${beijing(effectiveFrom)}（服务端回包）。` : "：生效时间未回传。") +
              (versionId ? `生成版本：${versionId}。` : "回包未给生成版本号：请到版本列表核对落在哪一版。"),
          },
        }));
        setReread(null);
        void refreshList();
        void rereadEffective(id, versionId ?? "");
      } else {
        setNotices((prev) => ({ ...prev, [id]: { kind: "ok", text: "已驳回这条提案；生效配置没有被改写。" } }));
        void refreshList();
      }
    } catch (err: unknown) {
      setNotices((prev) => ({ ...prev, [id]: decisionFailureText(err, mode) }));
    } finally {
      setBusy(false);
    }
  }

  async function submitProposal(): Promise<void> {
    if (submitState.k === "busy") return;
    const parsed = parseBudgetLimitInput(submitLimit);
    if (parsed.error) {
      setSubmitState({ k: "error", text: parsed.error, title: "" });
      return;
    }
    if (!submitNote.trim()) {
      setSubmitState({ k: "error", text: "提案必须填写变更说明（changeNote 必填）；本条没有提交。", title: "" });
      return;
    }
    setSubmitState({ k: "busy" });
    let versionRow: Rec | null;
    try {
      versionRow = readEffectiveVersionRow(
        await fetchJSON<unknown>(`/agent-api/api/effective-config?id=${encodeURIComponent(empId)}`),
      );
    } catch (err: unknown) {
      const f = failureOf(err, "当前生效配置");
      setSubmitState({ k: "error", text: `读取当前生效配置失败，提案没有提交：${f.headline}`, title: f.title });
      return;
    }
    const draft = buildBudgetProposal(versionRow, parsed.value);
    if (!draft.ok) {
      setSubmitState({ k: "error", text: draft.reason, title: "" });
      return;
    }
    try {
      await createConfigProposal(empId, draft.payload, submitNote.trim(), draft.basedOnVersionId);
      setSubmitState({
        k: "ok",
        text: "提案已提交，等待审批；批准后由服务端新建版本（历史版本不会被改写）。",
      });
      setSubmitNote("");
      void refreshList();
    } catch (err: unknown) {
      if (err instanceof NoWriteSessionError) {
        setSubmitState({ k: "error", text: err.message, title: "" });
        return;
      }
      const f = writeFailure(err);
      setSubmitState({
        k: "error",
        text: `提案没有提交成功：${f.message}`,
        title: [f.code, f.requestId ? `请求编号 ${f.requestId}` : null].filter((v): v is string => Boolean(v)).join(" · "),
      });
    }
  }

  const hasEmp = empId.trim() !== "";

  return (
    <Card data-testid="edcfg-proposal-panel">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">配置变更提案</h3>
          {list.k === "ready" ? (
            <span className="text-[11px] text-white/45" data-testid="edcfg-proposal-count">
              已加载 {list.items.length} 条{list.nextCursor !== null ? "（还有更多）" : ""}
            </span>
          ) : null}
        </div>
        <p className="px-4 py-2 text-[11px] text-white/45" data-testid="edcfg-proposal-readonly-note">
          提案只是意图：批准时服务端把提案内容叠加到基准版本，走与「保存为新版本」同一条路径并新建版本；
          生效时间以回包 effectiveFrom 为准，历史版本不会被改写。驳回只改提案状态，不动生效配置。
        </p>
        <div className="console-divider" />

        {!hasEmp ? (
          <p className={`px-4 py-3 ${NOTE_TEXT_CLASS}`} data-testid="edcfg-proposal-no-employee">
            缺少员工编号，无法读取或提交提案。
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-2 px-4 py-3">
              <label className="flex min-w-0 flex-col gap-1">
                <span className="text-[11px] text-white/50">按状态筛选</span>
                <select
                  className="edw-input"
                  data-testid="edcfg-proposal-filter"
                  aria-label="按状态筛选提案"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as ProposalStatusFilter)}
                  disabled={list.k === "loading"}
                >
                  {PROPOSAL_STATUS_FILTERS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                size="sm"
                outlined
                onClick={() => void load(null, false)}
                data-testid="edcfg-proposal-reload"
                title="重新读取服务端返回的提案列表"
              >
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                重新读取
              </Button>
            </div>

            {list.k === "loading" ? (
              <div className="space-y-2 px-4 py-3" data-testid="edcfg-proposal-loading">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-10 animate-pulse rounded bg-white/5" />
                ))}
              </div>
            ) : null}

            {list.k === "failed" ? (
              <div className="flex flex-col items-start gap-2 px-4 py-3" data-testid="edcfg-proposal-error">
                <TriangleAlert className="h-4 w-4 text-amber-400" />
                <p className="text-sm" title={list.failure.title}>
                  {list.failure.headline}
                </p>
                {list.failure.retryable ? (
                  <Button size="sm" outlined onClick={() => void load(null, false)} data-testid="edcfg-proposal-error-retry">
                    <RefreshCw className="mr-2 h-3.5 w-3.5" />
                    重试
                  </Button>
                ) : null}
              </div>
            ) : null}

            {list.k === "ready" && list.items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-6 text-center" data-testid="edcfg-proposal-empty">
                <Inbox className="h-5 w-5 text-white/40" />
                {/* 空态主语必须跟着筛选走：筛「待审批」为空只说明这一档为空，
                    不能说成「该员工没有提案」（员工可能有已批准/已驳回的）。 */}
                <p className="text-sm">
                  {filter === "all"
                    ? "该员工暂无配置变更提案。"
                    : `当前筛选（${filterLabel}）下没有提案。`}
                </p>
                <p className={`${NOTE_TEXT_CLASS} text-center`}>
                  {filter === "all"
                    ? "这是服务端的真实回答：该员工名下确实没有提案；本页不放宽条件来凑数。"
                    : "这是服务端的真实回答，只代表这一档为空；切到「全部状态」可核对该员工是否有其它状态的提案。"}
                </p>
              </div>
            ) : null}

            {list.k === "ready" && list.items.length > 0 ? (
              <ul className="divide-y divide-white/5" data-testid="edcfg-proposal-list">
                {list.items.map((row, i) => {
                  const id = proposalIdOf(row);
                  const status = pickString(row.status);
                  const note = pickString(row.changeNote) ?? "（无变更说明）";
                  const createdAt = pickString(row.createdAt);
                  const notice = id ? notices[id] : undefined;
                  const isOpen = id !== null && openId === id;
                  const inPanel = id !== null && panel?.id === id;
                  return (
                    <li key={id ?? `row-${i}`} className="min-w-0 px-4 py-3" data-testid={`edcfg-proposal-row-${i}`}>
                      <div className="grid min-w-0 grid-cols-1 gap-1 sm:grid-cols-[minmax(0,0.5fr)_minmax(0,1.4fr)_minmax(0,0.9fr)_auto] sm:items-center sm:gap-2">
                        <span
                          className="text-sm"
                          data-testid={`edcfg-proposal-status-${i}`}
                          title={status ? `服务端状态原值：${status}` : "服务端没有回传状态"}
                        >
                          {proposalStatusLabel(status)}
                        </span>
                        <span className="min-w-0 break-words text-xs text-white/65" data-testid={`edcfg-proposal-note-${i}`}>
                          {note}
                        </span>
                        <span className="font-mono text-xs text-white/55" title={`提交时间 ${createdAt ?? "未回传"}`}>
                          {createdAt ? beijing(createdAt) : "—"}
                        </span>
                        <div className="flex flex-wrap gap-2 sm:justify-end">
                          <Button
                            size="sm"
                            outlined
                            aria-expanded={isOpen ? "true" : "false"}
                            disabled={id === null}
                            onClick={() => {
                              if (id) toggleDetail(id);
                            }}
                            data-testid={`edcfg-proposal-open-${i}`}
                            title={id === null ? "这一行没有提案编号，无法读取详情。" : "读取服务端投影（含字段级 diff）"}
                          >
                            {isOpen ? "收起详情" : "查看详情"}
                          </Button>
                          <Button
                            size="sm"
                            outlined
                            disabled={id === null || status !== "pending" || busy}
                            onClick={() => {
                              if (id) openPanel(id, "approve");
                            }}
                            data-testid={`edcfg-proposal-approve-${i}`}
                            title={status !== "pending" ? "只有待审批的提案可以批准。" : "批准 = 服务端新建版本"}
                          >
                            批准
                          </Button>
                          <Button
                            size="sm"
                            outlined
                            disabled={id === null || status !== "pending" || busy}
                            onClick={() => {
                              if (id) openPanel(id, "reject");
                            }}
                            data-testid={`edcfg-proposal-reject-${i}`}
                            title={status !== "pending" ? "只有待审批的提案可以驳回。" : "驳回只改提案状态"}
                          >
                            驳回
                          </Button>
                        </div>
                      </div>

                      {inPanel ? (
                        <div className="mt-2 rounded-md border border-white/10 p-2" data-testid={`edcfg-proposal-decision-${i}`}>
                          {panel.mode === "approve" ? (
                            <>
                              <p className="text-xs text-white/70">
                                批准会由服务端把这条提案叠到基准版本并新建版本（基准之后若有人改过同一字段，会回 409 冲突、本次不落地）；生效时间以回包 effectiveFrom 为准。
                              </p>
                              <label className="mt-2 flex min-w-0 flex-col gap-1">
                                <span className="text-[11px] text-white/50">
                                  审批引用 approvalRef（选填；含提权时必填，否则服务端回 employee.version_requires_approval）
                                </span>
                                <input
                                  className="edw-input"
                                  data-testid="edcfg-proposal-approval-ref"
                                  value={approvalRef}
                                  onChange={(e) => setApprovalRef(e.target.value)}
                                  placeholder="例如审批单号"
                                  disabled={busy}
                                />
                              </label>
                            </>
                          ) : (
                            <>
                              <p className="text-xs text-white/70">
                                驳回只改提案状态，不动生效配置。理由会存进提案记录（服务端 decisionNote 必填）。
                              </p>
                              <label className="mt-2 flex min-w-0 flex-col gap-1">
                                <span className="text-[11px] text-white/50">驳回理由（必填）</span>
                                <input
                                  className="edw-input"
                                  data-testid="edcfg-proposal-reject-note"
                                  value={decisionNote}
                                  onChange={(e) => setDecisionNote(e.target.value)}
                                  placeholder="例如与当前季度预算不一致"
                                  disabled={busy}
                                />
                              </label>
                            </>
                          )}
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                if (id) void submitDecision(id, panel.mode);
                              }}
                              data-testid={`edcfg-proposal-decision-go-${i}`}
                            >
                              {busy ? "提交中…" : panel.mode === "approve" ? "确认批准" : "确认驳回"}
                            </Button>
                            <Button
                              size="sm"
                              outlined
                              disabled={busy}
                              onClick={() => setPanel(null)}
                              data-testid={`edcfg-proposal-decision-cancel-${i}`}
                            >
                              取消
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {isOpen ? (
                        <ProposalDetail
                          testidSuffix={i}
                          detail={detail}
                          onRetry={() => {
                            if (id) void loadDetail(id);
                          }}
                        />
                      ) : null}

                      {notice ? (
                        <p
                          role={notice.kind === "error" ? "alert" : "status"}
                          className={notice.kind === "error" ? ERROR_TEXT_CLASS : NOTE_TEXT_CLASS}
                          data-testid={`edcfg-proposal-notice-${i}`}
                          data-kind={notice.kind}
                          title={notice.kind === "error" ? notice.title || undefined : undefined}
                        >
                          {notice.text}
                        </p>
                      ) : null}

                      {id !== null && reread?.id === id ? (
                        <p className={NOTE_TEXT_CLASS} data-testid={`edcfg-proposal-reread-${i}`}>
                          {reread.text}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {list.k === "ready" && list.items.length > 0 && list.nextCursor !== null ? (
              <div className="px-4 py-3">
                <Button
                  size="sm"
                  outlined
                  disabled={loadingMore}
                  onClick={() => void load(list.nextCursor, true)}
                  data-testid="edcfg-proposal-more"
                  title={`按游标再取一页，每页 ${PROPOSALS_PAGE_LIMIT} 条`}
                >
                  {loadingMore ? "读取中…" : "加载更多"}
                </Button>
              </div>
            ) : null}

            {notices.__more__ || notices.__refresh__ ? (
              <p
                className={ERROR_TEXT_CLASS}
                data-testid="edcfg-proposal-list-notice"
                title={
                  (notices.__more__ ?? notices.__refresh__)?.kind === "error"
                    ? ((notices.__more__ ?? notices.__refresh__) as { title?: string }).title || undefined
                    : undefined
                }
              >
                {(notices.__more__ ?? notices.__refresh__)?.text}
              </p>
            ) : null}

            <div className="console-divider" />
            <div className="space-y-2 px-4 py-3" data-testid="edcfg-proposal-submit">
              <h4 className="text-sm text-white/80">提交新提案（仅预算字段）</h4>
              <p className={NOTE_TEXT_CLASS}>
                本入口只提交 budget.monthlyCostUsd 这一项（dailyTokens / perRunMaxUsd 沿用当前生效版本）；
                其它字段的提案暂不支持从本页提交。变更说明 changeNote 必填。
              </p>
              <label className="flex min-w-0 flex-col gap-1">
                <span className="text-[11px] text-white/50">每月预算上限（美元，留空 = 不设上限）</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  className="edw-input"
                  data-testid="edcfg-proposal-submit-budget"
                  value={submitLimit}
                  onChange={(e) => {
                    setSubmitLimit(e.target.value);
                    if (submitState.k !== "busy" && submitState.k !== "idle") setSubmitState({ k: "idle" });
                  }}
                  placeholder="例如 100"
                  disabled={submitState.k === "busy"}
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className="text-[11px] text-white/50">变更说明（必填）</span>
                <input
                  className="edw-input"
                  data-testid="edcfg-proposal-submit-note"
                  value={submitNote}
                  onChange={(e) => {
                    setSubmitNote(e.target.value);
                    if (submitState.k !== "busy" && submitState.k !== "idle") setSubmitState({ k: "idle" });
                  }}
                  placeholder="例如 四季度预算调整为 100 美元"
                  disabled={submitState.k === "busy"}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={submitState.k === "busy"}
                  onClick={() => void submitProposal()}
                  data-testid="edcfg-proposal-submit-go"
                >
                  {submitState.k === "busy" ? "提交中…" : "提交提案"}
                </Button>
              </div>
              {submitState.k === "ok" ? (
                <p className={NOTE_TEXT_CLASS} data-testid="edcfg-proposal-submit-ok" role="status">
                  {submitState.text}
                </p>
              ) : null}
              {submitState.k === "error" ? (
                <p className={ERROR_TEXT_CLASS} data-testid="edcfg-proposal-submit-error" role="alert" title={submitState.title || undefined}>
                  {submitState.text}
                </p>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ProposalDetail({
  testidSuffix,
  detail,
  onRetry,
}: {
  testidSuffix: number;
  detail: DetailState;
  onRetry: () => void;
}) {
  if (detail.k === "loading") {
    return (
      <div className="mt-2 space-y-1" data-testid={`edcfg-proposal-detail-${testidSuffix}`}>
        <div className="h-8 animate-pulse rounded bg-white/5" />
      </div>
    );
  }
  if (detail.k === "failed") {
    return (
      <div className="mt-2 space-y-1 rounded-md border border-white/10 p-2" data-testid={`edcfg-proposal-detail-${testidSuffix}`}>
        <p className="text-xs" title={detail.failure.title}>
          {detail.failure.headline}
        </p>
        {detail.failure.retryable ? (
          <Button size="sm" outlined onClick={onRetry} data-testid={`edcfg-proposal-detail-retry-${testidSuffix}`}>
            重试
          </Button>
        ) : null}
      </div>
    );
  }
  const rows = readServerDiff(detail.data);
  return (
    <div className="mt-2 space-y-2 rounded-md border border-white/10 p-2" data-testid={`edcfg-proposal-detail-${testidSuffix}`}>
      {rows === null ? (
        <p className={`${NOTE_TEXT_CLASS} break-words`} data-testid={`edcfg-proposal-no-diff-${testidSuffix}`}>
          服务端未返回 diff；本页不自行推算字段差异。
        </p>
      ) : rows.length === 0 ? (
        <p className={NOTE_TEXT_CLASS} data-testid={`edcfg-proposal-no-diff-${testidSuffix}`}>
          服务端返回的 diff 为空：提案内容与基准版本没有差异。
        </p>
      ) : (
        <DiffTable testidSuffix={testidSuffix} rows={rows} />
      )}
      <p className={NOTE_TEXT_CLASS} data-testid={`edcfg-proposal-detail-note-${testidSuffix}`}>
        {pickString(detail.data.decisionNote)
          ? `决定说明：${pickString(detail.data.decisionNote)}`
          : "字段级差异来自服务端投影（before / after）；本页不重算。"}
      </p>
      {/* 提案 → 版本的指针：批准时服务端把新版本 id 记在提案上
          （resultVersionId），刷新后仍可回查；没有就如实说没有。 */}
      {pickString(detail.data.status) === "approved" ? (
        <p className={NOTE_TEXT_CLASS} data-testid={`edcfg-proposal-result-version-${testidSuffix}`}>
          {pickString(detail.data.resultVersionId)
            ? `这条提案生成的版本：${pickString(detail.data.resultVersionId)}（服务端回读）。`
            : "这条提案已批准，但详情没有回传生成版本号：请到版本列表核对落在哪一版。"}
        </p>
      ) : null}
    </div>
  );
}

function DiffTable({ testidSuffix, rows }: { testidSuffix: number; rows: ServerDiffRow[] }) {
  return (
    <div className="min-w-0" data-testid={`edcfg-proposal-diff-${testidSuffix}`}>
      <div className="hidden grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-white/10 pb-1 text-[11px] text-white/45 sm:grid">
        <span>字段</span>
        <span>变更前（before）</span>
        <span>变更后（after）</span>
      </div>
      <ul className="divide-y divide-white/5">
        {rows.map((row, i) => (
          <li
            key={row.field}
            className="grid min-w-0 grid-cols-1 gap-1 py-1 sm:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-2"
            data-testid={`edcfg-proposal-diff-row-${testidSuffix}-${i}`}
          >
            <span className="break-words text-xs text-white/75" data-testid={`edcfg-proposal-diff-field-${testidSuffix}-${i}`}>
              {row.label}
            </span>
            <span
              className="min-w-0 break-words font-mono text-[11px] text-white/55"
              title={diffValueText(row.before)}
              data-testid={`edcfg-proposal-diff-before-${testidSuffix}-${i}`}
            >
              {diffValueText(row.before)}
            </span>
            <span
              className="min-w-0 break-words font-mono text-[11px] text-white/75"
              title={diffValueText(row.after)}
              data-testid={`edcfg-proposal-diff-after-${testidSuffix}-${i}`}
            >
              {diffValueText(row.after)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
