# 拍记 · 文档登记表上屏「解析状态」（2026-12-04 02:4x–03:0x）

## 问题（不可信读数）
BFF 已把上游 `GET /api/v1/knowledge/file_list/{id}` 的解析码（1 处理中 / 2 解析成功 / 3 解析失败 / 4 重建中 / 5 排队 / 6 超 24h 未解析 / 7 内容违规）解成每行 `parseStatus` 与 `parseStatusSource`，但只有上传面板用了它。文档登记表五列里那一列「状态」是**库级** `state`，文档行没有 → 恒「待核实／上游未提供状态」。上游已判「解析失败」的文档，屏上只说「待核实」，用户无从重试。

## 改法（只动前端读面，BFF 一行未改）
- `web/src/modules/knowledge/knowledge.ts`
  - `KnowledgeRow` 增 `parseStatus: number | null` / `parseStatusHint: string | null`（与 `DocRow` 同口径）。
  - `readRowOf`（L816 起的返回）从 `parseStatus/parse_status/parseStatusCode/parse_status_code/fileStatus/file_status` 取数值并 `Math.trunc`；读不出 → `null` + 「上游没有给出这份文档的解析状态」。**不把 `row.status` 当解析码**（那是库级状态字符串，`docOf` 里混读同一键只因文档行没有库级 state，此处刻意不混）。
- `web/src/modules/knowledge/KnowledgeModulePage.tsx`
  - `RowTable` 表头末列「解析状态」；单元格 `row.parseStatus === null ? "列表未返回" : parseStatusText(row.parseStatus)`，hint 走 `<Reason>`。复用 `knowledgeUpload.ts` 的 `PARSE_STATUS_COPY`（1..7 中文已在），不新增文案表、不新增 CSS/内联样式（避开字阶与内联 style 棘轮）。

## 测试
新增 `web/src/modules/knowledge/knowledge.documents.parse-status.test.tsx`（jsdom + MemoryRouter + mock `fetchJsonStrict`）：
1. 表头含「解析状态」。
2. `parseStatus: 3` 行该格「解析失败」，同行库级「状态」格**不**出现「解析失败」（证明两列不同源）。
3. 无任何状态字段的行该格「列表未返回」+ hint「上游没有给出这份文档的解析状态」。
4. 上游 500 → tbody 无行，且不出现「解析成功」（不假 0、不假绿）。

实测：`npx vitest run src/modules/knowledge/knowledge.documents.parse-status.test.tsx` → 1 file / 2 tests passed。

## 门禁与并发备注
- `npx vitest run src`：**4 failed files / 6 failed tests / 4951 passed**。相对基线（3 files / 5 tests：font-scale、inline-style-ratchet、scrollbar-utility 三件 CSS 棘轮）新增的 1 例是 `knowledge.upload.test.tsx > ④ 上传成功后重拉文件级读口…`，属**另一条并发车道的未提交改动**（02:51:08/02:50:44/02:51:59 实时在改 `KnowledgeUploadPanel.tsx`、`knowledgeUpload.ts`、`knowledge.upload.test.tsx`），不是本拍引入。
- `npx tsc --noEmit -p tsconfig.app.json` 同一时刻红 1 条：`knowledge.upload.test.tsx(80,7) 'doc' is declared but its value is never read`（TS6133），同属该并发车道未完成状态；本拍三个文件本身无类型错（加 `parseStatus` 字段前 tsc 已通过，红例均为其文件）。
- `node scripts/lint-fake-success.mjs` → `violations: []`, `ok: true`。
- 处理：不改他人未提交文件（避免撤销在途工作）；提交只 `git add` 本拍三件，等该车道落盘后复跑 tsc 再作最终结论。

## 生效语义
- 上游给码 → 屏上逐行说人话（解析失败/排队/超 24h 未解析…）+ 悬停理由。
- 上游没给 → 「列表未返回」，绝不冒充「解析成功」或「待核实」之外的猜测。
