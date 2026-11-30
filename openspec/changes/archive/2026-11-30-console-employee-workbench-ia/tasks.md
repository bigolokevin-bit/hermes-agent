# Tasks: console-employee-workbench-ia

## 1. 口径与数据前置

- [x] 1.1 取证 V1 门的实际执行点（模拟器回归 / 群内 @），记录证据与结论，
  确定全站统一门名｜工量 S｜无依赖（阻塞 1.4、1.5）
  **结论：执行点＝群内 @ 入站链路，门名取「V1 群@」。**
  证据见 `evidence-v1-gate.md`：①审计所称「实现写 V1 模拟器回归」不可复现——
  `grep -rn 模拟器 web/src` = 0、`git log -S 模拟器 -- web/src` 为空、
  9122 在跑的 `hermes_cli/web_dist`（index.html mtime 2026-11-30 14:50）
  同样 0 命中且详情 chunk 实为 `群@可达`；②「模拟器」实为工程验收项 29
  的 dev-only 出站闸（`seakoi-agent-os/services/channels/send_gate.py:12`、
  `acceptance_report.py:274`，`SEAKOI_OUTBOUND_SEND=0`），是编号撞名；
  ③ 员工侧执行面在 `l2-dataplane/services/runtime/runtime_http.py`
  （E9 recognition 由「会话→工位绑定」定 employeeId → E4 快照 → P1 判定 → 派发），
  控制台 `duty/readiness.ts:124-128` 的 v1Verdict 判的正是这条链路第一跳同一张
  工位表（`bindingType==="group" && status==="active"`，单腿口径，第二腿渠道事件
  读口 BFF 有意不代理）。故 2.5 只需把口径钉进规格并统一称呼，不改判据。
- [x] 1.2 对账四统计与待办任务的读口：近 7 天运行、成功率、今日成本、待办任务
  各指到哪个口、当前是否可用；缺口的写成清单｜工量 S｜无依赖（阻塞 1.5）
  **结论：四项全有真读口，无缺读口项。** 近 7 天运行 = `/api/run-stats`
  （`employeeId` + 北京日窗，实测 200，无行时 `sampleCount=0`）；成功率 = 同口现算
  `succeeded÷(succeeded+failed)`（分母 0 写「—」）；今日成本 = `/api/budget-usage`
  （实扣账本，实测 200；今日无行回 `missingEmployeeIds` ⇒ 写「今日无台账行」不写 0）；
  待办 = `/api/tasks?assignee=employee:<id>&status=…`（裸 id 400，BFF 强制 assignee 或
  status）。坑：run-stats 窗按北京日且 `to` 排他（含今天须取明天）、空账≠0、金额两本账
  不可互换。证据见 `evidence-four-stats-ports.md`（含 2.4 预算线读口：`/api/matrix`
  `budget.monthlyCostUsd`，实测 100 与月用 1.260305）。
- [x] 1.3 盘点现有 20 个折叠卡组，逐块标注「留在摘要轨」或「只在分区页」，
  并核对分区页确有对应内容｜工量 S｜无依赖（阻塞 1.6）
  - 盘点结果：20 卡 = **留摘要轨 4**（id/budget/cap/recentRuns）+ **只在分区页 13**（facts/comms/skills/tools/knowledge/access/approval/versions/changes/tasks/runs/steps/events）+ **暂留摘要轨的缺口 3**（route/talk/soul——config 页无承载，`responsePolicy|loopGuard|triggers` 与 `jobDescription` 在该页 0 命中，SOUL.md 身份正文是另一字段）。逐卡表与对 2.1 的输入见 `evidence-rail-cards.md`；`steps`/`events` 仅在全局 `/runs?run=` 详情可见，员工分区页无内嵌聚合块。

## 2. 工作台 IA 收敛

- [x] 2.1 摘要轨落地：只保留身份/预算/能力/最近运行四类摘要，每项带进入分区的入口；
  移除与分区页重复的全量块｜工量 L｜依赖 1.3
  - 落地：`EmployeeDetailRail` 卡注册表 20 → **7 卡**（`RAIL_CARD_IDS` = id/budget/cap/recentRuns/route/talk/soul；`CardId` 联合砍到 7 项）；13 张重复全量块（facts/comms/skills/tools/knowledge/access/approval/versions/changes/tasks/runs/steps/events）连卡体一起删除，随之清掉只为它们服务的 25 个死声明（fmtPct/durationLabel/TASK_STATUS/APPROVAL_STATUS/OUTCOME/actionLabel/groupRunEvents/runEventSummary/clip/ACTION_LABEL/RUN_EVENT_LABEL/runEventLabel/grantedWithApproval/myApprovals/sampleRun/spaces 派生/grants/profileUpdates 等），`noUnusedLocals` 归零。四张摘要卡沿用既有真入口（`?zone=capability|usage|runs`），无新路由。三张缺口卡（route/talk/soul）各加一行 note 明写「分区页暂无承载」与原因，不隐藏、不伪装已迁出。`aria-label` 与标题改按 `RAIL_CARD_IDS.length` 计数，`data-card-count`=7。375 默认收起的契约不变。
  - 自验：`npx tsc --noEmit -p tsconfig.app.json` exit 0（并跑 `-p tsconfig.json` exit 0）；`node_modules/.bin/vitest run src/modules/employee-detail` → 4 files / 161 tests passed；`npm run build` 成功，产物落 `hermes_cli/web_dist`，entry `assets/index-DIyB5peX.js`（mtime 11-30 16:07）与 9122 线上 `/` 引用一致，`/` 200、entry 200。
