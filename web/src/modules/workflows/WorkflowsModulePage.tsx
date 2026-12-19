/**
 * 工作流 — console read-only page for the Bisheng workflow list.
 *
 * The top bar owns the page title (`/workflows` is registered in
 * `lib/resolve-page-title.ts`), so this page renders no <h1>. The only write on
 * this page is 上线/下线, and it exists only where the row can honour it: the
 * upstream `write` marker is true, the type has a write port (助手 5 / 工作流
 * 10), and the current status is known (1 or 2). Everything else renders a
 * sentence, not a disabled button that pretends a permission verdict.
 *
 * A commit is never optimistic: the server reads the row back and returns
 * `verified`; the page then re-reads the list, so the status column shows what
 * the service says, not what the click hoped for.
 *
 * The type filter is a server parameter, not a client filter: switching it re-
 * runs the same loader with `flowType` appended, so the row count and the empty
 * copy always describe what the service actually returned for that filter.
 *
 * Clicking a row name opens a read-only detail card under the table
 * (`/agent-api/api/assistant?assistantId=`). The detail has its own read and its
 * own lifecycle: a list refresh never re-spends it, closing drops every field,
 * and a failed detail read renders only the failure — never a half-populated
 * record, never a 0 invented from a missing count.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";

import { ConsoleCard } from "@/components/console/ConsoleCard";
import { ConsoleSelect } from "@/shell/ConsoleSelect";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import {
  ASSISTANT_PATH,
  PAGE_LIMIT,
  WORKFLOW_TYPE_FILTERS,
  WORKFLOWS_PATH,
  descriptionText,
  detailBindings,
  detailFailure,
  detailNumber,
  detailModelText,
  detailPrompt,
  detailRoute,
  detailStatusText,
  detailText,
  detailTimeText,
  fetchAssistantDetail,
  fetchWorkflows,
  appendWorkflowRows,
  flowIdShort,
  nextStatusTarget,
  pageNote,
  parseTypeFilter,
  readFailure,
  setWorkflowStatus,
  statusTargetLabel,
  statusText,
  typeText,
  workflowWriteFailure,
  writeBlockedReason,
  type AssistantDetail,
  type DetailBody,
  type DetailFailure,
  type WorkflowRow,
  type WorkflowStatusTarget,
  type WorkflowTypeFilter,
  type WorkflowsFailure,
  type WorkflowWriteFailure,
  detailFlag,
} from "./workflows";

type Phase = "loading" | "ready" | "empty" | "error";

/** 最近一次上下线的结果：三种措辞，都是「服务端说的」，没有第四种乐观态。 */
interface WriteOutcome {
  kind: "ok" | "unverified" | "error";
  text: string;
  /** error 时带上工程细节（码、请求编号、上游读数），ok/unverified 为 null。 */
  failure: WorkflowWriteFailure | null;
}

/** Honest empty under a filter: it says what the filtered read returned. */
const EMPTY_FILTERED_LINE = "平台未返回该类型的条目";

/** The one sentence the binding line always rides with: counts only, no titles. */
const BINDING_NOTE = "平台只给数量，不返回逐项标题";

/** 行内动作的当前形态：确认中/提交中；两者互斥，页面只持一份。 */
interface RowActionState {
  /** 已点一次、等二次确认的目标；null 表示没有待确认动作。 */
  pendingTarget: WorkflowStatusTarget | null;
  /** 这一行正在提交：按钮全部让位给「提交中…」，防止连点。 */
  busy: boolean;
}

