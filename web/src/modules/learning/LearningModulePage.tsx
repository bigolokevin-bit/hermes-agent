/**
 * 学习 — console read-only page for the learning graph.
 *
 * The top bar owns the page title (`/learning` is registered in
 * `lib/resolve-page-title.ts` exactly like `/workflows`), so this page renders
 * no <h1> of its own — the UI-contract clause 6 (single-h1-in-topbar) counts
 * an in-main h1 as a duplicate.
 *
 * Data is the dashboard's `GET /api/learning/graph` (no `?profile=` — this
 * read uses the endpoint default). Nothing here writes: the upstream skill
 * CRUD endpoints exist but are deliberately not wired, and the page renders
 * no action control for them.
 *
 * The graph is honestly empty right now (`nodes=[]`, stats all 0): the empty
 * state says what an empty reading means and never claims a failure; a real
 * read failure keeps its own state with the shared failure copy.
 */
import { useCallback, useEffect, useState } from "react";
import { Inbox, RefreshCw, TriangleAlert } from "lucide-react";

import { ConsoleCard } from "@/components/console/ConsoleCard";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import {
  LEARNING_GRAPH_PATH,
  STATS_MISSING,
  STATS_ROWS,
  fetchLearningGraph,
  kindText,
  readFailure,
  statText,
  type LearningCluster,
  type LearningFailure,
  type LearningGraph,
  type LearningNode,
} from "./learning";

type Phase = "loading" | "ready" | "empty" | "error";

/** 诚实空态：空是「没有这类信号」的读数，不是读失败。 */
const EMPTY_HEADLINE = "当前没有带学习信号的节点";
const EMPTY_EXPLAIN =
  "这里统计的是「有学习信号的非内置技能与记忆片段」——由智能体自己沉淀、被教会、或真正被用过的技能，以及关联的记忆片段。列表为空表示当前没有这类信号，不代表页面出错。";

function NodeRow({ node }: { node: LearningNode }) {
  return (
    <tr className="border-b border-border last:border-b-0" data-testid="edlearn-row">
      <td className="min-w-0 px-4 py-2 align-top break-words text-sm" data-testid="edlearn-node-label">
        {node.label ?? "—"}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs" data-testid="edlearn-node-kind">
        {kindText(node.kind)}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs" data-testid="edlearn-node-category">
        {node.category ?? "—"}
      </td>
      <td className="px-4 py-2 align-top text-xs tabular-nums" data-testid="edlearn-node-use">
        {statText(node.useCount)}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs" data-testid="edlearn-node-state">
        {node.state ?? "—"}
      </td>
      <td className="min-w-0 px-4 py-2 align-top break-words text-xs text-muted-foreground" data-testid="edlearn-node-by">
        {node.createdBy ?? "—"}
      </td>
    </tr>
  );
}

function ClusterRow({ cluster }: { cluster: LearningCluster }) {
  return (
    <li
      className="flex min-w-0 items-center justify-between gap-2 border-b border-border py-1.5 text-xs last:border-b-0"
      data-testid="edlearn-cluster"
    >
      <span className="min-w-0 break-words" data-testid="edlearn-cluster-category">
        {cluster.category ?? "—"}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground" data-testid="edlearn-cluster-count">
        {statText(cluster.count)}
      </span>
    </li>
  );
}

