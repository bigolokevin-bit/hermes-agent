# console-ui-consolidation 任务
> 来源：22 条视觉审结论 + 配置页减法稿。四条横切规格见 `specs/`；批次为**串行**，
> 后批以前批合入为前提。每批是一个可独立派给单条 Strata 车道的写域，禁止跨批合写同一文件。
> 每项落地必须附可复现命令与读数（截图目录 + `whoami`/`overflowX`），不写「已完成」就算数。

## 0. 取证与复现（先做，不碰源码）
- [ ] 0.1 补齐 `GET /auth/whoami=200` 前提下的 375 取证缺口
  - 已取：`capabilities?tab=channels`、`identity?tab=departments`、`knowledge?tab=evidence`、
    `not-wired` 三页、员工详情 `zone=tasks|runs|evidence`（目录
    `docs/_artifacts/ui-usability-walkthrough-20261218/wave4g-open/`，readings 带
    `whoami=200 / overflowX=0`）。
  - 待取：`system?tab=events&view=anomaly` 375；`approvals?tab=history` 375 复核；
    `operations?tab=releases` 375 复核（若已有则记路径，不重拍）。
  - 阻塞条件：拿不到 200 登录态 → 记「环境阻塞」，禁以 1440 图裁切或旧图代 375。
- [ ] 0.2 员工证据区原始报错复现
  - 命令（登录态下）：浏览器打开 `/employees/<id>?zone=evidence`，记录
    `GET /agent-api/api/approvals` 的 400 与页面可见串。
  - 读数：`wave4g-open/readings.json` 中 `employee-evidence-375` 的
    `http4xx=["400 /agent-api/api/approvals"]`、`tinySample` 含
    `limit must be an integer`。
  - 交付：复现命令、时间、员工 id 形态（不写凭据、不写完整 id）。

## 1. B1 —— 6 条 P1（依赖 0.1）
- [ ] 1.1 知识库详情 375 单列堆叠（R-375-1/R-375-2）
  - 写域：`web/src/modules/knowledge/*` 详情与库表；回退：单页 revert，不动读口。
  - 验收：375 右栏内容按词换行，文件表首屏可见，`overflowX=0`；1440 双栏比例不回退。
- [ ] 1.2 知识库检索 375 字段一一对应（R-375-2）
  - 写域：`knowledge/retrieval*`；回退：同上。
  - 验收：375 无叠字，字段名与值成对，桌面列对齐不变。
- [ ] 1.3 待办审批 1440 工具条不互相覆盖（R-1440-2/R-OP-1）
  - 写域：`approvals/*` 工具条与详情标题行；回退：只回退工具条组件。
  - 验收：1440 无重叠，复制预览不遮表头，键盘焦点序等于视觉序。
- [ ] 1.4 平台接入模型页步骤与默认值（R-1440-3）
  - 写域：`capabilities?tab=models` 页面与其说明块；回退：单页 revert。
  - 验收：步骤说明独占整行，模型名全页只出现一次，校验与保存同操作行。
- [ ] 1.5 系统健康服务表列对齐（R-1440-1）
  - 写域：`health/*` 服务表；回退：单页 revert。
  - 验收：表头与行同列，复制入口独立列；375 走卡片或带提示横滚。
- [ ] 1.6 工作台趋势卡真 0 空态（R-EMPTY-1/R-EMPTY-2）
  - 写域：`overview/*` 趋势卡；回退：单卡 revert。
  - 验收：空集合时无骨架、文案空态、高度收敛；请求中骨架带忙碌声明。

## 2. B2 —— 层级与首屏收敛（依赖 1.x 合入）
- [ ] 2.1 运行分析/运行记录动作去重（R-OP-1）
  - 写域：`operations/*` 两页工具条与空态；回退：按页 revert。
  - 验收：每区域一个默认刷新，失败态才出现重试；空态不用实心主按钮。
- [ ] 2.2 发布记录去工程痕迹与检查项状态（R-COPY-3/R-A11Y-4）
  - 写域：`operations/releases*`；回退：文案块 revert。
  - 验收：正文无接口路径，检查项为「图标 + 文字 + 颜色」，失败项置顶。
- [ ] 2.3 任务看板今日完成区合并（R-OP-2/R-EMPTY-3）
  - 写域：`work/board*`；回退：单块 revert。
  - 验收：重复区块合并，不可用筛选禁用并同屏给原因。
- [ ] 2.4 知识库桌面两栏比例与返回文案（R-1440-2/R-OP-2）
  - 写域：`knowledge/*` 页头与栏宽；回退：样式块 revert。
  - 验收：1:2 或上下结构，返回文案为「← 返回知识库列表」，实现说明收进口径。
- [ ] 2.5 数据源徽章收成折叠行（R-OP-2）
  - 写域：`knowledge/*` 与 `employee-detail` 中的数据源徽章组；回退：单组件 revert。
  - 验收：收成「数据来源 ▸ N 项」一行，跨页同名同形。
