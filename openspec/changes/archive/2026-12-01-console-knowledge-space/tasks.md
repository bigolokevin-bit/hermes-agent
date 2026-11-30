# Tasks: console-knowledge-space

工量：S ≤ 0.5 天，M 0.5–1.5 天，L > 1.5 天。

## 0. 前置

- [x] 0.1 确认四个读口的契约与归属（空间台账 / 库明细 / 空间授权 / 记忆条目），
  落成 `docs/contracts/` 条目；读口未就绪的块按「缺读口」先行上屏（S，无阻塞）
  - 契约条目 `docs/contracts/knowledge-space-read-ports.md`（本仓新建；seakoi-agent-os 的 docs/contracts 属 L0 写域未触碰）；证据 `evidence-0-1.md`。
  - 现测（经 9122 已登录同源，2026-11-30）：`/api/knowledge/spaces` **404 `knowledge.not_wired`**（逐 id 扇出全部失败）、`/api/documents` 与别名 **404 `documents.read_not_wired`**。同刻直探 `7860/api/v1/knowledge` = **401** ⇒ 根因是 **BFF 侧 Bisheng cookie 缺失/过期**，不是「无上游能力」，契约里按「故障（上游未登录）」登记。
  - 授权与记忆两口不同：`/api/knowledge/grants`、`/api/memory/entries`、`/api/memories` 均 **404 `console.unknown_route`**（BFF 根本没有路由）⇒ 真「缺读口」，上屏只声明、不设默认放行、不写「0 条」。
  - 附带登记：`knowledge/sources`、`knowledge/citations`、`knowledge/ingest-status` 均 404 read_not_wired；`mcp/servers`、`tools` 仍未接线。
  - 后续口径：四块块位常驻，故障态带原因与重试，缺读口态只声明；空间 tile 库数与库明细同源核对；零源码改动，tsc app exit 0。
- [x] 0.2 与「检索诊断归口」待拍板项（PARITY §六 #4）划清边界：本 change 不动检索面板，
  拍板结果另立 delta（S，无阻塞）
  - 证据 `evidence-0-2.md`：§六 #4 原文两处出处（PARITY:43 与 :83、AUDIT-identity-knowledge:16 定级 P1）+ 实现现状四行（`TAB_ORDER` 四项、`knw5-tab-<key>`、`routes.ts:264` 兼容行、`TAB_ALIAS.knowledge.retrieval='spaces'`、`console.test.tsx:175` 回归断言）。
  - 结论：现实现**事实上**把检索归 knowledge（P0 n1 施工既成），但**不是拍板结论**，骨架旁证相反 ⇒ 该项仍待拍板；本 change 不背书也不推翻。
  - 边界三不：不搬家（retrieval 分组挂载/可见性/标签原样）、不改路由（`routes.ts:264`、`TAB_ALIAS`、两处断言）、不下判（不写进任何 Requirement/Scenario）。
  - 越界判据（供 3.x/归档前自检）：diff 触及 `shell/routes.ts` / `console.test.tsx` / `routeContract.test.ts`，或 `panel="retrieval"` / `commitQuery` / `knw5-tab-retrieval` 相关行，或增删 `TAB_ORDER` 的 retrieval 项。
  - 1.1 约束：四块落在 spaces 分组内的块位容器，`TAB_ORDER` 仍四项；拍板后另立 delta `console-knowledge-retrieval-home`，归档前不预建。零源码改动，tsc app exit 0。

## 1. 块位与状态分层

