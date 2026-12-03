/**
 * 工作流 — console read-only page for the Bisheng workflow list.
 *
 * The top bar owns the page title (`/workflows` is registered in
 * `lib/resolve-page-title.ts`), so this page renders no <h1>. Nothing here
 * writes or runs a workflow: the upstream `write` marker is not even read.
 */
import { useCallback, useEffect, useState } from "react";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";

import { ConsoleCard } from "@/components/console/ConsoleCard";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import {
  PAGE_LIMIT,
  WORKFLOWS_PATH,
  descriptionText,
  fetchWorkflows,
  flowIdShort,
  pageNote,
  readFailure,
  statusText,
  type WorkflowRow,
  type WorkflowsFailure,
} from "./workflows";

type Phase = "loading" | "ready" | "empty" | "error";

function Row({ row }: { row: WorkflowRow }) {
  return (
    <tr className="border-b border-border last:border-b-0" data-testid="workflows-row">
      <td className="min-w-0 px-4 py-2 align-top break-words text-sm">{row.name}</td>
      <td className="min-w-0 px-4 py-2 align-top text-xs">
        <code className="console-mono" title={row.flowId} data-testid="workflows-flow-id">
          {flowIdShort(row.flowId)}
        </code>
      </td>
      <td className="px-4 py-2 align-top text-xs tabular-nums" data-testid="workflows-status">
        {statusText(row.status)}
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
    </tr>
  );
}

export function WorkflowsModulePage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [rows, setRows] = useState<WorkflowRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [failure, setFailure] = useState<WorkflowsFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setPhase("loading");
    setFailure(null);
    fetchWorkflows()
      .then((page) => {
        if (!alive) return;
        setRows(page.rows);
        setHasMore(page.hasMore);
        setPhase(page.rows.length === 0 ? "empty" : "ready");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setRows([]);
        setHasMore(false);
        setFailure(readFailure(err));
        setPhase("error");
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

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
            {`读口：${WORKFLOWS_PATH}`}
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
          <p className="min-w-0 break-words text-sm">服务已响应，没有工作流</p>
          <p className="max-w-prose break-words text-xs text-muted-foreground">
            这不是读取出错；上游清单为空时这里不展示样例行。
          </p>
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
        <table className="w-full min-w-0 border-collapse text-left">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-normal">
                名称
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                flowId
              </th>
              <th scope="col" className="px-4 py-2 font-normal" title="上游状态码，语义未接入">
                状态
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
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <Row key={row.flowId || `row-${index}`} row={row} />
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
          只读查看 Bisheng 工作流清单；本页不编辑、不运行，也不显示任何按钮式写操作。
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
      <p className="min-w-0 break-words text-xs text-muted-foreground" aria-live="polite" data-testid="workflows-status-line">
        {phase === "loading"
          ? `正在读取工作流（每页 ${PAGE_LIMIT} 条）…`
          : phase === "ready"
            ? pageNote(rows.length, hasMore)
            : phase === "empty"
              ? "读取成功，工作流清单是空的"
              : "这次读取没有成功"}
      </p>
      <ConsoleCard flush label="Bisheng 工作流" data-testid="workflows-card">
        {body}
      </ConsoleCard>
    </div>
  );
}

export default WorkflowsModulePage;