- [ ] 2.6 能力矩阵移动精简与释义（R-375-2/R-A11Y-4/R-OP-2）
  - 写域：`capabilities/matrix*`；回退：单页 revert。
  - 验收：副说明移到标题下，375 关键列可发现，缩写有释义，红色不超状态所需。
- [ ] 2.7 窄屏筛选/诊断收起与主操作分级（R-375-3/R-OP-2）
  - 写域：本批各页筛选块；回退：按页 revert。
  - 验收：375 首屏先内容，筛选默认收起且开关状态可读。
- [ ] 2.8 待办审批空态三列重量（R-EMPTY-3）
  - 写域：`approvals/*` 空态布局；回退：单块 revert。
  - 验收：未选中时右列折叠或合并，0 值不占主色，空队列无实心刷新。

## 3. B3 —— 配置减法与配置面文案（依赖 2.x 合入）
- [ ] 3.1 员工配置 10 类 → 6 类（R-CONFIG-1）
  - 写域：`employee-detail/EmployeeDetailModulePage.tsx`（分类映射与渲染组合）、
    `ConfigProposalSection.tsx` 与版本区挂载点、`shell/routes.ts` 仅做旧分区兼容映射。
  - 回退：分类映射与挂载点各一笔可分别 revert；路由表计数不变（60 行）。
  - 验收：左栏六项；旧 10 个分区值全部可达；写能力不减（模型、访问、技能、工具组、
    预算、知识、通信桥保存仍可用）；1440 首屏看完「基本资料 + 权限摘要」，375 首屏
    看完员工名、状态与分类选择。
- [ ] 3.2 员工配置默认视图去术语与英文 revision（R-COPY-2/R-COPY-3）
  - 写域：`employee-detail` 文案块与 `ModelChoiceSection.tsx`、`CommBridgeSection.tsx`；
    回退：按文件 revert。
  - 验收：可见串 grep 禁用词为 0：`写口|读口|回包|上游|BFF|GAP|config.yaml|profile|真 0|骨架|不猜值`；
    版本显示为「版本 N」；责任账号为可识别人名。
- [ ] 3.3 工具与 MCP 中文名 + 375 卡片化（R-COPY-2/R-375-2）
  - 写域：`capabilities?tab=tools` 与 `employee-detail` 工具组；回退：单页 revert。
  - 验收：中文名 + 英文括注；375 右列不硬截断，卡片或可见横滚提示。
- [ ] 3.4 定时任务说明与重读入口（R-COPY-4/R-OP-1）
  - 写域：`work?tab=board&view=cron` 页头与说明块；回退：单页 revert。
  - 验收：页头一句人话摘要 + 口径折叠；页内只有一个读取动作；无孤字换行。
- [ ] 3.5 身份/访问空卡合并与缺口说明（R-EMPTY-3/R-A11Y-4）
  - 写域：`identity/*`、`access/AccessModulePage.tsx`；回退：按页 revert。
  - 验收：缺口一句 + 去向；单句空卡删除；辅助文案 ≥12px 且满足对比度。
- [ ] 3.6 系统版本空记录与 `unknown`（R-EMPTY-2/R-COPY-1）
  - 写域：`system?tab=version`；回退：单页 revert。
  - 验收：空记录折一行「尚无已发布版本」；375 日期稳定两行；`unknown` 转「未上报/未知」。

## 4. B4 —— 全站文案与无障碍扫尾（依赖 3.x 合入）
- [ ] 4.1 五态词与写能力两词全站替换（R-COPY-1/R-COPY-2）
  - 写域：各页可见文案与共用状态组件；回退：按文件 revert。
  - 验收：五类状态词各命中至少一次；禁用词在渲染文本为 0；不出现 0 冒充空集。
- [ ] 4.2 辅助文案 ≥12px 与原始日志折叠（R-A11Y-3/R-COPY-3）
  - 写域：`web/src/styles/*` 与共用组件；回退：令牌文件单笔 revert。
  - 验收：成句辅助文字最小 12px；`delegation: no rows…` 一类英文日志移入「查看原始数据」。
- [ ] 4.3 触控 44px、焦点序、减少动态（R-A11Y-1/R-A11Y-5/R-A11Y-6）
  - 写域：共用按钮/开关与各页工具条；回退：按组件 revert。
  - 验收：375 行内动作 ≥44×44；Tab 序等于视觉序；减少动态时无位移过渡。
- [ ] 4.4 375 元信息分隔符（R-375-4）
  - 写域：`overview/*` 工作台卡片头；回退：单块 revert。
  - 验收：元信息分行或标签化，行首尾无孤立分隔符。

## 5. 收尾
- [ ] 5.1 `~/.local/bin/openspec validate --strict 2026-12-19-console-ui-consolidation` 通过，
      evidence 目录（命令、exit code、原始计数、截图、复测条件）补齐
- [ ] 5.2 全站回归：25 个可见页签各跑一次 1440/375 截图，`whoami=200`、375 `overflowX=0`
      （声明横滚页除外），web 套件与四个门禁脚本全绿并留原始计数
- [ ] 5.3 归档（须先回执请示「准予归档」，不得自行 archive）
