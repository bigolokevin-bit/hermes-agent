# Tasks: console-employee-list-reads

## 1. 现状对账与缺口呈现

- [x] 1.1 逐列对账：主模型/技能/今日预算/成功率各指哪个读口、实测状态（200/404/未接）、
  回包形制与列语义是否对得上，产出四行清单｜工量 S｜无依赖（阻塞 1.2、2.x）
  - 证据 `evidence-1-1.md`（四行表 + 三要点 + 2.x 口复核）：
  - 主模型 = **唯一缺口**：matrix/employee/version 三处均无 model 字段；`/api/profiles` 的 `model: qwen3.8-flash` 是 Hermes 档案级，不按员工区分。
  - 技能 = `/api/matrix` 200，两员工 `skillRefs: []`、`skillCount: 0`（真零）；渲染把 0 与失败都写「—」。
  - 今日预算 = `costToday` 只累加当日窗口（`startedAt >= 北京今日 00:00`，`EmployeesModulePage.tsx:399-405`），近 7 天窗口仅用于运行次数/成功率；近 7 天空窗（最新 run 11-22）⇒ 今日 `$0.00` 真零；85 条合计 `1.260305` = 账本月窗，同源一致。（口径表述经总控复核后更正：原写「按北京日求和」易误读成把 7 天按日摊开。）
  - 成功率 = 同口 `completed÷(completed+failed)`，分母 0 写「—」；词表 completed/running vs run-stats succeeded/failed，**实测两项逐项吻合（85/84/0/1）**，早前「不一致」是取窗错误，已更正。
