// 知识库页四块常驻块位（knowledge-space 1.1 + 1.2）。
//
// 页面回答一个治理问题：这些数字员工能读到什么、谁允许他们读。四块各守一个读口，
// 读口没接时块位照样在屏上、并写明缺的是什么——不隐藏、不留白、也不拿 0 顶。
//
// 块位**自己不发起请求**：spaces / doc-search 两条口的状态取自页面既有的读取台账
// （`useKnwSources`，R61 起三面共用），读一次、多处引用；本视图还没读就写「未读取」，
// 不假装读过也不假装平台未提供。权限边界与记忆条目在控制台根本没有路由（0.1 契约实测
// 404 console.unknown_route），因此恒为「平台未提供」声明。
//
// 1.2 四态互不冒充：
//   · 真空集 — 读口接通、平台返回 0 行：写「真空集」，与「平台未提供」「没有权限」「故障」分文案；
//   · 平台未提供 — 404：写「平台未提供」，不写 0；
//   · 没有权限 — 403：写「没有权限」，不说成平台未提供；
//   · 故障   — 其它失败：写「故障」+ 台账里的人话原因，并给「重试」。
// 两个无路由块没有可重试的目标，故不给重试按钮（点了也只会再得 404）。
// 「重试」是用户显式动作，才发请求；块位渲染本身请求数仍为 0。
import { useState, type ReactNode } from "react";

import { fetchJsonStrict } from "@/lib/fetchJson";

import { DOCUMENTS_URL, SPACES_URL, type LibraryRow, type SpaceTile } from "./knowledge";
import {
  KNM_STATUS_LABEL,
  markKnwLoading,
  settleKnwFail,
  settleKnwOk,
  useKnwSources,
  type KnmRow,
} from "./sourceReads";

export type SpaceBlockKey = "spaces" | "docs" | "grants" | "memory";

type BlockState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; asOf: string | null; count: number | null }
  | { kind: "empty"; asOf: string | null }
  | { kind: "unwired"; reason: string }
  | { kind: "denied"; reason: string }
  | { kind: "auth"; reason: string }
  | { kind: "error"; message: string; reason: string | null };

const STATUS_LABEL: Record<BlockState["kind"], string> = {
  idle: "未读取",
  loading: "读取中",
  ok: "已接入",
  empty: "已确认没有",
  unwired: "还没有接通",
  denied: "没有权限",
  auth: "需重新登录",
  error: "故障",
};

/** 台账一行 → 块位状态。403=没有权限，404=平台未提供，二者不互相冒充；原文只进 title。 */
function stateOf(row: KnmRow | undefined): BlockState {
  if (!row) return { kind: "idle" };
  switch (row.status) {
    case "idle":
      return { kind: "idle" };
    case "loading":
      return { kind: "loading" };
    case "ok":
    case "degraded":
      // 行数为 0 且形状认识 ⇒ 真空集；行数 null（形状不认识）只算已接入，不当 0。
      if (row.rowCount === 0) return { kind: "empty", asOf: row.asOf };
      return { kind: "ok", asOf: row.asOf, count: row.rowCount };
    case "unwired":
      return { kind: "unwired", reason: "这条还没有接通：页面不拿 0 或样例顶替。" };
    case "denied":
      return {
        kind: "denied",
        reason:
          row.statusReason ??
          "当前账号没有读取这条数据的权限：需要管理员授权，不是没有接通。",
      };
    case "needs-auth":
      return {
        kind: "auth",
        reason:
          row.statusReason ??
          "知识服务的登录态已失效：重新登录后刷新即可读取，不需要等研发补上。",
      };
    case "failed":
      return {
        kind: "error",
        message: "这次读取没有成功：不拿 0 或样例顶替。",
        reason: row.statusReason,
      };
  }
}