- [x] 2.2 头部四统计上屏：四项各带时间窗与来源标注；缺读口显示「未接入」与原因，
  不以 0/破折号冒充｜工量 M｜依赖 1.2
  - 落地：`web/src/modules/employee-detail/EmployeeDetailWorkbench.tsx` 新增 `useHeaderStats` + `StatStrip`（`data-testid="ed5-workbench-stats"`，四格 `ed5-stat-{runs,success,cost,todo}` 各带 `-value`/`-meta`，`data-phase=loading|ok|missing`）。读数：运行/成功率取 `/api/run-stats`（窗 `from=北京今天-6`、`to=北京明天`，`to` 排他；成功率现算 `succeeded÷(succeeded+failed)`，分母 0 写「—」并注「窗口内无成功/失败样本」）；今日成本取 `/api/budget-usage?periodKind=day&period=<北京今天>`，`missingEmployeeIds` 命中或 `items` 为空 ⇒「今日无台账行」+「不是 $0」；待办取 `/api/tasks?assignee=employee:<id>&status=all` 前端按 open/in_progress/blocked 计数。四格 meta 逐格写「窗口 … · 来源 …」，失败时 value 写「未接入」+ 原因（如 `401 console.unauthenticated`），不落 0。
  - 自验：`tsc --noEmit -p tsconfig.app.json` exit 0（`-p tsconfig.json` 亦 0）；新增 `EmployeeDetailWorkbench.stats.test.tsx` 三用例（真值 12/75.0%/$0.7500/2、真零与空账、读口失败），`vitest run src/modules/employee-detail` → **5 files / 164 tests passed**；`npm run build` 成功，entry `assets/index-OoXxrpFb.js`（dist mtime 16:23），9122 `/` 与 entry 均 200 且引用同一 entry。
- [x] 2.3 四道门 chips 直显于头部，状态可取，点击进入对应分区｜工量 S｜依赖 1.1
  - 落地：`EmployeeDetailWorkbench` 头部之下 `ed5-workbench-gates`（`V1 群@` / `V2 ReBAC` / `V3 引用` / `V6 审批`，与 1.1 口径一致），状态取 `@/modules/duty/readiness` 纯函数（v1Verdict / v2Verdict / v6Verdict；三条读口用 duty/api 的 workstations、effective-config、approvals），一次 `Promise.allSettled` 取数；V3 恒 `policy`（「未接策略」，`GATE_READ_PORTS.V3.decidable=false`）。腿失败写 `unknown`「待核实」+ 原因进 title，**不冒充「未通过」**。点击：V1/V2/V3 → `?zone=permission`（new 别名，落 config「权限与授权」节，与 `edcfg-perm-gates` 同判据）、V6 → `?zone=approvals`。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest run src/modules/employee-detail` 6 files / 166 tests passed（新增 gates 2 例：真判据 + 腿失败两态）；`npm run build` → entry `assets/index-DFcYgidV.js`（16:29），9122 `/` 引用同一 entry、root 200、entry 200。
- [x] 2.4 预算行：今日/本月/预算线三行；有预算线时显示使用比例并支持预警；
  未设预算线显示「未设定」｜工量 S｜依赖 1.1、1.2
  - 落地：`EmployeeDetailWorkbench` 头部 `ed5-workbench-budget`（三行 `ed5-budget-{today|month|cap}` + `-value`/`-note`，比例行 `ed5-budget-ratio` 带 `data-level`）。今日/本月同走 `/api/budget-usage`（`periodKind=day|month`，period 取北京日/月）；**缺行或 `missingEmployeeIds` 命中写「今日/本月无台账行」+「没有真实扣费记录，不是 $0」**（`data-phase=ok`，真无记录≠读口失败）；预算线取 `effective-config` 的 `version.budget.monthlyCostUsd`，**缺写「未设定」+原因**；比例 `本月/预算线`，四档预警（正常 <60% / 偏高 ≥60% / 临近上限 ≥85% / 已超支 ≥100%），文案进可见文本与 `data-level`，不只靠颜色；footnote 明说「今日无美元上限：上游只回 dailyTokens（token 预算，不折算）」，不编今日金额上限。读口失败才写「未接入」+原因。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest run src/modules/employee-detail` 7 files / 169 tests passed（新增 budget 3 例：真值+80% 偏高 / 缺行与未设定 / 读口失败）；`npm run build` → entry `assets/index-jp1Nk-h5.js`（16:44），9122 `/` 引用同一 entry、root 200、entry 200。
