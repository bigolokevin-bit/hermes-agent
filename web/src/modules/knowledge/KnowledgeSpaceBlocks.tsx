// 知识空间页四块常驻块位（knowledge-space 1.1）。
//
// 页面回答一个治理问题：这些数字员工能读到什么、谁允许他们读。四块各守一个读口，
// 读口没接时块位照样在屏上、并写明缺的是什么——不隐藏、不留白、也不拿 0 顶。
//
// 块位**自己不发起请求**：spaces / doc-search 两条口的状态取自页面既有的读取台账
// （`useKnwSources`，R61 起三面共用），读一次、多处引用；本视图还没读就写「未读取」，
// 不假装读过也不假装缺读口。权限边界与记忆条目在控制台根本没有路由（0.1 契约实测
// 404 console.unknown_route），因此恒为「缺读口」声明。
//
// 1.1 只建块位与状态区；2.1–2.4 把各块内容接进来。
import type { ReactNode } from "react";

import { KNM_STATUS_LABEL, useKnwSources, type KnmRow } from "./sourceReads";

export type SpaceBlockKey = "spaces" | "docs" | "grants" | "memory";

type BlockState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; asOf: string | null }
  | { kind: "unwired"; reason: string }
  | { kind: "error"; message: string };

const STATUS_LABEL: Record<BlockState["kind"], string> = {
  idle: "未读取",
  loading: "读取中",
  ok: "已接入",
  unwired: "缺读口",
  error: "故障",
};

/** 台账一行 → 块位状态。403 与 404 同写「缺读口」（反枚举），原文只进 title。 */
function stateOf(row: KnmRow | undefined): BlockState {
  if (!row) return { kind: "idle" };
  switch (row.status) {
    case "idle":
      return { kind: "idle" };
    case "loading":
      return { kind: "loading" };
    case "ok":
    case "degraded":
      return { kind: "ok", asOf: row.asOf };
    case "unwired":
      return { kind: "unwired", reason: "这条读口没有接通：页面不拿 0 或样例顶替。" };
    case "failed":
      return { kind: "error", message: "这次读取没有成功：不拿 0 或样例顶替。" };
  }
}

/** 两个无路由的块：0.1 契约实测都是 404 console.unknown_route，块位必须仍在屏上。 */
const STATIC_UNWIRED: Record<"grants" | "memory", { label: string; port: string; reason: string }> = {
  grants: {
    label: "空间授权",
    port: "/api/knowledge/grants",
    reason:
      "控制台没有空间授权读口（这条读口尚未接入）。接入前本块只声明缺读口，不写「全员可见」之类的默认结论。",
  },
  memory: {
    label: "记忆条目",
    port: "/api/memory/entries",
    reason:
      "控制台没有记忆条目读口（这条读口尚未接入）。接入前本块只声明缺读口，不列任何条目。",
  },
};

function Block({
  blockKey,
  title,
  portLabel,
  port,
  state,
  detail,
  titleAttr,
  children,
}: {
  blockKey: SpaceBlockKey;
  title: string;
  portLabel: string;
  port: string;
  state: BlockState;
  detail?: string | null;
  titleAttr?: string;
  children: ReactNode;
}): ReactNode {
  return (
    <section
      className="knw5-block"
      data-testid={`knw5-block-${blockKey}`}
      data-state={state.kind}
      data-block={blockKey}
      aria-label={title}
      title={titleAttr}
    >
      <div className="knw5-block-head">
        <span className="knw5-block-title">{title}</span>
        <span
          className="knw5-block-status"
          data-testid={`knw5-block-status-${blockKey}`}
          data-status={state.kind}
        >
          {STATUS_LABEL[state.kind]}
        </span>
      </div>
      <div
        className="knw5-block-port"
        data-testid={`knw5-block-port-${blockKey}`}
        data-port={port}
        title={`读口：GET ${port}`}
      >
        读口：{portLabel}
      </div>
      <div className="knw5-block-body" data-testid={`knw5-block-body-${blockKey}`}>
        {children}
      </div>
      {detail ? (
        <div className="knw5-block-muted" data-testid={`knw5-block-detail-${blockKey}`}>
          {detail}
        </div>
      ) : null}
    </section>
  );
}

function bodyOf(state: BlockState, idleNote: string): ReactNode {
  switch (state.kind) {
    case "idle":
      return idleNote;
    case "loading":
      return "正在读取…";
    case "ok":
      return state.asOf ? `读口已接通，数据截至 ${state.asOf}。` : "读口已接通（回答没有给出采集时刻）。";
    case "unwired":
      return state.reason;
    case "error":
      return state.message;
  }
}

export function KnowledgeSpaceBlocks(): ReactNode {
  const { rows } = useKnwSources();
  const spacesRow = rows.find((row) => row.id === "spaces");
  const docsRow = rows.find((row) => row.id === "doc-search");
  const spacesState = stateOf(spacesRow);
  const docsState = stateOf(docsRow);

  return (
    <div
      className="knw5-blocks"
      data-testid="knw5-blocks"
      data-block-count={4}
      aria-label="知识空间四块"
    >
      <Block
        blockKey="spaces"
        title="空间台账"
        portLabel="空间登记"
        port="/api/knowledge/spaces"
        state={spacesState}
        detail={spacesRow ? KNM_STATUS_LABEL[spacesRow.status] : null}
        titleAttr={spacesRow?.statusDetail ?? undefined}
      >
        {bodyOf(spacesState, "这个视图还没有读取空间台账；发起的请求会记在下方「数据来源与新鲜度」里。")}
      </Block>
      <Block
        blockKey="docs"
        title="库明细"
        portLabel="文档列表"
        port="/api/documents"
        state={docsState}
        detail={docsRow ? KNM_STATUS_LABEL[docsRow.status] : null}
        titleAttr={docsRow?.statusDetail ?? undefined}
      >
        {bodyOf(docsState, "这个视图还没有读取文档列表；打开某个空间或文档面时读取，不在这里另发一次。")}
      </Block>
      <Block
        blockKey="grants"
        title="权限边界"
        portLabel={STATIC_UNWIRED.grants.label}
        port={STATIC_UNWIRED.grants.port}
        state={{ kind: "unwired", reason: STATIC_UNWIRED.grants.reason }}
      >
        {STATIC_UNWIRED.grants.reason}
      </Block>
      <Block
        blockKey="memory"
        title="记忆条目"
        portLabel={STATIC_UNWIRED.memory.label}
        port={STATIC_UNWIRED.memory.port}
        state={{ kind: "unwired", reason: STATIC_UNWIRED.memory.reason }}
      >
        {STATIC_UNWIRED.memory.reason}
      </Block>
    </div>
  );
}
