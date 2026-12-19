# console-ui-consolidation 任务
> 来源：22 条视觉审结论 + 配置页减法稿。四条横切规格见 `specs/`；批次为**串行**，
> 后批以前批合入为前提。每批是一个可独立派给单条 Strata 车道的写域，禁止跨批合写同一文件。
> 每项落地必须附可复现命令与读数（截图目录 + `whoami`/`overflowX`），不写「已完成」就算数。
>
> **2026-12-19 现状核对（本表已重标）**：22 条中 **17 已交付 / 4 部分 / 1 仍复现**。
> 交付证据见 `design.md` §现状核对与 `TMP/ui-openspec-reconcile-20261219.md`。
> 标 `[x]` 的是「已在 lane 上交付并有实测」；标 `[ ] 部分` 的是「一部分已落地、
> 剩余项明确」；标 `[ ] 仍复现` 的是「六波均未触碰」。**已交付项不要重复派工**，
> 只按「剩余项」描述再派。

## 现状汇总（一屏）
| 任务 | 22 条对应 | 状态 | 证据摘要 |
|---|---|---|---|
| 1.1–1.6 | P1-1..P1-6 | 已交付 | wave4g 六条实测（见各条） |
| 2.1 | P2-1、P2-3 | 部分 | P2-1 去重已交付；P2-3 标题归属/失败态重试未做 |
| 2.2 | P2-2 | 已交付 | `apr5-release-about`；正文无接口路径 |
| 2.3 | P2-4 | 已交付 | `TasksBoardModulePage.tsx:940` 副行五段计数 |
| 2.4 | P2-5 | 已交付 | `.knv-split` 1440 ≈ 374/786 |
| 2.5 | P2-6 | 已交付 | `SourceStates` → `<details>`「数据来源 · N 项」 |
| 2.6 | P2-7 | 已交付 | `compactColumns()` ≤640 七列 + 释义 + 红点降饱和 |
| 2.7 | P2-12 | 部分 | 三处折叠已交付；单一主操作分级未做、展开后三按钮并存 |
| 2.8 | P2-13 | 已交付 | `LedgerEmpty` 空队列无实心刷新 |
| 3.1 | 配置 10→6 | 未开始 | 结构减法整批未动 |
| 3.2 | P2-8 | 部分 | `版本 N` 已交付；责任账号/层级未核 |
| 3.3 | P2-9 | 部分 | 375 卡片化已交付（cards=26/table=0）；中文名主线未核 |
| 3.4 | P2-10 | **仍复现** | `CronModulePage.tsx:462/:506` 双「重新读取」、`:495` 长句 |
| 3.5 | P2-11 | 部分 | 空卡合并+对比度已交付；全站辅助文案未扫 |
| 3.6 | P2-14 | 已交付 | 版本页五空卡收一行 |
| 4.1 | 五态词 | 未开始 | 全站替换未做 |
| 4.2 | P2-15 | 部分 | 工作项日志折叠已交付；字号未抬至 12px |
| 4.3 | 无障碍 | 未开始 | 44px/焦点序/减少动态未做 |
| 4.4 | P2-16 | 已交付 | `ov5-facts` ≤560px 字段行 |

## 0. 取证与复现（先做，不碰源码）
- [x] 0.1 补齐 `GET /auth/whoami=200` 前提下的 375 取证缺口（部分完成）
  - 已取：`capabilities?tab=channels`、`identity?tab=departments`、`knowledge?tab=evidence`、
    `not-wired` 三页、员工详情 `zone=tasks|runs|evidence`（目录
    `docs/_artifacts/ui-usability-walkthrough-20261218/wave4g-open/`，readings 带
    `whoami=200 / overflowX=0 / 4xx=0`）。
  - **剩余（另派 Strata，不阻塞后续批）**：`system?tab=events&view=anomaly` 375；
    `approvals?tab=history` 375 复核；`operations?tab=releases` 375 复核；
    员工详情 `zone=tasks|runs|evidence` 的 1440 档（现只有 375）。
  - 阻塞条件：拿不到 200 登录态 → 记「环境阻塞」，禁以 1440 图裁切或旧图代 375。
- [ ] 0.2 员工证据区原始报错复现（**已复现，归因待验，先不定责**）
  - 读数：`wave4g-open/readings.json` 中 `employee-evidence-375` 的
    `http4xx=["400 /agent-api/api/approvals"]`、`tinySample` 含
    `limit must be an integer between 1 and 1…`，且该串出现在页面可见正文。
  - 界面侧唯一要求：不得直出原始报错（R-COPY-3，归 4.x）；读口 400 的归属
    （调用方参数还是服务端校验）**未证实，不在本 change 定责**。
  - 剩余：归因验证（读 BFF 读口契约 + 该页请求参数），只记账，不改后端。

