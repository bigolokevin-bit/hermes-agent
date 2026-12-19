# console-ui-consolidation 设计

## 1. 四份规格的分工

| 规格 | 管什么 | 不管什么 |
|---|---|---|
| `console-visual-hierarchy` | 默认视图只呈现用户的问题；每区域一个主操作与一个默认刷新；空数据/失败不画假结构 | 具体表格如何卡片化 |
| `console-responsive-layout` | 两档宽度（1440 / 375）下的可读性与无遮挡；表格列对应；触控尺寸 | 断点像素值与媒体查询实现 |
| `console-copy-voice` | 状态词只此五类；写能力两词；正文不出现工程术语与原始报错；空态/错误句式 | 具体读口返回什么 |
| `console-a11y-baseline` | 键盘可达、焦点序与视觉序一致、交互目标尺寸、对比度与字号下限、动效降级 | 读屏软件版本差异 |

四条横切条款都只描述**可观察结果**，不写组件结构、状态存放或断点实现；实现路径留在
tasks 与 evidence。

## 2. 缺口 → 批次 → 条款矩阵（22 条）

| # | 缺口 | 批次 | 条款 |
|---|---|---|---|
| P1-1 | 知识库详情 375 右栏约 55px 逐字竖排 | B1 | R-375-1 / R-375-2 |
| P1-2 | 知识库检索 375 表格叠字 | B1 | R-375-2 |
| P1-3 | 待办审批 1440 工具条互相覆盖 | B1 | R-1440-2 / R-OP-1 |
| P1-4 | 平台接入模型页步骤说明被挤成窄柱、默认模型重复渲染 | B1 | R-1440-3 / R-OP-2 |
| P1-5 | 系统健康服务表列错位、复制混入说明列 | B1 | R-1440-1 |
| P1-6 | 工作台近 14 天趋势是无文案骨架（真 0 仍画骨架） | B1 | R-EMPTY-1 / R-EMPTY-2 |
| P2-1 | 运行分析重复刷新与重复空态 | B2 | R-OP-1 / R-EMPTY-3 |
| P2-2 | 发布记录正文暴露接口路径、检查项同色 | B2 | R-COPY-3 / R-A11Y-4 |
| P2-3 | 运行记录动作重复、标题归属不一致 | B2 | R-OP-1 |
| P2-4 | 任务看板今日完成区重复、不可用筛选仍可点 | B2 | R-OP-1 / R-EMPTY-3 |
| P2-5 | 知识库桌面两栏比例失衡、返回链接粘连 | B2 | R-1440-2 |
| P2-6 | 数据源徽章成排挤压首屏 | B2 | R-OP-2 |
| P2-7 | 能力矩阵移动关键列不可发现、红色过量、缩写无释义 | B2 | R-375-2 / R-A11Y-4 |
| P2-8 | 员工配置英文 `revision`、裸数字责任账号、层级不清 | B3 | R-CONFIG-1 / R-COPY-3 |
| P2-9 | 工具与 MCP 中英混排、375 右列硬截断 | B3 | R-COPY-2 / R-375-2 |
| P2-10 | 定时任务说明过长、重读入口重复、孤字换行 | B3 | R-COPY-4 / R-OP-1 |
| P2-11 | 身份/访问空卡过多、缺口说明重复且对比度低 | B3 | R-EMPTY-3 / R-A11Y-4 |
| P2-12 | 375 筛选/诊断占满首屏、主操作不分级 | B2 | R-OP-2 / R-375-3 |
| P2-13 | 待办审批空态三列重量失衡 | B2 | R-EMPTY-3 |
| P2-14 | 系统版本空变更卡过高、375 日期断行、`unknown` 直出 | B3 | R-EMPTY-2 / R-COPY-1 |
| P2-15 | 全局辅助文案 10–11px 且夹带开发日志 | B4 | R-A11Y-3 / R-COPY-3 |
| P2-16 | 工作台 375 元信息行孤立分隔符 | B4 | R-375-4 |
| 新 | 员工证据区 375 直出 `limit must be an integer…`（400 `/agent-api/api/approvals`） | B4 | R-COPY-3 / R-EMPTY-1 |

## 3. 批次、依赖与写域