/** 两个无路由的块：0.1 契约实测都是 404 console.unknown_route，块位必须仍在屏上。 */
const STATIC_UNWIRED: Record<"grants" | "memory", { label: string; port: string; reason: string }> = {
  grants: {
    label: "知识库授权",
    port: "/api/knowledge/grants",
    reason:
      "这条还没有接通：这页没有知识库授权的数据来源。没有数据就不猜，也不写「全员可见」之类的默认结论。",
  },
  memory: {
    label: "记忆条目",
    port: "/api/memory/entries",
    reason:
      "这条还没有接通：这页没有记忆条目的数据来源，因而不列任何条目。",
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
  onRetry,
  children,
}: {
  blockKey: SpaceBlockKey;
  title: string;
  portLabel: string;
  port: string;
  state: BlockState;
  detail?: string | null;
  titleAttr?: string;
  onRetry?: () => void;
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
        title={`数据来源：GET ${port}`}
      >
        数据来源：{portLabel}
      </div>
      <div className="knw5-block-body" data-testid={`knw5-block-body-${blockKey}`}>
        {children}
      </div>
      {detail ? (
        <div className="knw5-block-muted" data-testid={`knw5-block-detail-${blockKey}`}>
          {detail}
        </div>
      ) : null}
      {onRetry ? (
        <button
          type="button"
          className="knw5-block-retry"
          data-testid={`knw5-block-retry-${blockKey}`}
          onClick={onRetry}
        >
          重试
        </button>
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
    case "ok": {
      const head = state.asOf ? `数据已接通，数据截至 ${state.asOf}。` : "数据已接通（回答没有给出采集时刻）。";
      if (state.count === null) return head;
      return `${head} 本次平台返回 ${state.count} 条。`;
    }
    case "empty":
      return state.asOf
        ? `数据已接通，本次平台返回 0 条——已确认没有（不是没有接通，也不是故障），数据截至 ${state.asOf}。`
        : "数据已接通，本次平台返回 0 条——已确认没有（不是没有接通，也不是故障）。";
    case "unwired":
      return state.reason;
    case "denied":
      // 不冒充未接通、真空集或登录态失效：权限问题需要管理员授权，重试无用。
      return state.reason;
    case "auth":
      // 不给「重试」按钮：登录态失效时点重试只会再失败一次，会让人以为是服务坏了。
      return `${state.reason}恢复办法：退出后重新登录控制台（或让管理员刷新知识服务的登录凭据），再回到本页。`;
    case "error":
      return state.reason ? `${state.message} 原因：${state.reason}` : state.message;
  }
}

/**
 * 2.1 知识库瓦片：知识库名 / 库数 / 条目数 / 索引状态 + 与库明细的**同源核对**。
 *
 * 库数取上游真正表示「这个知识库下有几个库」的字段（`readSpaceTiles`），没给就写「—」
 * 并说明缺什么——不拿条目数顶。核对对象是库明细按知识库归行的行数（同一次文档读取的
 * 台账行），两数一致写「一致」，不一致照实写「不一致」，任一侧读不到写「无法核对」，
 * 三种结果都不隐藏。
 */
type Check = "match" | "diff" | "unknown";

function tileCheckOf(tile: SpaceTile, docsCounts: Record<string, number> | null): { check: Check; note: string } {
  if (docsCounts === null) return { check: "unknown", note: "库明细还没有读取，暂时无法核对。" };
  if (tile.libs === null) return { check: "unknown", note: "平台没有给出库数，无法核对。" };
  const seen = docsCounts[tile.id];
  if (seen === undefined) return { check: "unknown", note: "库明细里还没有这个知识库的行，无法核对。" };
  return seen === tile.libs
    ? { check: "match", note: `库明细同源核对：一致（${seen}）。` }
    : { check: "diff", note: `库明细同源核对：不一致——瓦片 ${tile.libs}，库明细 ${seen}。` };
}

function SpaceTiles({ tiles, docsCounts }: { tiles: SpaceTile[]; docsCounts: Record<string, number> | null }): ReactNode {
  return (
    <ul className="knw5-tiles" data-testid="knw5-space-tiles" data-tile-count={tiles.length}>
      {tiles.map((tile) => {
        const { check, note } = tileCheckOf(tile, docsCounts);
        return (
          <li
            key={tile.id || tile.name}
            className="knw5-tile"
            data-testid={`knw5-space-tile-${tile.id || "na"}`}
            data-check={check}
          >
            <div className="knw5-tile-name" data-testid={`knw5-space-tile-name-${tile.id || "na"}`}>
              {tile.name}
            </div>
            <dl className="knw5-tile-kv">
              <div>
                <dt>库数</dt>
                <dd data-testid={`knw5-space-tile-libs-${tile.id || "na"}`} title={tile.libsReason ?? undefined}>
                  {tile.libs === null ? "—" : tile.libs}
                </dd>
              </div>
              <div>
                <dt>条目数</dt>
                <dd data-testid={`knw5-space-tile-entries-${tile.id || "na"}`} title={tile.entriesReason ?? undefined}>
                  {tile.entries}
                </dd>
              </div>
              <div>
                <dt>索引状态</dt>
                <dd data-testid={`knw5-space-tile-status-${tile.id || "na"}`} title={tile.statusReason ?? undefined}>
                  {tile.status}
                </dd>
              </div>
            </dl>
            <div
              className="knw5-tile-check"
              data-testid={`knw5-space-tile-check-${tile.id || "na"}`}
              data-check={check}
            >
              {note}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * knowledge-space 2.2 — 库明细：把文档平台返回按所属知识库归组，五列表格。
 *
 * 归组只认行内自带的所属知识库 id（与 2.1 的归行计数同一处解析），没有 id 的行归到
 * 「未标注知识库」，不猜。`rows === null` 表示回答形状读不出明细：照实声明，
 * 不当作空库。知识库台账里有、文档平台返回里一行也没有的知识库单独列一组并写「空库」——
 * 空库（已确认没有 条）与读失败（整块 error 态、本组件不渲染）是两种不同的说法。
 */
function groupLibrary(rows: LibraryRow[]): { key: string; label: string; rows: LibraryRow[] }[] {
  const groups: { key: string; label: string; rows: LibraryRow[] }[] = [];
  const index = new Map<string, number>();
  for (const row of rows) {
    const key = row.spaceId === "" ? "__unlabeled" : row.spaceId;
    const at = index.get(key);
    if (at === undefined) {
      index.set(key, groups.length);
      groups.push({ key, label: row.spaceLabel, rows: [row] });
    } else {
      groups[at].rows.push(row);
    }
  }
  return groups;
}

const LIB_COLUMNS = ["名称", "来源类型", "条目数", "索引状态", "最近更新"] as const;

function LibraryDetail({ rows, tiles }: { rows: LibraryRow[] | null; tiles: SpaceTile[] | null }): ReactNode {
  if (rows === null) {
    return (
      <p className="knw5-block-muted" data-testid="knw5-lib-unreadable">
        这次回答的形状读不出库明细的行：不当作空库，也不列样例。
      </p>
    );
  }
  const groups = groupLibrary(rows);
  const seen = new Set(groups.map((group) => group.key));
  const empties = (tiles ?? []).filter((tile) => tile.id !== "" && !seen.has(tile.id));
  return (
    <div className="knw5-lib-groups" data-testid="knw5-lib-groups" data-group-count={groups.length + empties.length}>
      {groups.map((group) => (
        <section
          key={group.key}
          className="knw5-lib-group"
          data-testid={`knw5-lib-group-${group.key}`}
          data-row-count={group.rows.length}
        >
          <div className="knw5-lib-group-head">
            <span data-testid={`knw5-lib-group-name-${group.key}`}>{group.label}</span>
            <span className="knw5-block-muted">{group.rows.length} 条</span>
          </div>
          <div
            className="knw5-lib-scroll"
            data-testid={`knw5-lib-scroll-${group.key}`}
            data-scroll="x"
            tabIndex={0}
            aria-label={`${group.label} 库明细表格（容器内横向滚动，分组标题与说明不随表滚动）`}
          >
            <table className="knw5-lib-table">
            <thead>
              <tr>
                {LIB_COLUMNS.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => {
                const key = row.id === "" ? `na-${group.rows.indexOf(row)}` : row.id;
                return (
                  <tr key={key} data-testid={`knw5-lib-row-${key}`}>
                    <td data-testid={`knw5-lib-name-${key}`} title={row.nameReason ?? undefined}>
                      {row.name}
                    </td>
                    <td data-testid={`knw5-lib-kind-${key}`} title={row.kindReason ?? undefined}>
                      {row.kind}
                    </td>
                    <td data-testid={`knw5-lib-scale-${key}`} title={row.scaleReason ?? undefined}>
                      {row.scale}
                    </td>
                    <td data-testid={`knw5-lib-status-${key}`} title={row.statusReason ?? undefined}>
                      {row.status}
                    </td>
                    <td data-testid={`knw5-lib-at-${key}`} title={row.atReason ?? undefined}>
                      {row.at}
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {empties.map((tile) => (
        <section
          key={tile.id}
          className="knw5-lib-group knw5-lib-group-empty"
          data-testid={`knw5-lib-empty-${tile.id}`}
          data-row-count={0}
        >
          <div className="knw5-lib-group-head">
            <span>{tile.name}</span>
            <span className="knw5-block-muted" data-testid={`knw5-lib-empty-note-${tile.id}`}>
              该知识库本次没有文档——空库（不是读取失败）。
            </span>
          </div>
        </section>
      ))}
    </div>
  );
}

const GRANT_COLUMNS = ["知识库", "可读主体", "可写主体", "读取时刻"] as const;

/**
 * knowledge-space 2.3 — 权限边界：逐个已登记的知识库列出可读 / 可写主体与读取时刻。
 *
 * 授权读口在控制台根本没有路由（0.1 契约实测 404），所以三列一律写「平台未提供」，
 * 只在有真实知识库台账时才列出知识库行（不然就是凭空造知识库）。**任何情况下都不写
 * 「全员可见」或其它默认放行结论**：平台未提供的正确表达是「不知道谁有权」，
 * 不是「所有人都有权」。
 */
function PermissionBoundary({ tiles }: { tiles: SpaceTile[] | null }): ReactNode {
  if (tiles === null || tiles.length === 0) {
    return (
      <p className="knw5-block-muted" data-testid="knw5-grant-nospaces">
        知识库台账也还没有可用的知识库行，无法列出权限边界；本块不凭想象补知识库。
      </p>
    );
  }
  return (
    <div
      className="knw5-grant-scroll"
      data-scroll="x"
      tabIndex={0}
      aria-label="权限边界（容器内横向滚动，不撑破页面）"
    >
    <table className="knw5-grant-table" data-testid="knw5-grant-table" data-auth="unwired">
      <thead>
        <tr>
          {GRANT_COLUMNS.map((column) => (
            <th key={column}>{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {tiles.map((tile) => {
          const key = tile.id || `na-${tile.name}`;
          return (
            <tr key={key} data-testid={`knw5-grant-row-${key}`} data-auth="unwired">
              <td data-testid={`knw5-grant-space-${key}`}>{tile.name}</td>
              <td data-testid={`knw5-grant-read-${key}`} title="授权数据还没有接通：不知道谁能读，不等于所有人能读。">
                未知
              </td>
              <td data-testid={`knw5-grant-write-${key}`} title="授权数据还没有接通：不知道谁能写，不等于所有人能写。">
                未知
              </td>
              <td data-testid={`knw5-grant-at-${key}`} title="授权数据还没有接通：没有读取时刻可取。">
                未知
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}

const MEMORY_COLUMNS = ["摘要", "归属员工", "来源会话", "写入时刻"] as const;

/**
 * knowledge-space 2.4 — 记忆条目：摘要 / 归属员工 / 来源会话 / 写入时刻，可按知识库过滤。
 *
 * 控制台没有记忆条目读口（0.1 契约实测 `/api/memory/entries` 404 `console.unknown_route`），
 * 所以这里只把「筛选 + 表头 + 计数口径」这三件事先立起来：
 *   · 筛选项只枚举知识库台账里已登记的知识库，台账没读出来就禁用并说明，不凭想象补知识库；
 *   · 表体只有一行「平台未提供」说明，**不列任何条目、不写「0 条」**——没有平台返回就没有计数；
 *   · 接入后本表只列摘要，正文不在治理页展开（「不展开正文」是口径，不是暂缓）。
 */
function MemoryEntries({ tiles }: { tiles: SpaceTile[] | null }): ReactNode {
  const [scope, setScope] = useState<string>("");
  const spaces = tiles ?? [];
  const scopeLabel = scope ? (spaces.find((tile) => tile.id === scope)?.name ?? scope) : null;
  return (
    <>
      <div className="knw5-memory-filter" role="group" aria-label="按知识库过滤记忆条目">
        <span className="knw5-block-muted">按知识库过滤</span>
        <button
          type="button"
          className="knw5-memory-chip"
          data-testid="knw5-memory-space-all"
          aria-pressed={scope === ""}
          onClick={() => setScope("")}
        >
          全部知识库
        </button>
        {spaces.map((tile) => {
          const key = tile.id || tile.name;
          return (
            <button
              key={key}
              type="button"
              className="knw5-memory-chip"
              data-testid={`knw5-memory-space-${key}`}
              aria-pressed={scope === tile.id}
              onClick={() => setScope(tile.id)}
              title="记忆条目还没有接通：筛选项只枚举已登记知识库，不代表这些知识库下就有记忆。"
            >
              {tile.name}
            </button>
          );
        })}
        {spaces.length === 0 ? (
          <span className="knw5-block-muted" data-testid="knw5-memory-nospaces">
            知识库台账里还没有可用知识库：筛选项不凭想象补。
          </span>
        ) : null}
        <span className="knw5-block-muted knw5-memory-scope" data-testid="knw5-memory-scope">
          {scopeLabel ? `当前范围：${scopeLabel}` : "当前范围：全部知识库"}
        </span>
      </div>
      <table className="knw5-memory-table" data-testid="knw5-memory-table" data-auth="unwired">
        <thead>
          <tr>
            {MEMORY_COLUMNS.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr data-testid="knw5-memory-unwired">
            <td
              colSpan={MEMORY_COLUMNS.length}
              title="记忆条目还没有接通：不知道有哪些条目，不等于零条。"
            >
              未知：这页没有记忆条目的数据来源，本块不列任何条目，也不写零计数。
            </td>
          </tr>
        </tbody>
      </table>
      <p
        className="knw5-block-muted"
        data-testid="knw5-memory-count"
        title="计数口径与平台返回一致：没有平台返回就没有计数，不拿零顶。接入后这里只给条数，正文不在本页展开。"
      >
        条目计数：未知（没有平台返回就没有计数，不拿零顶；接入后只给条数，正文不在本页展开）
      </p>
    </>
  );
}

export function KnowledgeSpaceBlocks(): ReactNode {
  const { rows } = useKnwSources();
  const [pending, setPending] = useState<null | SpaceBlockKey>(null);
  const spacesRow = rows.find((row) => row.id === "spaces");
  const docsRow = rows.find((row) => row.id === "doc-search");
  const spacesState = stateOf(spacesRow);
  const docsState = stateOf(docsRow);

  /** 用户点「重试」才发请求：重读同一条读口，结果照常回写台账。 */
  function retry(key: "spaces" | "docs"): void {
    const [id, url] = key === "spaces" ? (["spaces", SPACES_URL] as const) : (["doc-search", DOCUMENTS_URL] as const);
    setPending(key);
    markKnwLoading(id, url);
    fetchJsonStrict(url)
      .then((body) => settleKnwOk(id, url, body))
      .catch((cause) => settleKnwFail(id, url, cause))
      .finally(() => setPending(null));
  }

  return (
    <div
      className="knw5-blocks"
      data-testid="knw5-blocks"
      data-block-count={4}
      aria-label="知识库四块"
    >
      <Block
        blockKey="spaces"
        title="知识库台账"
        portLabel="知识库登记"
        port="/api/knowledge/spaces"
        state={spacesState}
        detail={spacesRow ? KNM_STATUS_LABEL[spacesRow.status] : null}
        titleAttr={spacesRow?.statusDetail ?? undefined}
        onRetry={spacesState.kind === "error" ? () => retry("spaces") : undefined}
      >
        {bodyOf(spacesState, "这个视图还没有读取知识库台账；发起的请求会记在下方「数据来源与新鲜度」里。")}
        {spacesState.kind === "ok" && spacesRow?.spaceTiles && spacesRow.spaceTiles.length > 0 ? (
          <SpaceTiles tiles={spacesRow.spaceTiles} docsCounts={docsRow?.docCountsBySpace ?? null} />
        ) : null}
      </Block>
      <Block
        blockKey="docs"
        title="库明细"
        portLabel="文档列表"
        port="/api/documents"
        state={docsState}
        detail={docsRow ? KNM_STATUS_LABEL[docsRow.status] : null}
        titleAttr={docsRow?.statusDetail ?? undefined}
        onRetry={docsState.kind === "error" ? () => retry("docs") : undefined}
      >
        {bodyOf(docsState, "这个视图还没有读取文档列表；打开某个知识库或文档面时读取，不在这里另发一次。")}
        {docsState.kind === "ok" || docsState.kind === "empty" ? (
          <LibraryDetail rows={docsRow?.libraryRows ?? null} tiles={spacesRow?.spaceTiles ?? null} />
        ) : null}
      </Block>
      <Block
        blockKey="grants"
        title="权限边界"
        portLabel={STATIC_UNWIRED.grants.label}
        port={STATIC_UNWIRED.grants.port}
        state={{ kind: "unwired", reason: STATIC_UNWIRED.grants.reason }}
      >
        {STATIC_UNWIRED.grants.reason}
        <PermissionBoundary tiles={spacesRow?.spaceTiles ?? null} />
      </Block>
      <Block
        blockKey="memory"
        title="记忆条目"
        portLabel={STATIC_UNWIRED.memory.label}
        port={STATIC_UNWIRED.memory.port}
        state={{ kind: "unwired", reason: STATIC_UNWIRED.memory.reason }}
      >
        {STATIC_UNWIRED.memory.reason}
        <MemoryEntries tiles={spacesRow?.spaceTiles ?? null} />
      </Block>
      {pending ? (
        <span className="knw5-block-muted" data-testid="knw5-block-pending">
          正在重试 {pending === "spaces" ? "知识库台账" : "库明细"}…
        </span>
      ) : null}
    </div>
  );
}