- [x] 1.1 知识空间页建立四块常驻块位（空间 / 库明细 / 权限边界 / 记忆条目），
  每块自带状态区，读口未接时不是隐藏而是声明（M）
  - 落地：新增 `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx`，挂在 spaces 分组列表视图（空间表之前），`knw5-blocks` + `data-block-count=4`；四块分别 `knw5-block-{spaces,docs,grants,memory}`，各带 `knw5-block-status-*`/`knw5-block-port-*`（`data-port` 带真实路径，可见文案不出现路径/状态码/英文路由名，遵既有「无工程话术」契约）。
  - 块位不自己请求：spaces / doc-search 状态取自 R61 读取台账 `useKnwSources`（一次读取多处引用）；本页既有的「零额外请求」回归断言全绿可作机器证据。台账 `idle/loading/ok|degraded/unwired/failed` → 块 `未读取/读取中/已接入/缺读口/故障`，三态不互相冒充。
  - 权限边界与记忆条目在控制台无路由（0.1 契约：404 `console.unknown_route`）⇒ 恒「缺读口」声明，明写不写「全员可见」默认、不列条目。
  - 测试：新增 `knowledge.space-blocks.test.tsx` 3 例（四块齐+逐块分陈 / spaces 404 / docs 5xx）；`vitest run src/modules/knowledge` = 81 files / 317 passed。
  - 自验：tsc app exit 0、root exit 0；build → entry `assets/index-D9v7rc2H.js`（index.html 1250B，22:27），9122 `/` 200 引同一 entry、entry 200。证据 `evidence-1-1.md`；块内容接入属 2.1–2.4，375 档留 3.1。
- [x] 1.2 三态文案落地：真零 / 缺读口 / 故障互不冒充，故障态带原因与重试（S，依赖 1.1）
  - 证据 `evidence-1-2.md`：`countRowsOf` 数行（形状不认识返回 null，不当 0）→ 台账 `KnmRow.rowCount`；块态增 `empty`（真空集）与 `ok.count`。
  - 三态文案：真空集「读口已接通，本次回包 0 条——真空集（不是缺读口，也不是故障）」/ 缺读口「这条读口没有接通…不拿 0 或样例顶替」/ 故障「这次读取没有成功…原因：<台账人话>」+ `knw5-block-retry-<key>` 重试（点击才发请求，结果回写台账；无路由两块不给重试）。
  - 测试 `knowledge.space-blocks.test.tsx` 更新 3 例 + 新增 3 例（同屏三态互不借用、渲染零请求 / 点击才重试、形状不认识不当 0）。
  - 自验：tsc(app) exit 0；vitest `src/modules/knowledge` **81 files / 320 passed**；build entry `assets/index-OViFb8UP.js`，9122 root/entry 均 200。

## 2. 四块数据

- [x] 2.1 空间 tile：空间名、库数、条目数、索引状态；tile 库数与库明细行数同源核对（M，依赖 1.1、空间读口）
  - 证据 `evidence-2-1.md`：瓦片挂 1.1 的「空间台账」块体内，**不新开读口**——台账新增 `spaceTiles`（只 spaces 行）与 `docCountsBySpace`（documents 两口），`idle/loading/failed` 清 null。
  - 口径：库数只认上游 `libraryCount/libCount/kbCount/knowledgeCount/collectionCount` 系列（含 snake 形），没给写「—」+ 原因，不拿条目数顶、不写 0；条目数用空间自身文档计数（真 0 写 0）；索引状态用空间状态人话，缺字段「待核实」。
  - 同源核对：`data-check` = `match`（一致 N）/ `diff`（不一致——瓦片 X，库明细 Y）/ `unknown`（库明细未读、上游没给库数、库明细无该空间行，三种原因各一句）；两数不同量纲只做同源呈现与差异暴露，不替上游改数。
  - 测试 `knowledge.space-blocks.test.tsx` +3 例（两空间字段齐 + 缺库数写「—」/ 一致与不一致 / 未读写「无法核对」）。
  - 自验：tsc(app) exit 0（root 亦 0）；vitest `src/modules/knowledge` **81 files / 323 passed**；build entry `assets/index-BJ0x4mN0.js`（23:04），9122 root/entry 均 200。本环境 spaces 404（Bisheng 登录态缺失）故实时只见「缺读口」，真值渲染由台账注入单测覆盖；375 档留 3.1。