批次为**串行**（后批依赖前批合入），每批可单派一个 Strata 车道。

| 批 | 内容 | 依赖 | 写域 | 回退条件 |
|---|---|---|---|---|
| B0 | 取证补齐与复现（anomaly 视图 375、员工证据 400 复现、既有无 375 页补档） | 无 | 只写 `docs/_artifacts/ui-usability-walkthrough-20261218/<wave>/`，不碰源码 | 任何一项拿不到 whoami=200 即记「环境阻塞」，不得以旧图代新图 |
| B1 | 6 条 P1 | B0 的对应页取证 | `knowledge/*`（详情/检索）、`approvals/*` 工具条、`capabilities/models/*`、`health/*`、`overview/*` 趋势卡 | 单页 diff 可整体 revert；不得顺带改路由或读口 |
| B2 | 层级与首屏收敛（P2-1/2/3/4/5/6/7/12/13） | B1 合入 | `operations/*`、`work/*`、`knowledge/*` 首屏、`capabilities/matrix/*`、`approvals/*` 空态 | 每页独立提交；DataRead 状态机改动必须保留四态区分 |
| B3 | 配置减法 10→6（P2-8/9/10/11/14） | B2 合入（避免同文件冲突） | `employee-detail/*`、`settings/*`、`tools/*`、`knowledge/*` 文案、`version/*` | 旧 `?sub=` 值必须仍可达；写路径保存与回读不变 |
| B4 | 全站文案与无障碍扫尾（P2-15/16、五态词、字号令牌、触控） | B3 合入 | `web/src/styles/*`、共用组件、各页文案 | 逐文件 revert；不得改数据语义 |

## 4. 关键决策

1. **375 表格二选一**：字段 ≤ 4 且每格短 → 卡片化；否则进横向滚动容器，容器上方常驻
   「可横向查看」提示，且首列冻结。禁止用 `overflow: hidden` 把右列裁掉。
2. **空态与骨架**：请求中允许骨架（带 `aria-busy`）；「已确认没有」渲染文案空态并收敛高度；
   「读取失败」给一句 + 一个重试；「平台未提供」不画控件位。三种不得共用同一段骨架。
3. **主操作**：每屏最多一个实心主按钮；同区域多个动作时，其余降为描边/文字，或收进
   「更多」；窄屏先呈现列表/空态，筛选与诊断默认收起并保留可见开关。
4. **字号四档**：20 / 15 / 13 / 12（页标题 / 卡标题与值 / 标签与 help / 更多信息）；
   辅助说明不低于 12px；正文不出现 10–11px 的成句文案。
5. **配置 10 → 6**：基本资料、权限与访问、工作能力、知识与记忆、通信渠道、费用与用量；
   提案与历史版本移入证据区；旧 `?sub=` 全部重定向到新分类，深链不断。
6. **状态词五类 + 写能力两词**：已确认没有 / 平台未提供 / 读取失败 / 无权限查看 / 直接值；
   可修改 / 仅查看。禁止「真 0、未读到、缺读口、骨架、未接入、写口、回包、上游、BFF」。

## 5. 验收配方（每批必跑）

- 命令：`~/.local/bin/openspec validate --strict 2026-12-19-console-ui-consolidation`
  （写绝对路径，PATH 中的相对路径在本仓根会 127）；web 侧
  `cd web && node_modules/.bin/vitest run <相关测试>`、`node ../scripts/assert-ia.mjs`、
  `npm run check:type-ladder`、`check:surface-tokens`、`check:space-tokens`。
- 截图：登录后先断言 `GET /auth/whoami` 返回 200，再截 1440×900 与 375×812；
  读数需含 `overflowX = documentElement.scrollWidth - clientWidth`，375 必须为 0
  （确需横滚的表按第 4.1 条声明并保留提示）。
- 每批留：命令、exit code、原始计数、截图目录、复测条件（哪条 URL + 哪个 testid）。

## 6. 风险

- 共享工作树可能吞未提交改动：每批提交必须与写文件同批完成，并在提交后回读。
- 375 溢出可能在修一处时于另一处复发：验收按页取 `overflowX`，不按整站单值。
- 文案扫描（禁用词 grep）会命中代码注释与测试夹具：只对渲染文本断言，扫描范围限定
  页面可见串，避免把 `data-testid` 与注释计入。