function Row({
  row,
  open,
  onToggle,
  action,
  onAsk,
  onCancel,
  onConfirm,
}: {
  row: WorkflowRow;
  open: boolean;
  onToggle: (row: WorkflowRow) => void;
  action: RowActionState;
  onAsk: (row: WorkflowRow, target: WorkflowStatusTarget) => void;
  onCancel: () => void;
  onConfirm: (row: WorkflowRow, target: WorkflowStatusTarget) => void;
}) {
  const blocked = writeBlockedReason(row);
  const target = nextStatusTarget(row);
  return (
    <tr className="border-b border-border last:border-b-0" data-testid="workflows-row">
      <td className="min-w-0 px-4 py-2 align-top text-sm">
        <button
          type="button"
          onClick={() => onToggle(row)}
          aria-expanded={open}
          title="展开这条的只读详情；只有助手类型有详情数据源，其它类型会如实说明平台未提供"
          className="inline-block max-w-full break-words text-left underline decoration-border underline-offset-2 hover:text-midground"
          data-testid="workflows-row-name"
        >
          {row.name}
        </button>
      </td>
      <td className="min-w-0 px-4 py-2 align-top text-xs">
        <code className="console-mono" title={row.flowId} data-testid="workflows-flow-id">
          {flowIdShort(row.flowId)}
        </code>
      </td>
      <td className="px-4 py-2 align-top text-xs tabular-nums" data-testid="workflows-status">
        {statusText(row)}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs" data-testid="workflows-flow-type">
        {typeText(row)}
      </td>
      <td
        className="min-w-0 px-4 py-2 align-top break-words text-xs text-muted-foreground"
        data-testid="workflows-description"
      >
        {descriptionText(row.description)}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs text-muted-foreground">
        {row.ownerName ?? "—"}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs text-muted-foreground">
        {row.updatedAt ?? "—"}
      </td>
      <td className="px-4 py-2 align-top text-xs" data-testid="workflows-action">
        {action.busy ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground" data-testid="workflows-write-busy">
            <Spinner className="h-3.5 w-3.5" />
            提交中…
          </span>
        ) : blocked !== null || target === null ? (
          <span className="break-words text-muted-foreground" data-testid="workflows-write-blocked" title={blocked ?? ""}>
            {blocked ?? "—"}
          </span>
        ) : action.pendingTarget !== null ? (
          <span className="flex min-w-0 flex-col gap-1">
            <span className="break-words" data-testid="workflows-write-confirm-ask">
              {`确认${statusTargetLabel(action.pendingTarget)}「${row.name}」？`}
            </span>
            <span className="flex min-w-0 flex-wrap gap-1">
              <button
                type="button"
                onClick={() => onConfirm(row, action.pendingTarget as WorkflowStatusTarget)}
                className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs hover:text-midground"
                data-testid="workflows-write-confirm"
              >
                确认
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground hover:text-midground"
                data-testid="workflows-write-cancel"
              >
                取消
              </button>
            </span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onAsk(row, target)}
            title={`${statusTargetLabel(target)}：提交后服务端会回读一次，结果如实上屏`}
            className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs hover:text-midground"
            data-testid="workflows-write-ask"
          >
            {statusTargetLabel(target)}
          </button>
        )}
      </td>
    </tr>
  );
}

/**
 * One label + value line of the detail card. The testid sits on the line, so a
 * missing field fails as a missing node instead of as an empty string; the value
 * node is separate so a test can read the value without the label glued to it.
 */
function DetailLine({ testid, label, children }: { testid: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5" data-testid={testid}>
      <span className="console-sub shrink-0">{label}</span>
      <span className="min-w-0 break-words text-sm" data-part="value">
        {children}
      </span>
    </div>
  );
}

/** Prompt bodies keep their newlines and wrap; an absent one renders no `<pre>`. */
function DetailPrompt({ testid, label, body }: { testid: string; label: string; body: DetailBody }) {
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid={testid}>
      <span className="console-sub">{label}</span>
      {body.kind === "body" ? (
        <pre
          className="console-mono min-w-0 max-w-full overflow-hidden rounded-md border border-border bg-muted/30 p-2 text-xs break-words whitespace-pre-wrap"
          data-part="value"
        >
          {body.text}
        </pre>
      ) : (
        <span className="min-w-0 break-words text-sm" data-part="value">
          {body.text}
        </span>
      )}
    </div>
  );
}

type DetailPhase = "loading" | "ready" | "error";

/**
 * Read-only assistant detail, opened from a row name.
 *
 * - Owns its own read (`/api/assistant?assistantId=`), so a list refresh never
 *   re-fetches it; it unmounts when closed, which drops every field it held.
 * - Mounts once per id: the effect keys on the id and on an explicit retry,
 *   nothing else.
 * - A failed read renders nothing but the failure — no half-populated record.
 */