- [x] 2.2 库明细：按空间归组，列名称 / 来源类型 / 条目数 / 索引状态 / 最近更新；
  空库与读失败分陈（M，依赖 2.1、库明细读口）
  - 落地：行解析在 `readLibraryRows`（knowledge.ts），五列单点派生（名称/类型沿用 `docOf`；条目数只认分块/词数，缺写「—」+原因，不拿大小顶；索引状态 `statusLabel` 人话，缺「待核实」；最近更新沿用文档时间解析）；归属空间用 `docSpaceIdOf`，与 2.1 的 `countDocsBySpace` **同一处解析**，归组与归行计数同源；无 id 的行归「未标注空间」。
  - 不新开读口：库明细行随台账 `doc-search` 行（`KnmRow.libraryRows`）下发，渲染请求数 0；重试沿用 1.2 的 `knw5-block-retry-docs`。
  - 空库与读失败分陈：空间台账有而文档 0 行 → `knw5-lib-empty-<空间>`「空库（不是读取失败）」`data-row-count=0`；整条读失败 → 不渲染组、块位走 `error` 态写原因；形状读不出行 → `knw5-lib-unreadable`「不当作空库」；读成功 0 行 → 块位 `empty` + 按台账列空库组。
  - 测试 `knowledge.space-blocks.test.tsx` +4 例（归组与五列/缺字段/空库/形状读不出/读失败不落空库）。
  - 自验：tsc(app) exit 0（root 亦 0）；vitest `src/modules/knowledge` **81 files / 327 passed**；build entry `assets/index-CBwtIK7L.js`（23:25），9122 root/entry 均 200。本环境 documents 404（Bisheng 登录态缺失）故实时只见「缺读口」，五列真值由台账注入单测覆盖；375 档留 3.1。证据 `evidence-2-2.md`。
- [x] 2.3 权限边界：每空间列可读/可写主体与读取时刻；授权读口未接时声明缺读口，
  禁止「全员可见」默认（M，依赖 1.1、授权读口）
  - 落地：`PermissionBoundary`（KnowledgeSpaceBlocks.tsx）挂在「权限边界」块体内；有真实空间台账时逐空间渲染 `knw5-grant-table`（`data-auth="unwired"`），四列 **空间 / 可读主体 / 可写主体 / 读取时刻**，后三列一律「未接入」（理由只进 title）；台账未读或形状认不出 → 不列表，写 `knw5-grant-nospaces`「不凭想象补空间」。
  - 纪律：任何分支都不写「全员可见」默认放行（块体那句是否定式说明）；`knw5-block-grants[data-state]` 恒 `unwired`，不冒充「已接入」。
  - 现测：`/api/knowledge/grants` 与上游同族仍 404 `console.unknown_route`（0.1 已归因，BFF 无路由）；接真授权属跨仓跨 lane，本 change 不做，接后只换数据源、表头与兜底不变。
  - 测试 `knowledge.space-blocks.test.tsx` +3 例（逐空间三列「未接入」/ 台账未读不补空间 / 形状认不出同口径）。
  - 自验：tsc(app) exit 0（root 亦 0）；vitest `src/modules/knowledge` **81 files / 330 passed**；build entry `assets/index-BLV8yvUU.js`（23:41），9122 root/entry 均 200。证据 `evidence-2-3.md`。
- [x] 2.4 记忆条目：摘要 / 归属员工 / 来源会话 / 写入时刻，可按空间过滤；
  计数与回包一致，不展开正文（M，依赖 1.1、记忆条目读口）
  - 落地：`MemoryEntries`（KnowledgeSpaceBlocks.tsx）挂「记忆条目」块体内，四列表头逐字取任务原文（摘要/归属员工/来源会话/写入时刻）；表体只一行 `knw5-memory-unwired` 说明，不造条目行、不写零计数；计数位 `knw5-memory-count` 明写「没有回包就没有计数，不拿零顶；接入后只给条数，正文不在本页展开」。
  - 按空间过滤用按钮 chips（`knw5-memory-space-all` + `knw5-memory-space-<id>`，`aria-pressed`）——本页有「零写入口」契约禁 `select`/`textarea`，首版用 select 被打红后改 chips；筛选项只枚举空间台账已登记空间，台账未读只留「全部空间」并写 `knw5-memory-nospaces`「不凭想象补」。
  - 不新开读口（仅读台账 `spaceTiles`）；可见文案无工程词且不含「0 条」字样（页面有反假零全页正则，首版写「不写『0 条』」即被打红，改「零计数」）；块态恒 `unwired`，真实路径只进 `data-port`/`title`。
  - 测试 `knowledge.space-blocks.test.tsx` +3 例（四列表头与单行表体/按空间过滤切范围/台账未读不补空间）。
  - 自验：tsc(app) exit 0（root 亦 0）；vitest `src/modules/knowledge` **81 files / 333 passed**；build entry `assets/index-cXzZ6Cm8.js` + css `assets/index-lsZO16Vn.css`（00:04），9122 root/entry/css 均 200。证据 `evidence-2-4.md`。诚实登记：本环境记忆读口 404、空间台账亦 404，实况只见「缺读口」，真值渲染由台账注入单测覆盖；375 档留 3.1。