## 7. 现状核对（2026-12-19，追加）

### 7.1 路由分母：61 与旧口径 56 的 +5
自检（`routes.ts:686-702`，不满足即 throw）：`ROUTE_TABLE.length === 61`、
`CONSOLE_TABS.length === 26`、`TABNAME_ENTRIES.length === 27`、`detail-zone=5`、`view=5`、
`compat-tab=14`、`compat-module=8`、`not-wired=3`、`REDIRECTS.length === 27`、`CONSOLE_MODULES.length === 9`。
61 = 26 tab（25 visible + hidden `knowledge?tab=sources`）+ 5 detail-zone + 5 view + 14 compat-tab +
8 compat-module + 3 not-wired。

旧口径 56 = 22 PRD 可见 tab + 3 operations + 4 detail zone（不含 `DETAIL_TAB` 默认 workbench 行）+
5 view + 5 模块级兼容 + 3 not-wired。差 5 的构成：①hidden `sources` tab 行（+1）；
②`DETAIL_TAB` 默认 workbench 行（+1）；③模块级兼容实际 8 条而非 PRD 五个
（多 `/runs`、`/workflows`、`/work/items/:workflowId`，App-parity，+3）。
文件头注释仍在写 55/60 ⇒ 与自检矛盾，**以 61 为现读真值**，本 change 只记账不改源码。

`grep -o "kind: '[a-z-]*'" web/src/shell/routes.ts | sort | uniq -c`
→ `8 compat-module / 14 compat-tab / 5 detail-zone / 3 not-wired / 27 tab / 5 view`
（27 tab 含文件尾独立导出 `DEMO_ROUTE`，不入表 ⇒ 表内 26）。

### 7.2 22 条现状：15 完成 / 6 部分 / 1 仍复现
完成（15）：P1-1..P1-6（wave4g 批1 实测）、P2-1（`metD-empty-retry` 已删）、
P2-2（`apr5-release-about`，正文无 `/agent-api`）、P2-4（`TasksBoardModulePage.tsx:940`）、
P2-5（`.knv-split` 374/786）、P2-6（`SourceStates` `<details>`）、P2-7（`compactColumns()`）、
P2-13（`LedgerEmpty`）、P2-14（版本页一行）、P2-16（`ov5-facts`）。
部分（6）：P2-3（标题归属/失败态重试）、P2-8（责任账号仍裸数字、层级未核）、
P2-9（卡片化已交付，中文名主线未核）、P2-11（全站辅助文案未扫）、
P2-12（单一主操作分级未做，展开后三按钮并存）、P2-15（字号未抬至 12px，只抬色）。
仍复现（1）：P2-10——`modules/cron/CronModulePage.tsx:495` 页头长句工程口径、
`:462` 与 `:506` 双「重新读取」入口。
（本表曾误写 17/4/1，按逐条复核纠正；15 与 tasks 勾选数一致。）

代码锚点均在 HEAD `87eb92f23a` 命中，故「完成」不是报告宣称而是现读在位。

### 7.3 截图代次缺口（覆盖 ≠ 截图张数）
现网代次 = b6 源码（`3777598208..HEAD -- web/` 零 diff，entry `assets/index-w75tSxLF.js`）。
截图停在 b6 之前、需重拍的页面：access(4e)、cron(4b)、knowledge-retrieval(4b)、runs(4b)、
work-board/work-item/workbench(4b)、system-defaults(4e)、system-version(4g)、
capabilities-models(4g)、knowledge(b3)、tasks-board(b3)、matrix(b5)、identity-roles(b5)、
operations-releases(b4)、capabilities-tools(b4)、approvals(主图 b2)。
只有 `screens` 旧代次（无任何 wave 重拍）：approvals-history、approvals-pending、
capabilities-skills、employees-list、employees-matrix、identity-people、knowledge-spaces、
overview-usage、system-events、work-runs、workflows。
无 1440：员工详情 `zone=tasks|runs|evidence`（只有 375 open）、not-wired 三页。
无专属截图：5 条 view 深链（`system?tab=events&view=anomaly`、`identity&view=admins`、
`approvals&view=mine|release`、`work&view=cron`）。
`readings.json` 不含 entry/build 字段 ⇒ 代次只能按 wave 报告 + 目录归属判定。