- [x] 1.2 四列「未接入」态落地：缺读口的列显示「未接入」与缺失的口，
  不以 0、空白或「—」冒充；部分可用时逐列分陈｜工量 S｜依赖 1.1
  - 落地：`enrichment` 增 `matrixPhase`（矩阵腿失败过去只把 Map 置空，无法与「回包无此行」区分）；四列按腿分陈——主模型恒 `未接入`（员工域读口 `/api/matrix`、`/api/employees/{id}`、`/api/employee-versions` 均无 model，档案级 `/api/profiles` 不按员工区分）；技能 `matrixPhase==="failed"` 写 `未接入`，口通但无此行仍 `—`；今日预算/近 7 天/成功率 `runsPhase==="failed"` 写 `未接入`（标题分别点名「不是 $0 / 不是 0 / 不是 0%」），`runsPartial` 仍带 `≥`，`rate===null`（无样本）仍 `—`。新增 `.emp-na` 与 `.emp-dim` 分色。卡底可用性块主模型项改述「整列写未接入并点名缺的口」。
  - 实机读数（`docs/_artifacts/employee-list-reads/_probe-na.mjs`，拦截 `/agent-api/api/matrix` 与 `/api/runs?**` 返回 502）：`readout-na.json` 五格全 `未接入` 且 title 逐条点名读口；`readout-healthy.json` 无拦截时技能 `—`（该员工未挂载技能）、今日 `$0.00`（真零文案待 1.3）、近 7 天 `0`、成功率 `—`；两态各一张截图 `list-1440-na.png` / `list-1440-healthy.png`。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest run src/modules/employees` **20 files / 169 tests passed**（新增「两腿失败四列写未接入」用例）；`npm run build` → entry `assets/index-CDIfhQkK.js`，`/` 与 entry 均 200，`.emp-na` 落在 `EmployeesModulePage-Cvm8sQSR.css`。
- [x] 1.3 真 0 文案落地：读口成功但该员工确实为空时写「无」并说明是真空集，
  与「未接入/失败」用可区分文案｜工量 S｜依赖 1.2
  - 三态口径（`openspec/changes/console-employee-list-reads/evidence-1-3.md`）：真空集写「无」+title 必含「真空集」+`.emp-zero`；读口缺失/失败写「未接入」+`.emp-na`；加载中或窗口未取全留「—」+`.emp-dim`。技能 0 项与矩阵回包无该行、今日 0 扣费、近 7 天 0 条、无成功失败样本，四处均由 `—`/`0`/`$0.00` 改「无」；成功率额外把「加载中」（原先也渲染 `—` 但 title 说「没有样本」）分开写。
  - 测试：原「0 个写 —」用例改「0 个写「无」并说明真空集」；新增「一页之内真空集与未接入可区分」用例（四格 `无` 且无 `.emp-na` 节点，主模型仍 `未接入`）。
  - 实机读数（`FORCE=0 TAG=-zero` 真读口）：`readout-zero.json` + `list-1440-zero.png`——员工 `emp_217A91BA995044DFBB3E2E940B` 主模型 `未接入`、技能/今日/近7天/成功率全 `无`，title 逐条写「真空集…不是未接入」。1.2 的 `readout-healthy.json` 保留作前后对照（当时真零还写 `$0.00`/`0`/`—`）。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`vitest run src/modules/employees` **20 files / 170 tests passed**；`npm run build` → entry `assets/index-wbY3UcfI.js`（index.html 1250 bytes，19:22），9122 `/` 与 entry 均 200，`.emp-zero` 落在 `EmployeesModulePage-CDE_ssLB.css`。

## 2. 读口补齐（每项独立，按 1.1 结论取舍）

- [x] 2.1 技能列读口：接通知识/技能侧读口（当前 `knowledge/spaces` 404）；
  若回包不给按员工技能数，先裁定列语义再接线｜工量 M｜依赖 1.1
  - 证据 `evidence-2-1.md`。**裁定**：技能列语义＝该员工已挂载技能引用数，读口取 `/api/matrix` 的 `skillRefs[]`/`skillCount`（已接线、按员工、实测两员工真零）；`knowledge/spaces` 不作本列读口，其 404 不阻塞。
  - 现查：8101 `/v1/knowledge/spaces` 404、`/v1/mcp/servers` 404（BFF 侧 `_KNOWLEDGE_NOT_WIRED_ROUTES` fail-closed，接通需改 bff-v4-serve，跨 lane）；本列三态 1.2/1.3 已做全（失败「未接入」/ 空「无」/ 加载「—」）。
  - 零源码改动；`tsc -p tsconfig.app.json` exit 0；未重建 dist。
- [x] 2.2 MCP/工具挂载读口：接通 `mcp/servers`（当前 404），确认其是否支撑技能/工具列
  ｜工量 M｜依赖 1.1
  - 证据 `evidence-2-2.md`。**判定：不接通。** 列表页表头八列（员工/部门·岗位/可上岗/主模型/技能/今日预算/近 7 天/成功率）无「工具」或「MCP」列，`grep mcp/servers|/api/tools` 在 `web/src/modules/employees/*.tsx` **0 命中**；接通它不会给本页增加字段。
  - 现查：8101 与 8103 `/v1/mcp/servers` 均 **404**、8101 `/v1/tools` **404**；BFF `server.py:1584` 登记为 `mcp.read_not_wired` fail-closed（接通需改 BFF + 域服务，跨 lane）。真实消费方是能力页 ToolsPage（`api.ts:1284 getMcpServers`），属 capabilities 系列。
  - 技能列不受影响：维持 2.1 裁定（`/api/matrix` 的 `skillRefs[]`/`skillCount`）；「平台装了 N 个 MCP」不得塞进技能列冒充员工级读数。零源码改动；`tsc -p tsconfig.app.json` exit 0，未重建 dist。
- [x] 2.3 引用/成功率相关读口：接通 `knowledge/citations` 与近 7 天运行统计口，
  确认成功率分母口径｜工量 M｜依赖 1.1
  - 证据 `evidence-2-3.md`：**分母口径固定为 succeeded ÷ (succeeded + failed)**；`running`/`cancelled`/`interrupted`/`pending`/`unknownRuns` 不入分母，分母 0 写「无」不补 0%。
  - 实测对照（同窗同员工 emp_86A8…）：runs 列表 85 条（completed 84 / running 1）⇒ 84÷84=100%；`/v1/runs/stats` totals `{runs:85, succeeded:84, failed:0, running:1, sampleCount:84, successRate:1.0}` ⇒ **逐项吻合，`completed ≡ succeeded`**，页面 `runRate()` 口径与统计口一致。
  - 裁定：**不新增前端腿**——页面取的正是同窗同口径聚合，再加 `run-stats` 只增往返不增信息；`run-stats` 登记为对账口（供 3.2 复用）。
  - `knowledge/citations`：8101 直连 **404**、BFF `_KNOWLEDGE_NOT_WIRED_ROUTES` fail-closed；列表页八列**无引用列**，对本页无字段可填，**不阻塞**（消费面在能力页/知识页，各自 change）。
  - 零源码改动；`tsc -p tsconfig.app.json` exit 0，未重建 dist（9122 仍引 `index-wbY3UcfI.js`）。
- [x] 2.4 今日预算读口：接通成本/预算统计口；区分「未设预算」与「读不到」｜工量 M｜依赖 1.1
  - 证据 `evidence-2-4.md`：今日已用仍取运行读口 `costToday`（单请求、与近 7 天同窗）；预算档取**同一条矩阵腿**的 `budget`（月成本上限/单次上限/日 token 上限，悬停可见），不新增请求。
  - 三态 `data-budget-state`：`set`（有预算档）/ `unset`（budget 对象在但字段全空 → 后缀「未设预算」）/ `unknown`（矩阵腿失败、无该员工行、无 budget 对象 → 后缀「预算读不到」），互不冒充；运行腿失败整格仍「未接入」。
  - 台账口 `POST /v1/policy/budget/ledger/query` 是 per-employee 批量查询（单传 employeeId 得 `request.invalid_body`），列表页 N 人会放大成 N 次请求 ⇒ **登记为对账口**供 3.2 抽样；实测日窗 `2026-11-30` 三人全 `missingEmployeeIds`（今日无台账行），月窗 emp_86A8 `1.260305`、emp_0166 `0.011498`。
  - **今日美元上限不存在**（只有 dailyTokens，不折算美元）。
  - 实机：`_probe-na.mjs FORCE=0 TAG=budget` → `readout-budget.json` + `list-1440-budget.png`；emp_217A 今日预算「无」+ `data-budget-state=set` + title 含「月成本上限 $10.00」。
  - 自验：tsc(app) 0（root 亦 0）、vitest `src/modules/employees` **21 files / 175 passed**、build entry `assets/index-CKJ_fXi-.js`（20:47）与 9122 对账 root/entry 均 200。

## 3. 四列真值上屏

- [x] 3.1 四列改读真值：各列按 2.x 接通的口取值，显示格式与回包一致｜工量 M｜依赖 2.1–2.4
  - 证据 `evidence-3-1.md`：四列读口与格式对照表 + 代码改动 + 真读数/格式实测两跑。
  - 技能：`skillRefs` 空但 `skillCount > 0` → **「N 项」**（`data-testid=emp-skill-count-<id>`），不再一律「无」；两者皆 0 才写「无」。
  - 今日已花：≥$1 用 2 位、**<$1 用 4 位**（`costText` + `USD_FMT_FINE`）——`0.011498` → `$0.0115`，不再压成 `$0.01`；预算上限仍 `money()`。
  - 成功率：整除写整数、否则**一位小数**（`rateTextOf`）——84÷85 = `98.8%`，不再四舍五入成 `99%`；title 同步写明精度。
  - 顺带修 title 矛盾：「今天没有该员工的运行记录即真零」只在 `todayCost===0` 时拼上（原先格内 `$0.0115`、悬停却说没有记录）。
  - 实机：`readout-truth.json`（真口，真空集）+ `readout-truthformat.json` / `list-1440-truthformat.png`（**真回包形状的合成值**，只为验格式：`3 项` / `$0.0115` / `86` / `98.8%`），文件头已注明合成不冒充真读数。
  - 诚实登记：主模型列仍无员工域读口，「未接入」不变。
  - 自验：tsc(app) exit 0（root 亦 0）；vitest `src/modules/employees` **22 files / 179 tests passed**（新增 `employees.truth-format.test.tsx` 4 例）；build entry **`assets/index-Boo-nXop.js`**（21:06），9122 `/` 与 entry 均 200。
- [x] 3.2 计数一致：列表行数与该页「按已加载 N 人」计数一致，
  四列真值与回包抽样核对｜工量 S｜依赖 3.1
  - 证据 `evidence-3-2.md`：核对发现真不一致——卡底 N 取 `state.items.length`（已加载），页头四个数由 `availabilityCounts(visibleItems)` 派生（筛选后），部门桶是本地筛选 ⇒ 旧口径句「按当前已加载 N 人…（与表格逐行一致）」在筛后为假。
  - 改动：`emp-list-notes` 加 `data-loaded-count`/`data-visible-count`；卡底文案分两支（相等写「按已加载 N 人统计」，不等写「按已加载 N 人中可见 M 人统计」）；页头 title 改「按当前可见 M 人逐行派生（已加载 N 人；筛选只在已加载行内生效）」。
  - 机器判据 `_probe-counts.mjs`（真页面 + 真读口，`ok:true, fails:[]`）：loaded 3 == `/api/employees` 去重 3；visible 3 == 表格 3 行；三行四列（主模型 未接入 / 技能 无 / 今日 无 / 近 7 天 无 / 成功率 无 / 预算档 set）与探针内独立重算逐项一致；筛后 `?dept=内容中心` loaded 仍 3、visible 0 == 0 行、文案「按已加载 3 人中可见 0 人统计」。诚实登记：现网无「部分可见」样本，该分支由单测覆盖。
  - 新增测试 `employees.counts.test.tsx` 3 例（无筛选 3/3、`?dept=内容中心` 3/2、筛到零 3/0）。自验：tsc(app) 0、root 0、vitest **23 files / 182 passed**、build entry **`assets/index-Ce743qPy.js`**（21:12）与 9122 对账 200。

## 4. 验收

- [x] 4.1 行为用例：缺读口显示「未接入」、部分可用逐列分陈、真 0 与失败分文案，
  三态各一例｜工量 S｜依赖 1.2、1.3
  - 证据 `evidence-4-1.md`；新档 `web/src/modules/employees/employees.behavior-states.test.tsx`（3 例，同一张表并列断言，补已有四份单测缺的「一腿通一腿断」样本）。
  - 例 1 缺读口：矩阵腿 fail / 运行腿 ok → 主模型「未接入」+title 含「员工域读口」，技能「未接入」+title 含 `/api/matrix`。
  - 例 2 部分可用：矩阵 ok / 运行 fail → 技能真值（含「检索」，非「未接入」非「无」），成本/近 7 天/成功率「未接入」且 title 分别「不是 $0 / 不是 0 / 不是 0%」。
  - 例 3 真 0 vs 失败：empty 态「无」+`.emp-zero`+title「真空集」、四格无 `.emp-na`；fail 态「未接入」+`.emp-na`、全页无 `.emp-zero`。
  - 踩坑两条（已修正）：主模型列本就是合法 `.emp-na`（断言须限定四个有读口格）；同 root 重渲染不重跑第二腿（换态须 unmount + 新 root）。
  - 自验：tsc(app) exit 0（root 亦 0）、vitest `src/modules/employees` **24 files / 185 passed**、build → entry `assets/index-PdblU5Dq.js`（21:22）与 9122 对账 root/entry 均 200。
- [x] 4.2 实机 1440×900 与 375×812 两档截图，含「未接入」态与补口后的真值态各一组
  ｜工量 S｜依赖 3.1、3.2
  - 证据 `evidence-4-2.md`；新脚本 `docs/_artifacts/employee-list-reads/_probe-shots.mjs`（两视口 × 两态，未接入=拦 matrix/runs 为 502，真值=真读口）。
  - 四张图：`list-1440-na.png`、`list-1440-truth.png`、`list-375-na.png`、`list-375-truth.png`；机器读数 `readout-4-2-shots.json` **ok:true, fails:[]**。
  - 读数：1440-na 五格全「未接入」；1440-truth 主模型「未接入」+ 技能/今日/近7天/成功率「无」（真空集，预算档 set）；375 两态按窄屏策略只显「员工/可上岗/成功率」，未接入态成功率「未接入」、真值态「无」（被隐藏四格 DOM 文案仍正确）。
  - 无横向溢出：1440 = 1440/1440、375 = 375/375；页高 900 / 812。
  - 视觉复核（@observer）四图全过；一条轻微观察（1440 右侧三列数值略偏右半字宽，既有版式）不构成缺陷、本 change 不改。
  - 自验：tsc(app) exit 0（root 亦 0）；零源码改动，未重建 dist，9122 `/` 200 且仍引 `assets/index-PdblU5Dq.js`。
- [x] 4.3 归档本 change，并把 `employee-list` 能力并入主 specs｜工量 S｜依赖 4.1、4.2
  - `openspec archive console-employee-list-reads -y --json` → 归档为 `openspec/changes/archive/2026-11-30-console-employee-list-reads`，**14 个文件全部随迁**（proposal / design / tasks / `specs/employee-list/spec.md` / 十份 evidence-*.md），无丢失。
  - 主 specs 并入：新建 `openspec/specs/employee-list/spec.md`，`specsUpdated: true`，计数 **added 4 / modified 0 / removed 0 / renamed 0**；形制与前例一致（`# employee-list Specification` + `## Purpose` + `## ADDED Requirements` 并入后变 `## Requirements`）。
  - 四条 Requirement：①四列各有真实读口（含「列语义与回包不符」Scenario）②缺读口时显示未接入并说明③逐列分陈，不整表统一占位④真 0 与缺读口使用不同表述。
  - 归档后 `openspec list` 不再列本 change；`openspec validate --all` 见下条读数。
  - 自验：零源码改动（本条只动 openspec 文档），`tsc -p tsconfig.app.json` exit 0，9122 产物未变（仍 `assets/index-PdblU5Dq.js`）。
