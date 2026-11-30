# 2.4 记忆条目：四列表头 · 按空间过滤 · 缺读口不写 0 条

日期：2026-12-01 ｜ 任务：`2.4 记忆条目：摘要 / 归属员工 / 来源会话 / 写入时刻，可按空间过滤；计数与回包一致，不展开正文（M，依赖 1.1、记忆条目读口）`

## 一、读口现状（0.1 已实测，本拍复核口径）

| 路径 | 结果 | 性质 |
|---|---|---|
| `/api/memory/entries` | 404 `console.unknown_route` | BFF 无此路由＝真缺读口 |
| `/api/memories` | 404 `console.unknown_route` | 同上 |
| 员工侧 `version.memoryScope{employeeScope,retentionDays}` | 有字段 | 是「记忆范围」配置，不是逐条记忆 |

结论：本环境没有任何逐条记忆读口，`2.4` 只能是「筛选 + 表头 + 计数口径」三件事先立起来，
其余按缺读口声明。**接真读口属跨仓跨 lane（BFF 加路由），本 change 不做**；接后只换数据源，
表头、筛选、兜底口径不变。

## 二、落地（`web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx` + `knowledge.css`）

- `MEMORY_COLUMNS = ["摘要", "归属员工", "来源会话", "写入时刻"]`，与任务原文四列逐字一致。
- `MemoryEntries({ tiles })` 挂在「记忆条目」块体内，块状态沿用 1.1/1.2 的 `unwired` 声明：
  - **按空间过滤**：用按钮 chips（`knw5-memory-space-all` + 每空间 `knw5-memory-space-<id>`，`aria-pressed` 标记当前选中），
    **不用 `<select>`**——`KnowledgeModulePage.test.tsx` 有「零写入口」契约（页面内不得出现
    `form[method=post]` / `textarea` / `select`），首版用 select 被打红，改 chips 后转绿。
  - 筛选项**只枚举空间台账里已登记的空间**（`spacesRow.spaceTiles`）；台账没读出来时只留「全部空间」，
    并写 `knw5-memory-nospaces`「空间台账里还没有可用空间：筛选项不凭想象补。」
  - 范围提示 `knw5-memory-scope`：「当前范围：全部空间 / <空间名>」。
  - 表体：`knw5-memory-table[data-auth="unwired"]`，thead 四列，tbody **只有一行** `knw5-memory-unwired`
    「未接入：控制台没有记忆条目读口，本块不列任何条目，也不写零计数。」——不造条目行、不写 0。
  - 计数：`knw5-memory-count`「条目计数：未接入（没有回包就没有计数，不拿零顶；接入后只给条数，正文不在本页展开）」
    ——把「计数与回包一致」「不展开正文」两条口径写在明面上。
- CSS：`.knw5-memory-table` 并入 `.knw5-lib-table` / `.knw5-grant-table` 共用样式（窄表、tabular-nums），
  新增 `.knw5-memory-filter` / `.knw5-memory-chip`（含 `[aria-pressed="true"]` 选中态）。
- 硬约束遵守：块位**不新开读口**（不 fetch 任何 URL，仅读台账 `useKnwSources` 的 `spaceTiles`）；
  可见文案无工程词（不含 `/api/`、GET、状态码），真实路径只进 `data-port`/`title`；
  且**可见文案不含「0 条」字样**——页面有「不出现 0 条/0 篇/0 个/0 项」的反假零契约
  （`knowledge.filters.counts.test.tsx` 全页正则），首版写「不写『0 条』」即被该闸打红，改「零计数 / 不拿零顶」。

## 三、机器可判属性

| testid | 属性 | 含义 |
|---|---|---|
| `knw5-block-memory` | `data-state="unwired"` | 块位恒缺读口，不冒充已接入 |
| `knw5-block-port-memory` | `data-port="/api/memory/entries"` | 真实路径只在此属性与 title |
| `knw5-memory-space-all` / `knw5-memory-space-<id>` | `aria-pressed` | 当前空间范围（按钮 chips） |
| `knw5-memory-nospaces` | 文本 | 台账未读时不补空间 |
| `knw5-memory-table` | `data-auth="unwired"` | 表头在、表体无条目 |
| `knw5-memory-unwired` | 文本 | 「不列任何条目，也不写零计数」 |
| `knw5-memory-count` | 文本 | 计数口径：没有回包就没有计数 |

## 四、测试（`knowledge.space-blocks.test.tsx` +3 例）

1. 有台账：四列表头逐字、tbody 仅 1 行、`aria-pressed` 初始在「全部空间」、chips 逐空间列名、
   页面内无 `select`/`textarea`、计数写「没有回包就没有计数」、块态 `unwired`。
2. 按空间过滤：点「合同空间」→ 范围变「当前范围：合同空间」、该 chip `aria-pressed=true`、
   「全部空间」转 false、表体仍只 1 行；点回「全部空间」复原。
3. 台账未读：无空间 chip、`knw5-memory-nospaces` 含「不凭想象补」、表头与缺读口计数照常在场。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（project references 空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 333 tests passed**（2.3 的 330 + 3）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 2026-12-01 00:04），
  entry **`assets/index-cXzZ6Cm8.js`** + css **`assets/index-lsZO16Vn.css`**；
  9122 `/` = **200** 且引用同一 entry，entry/css 取回均 **200**；
  `.knw5-memory-chip` 落在懒加载 `KnowledgeModulePage-Dm-TN7Mo.css`（grep 命中 1 处）。

## 六、诚实登记

- 本环境记忆读口不存在（404 `console.unknown_route`），故页面实况恒为「缺读口」，
  真值渲染与「计数与回包一致」只能由台账注入单测覆盖，**没有真回包读数**可给。
- 筛选的可用空间列表来自空间台账；本环境空间台账因 BFF 侧 Bisheng 登录态缺失同样 404，
  所以实况下 chips 只有「全部空间」+ `knw5-memory-nospaces`。
- 「不展开正文」是口径（接入后只列摘要），不是本拍暂缓。
- 375 档排版与横向溢出验证留 3.1。