### 7.4 未证实/不定责
员工证据区 `400 /agent-api/api/approvals` + 可见串 `limit must be an integer between 1 and 1…`：
只在 `wave4g-open` 首次捕获，**归因（调用方参数 vs 服务端校验）未证实**，本 change 不定责、
不改后端，只要求界面不直出原始报错（R-COPY-3）。

### 7.5 派工含义
已交付的 17 条不重派。可立即单派的活是：3.4（P2-10，一处一文件）、2.1 剩余、2.7 剩余、
3.1（配置减法）、4.1/4.3（全站文案与无障碍）；B0 截图缺口另派 Strata 并行补，不等不重拍。
串行依赖不变：3.4/2.1/2.7 可并行（写域不交叠），3.1 在其后，4.x 最后。

## 8. PC 优先验收矩阵（61 路由 × 三态）

主视口 **1440×900 / 1920×1080**，复核 **1366×768**；移动端 375×812 后排（tasks §6）。
三态定义：**实测**＝当前 web 代次（HEAD `87eb92f23a` 与部署 `3777598208` 的 web 面等同）
已有该视口截图并判读过；**历史**＝只有早于当前代次的截图（b6 之前或 `screens`），
结论不可当现状；**待核**＝无该视口截图，或存在但未判读。

**1920×1080 与 1366×768 当前 0 张实测截图 ⇒ 全表两列均为「待核」，由 tasks PC-0 批补，B0 首修见 PC-1。**
下表「1440」列即 1440×900 现状。

### 8.1 可见页签 / 详情区 / 深链 / 未接线（26 + 5 + 5 + 3 = 39）

| 路由 | 面 | 1440 | 说明 |
|---|---|---|---|
| `#/overview` | overview/duty | 历史 | overview 最新 b2 |
| `#/overview?tab=usage` | overview/usage | 历史 | screens |
| `#/employees` | employees/list | 历史 | screens |
| `#/employees?tab=matrix` | employees/matrix | 历史 | screens；matrix 页 b5 |
| `#/work` | work/board | 历史 | 4b |
| `#/work?tab=runs` | work/runs | 历史 | screens |
| `#/approvals` | approvals/pending | 历史 | b2 主图 |
| `#/approvals?tab=history` | approvals/history | **实测** | B0 重拍，h1 待办审批、「共 16 行」 |
| `#/operations` | operations/runs | **实测** | b6，overflowX=0 |
| `#/operations?tab=analytics` | operations/analytics | 历史 | b2 |
| `#/operations?tab=releases` | operations/releases | **实测** | B0 重拍，h2 对外上线/配置发布审批 |
| `#/identity` | identity/people | 历史 | screens |
| `#/identity?tab=departments` | identity/departments | 历史 | 1440 仅 screens；375 有 open |
| `#/identity?tab=roles` | identity/roles | 历史 | b5 |
| `#/knowledge` | knowledge/spaces | 历史 | b3 |
| `#/knowledge?tab=sources` | knowledge/sources（hidden） | 待核 | 无任何截图 |
| `#/knowledge?tab=retrieval` | knowledge/retrieval | 历史 | 4b |
| `#/knowledge?tab=evidence` | knowledge/evidence | 历史 | 1440 仅 screens；375 有 open |
| `#/capabilities` | capabilities/skills | 历史 | screens |
| `#/capabilities?tab=tools` | capabilities/tools | 历史 | b4 |
| `#/capabilities?tab=models` | capabilities/models | 历史 | 4g |
| `#/capabilities?tab=channels` | capabilities/channels | 历史 | screens；375 有 open |
| `#/system` | system/health | **实测** | b6，6 列 drift=0 |
| `#/system?tab=defaults` | system/defaults | 历史 | 4e |
| `#/system?tab=version` | system/version | 历史 | 4g |
| `#/system?tab=events` | system/events | 历史 | screens |
| `#/employees/:id`（默认） | detail/workbench | 历史 | workbench 4b |
| `…/config` | detail zone | 历史 | 4e（375 有 open） |
| `…/tasks` | detail zone | 待核 | 仅 375 open，无 1440 |
| `…/runs` | detail zone | 待核 | 仅 375 open，无 1440 |
| `…/evidence` | detail zone | 待核 | 仅 375 open，无 1440；含 B0 的 400 |
| `#/identity?tab=people&view=admins` | view 深链 | 待核 | 无专属截图 |
| `#/approvals?tab=pending&view=mine` | view 深链 | 待核 | 无专属截图 |
| `#/approvals?tab=pending&view=release` | view 深链 | 待核 | 无专属截图 |
| `#/work?tab=board&view=cron` | view 深链 | 待核 | 无专属截图（`#/cron` 另有 4b 档） |
| `#/system?tab=events&view=anomaly` | view 深链 | **实测（脱节）** | 落 `data-page=audit` 未进异常视图；真入口 `?anomaly=1` 为空态 |
| `#/calendar` | not-wired | 待核 | 仅 375 open |
| `#/integrations` | not-wired | 待核 | 仅 375 open |
| `#/forms` | not-wired | 待核 | 仅 375 open |