function AssistantDetailCard({
  assistantId,
  rowName,
  onClose,
}: {
  assistantId: string;
  rowName: string;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<DetailPhase>("loading");
  const [detail, setDetail] = useState<AssistantDetail | null>(null);
  const [failure, setFailure] = useState<DetailFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setPhase("loading");
    setDetail(null);
    setFailure(null);
    fetchAssistantDetail(assistantId)
      .then((record) => {
        if (!alive) return;
        setDetail(record);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setDetail(null);
        setFailure(detailFailure(err));
        setPhase("error");
      });
    return () => {
      alive = false;
    };
  }, [assistantId, attempt]);

  const title = phase === "ready" && detail !== null ? detailText(detail.name, "平台给了空名称") : rowName;

  return (
    <ConsoleCard
      label="助手详情"
      data-testid="workflows-detail"
      action={
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
          data-testid="workflows-detail-close"
        >
          收起
        </button>
      }
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="min-w-0 break-words text-sm" data-testid="workflows-detail-title">
          {`助手详情 · ${title}`}
        </p>
        {phase === "loading" ? (
          <div
            className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
            data-testid="workflows-detail-loading"
            aria-busy="true"
          >
            <Spinner className="h-3.5 w-3.5" />
            <span data-testid="workflow-detail-loading">读取中…</span>
          </div>
        ) : phase === "error" ? (
          <div className="flex min-w-0 flex-col items-start gap-2" data-testid="workflows-detail-error" role="alert">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words" data-testid="workflows-detail-error-headline">
                {failure === null ? null : failure.headline}
              </span>
            </div>
            <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="workflows-detail-error-port">
              {`数据源：${ASSISTANT_PATH}`}
            </p>
            {failure?.requestId ? (
              <p className="min-w-0 break-all text-xs text-muted-foreground">{`请求编号：${failure.requestId}`}</p>
            ) : null}
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
              data-testid="workflows-detail-retry"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              重新读取
            </button>
          </div>
        ) : detail === null ? null : (
          <>
            <DetailLine testid="workflows-detail-status" label="状态">
              {detailStatusText(detail)}
            </DetailLine>
            <DetailLine testid="workflows-detail-desc" label="描述">
              {detailText(detail.description, "无描述")}
            </DetailLine>
            <DetailLine testid="workflows-detail-created" label="创建时间">
              {detailTimeText(detail.createdAt)}
            </DetailLine>
            <DetailLine testid="workflows-detail-updated" label="更新时间">
              {detailTimeText(detail.updatedAt)}
            </DetailLine>
            <DetailLine testid="workflows-detail-model" label="模型">
              {detailModelText(detail)}
            </DetailLine>
            <DetailLine testid="workflows-detail-temperature" label="温度">
              {detailNumber(detail.temperature)}
            </DetailLine>
            <DetailLine testid="workflows-detail-maxtoken" label="最大 token 数">
              {detailNumber(detail.maxToken)}
            </DetailLine>
            <DetailPrompt
              testid="workflows-detail-prompt"
              label="提示词"
              body={detailPrompt(detail.prompt, "未配置（平台空串）")}
            />
            <DetailPrompt
              testid="workflows-detail-system-prompt"
              label="系统提示词"
              body={detailPrompt(detail.systemPrompt, "未配置")}
            />
            <DetailLine testid="workflows-detail-guide-word" label="开场白">
              {detailText(detail.guideWord, "未设置")}
            </DetailLine>
            <DetailLine testid="workflows-detail-guide-questions" label="引导问题">
              {detailNumber(detail.guideQuestionCount)}
            </DetailLine>
            <DetailLine testid="workflows-detail-knowledge-auth" label="知识库鉴权">
              {detailFlag(detail.knowledgeAuth, "需要鉴权", "不需要鉴权")}
            </DetailLine>
            <DetailLine testid="workflows-detail-shared" label="共享">
              {detailFlag(detail.isShared, "已共享", "未共享")}
            </DetailLine>
            <DetailLine testid="workflows-detail-can-share" label="可共享">
              {detailFlag(detail.canShare, "允许共享", "不允许共享")}
            </DetailLine>
            <DetailLine testid="workflows-detail-bindings" label="绑定">
              {detailBindings(detail)}
            </DetailLine>
            <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="workflows-detail-bindings-note">
              {BINDING_NOTE}
            </p>
          </>
        )}
      </div>
    </ConsoleCard>
  );
}

/**
 * 只有助手（flow_type 5）有详情读口。其它类型点开时如实说「这条的详情读口
 * 还没接」，不拿助手读口去试、也不把缺读口渲成「记录不存在」。
 */
