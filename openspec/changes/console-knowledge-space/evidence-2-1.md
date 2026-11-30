# 证据 2.1 — 空间瓦片（空间名 / 库数 / 条目数 / 索引状态 + 同源核对）

日期：2026-11-30　change：console-knowledge-space

任务原文：`2.1 空间 tile：空间名、库数、条目数、索引状态；tile 库数与库明细行数同源核对（M，依赖 1.1、空间读口）`

## 一、落在哪

- 瓦片挂在 1.1 建好的「空间台账」块体内（`KnowledgeSpaceBlocks.tsx` 的 spaces 块），**不新开读口、不新发请求**：数据取自读取台账 `sourceReads` 里 spaces 行在 `settleKnwOk` 时解析好的 `spaceTiles`，以及与库明细块同源（同一次文档读取）的 `docCountsBySpace`。
- 台账新增两个字段（`sourceReads.ts`）：`spaceTiles: SpaceTile[] | null`（只有 spaces 行填）、`docCountsBySpace: Record<string, number> | null`（documents 两口填）；`idle / loading / failed` 一律清成 null，不把上一轮数据留在屏上。

## 二、四个字段的口径

| 字段 | 取法 | 缺字段时 |
|---|---|---|
| 空间名 | 空间行 `name / spaceName / displayName…`（沿用 `spaceOf`） | 「—」+ 原因「上游没有给出这个空间叫什么」 |
| 库数 | 上游 `libraryCount / library_count / libCount / lib_count / kbCount / kb_count / knowledgeCount / knowledge_count / collectionCount / collection_count` 逐个探 | `—` + 原因「上游没有给出这个空间下的库数」；**不拿条目数顶、不写 0** |
| 条目数 | 空间自己的文档/条目计数（与空间列表同一解析，真 0 写 0） | 「—」+ 原因 |
| 索引状态 | 空间状态人话（`spaceStatusLabel`） | 「待核实」+ 原因「上游没有给出空间状态」 |

## 三、同源核对（tile 库数 vs 库明细行数）

- 对照量：库明细台账行 `docCountsBySpace[空间 id]`（同一次文档读取，按行内空间 id 归行）。
- 三种结果都上屏、且都带机器可判属性 `data-check`：
  - `match` —— 「库明细同源核对：一致（N）。」
  - `diff` —— 「库明细同源核对：不一致——瓦片 X，库明细 Y。」（不遮掩）
  - `unknown` —— 「库明细还没有读取 / 上游没有给出库数 / 库明细里还没有这个空间的行，无法核对。」（三种原因各一句）
- 诚实边界：两数不同量纲（库数=上游声明的库个数；核对对象=库明细按空间归行行数）。本 change 只做**同源呈现与差异暴露**，不替上游改写任一数字，也不在两者不等时择一冒充。

## 四、机器可判属性

- 容器 `knw5-space-tiles`（`data-tile-count`）
- 每张瓦片 `knw5-space-tile-<id>`（`data-check`）
- 字段 `knw5-space-tile-name-<id>` / `-libs-` / `-entries-` / `-status-`（缺字段原因只进 `title`）
- 核对行 `knw5-space-tile-check-<id>`（`data-check`）

## 五、测试（`knowledge.space-blocks.test.tsx` 新增 3 例，共 9 例）

1. 两空间瓦片：名 / 库数 3 / 条目数含 12 / 索引状态非空；第二空间无库数字段 → 「—」+ title 含「没有给出」。
2. 一致与不一致：同源 3 行 → `data-check=match`、文案含「一致」；把库数改成 9 → `diff`、文案含「不一致」「9」「3」。
3. 库明细未读 → `data-check=unknown`、文案含「无法核对」（不冒充一致）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 323 passed**（1.2 的 320 + 新增 3）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime **23:04**），entry **`assets/index-BJ0x4mN0.js`**；9122 `/` = 200 且引同一 entry、`/assets/index-BJ0x4mN0.js` = 200。

## 七、诚实登记

- 本环境 spaces 读口因 BFF 侧 Bisheng 登录态缺失返 404（0.1 归因），页面实时只能看到「缺读口」；瓦片的真值渲染与同源核对由台账注入的真回包形状单测覆盖（`libraryCount` 等字段名按契约别名逐个探，任一生效即可）。
- 375 档瓦片换行与横向溢出验证留 3.1。