## 1. B1 —— 6 条 P1（依赖 0.1）—— **全部已交付**
- [x] 1.1 知识库详情 375 单列堆叠（R-375-1/R-375-2）
  - 证据：wave4g 批1；`.knv-split[data-space="one"]` 纳入 ≤900 单列，375 单列实测 341.5px。
- [x] 1.2 知识库检索 375 字段一一对应（R-375-2）
  - 证据：`.knw5-table` ≤720 卡片化早已在位；375 五 `td` 走 `display:grid`，重叠 0。
    审计原引 wave4b 截图属旧代次误判，已更正。
- [x] 1.3 待办审批 1440 工具条不互相覆盖（R-1440-2/R-OP-1）
  - 证据：`.apr5-gate-line` 独立行、`.apr5-copybar` 收队列表工具条、未选中详情竖列；
    1440 按钮两两相交 0。
- [x] 1.4 平台接入模型页步骤与默认值（R-1440-3）
  - 证据：`.cap-cred-form > .cap-gap-note` 跨整行 1150px；同值默认模型只渲染一次（375 计 1）。
- [x] 1.5 系统健康服务表列对齐（R-1440-1）
  - 证据：6 列；`drift=[0,0,0,0,0,0]`（表头与每行同列定义）。
- [x] 1.6 工作台趋势卡真 0 空态（R-EMPTY-1/R-EMPTY-2）
  - 证据：`data-trend-state=empty` 时不画骨架；请求中骨架带「正在读取近 14 天运行趋势…」+`aria-busy`。

## 2. B2 —— 层级与首屏收敛（依赖 1.x 合入）
- [ ] 2.1 运行分析/运行记录/审批动作去重（R-OP-1）—— **部分**
  - 已交付：P2-1 运行分析删空态第二「重新读取」（测试钉「无 `metD-empty-retry`、`met5-refresh` 在」）；
    P2-3 空窗口只留「清空筛选」（`EmptyPanel.onRetry` 移除）。
  - 剩余：P2-3 标题归属统一（运行记录页标题与来源页签）、失败态才出现重试的判定分支。
  - 写域：`operations/*`、`runs/*` 工具条与空态；回退：按页 revert。
- [x] 2.2 发布记录去工程痕迹与检查项状态（R-COPY-3/R-A11Y-4）
  - 证据：P2-2 `apr5-release-about` 收口径；正文不再出现 `/agent-api`（测试钉住）。
- [x] 2.3 任务看板今日完成区合并（R-OP-2/R-EMPTY-3）
  - 证据：P2-4 `TasksBoardModulePage.tsx:940` 副行「N 个任务 · N 未开始 · N 进行中 · N 阻塞 · N 已取消/其他终态」。
- [x] 2.4 知识库桌面两栏比例与返回文案（R-1440-2/R-OP-2）
  - 证据：P2-5 `.knv-split[data-space="one"]` 1440 实测 374.19px / 785.81px（≈1:2）；返回链接独立行。
- [x] 2.5 数据源徽章收成折叠行（R-OP-2）
  - 证据：P2-6 `SourceStates` 改 `<details>`，默认「数据来源 · N 项」。
- [x] 2.6 能力矩阵移动精简与释义（R-375-2/R-A11Y-4/R-OP-2）
  - 证据：P2-7 `COMPACT_PEOPLE_KEYS` + `compactColumns()`，≤640 默认 7 列 + `mtx-compact-toggle`，
    1440 10 列无开关；V1/V2/V3/V6 释义；`.mtx-dot.tone-bad` 62% 混色。
- [ ] 2.7 窄屏筛选/诊断收起与主操作分级（R-375-3/R-OP-2）—— **部分**
  - 已交付：审批写开关 `<details>`（b2）、发布口径 `apr5-release-about`（b4）、
    运行记录 `run5-filters-toggle`（≤760 默认收起，375 实测 toggle=true/filtersVisible=false）。
  - 剩余：**单一高权重主操作分级**——展开筛选后「重新读取 / 清除筛选 / 刷新」三者并存；
    诊断类区块在其余页的首屏占位未统一。
  - 写域：`runs/RunsModulePage.tsx` 工具条、其余筛选块；回退：单页 revert。
- [x] 2.8 待办审批空态三列重量（R-EMPTY-3）
  - 证据：P2-13 `LedgerEmpty.onRefresh` 可选，空队列不带实心刷新。

## 3. B3 —— 配置减法与配置面文案（依赖 2.x 合入）
- [ ] 3.1 员工配置 10 类 → 6 类（R-CONFIG-1）—— **未开始**
  - 写域：`employee-detail/EmployeeDetailModulePage.tsx`（`CONFIG_SUBS` 与渲染组合）、
    `ConfigProposalSection.tsx` 与版本区挂载点、`shell/routes.ts` 仅做旧分区兼容映射
    （**注意：台账现读 61 行，见 design §现状核对；改路由映射须保持自检计数断言同步**）。
  - 回退：分类映射与挂载点各一笔可分别 revert；路由表计数不变。
  - 验收：左栏六项；旧 10 个分区值全部可达；写能力不减（模型、访问、技能、工具组、
    预算、知识、通信桥保存仍可用）；1440 首屏看完「基本资料 + 权限摘要」，375 首屏
    看完员工名、状态与分类选择。
