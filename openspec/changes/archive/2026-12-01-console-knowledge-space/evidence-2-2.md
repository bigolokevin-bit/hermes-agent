# knowledge-space 2.2 — 库明细（按空间归组 · 五列 · 空库与读失败分陈）

任务原文：`2.2 库明细：按空间归组，列名称 / 来源类型 / 条目数 / 索引状态 / 最近更新；空库与读失败分陈（M，依赖 2.1、库明细读口）`

## 一、落点与硬约束

- 落点：`web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx` 的 **库明细** 块（`knw5-block-docs`）块体内，1.1/1.2 的三态状态区之下。
- **不新开读口**：行数据来自台账 `sourceReads.ts` 的 `doc-search` 行（全库文档读），本组件渲染请求数仍为 0；点「重试」才请求，沿用 1.2 的 `knw5-block-retry-docs`。
- 可见文案不出现工程词（无 `/api/`、无 `GET`、无状态码）；真实路径只进 `data-port` 与 `title`。

## 二、五列口径（都落在 `knowledge.ts` 的 `readLibraryRows`，单点派生）

| 列 | 取什么 | 缺字段怎么写 |
|---|---|---|
| 名称 | 文档行的文件名/标题（与 `docOf` 同一解析链） | 「—」+ title 写「上游没有给出这份文档叫什么」 |
| 来源类型 | 文档类型人话（`docTypeLabel`：PDF / Word 文档 / 表格 / 其他类型…） | 「—」+ title 原因 |
| 条目数 | 上游给的分块/词数/条目数（`chunkCount`/`chunk_count`/`chunks`/`wordCount`/`word_count`/`itemCount`/`item_count`） | 「—」+ title「上游没有给出这条明细的条目数（分块/词数）」；**不拿文件大小顶「条目数」** |
| 索引状态 | `status/state/indexStatus/index_status/syncStatus/sync_status` → `statusLabel` 人话（正常/处理中/不可用/草稿/待核实） | 「待核实」+ title「上游没有给出这条明细的索引状态」 |
| 最近更新 | 文档时间解析（`syncMomentOf` → `momentOf`，含 `updatedAt/updated_at` 等别名，BJT 到分） | 「—」+ title 原因 |

归属空间：行内自带 id（`spaceId/space_id/knowledgeId/knowledge_id/knowledgeSpaceId/knowledge_space_id`，与 2.1 的 `countDocsBySpace` **共用同一个 `docSpaceIdOf`**，保证归行计数与归组结果同源）；没有 id 的行归「未标注空间」，不猜归属。

## 三、按空间归组

- 组顺序 = 首次出现顺序；组头显示空间标签与「N 条」（`data-row-count`）。
- 组头标签取行内 `spaceName/space_name`，没有则「空间 · 短码」，两者都没有「未标注空间」（`docOf` 既有规则）。
- 容器 `knw5-lib-groups` 带 `data-group-count`。

## 四、空库与读失败分陈（本 task 的核心判据）

| 情况 | 屏上 | 机器属性 |
|---|---|---|
| 空间台账里有、文档回包该空间 0 行 | `knw5-lib-empty-<空间 id>` 组头写「该空间本次没有文档——空库（不是读取失败）」 | `data-row-count="0"` |
| 整条文档读失败 | **不渲染任何组**；块位走 1.2 的 `error` 态，写「这次读取没有成功…原因：…」 | `knw5-block-docs[data-state="error"]` |
| 回包形状读不出行数组 | `knw5-lib-unreadable`「这次回答的形状读不出库明细的行：不当作空库，也不列样例」 | 无 `knw5-lib-groups`、无 `knw5-lib-empty-*` |
| 读成功且 0 行（整块） | 块位 1.2 `empty` 态「真空集」，组区仍按空间台账列空库组 | `knw5-block-docs[data-state="empty"]` |

## 五、测试（`knowledge.space-blocks.test.tsx` 新增 describe，4 例）

1. 三行文档（两条 spaceId=1、一条无 spaceId）→ `data-group-count="2"`、group-1 `data-row-count="2"`、`__unlabeled` 组 1 条且组名「未标注空间」；表头五列逐字；`d_a` 名称/PDF/「5 条」/正常/时间非「—」；`d_b` 条目数「—」+ title 含「没有给出」、状态「处理中」。
2. spaces 台账有 id=3 但文档 0 行 → `knw5-lib-empty-3` 存在、note 含「空库」「不是读取失败」；有文档的 id=1 不出空库块。
3. 回包 `{asOf, meta:{note}}` → `knw5-lib-unreadable` 含「不当作空库」，且无任何 `knw5-lib-empty-*`。
4. 文档读 503 → 块 `data-state="error"`、块体含「这次读取没有成功」、无 `knw5-lib-groups`、块体不含「空库」。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（root 为 project references 空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 327 passed**（2.1 的 323 + 4）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime **Nov 30 23:25**），entry **`assets/index-CBwtIK7L.js`**；9122 `/` = 200 且引同一 entry，entry = 200。

## 七、诚实登记

- 本环境 `spaces` 与 `documents` 两个读口仍 404（0.1 已归因：BFF 侧 Bisheng 登录态缺失），所以库明细块**实时只显示「缺读口」**，不渲染任何组；五列真值渲染由台账注入的单测覆盖，未拿样例冒充真读数。
- 上游目前没有「空间内库清单」端点，本块的最细粒度就是文档行按空间归组；空间瓦片上的「库数」（2.1）与本块的行数是两个量纲，只做同源呈现与差异暴露（`data-check`），不替上游改数。
- 375 档组内表格的容器内滚动与无横向溢出留 3.1 实测。