### 8.2 兼容别名（14 compat-tab + 8 compat-module = 22）

别名一律「落到目标页后按目标页判状态」，本身不单独出图；此处标注目标页当前态。

| 路由 | 目标 | 1440 |
|---|---|---|
| `#/knowledge?tab=scope` | spaces | 历史 |
| `#/knowledge?tab=ingest` | sources | 待核 |
| `#/knowledge?tab=search` | retrieval | 历史 |
| `#/knowledge?tab=citations` | evidence | 历史 |
| `#/identity?tab=tenant` | people | 历史 |
| `#/identity?tab=admins` | people/admins | 待核 |
| `#/identity?tab=binding` | people | 历史 |
| `#/identity?tab=checks` | people | 历史 |
| `#/approvals?tab=mine` | pending/mine | 待核 |
| `#/approvals?tab=release` | pending/release | 待核 |
| `#/approvals?tab=policy` | pending | 历史 |
| `#/work?tab=cron` | board/cron | 待核 |
| `#/system?tab=security` | events | 历史 |
| `#/system?tab=retention` | events | 历史 |
| `#/metrics` | overview/usage | 历史 |
| `#/sessions` | employees/list | 历史 |
| `#/org` | identity/departments | 历史 |
| `#/access` | identity/roles | 历史 |
| `#/audit` | system/events | 历史 |
| `#/runs` | work/runs | 历史 |
| `#/workflows` | work/board | 历史 |
| `#/work/items/:workflowId` | work/board | 历史 |

小计：实测 **5**（含 1 条实测脱节）、历史 **40**、待核 **16**；合 61 行。
（计数法：8.1 的 39 行 = 实测 5 / 历史 23 / 待核 11；8.2 的 22 行 = 历史 17 / 待核 5。）

## 9. PC 版式判据（R-PC-1..9，规格见 `specs/console-responsive-layout`）

不以「无横溢」代替判断。每条判据都要在 1440×900 与 1920×1080 逐页判一次：

1. **列宽与留白**（R-PC-1）：1920 下主内容列上限 1600px、两侧留白均分；表格不因容器
   变宽而出现 >240px 的空列拉伸；正文段落等效行宽 900–1100px，不铺满整屏。
2. **首屏高度**（R-PC-2）：1440×900 与 1366×768 首屏（900/768px 高）内，主内容与
   主操作可见；页面级纵向滚动仅由数据量触发，不由说明文本堆叠触发。
3. **三档无横滚**（R-PC-3）：1440/1920/1366 横向滚动为 0；确需横滚须声明式
   （带可见提示 + 首列冻结），不得出现隐形溢出。
4. **层级**（R-PC-4）：页标题 20px / 区块标题 15px / 正文 13px / 辅助 12px 四档；
   同一语义级不得出现两种字号；区块标题不与页标题同号。
5. **间距**（R-PC-5）：8pt 网格（8/16/24/32）；卡内边距 16–20px、卡间距 16px、
   区块间距 32px；禁卡套卡。