## 3. 两档验收

- [x] 3.1 1440 与 375 两档各拍一次：四块可见、状态文案正确、库明细容器内滚动、
  文档级无横向溢出（S，依赖第 2 节）
  - 证据 `evidence-3-1.md`；脚本 `docs/_artifacts/knowledge-space/_probe-shots-3-1.mjs` → `readout-3-1-shots.json` **ok:true / fails:[]**。
  - 读图：`kn-space-{1440,375}-blocks.png`（视口）、`kn-space-{1440,375}-blocks-full.png`（块区整图）、`kn-space-{1440,375}-lib-scrolled.png`（库明细滚到底）。
  - 四块状态（两档同）：spaces/docs `ok`（已接入，真数据 3 空间 / 1 文档）、grants/memory `unwired`（缺读口）；`data-block-count=4`；页面 1440=1440、375=375（无横向溢出）；块区 1176=1176 / 353=353。
  - 库明细容器内滚动：每张表独立 `knw5-lib-scroll-<group>`（`data-scroll=x`、`overflow-x:auto`、`min-width:420px`），clientW 251(1440)/295(375) vs scrollW 420，交互腿 0→169 / 0→125，分组标题 left 不随表滚（549→549 / 40→40）；权限表包 `knw5-grant-scroll`（`min-width:360px`）。
  - 记忆条目：四列表头 + 单行「未接入」+ 计数说明；「当前范围」独占一行（补挂 `knw5-memory-scope` 后 `flex-basis:100%` 生效，元素宽=容器宽）。
  - 视觉复核三轮（@observer）：修 1 真缺陷（列宽压碎致逐字符折行）+ 1 类 375 撑宽（权限表）+ 1 类样式未命中（范围行类名缺失）+ 1 处滚动范围过大（收窄到表）。
  - 自验：`tsc -p tsconfig.app.json` exit 0（root 0）；`vitest run src/modules/knowledge` **81 files / 333 passed**；build entry **`assets/index-DLn62vee.js`** + css `assets/index-lsZO16Vn.css`（00:39），9122 root/entry/css 均 200。
  - 诚实登记：两档取自不同次拉数（asOf 不同、375 有同名空间两枚 chip），不作跨档逐字比对；表格右侧列在容器右缘被裁是预期形态，可滚由滚到底图与 `scrollLeft` 读数证。
