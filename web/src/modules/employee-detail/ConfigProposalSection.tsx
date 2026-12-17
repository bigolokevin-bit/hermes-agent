/**
 * 配置变更提案面板（员工详情 → 配置 → 配置变更提案）——只读审计。
 *
 * 2026-12-17 用户拍板「保留纯读审计，去掉清空与写口」：提交/批准/驳回
 * 三个写口已从 BFF 与域侧撤除（410 Gone），本面板只读展示历史提案，
 * 不再改变任何提案状态。字段级 diff 只展示服务端在提案投影里给的
 * `diff.before/after`，拿不到就如实写「服务端未返回 diff」。
 *
 * 失败口径：列表/详情失败走 `failureCopy` 七键，工程字段（code、
 * 请求编号）只进 title；失败块里不出现任何成功字样。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import { Button, Card, CardContent } from "@nous-research/ui";
import { failureCopy } from "@/components/console/failureCopy";
import { ApiError } from "@/lib/api-error";
import {
  PROPOSALS_PAGE_LIMIT,
  PROPOSAL_STATUS_FILTERS,
  diffValueText,
  fetchProposalDetail,
  fetchProposalPage,
  proposalIdOf,
  proposalReadFailure,
  proposalStatusLabel,
  readServerDiff,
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

const ERROR_TEXT_CLASS = "text-xs text-[#ff8f8f]";
const NOTE_TEXT_CLASS = "text-xs text-white/60";

export function ConfigProposalSection({ empId }: { empId: string }) {
  const [filter, setFilter] = useState<ProposalStatusFilter>("all");
  const filterLabel = PROPOSAL_STATUS_FILTERS.find((o) => o.value === filter)?.label ?? filter;
  const [list, setList] = useState<ListState>({ k: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState>({ k: "loading" });
  /** 加载更多失败的提示（行级通知随写口一起撤除）。 */
  const [moreError, setMoreError] = useState<{ text: string; title: string } | null>(null);

  const listGen = useRef(0);
  const detailGen = useRef(0);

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
          const f = failureOf(err, "提案列表");
          setMoreError({ text: f.headline, title: f.title });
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
          历史配置提案只读审计；写口（提交/批准/驳回）已撤除，本页不再改变任何提案状态。
        </p>
        <div className="console-divider" />

        {!hasEmp ? (
          <p className={`px-4 py-3 ${NOTE_TEXT_CLASS}`} data-testid="edcfg-proposal-no-employee">
            缺少员工编号，无法读取提案。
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
                  const isOpen = id !== null && openId === id;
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
                        </div>
                      </div>

                      {isOpen ? (
                        <ProposalDetail
                          testidSuffix={i}
                          detail={detail}
                          onRetry={() => {
                            if (id) void loadDetail(id);
                          }}
                        />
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

            {moreError ? (
              <p
                className={ERROR_TEXT_CLASS}
                data-testid="edcfg-proposal-list-notice"
                title={moreError.title || undefined}
              >
                {moreError.text}
              </p>
            ) : null}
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
