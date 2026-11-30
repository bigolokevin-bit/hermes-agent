# 证据 1.1 — 四块常驻块位与状态区

日期：2026-11-30　change：console-knowledge-space

任务原文：`1.1 知识空间页建立四块常驻块位（空间 / 库明细 / 权限边界 / 记忆条目），每块自带状态区，读口未接时不是隐藏而是声明（M）`

## 一、落点

新增 `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx`，挂在知识空间页 **spaces 分组的列表视图**（`spaceId === ""` 分支，位于空间表之前）：`data-testid="knw5-blocks"`、`data-block-count="4"`。

`TAB_ORDER` 仍四项（spaces / ingest / retrieval / evidence），未增删分组——符合 0.2 的接口约束。

## 二、四块与读口

| 块 | 标题 | 读口（`data-port`） | 本环境状态来源 |
|---|---|---|---|
| `spaces` | 空间台账 | `/api/knowledge/spaces` | 页面既有读取台账（`useKnwSources` 的 `spaces` 行） |
| `docs` | 库明细 | `/api/documents` | 同一台账的 `doc-search` 行 |
| `grants` | 权限边界 | `/api/knowledge/grants` | 无路由（0.1 契约：404 `console.unknown_route`）⇒ 恒「缺读口」声明 |
| `memory` | 记忆条目 | `/api/memory/entries` | 同上 |

**块位自己不发起请求**：spaces / doc-search 两行状态取自 R61 起三面共用的读取台账，一次读取多处引用。本页既有的「零额外请求」回归断言（如 `KnowledgeModulePage.test.tsx` 的 deep-link 用例、`knowledge.filters.counts.test.tsx` 的本地筛选用例）在本拍全绿，可作为「没多打一次上游」的机器证据。

## 三、状态区（三态不互相冒充）

| 台账状态 | 块 `data-state` | 状态词 | 块体 |
|---|---|---|---|
| `idle` | `idle` | 未读取 | 「这个视图还没有读取…；发起的请求会记在下方『数据来源与新鲜度』里。」 |
| `loading` | `loading` | 读取中 | 「正在读取…」 |
| `ok` / `degraded` | `ok` | 已接入 | 「读口已接通，数据截至 <采集时刻>。」（没有采集时刻时明说） |
| `unwired`（403/404） | `unwired` | 缺读口 | 「这条读口没有接通：页面不拿 0 或样例顶替。」 |
| `failed`（5xx 等） | `error` | 故障 | 「这次读取没有成功：不拿 0 或样例顶替。」 |

无路由两块恒为 `unwired`，块体写明「控制台没有空间授权读口（这条读口尚未接入）。接入前本块只声明缺读口，不写『全员可见』之类的默认结论。」/ 记忆条目同形，并明写「不列任何条目」。

**可见文案里不出现接口路径、状态码或英文路由名**（页面既有契约「uses no engineering copy」）；路径只进 `data-port` 属性与 `title`，供排查与机器判据。

## 四、机器可判属性

- 容器：`knw5-blocks`（`data-block-count="4"`）
- 每块：`knw5-block-<key>`（`data-state` / `data-block`）、`knw5-block-status-<key>`（`data-status`）、`knw5-block-port-<key>`（`data-port`）、`knw5-block-body-<key>`

## 五、测试

新增 `web/src/modules/knowledge/knowledge.space-blocks.test.tsx`（jsdom + createRoot，驱动台账而非网络）三例：

1. 四块都在屏上：spaces 已接入给采集时刻、docs 未读取（说明不另发一次）、grants/memory 缺读口并各写各的边界。
2. 空间读口 404 → 缺读口（原文只进 title），文档块照常已接入——逐块分陈。
3. 文档 5xx → 故障，四块一个不少，不冒充缺读口也不冒充真零。

`node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 317 tests passed**（全部既有用例零改动通过，新增 3 例）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 22:27），entry **`assets/index-D9v7rc2H.js`**。
- 9122 对账：`/` **200** 且引同一 entry；`/assets/index-D9v7rc2H.js` **200**。

## 七、诚实登记

- 本拍只建块位与状态区，**各块内容（空间 tile、库明细分组、权限边界表、记忆条目表）尚未接入**，属 2.1–2.4；块位当前在已接通时只给采集时刻，不给计数（2.1 起给真数并与库明细行数同源核对）。
- 本环境实况：spaces 与 documents 两条口当前因 BFF 侧 Bisheng 登录态缺失而 404（0.1 已归因），故页面上两块显示「缺读口」而非「已接入」；grants / memory 无路由，恒「缺读口」。
- 375 档的块位换行与横向溢出验证留 3.1（两档截图）。