- [x] 2.5 全站门名统一为 1.1 的口径，去掉另一套称呼｜工量 S｜依赖 1.1
  - 取证：全站只剩一处另一套称呼——配置页 `PermissionSection` 四门数组的 `群@可达 / 授权有效 / 引用合规 / 发送审批`，且渲染成「V1 群@可达」双套；其余（工作台 chips、matrix.ts、employeeStatus.ts、duty/aggregate.ts、overview 四门固定序、demo dataset）已是 1.1 口径，`模拟器` 在 web/src 仍 0 命中。
  - 落地：该数组 name 改短名 `群@ / ReBAC / 引用 / 审批`（key 仍 V1/V2/V3/V6 分开渲染 ⇒ 上屏即「V1 群@」）+ 新增源码契约闸 `gate-names.test.ts`（3 例：四组短名逐字存在／配置页不再出现四个旧名／工作台+matrix+employeeStatus+aggregate 同口径；只扫具名文件不做 repo 级扫描）。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest run src/modules/employee-detail` 8 files / 172 tests passed；`npm run build` → entry `assets/index-ls54d4sg.js`（17:02），9122 `/` 引用同一 entry、root 200、entry 200。

## 3. 375 侧栏可达

- [x] 3.1 窄屏侧栏默认收起，提供可见唤出控件与关闭控件；
  开合不产生页面横向溢出，打开后主内容仍可操作｜工量 M｜依赖 2.1
  - 落地：`EmployeeDetailWorkbench.tsx` 新增 `railOpen`（初值取 `matchMedia("(min-width:1024px)")`：桌面展开、窄屏收起）；头部工具行加 `ed5-workbench-rail-toggle`（`aria-expanded` / `aria-controls=ed5-workbench-rail-slot`，文案「展开档案轨 / 收起档案轨」）；侧栏内加 `ed5-workbench-rail-close`「关闭侧栏」；aside 带 `data-rail-open`，收起时 `hidden` 且栅格降为单列（不留空列），开合不改对话区。`chatOnly`（对话全屏）仍整条收起侧栏并隐藏唤出控件。
  - 自验：`tsc --noEmit -p tsconfig.app.json` exit 0；`vitest run src/modules/employee-detail` 9 files / 175 tests passed（新 `EmployeeDetailWorkbench.rail.test.tsx` 3 例：窄屏收起→唤出→关闭、桌面默认展开可收起再展开、对话全屏收起且无唤出控件）；`npm run build` → entry `assets/index-e2NRS6uk.js`（17:25），9122 `/` 引用同一 entry、root 200、entry 200。
  - 横向溢出：窄屏下 aside 为单列网格项 + `min-w-0`，无固定宽度；screenshots 与 375 实测读数归 4.1。

## 4. 验收

- [x] 4.1 1440×900 与 375×812 两档截图：头部三块齐全、摘要轨不含分区全量内容、
  375 侧栏开合两态各一张｜工量 S｜依赖 2.1–3.1
  - 图（`docs/_artifacts/workbench-ia/`）：`workbench-1440x900.png`（1440×900）、`workbench-1440-rail-7cards.png`（轨元素图 467×1764）、`workbench-375x812-rail-closed.png`、`workbench-375x812-chat-scope.png`、`workbench-375x812-rail-open.png`、`probe-budget-card.png`（467×262）。
  - 机器判据（`_shoot-4-1.mjs` → `readout-4-1.json`，`ok:true, fails:[]`）：四门 4 chips / 四统计 4 格有值 / 预算三行齐 / 轨 `data-card-count=7` 且 13 张被删卡 `edr-card-*` 全无 / 三档 `scrollWidth == innerWidth`（1440:1440、375:375）/ 375 收起 `data-rail-open=0` 且 slot `display:none`、唤出 `=1` 且 `closeInViewport=true` / 归属句 `clientWidth=scrollWidth`（342=342，`right 353 ≤ 375`）/ 轨整图 `boxH 1763 == contentH 1763`、7 卡 `rectH` 全 ≥170 且文本非空 / 预算值列 `99=99`、`valueRight 1391 ≤ cardRight 1406`。页高：1440→900、375→812（供 4.3 引用）。
  - 视觉复核四轮（@observer）末轮通过；其中修复 1 个真缺陷：预算卡值列被 `primitives.css` 的 40px 固定列覆盖（分块加载顺序），已改 `.edw-rail-meter.console-bar{grid-template-columns:32px minmax(0,1fr) max-content}` 并加三条机器判据。
  - entry `assets/index-C9lhWr5d.js` + 样式 `assets/index-D5coRedu.css`（17:52 重建），9122 `/` 200 且引用同名、js/css 取回均 200；`tsc -p tsconfig.app.json` exit 0、`vitest src/modules/employee-detail` 9 files/175 passed。
  - 登记待裁定（不属本 change）：外壳左导航用量块（`shell/SidebarUsage.tsx`，取 `/api/run-stats` costUsd + `/api/matrix` 配额）与工作台头部（`/api/budget-usage` 账本 + `effective-config.version.budget.monthlyCostUsd`）数字不同源，本页未合并口径。
- [x] 4.2 逐块点入验收：从摘要轨每个入口能到达对应分区，被移除的块在分区页可找到
  ｜工量 S｜依赖 2.1
  - 证据 `evidence-4-2.md` + `docs/_artifacts/workbench-ia/{_walk-4-2.mjs,readout-4-2.json}`（`ok:true, fails:[]`）。
  - 8 条点击腿（真 `<a href>` 点击后核 zone + 分区锚）：卡 id→`?zone=capability`(`edcfg-cap`)、预算→`?zone=usage`(`ed5-zone-runs-wrap`，别名落运行区)、能力→`?zone=capability`、最近运行→`?zone=runs`、门 V1/V2/V3→`?zone=permission`(`edcfg-perm`)、门 V6→`?zone=approvals`(`ed5-approvals`)。
  - 13 条被移除块腿：facts/comms/skills/tools/knowledge/access/approval/versions/changes/tasks/runs/steps/events 均在对应分区找到承载（配置类三块经左栏逐节点入核锚；steps 点运行行后 SPA 落 `/runs?run=rn_01M7DAJT…` 详情有「事件时间线 · 共 2 步」）。
  - 诚实登记：知识节「平台知识分区/知识文档」落 denied 态（对 4.1 已登记的 `404 /api/knowledge/spaces`）；员工侧知识范围卡有真数据（已选 2 个分区）。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest src/modules/employee-detail` 9 files/175 passed；本拍零源码改，未重建 dist，9122 `/` 200 仍引 `assets/index-C9lhWr5d.js`。