6. **表格**（R-PC-6）：表头与数据行共用同一列定义；数值列右对齐、文本列左对齐；
   操作列独立最右，不与说明文案同列；单列宽 ≥120px，不足则改列内容或转卡片。
7. **操作可达性**（R-PC-7）：每屏一个实心主按钮；同区域刷新只一个；工具条不与
   页标题/表头重叠；折叠控件展开后不得遮挡首个数据行。
8. **请求参数**（R-PC-8）：前端请求参数须在服务端声明的范围内（`limit` 1–100），
   越界即视为缺陷；错误面显示人话，不直出服务端 message。
9. **深链落点**（R-PC-9）：`routes.ts` 登记的每条深链必须落到其声明视图；登记与实现
   不一致即缺陷（`view=anomaly` 案例）。

## 10. B0 首修（PC-1）：已确认问题的第一修复批

依据两轮取证：`TMP/ui-b0-proof-20261219.md`（首次）与 `TMP/ui-pc-b0-20261219.md`
（PC 全站复核，`TMP/ui-pc-b0/readings.json` 92 条 + 81 PNG）。两轮读数一致。

### 10.1 员工审批 `limit` 越界（两处调用点 + 文案）

现读：`GET /agent-api/api/approvals?status=all&limit=200` →
`400 {"code":"request.invalid_query","message":"limit must be an integer between 1 and 100"}`。
命中位置：**员工工作台区 ×2 视口**（1440/1920）与**员工证据区 ×2 视口**，共 4 处 4xx；
证据区另把该英文串逐字显示在正文。

两处调用点：

| # | 位置 | 现参数 | 处置 |
|---|---|---|---|
| 1 | `EmployeeDetailModulePage.tsx:4447` `ApprovalsZone` 的 `useOne('/agent-api/api/approvals?status=all&limit=200')` | 200 | 改 ≤100（与 `matrix.ts:196` 的 `limit=100` 同口径） |
| 2 | `EmployeeDetailModulePage.tsx:1683` 与 `EmployeeDetailWorkbench.tsx:677` 的 `fetchApprovalsEvidence(200)`（helper 默认 100，`duty/api.ts:240`） | 200 | 改 ≤100，并在 helper 处统一常量 |

文案：`EmployeeDetailModulePage.tsx:4556` 与 `:4558` 声称「本页单页上限按请求口径为 200 条」⇒
改与实际口径一致（≤100，超出去审批队列查看）。

约束：不改后端/API 上限；读取失败显示人话，**不得**落成 0、空集或「已确认没有」。

### 10.2 异常视图深链脱节

`routes.ts:281` 登记 `#/system?tab=events&view=anomaly`，但 `AuditEventsModulePage.tsx:752-759`
只认 `anomaly=1`（组件 chip 亦发 `/audit?anomaly=1`）⇒ `view=anomaly` 落 `data-page="audit"`
（h1 系统与审计、15 条审计事件）。

接受方案：把 `view=anomaly` 映射到 `anomaly=1`，**保留**旧 `?anomaly=1` 深链；
不新增路由条目，路由总数与自检 61 不变。

注意：B0/PC-B0 的 readings 中**没有 anomaly 专属 tag**（首轮只记到落到 `audit` 页面）。
故本项实现验收以源码映射 + 现网登录态实拍为准，见 10.3。

### 10.3 验收与测试要求（PC-1）

- 单测：两处审批请求 `limit` ≤100；`view=anomaly` 与 `anomaly=1` 均渲染异常视图
  （`data-page="audit-anomaly"`）；错误面断言不含 `limit must be an integer` 原文。
- 现网（`/auth/whoami=200` 前置，登录态）：1440×900 + 1920×1080 打开员工工作台与证据区，
  4xx 计数 0；两种异常深链均落异常视图；1366×768 抽查一次。
- 若运行证据与源码预期不一致（例 `view=cron` 疑似同类脱节，B0 观察未确证），
  证据里记「不确定/待复核」，**不做假验收**。

两项均只在前端参数/映射与文案层收口；归属（调用方 vs 服务端校验）不影响本批处置，
但不在本 change 定责。异常面「没有分类能力」是否预期，留产品口径。