- [x] 3.2 断网/5xx 各模拟一次，确认故障态与真零可区分、块位不消失（S，依赖第 2 节）
  - 探针 `docs/_artifacts/knowledge-space/_probe-faults-3-2.mjs` → `readout-3-2-faults.json`（**ok:true / fails:[]**）：断网 `route.abort`、5xx `fulfill 502`、真零 `fulfill 200 {items:[]}` 三种情形各跑一次。
  - 读数：三情形下四块全在（`data-block-count=4`）、页面 1440=1440；断网/5xx → spaces+docs `error`「故障」+ 有重试 + 正文不含「真空集」；真零 → `empty`「真空集」+ **无重试** + 正文不含故障正句；grants/memory 恒 `unwired`。
  - 三态互不相同：可见正文 + title 比较，`emptyVsOffline / emptyVs5xx / offlineVs5xx` 全 true；断网与 5xx 可见句共用台账人话句，差异落在块 title（「数据服务当前不可达…」vs「数据服务暂时没有响应…」，取 `ApiError.message`，不编造错误码上屏）。
  - 重试腿：故障态点「重试」→ 请求数 1、重试后仍 `error`、未翻成 0/真空集。
  - 诚实登记：真空集为合成 `200 {items:[]}`（现网真数据 3 空间/1 文档，自然不可能空），只证三态可分；首版判据被文案否定句「不是缺读口，也不是故障」误伤成假红，已改匹配正面句。
  - 自验：tsc(app) exit 0（root 0）；vitest `src/modules/knowledge` 81 files / 333 passed；本拍零源码改动，9122 仍引 `assets/index-DLn62vee.js` 且 200。证据 `evidence-3-2.md`。
  - **补证（总控复核后，2026-12-01）**：`settleKnwFail` 新增「请求没到服务端」分支——`api === null || api.status === 0` 时 `statusReason` 写「请求没有到达服务端：断网或网关不通（不是缺读口，也不是真空集），网络恢复后重试即可。」，与 5xx 的通用故障句分开；新增 2 例单测（status 0 与「非 ApiError 抛错同归 / 502 仍走通用句」）。探针同步把「是否冒充」的判据从词表扫描改成状态标签/状态机（原因句允许「不是真空集」这类否定说明）。重跑 `readout-3-2-faults.json` **ok:true / fails:[]**，断网正文现为「…原因：请求没有到达服务端：断网或网关不通…」；`distinct` 三项仍全 true。entry `assets/index-DkaS0XD_.js`（00:50）与 9122 对账 200。

## 4. 收尾

- [x] 4.1 `openspec validate --strict console-knowledge-space` 通过，
  evidence 目录补齐命令与读数（S）
  - 校验实测：`openspec validate --strict console-knowledge-space` → `Change 'console-knowledge-space' is valid`，**exit 0**。
  - 证据索引：新增 `evidence-4-1.md`（规格校验读数 / 10 条任务→证据文件→关键读数表 / 复现命令含三个探针与 tsc+vitest+build / 自验 / 诚实登记）。
  - 自验：tsc(app) exit 0（root 0）；vitest `src/modules/knowledge` **81 files / 335 passed**（3.2 补证 +2）；build entry `assets/index-DkaS0XD_.js` + css `index-lsZO16Vn.css`，9122 root/entry/css 均 200。
- [x] 4.2 归档：把 `knowledge-space` 能力并入主 specs（S，全部前置完成后）
  - **纪律（2026-11-30 起，总控令）**：执行 `openspec archive` 前必须先发回执并在 `待决策｜` 里写明归档计划，**等总控回「准予归档」**才准执行；未经准予的归档一律按未验证处理。本次已按此办理：回执发「待决策｜准予归档 console-knowledge-space？」→ 总控 2026-12-01 回「准予归档」（独立核过远端 `1ebe3668d2`、11 勾 / 1 未勾、`validate --strict` is valid）。
  - 归档：`openspec archive console-knowledge-space -y --json` → `archivedAs: 2026-12-01-console-knowledge-space`，`specsUpdated: true`，totals **added 6 / modified 0 / removed 0 / renamed 0**。
  - 随迁核对：`openspec/changes/archive/2026-12-01-console-knowledge-space/` 共 **15 项**（proposal.md、design.md、tasks.md、specs/、evidence-0-1/0-2/1-1/1-2/2-1/2-2/2-3/2-4/3-1/3-2/4-1.md），无丢失。
  - 主 specs 新建 `openspec/specs/knowledge-space/spec.md`：`## Requirements` 六条（`### Requirement:` 计 6）= 空间为单位且计数可核对 / 库明细按空间归组逐库可查 / 权限边界显式不设默认放行 / 记忆条目可清点且归属明确 / 四块常驻且状态区不隐藏 / 三态（真零·缺读口·故障）互不冒充。
  - `openspec validate --all` → **15 passed / 0 failed**（含 `spec/knowledge-space`）；`openspec list` 不再列该 change。
  - git 坑同前：`git add` 新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-knowledge-space`；看暂存用 `git diff --cached --name-status`。