export function LearningModulePage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [graph, setGraph] = useState<LearningGraph | null>(null);
  const [failure, setFailure] = useState<LearningFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setPhase("loading");
    setFailure(null);
    fetchLearningGraph()
      .then((g) => {
        if (!alive) return;
        setGraph(g);
        setPhase(g.nodes.length === 0 && g.clusters.length === 0 ? "empty" : "ready");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setGraph(null);
        setFailure(readFailure(err));
        setPhase("error");
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const stats = graph?.stats ?? null;
  const values = stats === null ? STATS_MISSING : STATS_ROWS.map((row) => row.value(stats));

  const statsBody = (
    <div
      className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-3 lg:grid-cols-5"
      data-testid="edlearn-stats"
    >
      {STATS_ROWS.map((row, index) => (
        <div key={row.key} className="flex min-w-0 flex-col gap-0.5">
          <span className="console-sub">{row.label}</span>
          <span className="stat-value stat-value--compact" data-testid="edlearn-stat">
            {values[index]}
          </span>
        </div>
      ))}
    </div>
  );

  const listBody = (() => {
    if (phase === "loading") {
      return (
        <div className="flex min-w-0 flex-col gap-2 px-4 py-4" data-testid="edlearn-loading" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-6 w-full animate-pulse rounded-sm bg-muted" aria-hidden />
          ))}
        </div>
      );
    }
    // 批 14：403/404/401 已在 learning.ts 归到 failureCopy('forbidden')；
  // 权限问题重试没有第二个结果，这一支不给「重新读取」。
  const denied = failure !== null && (failure.status === 401 || failure.status === 403 || failure.status === 404);
  if (phase === "error") {
      return (
        <div className="flex min-w-0 flex-col items-start gap-2 px-4 py-6" data-testid="edlearn-error" role="alert">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words" data-testid="edlearn-error-headline">
              {failure === null ? null : failure.headline}
            </span>
          </div>
          <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="edlearn-error-port">
            {`数据源：${LEARNING_GRAPH_PATH}`}
          </p>
          {failure?.requestId ? (
            <p className="min-w-0 break-all text-xs text-muted-foreground">
              {`请求编号：${failure.requestId}`}
            </p>
          ) : null}
          {denied ? null : (
<button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
            data-testid="edlearn-retry"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            重新读取
          </button>
)}
        </div>
      );
    }
    if (phase === "empty") {
      return (
        <div className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center" data-testid="edlearn-empty">
          <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="min-w-0 break-words text-sm" data-testid="edlearn-empty-headline">
            {EMPTY_HEADLINE}
          </p>
          {/* 首层一句说清「空是什么」，统计口径收进详情：不把定义段铺在空态上。 */}
          <p className="max-w-prose break-words text-xs text-muted-foreground">
            列表为空表示当前没有这类信号，不代表页面出错。
          </p>
          <details className="max-w-prose break-words text-xs text-muted-foreground">
            <summary className="cursor-pointer">统计口径</summary>
            <p className="mt-1" data-testid="edlearn-empty-explain">
              {EMPTY_EXPLAIN}
            </p>
          </details>
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground"
            data-testid="edlearn-reload"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            重新读取
          </button>
        </div>
      );
    }
    const nodes = graph?.nodes ?? [];
    return (
      <div className="w-full min-w-0 overflow-x-auto" data-testid="edlearn-table-wrap">
        {/* min-w-max (not min-w-0): under 375 the columns keep their intrinsic width and
            the scroll happens inside this wrapper; w-full still fills wide viewports. */}
        <table className="w-full min-w-max border-collapse text-left">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-normal">
                名称
              </th>
              <th scope="col" className="px-4 py-2 font-normal" title="平台 kind：skill=技能、memory=记忆，未知码原样显示">
                类型
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                分类
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                使用次数
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                状态
              </th>
              <th scope="col" className="px-4 py-2 font-normal">
                来源
              </th>
            </tr>
          </thead>
          <tbody>
            {nodes.map((node, index) => (
              <NodeRow key={node.id || `node-${index}`} node={node} />
            ))}
          </tbody>
        </table>
      </div>
    );
  })();

  const clusters = graph?.clusters ?? [];

  return (
    <div
      className="flex w-full min-w-0 max-w-full flex-col gap-3"
      data-testid="edlearn-page"
      data-page="learning"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 break-words text-xs text-muted-foreground">
          只读页面：数据来自仪表盘 <code className="console-mono">{LEARNING_GRAPH_PATH}</code>。
          统计的是有学习信号的非内置技能与记忆片段及其关联；技能的增删改不在此页——平台端点存在，但本页没有接入，也不提供写操作。
        </p>
        <button
          type="button"
          onClick={reload}
          disabled={phase === "loading"}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-midground disabled:opacity-60"
          data-testid="edlearn-refresh"
        >
          {phase === "loading" ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          )}
          重新读取
        </button>
      </div>
      <p className="min-w-0 break-words text-xs text-muted-foreground" aria-live="polite" data-testid="edlearn-status-line">
        {phase === "loading"
          ? "正在读取学习图…"
          : phase === "ready"
            ? `已读取 ${nodesCountOf(graph)} 个节点、${edgesCountOf(graph)} 条关联边`
            : phase === "empty"
              ? "读取成功，学习图里没有带学习信号的节点"
              : "这次读取没有成功"}
      </p>
      <ConsoleCard flush label="概览" data-testid="edlearn-stats-card">
        {statsBody}
      </ConsoleCard>
      {phase === "ready" || phase === "empty" ? (
        <ConsoleCard flush label="集群" data-testid="edlearn-clusters-card">
          {clusters.length === 0 ? (
            <p className="min-w-0 break-words px-4 py-3 text-xs text-muted-foreground" data-testid="edlearn-clusters-empty">
              平台没有返回集群条目。
            </p>
          ) : (
            <ul className="flex min-w-0 flex-col px-4 py-2" data-testid="edlearn-clusters">
              {clusters.map((cluster, index) => (
                <ClusterRow key={`${cluster.category ?? "cluster"}-${index}`} cluster={cluster} />
              ))}
            </ul>
          )}
        </ConsoleCard>
      ) : null}
      <ConsoleCard flush label="节点" data-testid="edlearn-nodes-card">
        {listBody}
      </ConsoleCard>
    </div>
  );
}

function nodesCountOf(graph: LearningGraph | null): number {
  return graph?.nodes.length ?? 0;
}

function edgesCountOf(graph: LearningGraph | null): number {
  return graph?.edgeCount ?? 0;
}

export default LearningModulePage;