- [ ] 3.2 员工配置默认视图去术语与英文 revision（R-COPY-2/R-COPY-3）—— **部分**
  - 已交付：P2-8 `revision N`→`版本 N`、缺值「档案版本未回传」。
  - 剩余：责任账号显示为可识别人名（现为裸数字）；层级说明未核；禁用词全清。
  - 写域：`employee-detail` 文案块与 `ModelChoiceSection.tsx`、`CommBridgeSection.tsx`。
  - 验收：可见串 grep 禁用词为 0：`写口|读口|回包|上游|BFF|GAP|config.yaml|profile|真 0|骨架|不猜值`。
- [ ] 3.3 工具与 MCP 中文名 + 375 卡片化（R-COPY-2/R-375-2）—— **部分**
  - 已交付：P2-9 `ToolsPane` ≤720 渲染 `cap-tools-cards`（375 cards=26/table=0，1440 反之），
    `tools.cards.test.ts` 钉住。
  - 剩余：工具显示名主线（中文名 + 英文括注）未核；员工详情工具组同名未核。
- [ ] 3.4 定时任务说明与重读入口（R-COPY-4/R-OP-1）—— **仍复现**
  - 现读：`web/src/modules/cron/CronModulePage.tsx:495` 页头长句（约 80 字，含
    「新建与暂停/启用经写门执行、以服务端回读为准」工程口径）；`:462` 空态「重新读取」
    与 `:506` 工具条「重新读取」**两个读入口并存** ⇒ 三项症状均未处置。
  - 写域：该页页头/说明块与两个读入口；回退：单页 revert。
  - 验收：页头一句人话摘要 + 口径折叠；页内只有一个读取动作；375 无孤字换行。
- [ ] 3.5 身份/访问空卡合并与缺口说明（R-EMPTY-3/R-A11Y-4）—— **部分**
  - 已交付：P2-11 删「最近提权」单句卡、并入「平台未提供角色权限明细」+ audit 链接；
    `--color-text-faint-ls` 抬到 `var(--fg-3)`（6.5:1）。
  - 剩余：全站辅助文案统一（与 4.2 合并派工）；`/access` 只统一文案（旧决策沿用）。
- [x] 3.6 系统版本空记录与 `unknown`（R-EMPTY-2/R-COPY-1）
  - 证据：P2-14 五空卡收成一行「平台未提供：变更记录」。

## 4. B4 —— 全站文案与无障碍扫尾（依赖 3.x 合入）
- [ ] 4.1 五态词与写能力两词全站替换（R-COPY-1/R-COPY-2）—— **未开始**
  - 写域：各页可见文案与共用状态组件；回退：按文件 revert。
  - 验收：五类状态词各命中至少一次；禁用词在渲染文本为 0；不出现 0 冒充空集。
- [ ] 4.2 辅助文案 ≥12px 与原始日志折叠（R-A11Y-3/R-COPY-3）—— **部分**
  - 已交付：P2-15 工作项来源计数收进 `wi-sources-more` 折叠、gaps 行中文 + 12px。
  - 剩余：全局字号未抬（b5 只抬色不改 `font-size`）；`delegation: no rows…` 类英文日志
    移入「查看原始数据」未做；员工证据页原始 400 串直出（见 0.2）。
- [ ] 4.3 触控 44px、焦点序、减少动态（R-A11Y-1/R-A11Y-5/R-A11Y-6）—— **未开始**
  - 写域：共用按钮/开关与各页工具条；回退：按组件 revert。
- [x] 4.4 375 元信息分隔符（R-375-4）
  - 证据：P2-16 `ov5-facts` ≤560px 改字段行，撤中点串联。

## 5. 收尾
- [ ] 5.1 `~/.local/bin/openspec validate --strict 2026-12-19-console-ui-consolidation` 通过，
      evidence 目录（命令、exit code、原始计数、截图、复测条件）补齐
- [ ] 5.2 全站回归：25 个可见页签各跑一次 1440/375 截图，`whoami=200`、375 `overflowX=0`
      （声明横滚页除外），web 套件与四个门禁脚本全绿并留原始计数
      - 现状：**代次缺口大**——15 个 page 的截图停在 b6 之前（清单见 design §现状核对），
        另有 11 个只存在 `screens` 代次；本项在 3.4/2.1/2.7 收口后才可能全绿。
- [ ] 5.3 归档（须先回执请示「准予归档」，不得自行 archive）