function UnsupportedDetailCard({ rowName, onClose }: { rowName: string; onClose: () => void }) {
  return (
    <ConsoleCard
      label="详情"
      data-testid="workflows-detail-unsupported"
      action={
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
          data-testid="workflows-detail-close"
        >
          收起
        </button>
      }
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="min-w-0 break-words text-sm" data-testid="workflows-detail-title">
          {`详情 · ${rowName}`}
        </p>
        <p className="min-w-0 break-words text-sm" data-testid="workflows-detail-unsupported-note">
          这条没有可读的详情：控制台目前只接了助手详情数据源，工作流与托管类型还没有接入。
          这里不拿别的数据源去猜，也不把平台未提供说成记录不存在。
        </p>
      </div>
    </ConsoleCard>
  );
}

export function WorkflowsModulePage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [rows, setRows] = useState<WorkflowRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  /** Opaque keyset token for the next page; null means upstream gave none. */
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  /** A failed "load more" never clears the rows already read. */
  const [moreFailure, setMoreFailure] = useState<WorkflowsFailure | null>(null);
  const [failure, setFailure] = useState<WorkflowsFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Server-side filter: null is 「全部类型」and sends no `flowType` at all. */
  const [flowType, setFlowType] = useState<WorkflowTypeFilter | null>(null);
  /**
   * The opened row: primitives only, so a list refresh re-renders the card with
   * the same key and the detail read is never re-spent. `flowType` decides which
   * card opens — only 助手 has a detail read口 today.
   */
  const [openRow, setOpenRow] = useState<{ id: string; name: string; flowType: number | null } | null>(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const toggleRow = useCallback((row: WorkflowRow) => {
    setOpenRow((current) =>
      current !== null && current.id === row.flowId
        ? null
        : { id: row.flowId, name: row.name, flowType: row.flowType },
    );
  }, []);
  const closeDetail = useCallback(() => setOpenRow(null), []);

  /**
   * 写侧三件事：待确认的行、正在提交的行、最近一次结果。三者都是页面状态，
   * 不藏进行里——列表重读会重建每一行，藏进去就等于让结果随刷新丢掉。
   */
  const [pendingWrite, setPendingWrite] = useState<{ id: string; target: WorkflowStatusTarget } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [writeNote, setWriteNote] = useState<WriteOutcome | null>(null);

  const askWrite = useCallback((row: WorkflowRow, target: WorkflowStatusTarget) => {
    setWriteNote(null);
    setPendingWrite({ id: row.flowId, target });
  }, []);
  const cancelWrite = useCallback(() => setPendingWrite(null), []);

  const runWrite = useCallback(
    (row: WorkflowRow, target: WorkflowStatusTarget) => {
      // 只有 5/10 有写口；行内已经挡过，这里再守一道，免得将来别处调用绕过。
      if (row.flowType !== 5 && row.flowType !== 10) return;
      setPendingWrite(null);
      setBusyId(row.flowId);
      setWriteNote(null);
      setWorkflowStatus({ flowId: row.flowId, flowType: row.flowType, status: target })
        .then((answer) => {
          const label = statusTargetLabel(target);
          const readback =
            answer.statusLabel !== null && answer.statusLabel !== ""
              ? answer.statusLabel
              : answer.status === null
                ? "未返回状态"
                : String(answer.status);
          setWriteNote(
            answer.verified
              ? { kind: "ok", text: `已${label}并回读一致：「${row.name}」现在是「${readback}」。`, failure: null }
              : {
                  kind: "unverified",
                  text: `已提交${label}，但回读未确认：${answer.verifyNote ?? "服务端未给原因"}。列表已重新读取，请以清单里的状态为准。`,
                  failure: null,
                },
          );
          setBusyId(null);
          reload();
        })
        .catch((err: unknown) => {
          const failure = workflowWriteFailure(err);
          setWriteNote({ kind: "error", text: failure.headline, failure });
          setBusyId(null);
          // 失败也要重读：502 那种情况可能写已过半，清单比措辞更可信。
          reload();
        });
    },
    [reload],
  );

  useEffect(() => {
    let alive = true;
    setPhase("loading");
    setFailure(null);
    setMoreFailure(null);
    setNextCursor(null);
    fetchWorkflows(PAGE_LIMIT, flowType)
      .then((page) => {
        if (!alive) return;
        setRows(page.rows);
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
        setPhase(page.rows.length === 0 ? "empty" : "ready");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setRows([]);
        setHasMore(false);
        setNextCursor(null);
        setFailure(readFailure(err));
        setPhase("error");
      });
    return () => {
      alive = false;
    };
  }, [attempt, flowType]);

  /**
   * Next page, appending in place. Without a cursor there is nothing to ask
   * for: `hasMore` alone is not a token, so the button hides instead of
   * issuing a request that would repeat page 1.
   */
  const loadMore = useCallback(() => {
    if (loadingMore || nextCursor === null) return;
    setLoadingMore(true);
    setMoreFailure(null);
    fetchWorkflows(PAGE_LIMIT, flowType, nextCursor)
      .then((page) => {
        setRows((current) => appendWorkflowRows(current, page.rows));
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => {
        setMoreFailure(readFailure(err));
      })
      .finally(() => {
        setLoadingMore(false);
      });
  }, [flowType, loadingMore, nextCursor]);

  const body = (() => {
    if (phase === "loading") {
      return (
        <div className="flex min-w-0 flex-col gap-2 px-4 py-4" data-testid="workflows-loading" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-6 w-full animate-pulse rounded-sm bg-muted" aria-hidden />
          ))}
        </div>
      );
    }
    if (phase === "error") {
      return (
        <div className="flex min-w-0 flex-col items-start gap-2 px-4 py-6" data-testid="workflows-error" role="alert">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words" data-testid="workflows-error-headline">
              {failure === null ? null : failure.headline}
            </span>
          </div>
          <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="workflows-error-port">
            {`数据源：${WORKFLOWS_PATH}`}
          </p>
          {failure?.requestId ? (
            <p className="min-w-0 break-all text-xs text-muted-foreground">
              {`请求编号：${failure.requestId}`}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
            data-testid="workflows-retry"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            重新读取
          </button>
        </div>
      );
    }
    if (phase === "empty") {
      return (
        <div className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center" data-testid="workflows-empty">
          <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="min-w-0 break-words text-sm" data-testid="workflows-empty-headline">
            {flowType === null ? "服务已响应，没有工作流" : EMPTY_FILTERED_LINE}
          </p>
          <p className="max-w-prose break-words text-xs text-muted-foreground">
            {flowType === null ? "这不是读取出错。" : "这不是读取出错，也不代表平台没有工作流。"}
          </p>
          <details className="max-w-prose break-words text-xs text-muted-foreground">
            <summary className="cursor-pointer">详情</summary>
            <p className="mt-1">
              {flowType === null
                ? "平台清单为空时这里不展示样例行。"
                : `${EMPTY_FILTERED_LINE}，换回「全部类型」可看未筛选的清单。`}
            </p>
          </details>
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
            data-testid="workflows-reload"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            重新读取
          </button>
        </div>
      );
    }
    return (
      <div className="w-full min-w-0 overflow-x-auto" data-testid="workflows-table-wrap">
        {/* min-w-max (not min-w-0): under 375 the columns keep their intrinsic width and
            the scroll happens inside this wrapper; w-full still fills wide viewports. */}
        <table className="w-full min-w-max border-collapse text-left">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-normal">
                名称
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                flowId
              </th>
              <th scope="col" className="px-4 py-2 font-normal" title="平台 status：服务端给出标签时显示标签，否则显示原始码">
                状态
              </th>
              <th
                scope="col"
                className="px-4 py-2 font-normal"
                title="平台 flow_type：服务端给出标签时显示标签，否则显示原始码"
              >
                类型
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                描述
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                负责人
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                更新时间
              </th>
              <th scope="col" className="px-4 py-2 font-normal" title="上下线是唯一写操作；不可写的行在这里说明原因，不给按钮">
                操作
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <Row
                key={row.flowId || `row-${index}`}
                row={row}
                open={openRow !== null && openRow.id === row.flowId}
                onToggle={toggleRow}
                action={{
                  pendingTarget: pendingWrite !== null && pendingWrite.id === row.flowId ? pendingWrite.target : null,
                  busy: busyId === row.flowId,
                }}
                onAsk={askWrite}
                onCancel={cancelWrite}
                onConfirm={runWrite}
              />
            ))}
          </tbody>
        </table>
      </div>
    );
  })();

  return (
    <div
      className="flex w-full min-w-0 max-w-full flex-col gap-3"
      data-testid="workflows-page"
      data-page="workflows"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 break-words text-xs text-muted-foreground">
          查看 Bisheng 工作流与助手清单；平台同一张表混装助手与工作流，类型列按平台原样显示（服务端标签，缺标签则是原始码），筛选由服务执行。唯一的写操作是上下线：只在平台标记可写、类型为助手或工作流、且状态码可判的行上出现，需二次确认；提交后服务端会回读一次，页面再重读清单，结果如实上屏。不运行工作流，也不改任何配置。点击行名可在表格下方展开该条的只读详情（另走 /api/assistant），再点一次或点「收起」关闭。
        </p>
        <button
          type="button"
          onClick={reload}
          disabled={phase === "loading"}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground disabled:opacity-60"
          data-testid="workflows-refresh"
        >
          {phase === "loading" ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          )}
          重新读取
        </button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="workflows-filters">
        <label className="flex min-w-0 items-center gap-1 text-xs" htmlFor="workflows-filter-type">
          <span className="console-sub">类型</span>
          <ConsoleSelect
            id="workflows-filter-type"
            data-testid="workflows-type-filter"
            className="console-select max-w-40"
            value={flowType ?? ""}
            aria-label="按类型筛选"
            disabled={phase === "loading"}
            title="切换类型会带着 flowType 重新向服务要一次数据；本页不做前端过滤，也不猜平台类型码。"
            options={[{ value: "", label: "全部类型" }, ...WORKFLOW_TYPE_FILTERS]}
            onChange={(next) => setFlowType(parseTypeFilter(next))}
          />
        </label>
      </div>
      <p className="min-w-0 break-words text-xs text-muted-foreground" aria-live="polite" data-testid="workflows-status-line">
        {phase === "loading"
          ? `正在读取工作流（每页 ${PAGE_LIMIT} 条）…`
          : phase === "ready"
            ? pageNote(rows.length, hasMore)
            : phase === "empty"
              ? flowType === null
                ? "读取成功，工作流清单是空的"
                : `读取成功，${EMPTY_FILTERED_LINE}`
              : "这次读取没有成功"}
      </p>
      {writeNote === null ? null : (
        <div
          className="flex min-w-0 flex-col gap-1 rounded-md border border-border px-3 py-2 text-xs"
          role={writeNote.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          data-testid="workflows-write-note"
          data-kind={writeNote.kind}
        >
          <span className="min-w-0 break-words" data-testid="workflows-write-note-text">
            {writeNote.text}
          </span>
          {writeNote.failure === null ? null : (
            <span className="min-w-0 break-words text-muted-foreground" data-testid="workflows-write-note-detail">
              {[
                writeNote.failure.code === null ? null : `code=${writeNote.failure.code}`,
                writeNote.failure.requestId === null ? null : `请求编号=${writeNote.failure.requestId}`,
                writeNote.failure.upstream === null ? null : `平台=${writeNote.failure.upstream}`,
                writeNote.failure.status > 0 ? `HTTP ${writeNote.failure.status}` : null,
              ]
                .filter((part): part is string => part !== null)
                .join(" · ")}
            </span>
          )}
        </div>
      )}
      <ConsoleCard flush label="Bisheng 工作流与助手" data-testid="workflows-card">
        {body}
      </ConsoleCard>
      {phase === "ready" && (hasMore || moreFailure !== null) ? (
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          {moreFailure === null ? null : (
            <p
              className="min-w-0 break-words text-xs text-muted-foreground"
              data-testid="workflows-more-error"
              role="alert"
            >
              {[
                moreFailure.headline,
                moreFailure.requestId === null ? null : `请求编号=${moreFailure.requestId}`,
              ]
                .filter((part): part is string => part !== null)
                .join(" · ")}
            </p>
          )}
          {hasMore && nextCursor !== null ? (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground disabled:opacity-60"
              data-testid="workflows-load-more"
            >
              {loadingMore ? "正在读取下一页…" : `加载下一页（每页 ${PAGE_LIMIT} 条）`}
            </button>
          ) : null}
          {hasMore && nextCursor === null ? (
            <p
              className="min-w-0 break-words text-xs text-muted-foreground"
              data-testid="workflows-more-no-cursor"
            >
              平台说还有更多，但没有给出下一页的游标；本页只显示已经读到的这些，不重复请求第一页。
            </p>
          ) : null}
        </div>
      ) : null}
      {openRow === null ? null : detailRoute(openRow) === "assistant" ? (
        <AssistantDetailCard assistantId={openRow.id} rowName={openRow.name} onClose={closeDetail} />
      ) : (
        <UnsupportedDetailCard rowName={openRow.name} onClose={closeDetail} />
      )}
    </div>
  );
}

export default WorkflowsModulePage;