- [x] 4.3 页高对照：记录收敛前后工作台页高读数（读数归证据，不写成规格阈值）
  ｜工量 S｜依赖 2.1
  - 证据：`evidence-4-3.md`；读数 `height-4-3.json`（现役）、`height-4-3-old.json`（收敛前）、脚本 `_height-4-3.mjs`。
  - 收敛前那代怎么量的：`git worktree add <tmp> cfd39c4174 --detach`（2.1 之前），软链主仓 `web/node_modules`，`npx vite build --outDir <tmp>/wb-old-dist` 单独出包 + 本地 node 静态服（`/agent-api/*` 去前缀转发 BFF 8092），**未触碰 `hermes_cli/web_dist`**；用完 `git worktree remove --force`，已核无残留。
  - 读数（页高=documentElement.scrollHeight；轨高=轨元素 rect 高）：1440×900 轨展开 —— 收敛前 900 / 轨 4466（20 卡），现役 900 / 轨 1763（7 卡）；1440 轨收起 —— 收敛前无此控件，现役 900 / 轨 0（slot display:none）；375×812 —— 收敛前 812 / 轨 1880（20 卡常驻，无收起控件），现役 812 / 默认收起 0、展开 827。
  - 只陈述关系不设阈值：页面高两代都等于视口高（外壳 `h-dvh overflow-hidden` 锁定，真滚动在内层 pane：1440 实测 clientH 818 / scrollH 2579），差别全落在轨内容高（1440 −60.5%，375 −56.0%）；收起不改变页高与对话区高度（1440 两态 chat clientHeight 均 675）。
  - 坑记：探针前置锚不能用 `ed5-workbench-stats`（2.2 才有，收敛前那代没有，直接等会 20s 超时）；375 轨默认 `display:none`，等待须 `state:"attached"`。
- [x] 4.4 归档本 change，并把 `employee-workbench` 能力并入主 specs
  ｜工量 S｜依赖 4.1–4.3
  **已归档：`openspec archives` → `openspec/changes/archive/2026-11-30-console-employee-workbench-ia`
  （proposal/design/6 份 evidence/specs/tasks 全部随迁，未丢文件）；
  主 specs 新建 `openspec/specs/employee-workbench/spec.md`，6 条 Requirement 并入
  （added 6 / modified 0 / removed 0）。归档后 `openspec list` 不再列本 change。**
