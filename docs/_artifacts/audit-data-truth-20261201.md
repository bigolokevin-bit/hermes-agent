# 控制台数据真实性审计（2026-12-01，只读）

范围：`web/src/modules/{overview,employees,employee-detail,tasks,runs,duty,approvals,audit,capabilities,settings,knowledge,metrics,health,collab,tools,skills}/` 非测试文件 + `web/src/shell/` + `web/src/pages/` 顶层取数装配。
判据：**这块上屏的东西是不是这个用户此刻的真实状态**（不是代码里有没有 fixture 字样）。

## 一句话总结

共 24 条：**A 假数据 0 条**、**B 缺失兜底成 0 共 7 条**、**C 真数据错语义 8 条**、**D 失败被静默吞掉 5 条**、**E 无来源声明 4 条**；其中 **P0 4 条**（侧栏两枚读数与首页/任务页两处「合计」）。

> A 类为 0 值得单独说明：`?state=` 复现腿（`shell/fixtures.ts`）确实存在，但每条腿都零请求、带 `data-fixture`、并在屏上画 `FIXTURE` 角标；`modules/demo-tenant/**` 只被 `/demo/overview` 懒加载，无真实页引用。这一点本轮核查过，不是漏查。

---

## A. 假数据（0 条）

无。硬编码数组经逐条核对**全部是配置/文案/列定义**，不承载读数：`audit/states.tsx:103 CHAIN_ROWS`（谁/哪次运行/哪次判定 三个名词）、`capabilities/QueueSummaryBar.tsx:87 STATUS_BUCKETS`（筛选值）、`settings/settings.ts` 的 `FieldSpec`（只读表单形状）、`duty/fixture.ts:51 CAP_RESOURCES`（三个资源类别 id）。`duty/fixture.ts` 头注释亦已说明样本行已删：「This file used to carry sample rows while the BFF route was missing…so no sample row ships any more」。

---

## B. 缺失兜底成 0

| 文件:行 | 模块/卡片 | 问题一句话 | 证据原文 | 建议修法 |
|---|---|---|---|---|
| `modules/tools/ToolsPage.tsx:450` | 能力页 tab 计数条 | 计数发布用了**搜索过滤后**的行数，搜不到任何工具时向计数条发布「0 个工具 / 有源（空）」 | `value: visibleRows.length,` / `source: visibleRows.length ? "ready" : "empty",` | 发布 `rows.length`（同目录 `SkillsPage.tsx:211` 就是未过滤的 `rows.length`），搜索态另行标注。 |
| `shell/sidebar-data.ts:105` | 侧栏「今日成本」 | `totals.costUsd` 缺失时退化成逐桶求和，**跳过没有 costUsd 的桶**，把部分和当今日成本 | `if (cost === null) continue;` → `return seen ? sum : null;` | 任一桶缺读数即返回 null（页内 `OverviewPage.tsx:1127` 已有这条纪律）。 |
| `shell/sidebar-data.ts:68` | 侧栏「数字员工」徽标 | 用 `items.length` 当总数，不检查 `nextCursor`；注释把「单页即全量」当既定事实 | `return items === null ? null : items.length;`（注释：`nextCursor 恒 null`） | 照抄同文件下方 `loadOpenTasks` 的写法：`if (body.nextCursor != null) return null;`（`shell/sidebar-data.ts:79`）。 |
| `modules/knowledge/knowledge.ts:2222` | 知识-引用卡（会话扫描） | 会话缺少 `messageCount` 字段时落成 0，随后被 `> 0` 过滤掉，这些会话**整条不参与引用扫描** | `const count = pickNumber(row.messageCount, row.message_count) ?? 0;` + `KnowledgeModulePage.tsx:4242 .filter((row) => row.messageCount > 0)` | 保持 `messageCount: number \| null`，过滤条件改为「未声明 → 扫描但标注」，或至少把被跳过条数写进 `scanned` 说明。 |
| `modules/employees/EmployeesModulePage.tsx:493` | 员工页头「N 可上岗 / N 受限 / N 停用」 | 生命周期分桶逐个 `?? 0`，上游少给一个桶就上屏 0，且四桶之和不等于它自己声明的 `total` | `const at = (key: string) => pickNumber(by[key]) ?? 0;` | 任一桶缺读数 → 整组返回 null 并写「分桶未读全」，与 `total` 是否齐平做断言。 |
| `modules/duty/aggregate.ts:490` | 值班-活跃热力（`activity24`） | 回包里**存在**该小时格但 `count` 缺失时落成 0，与真零同形（同文件 `dailyBuckets` 反而严格保留 null） | `const count = cell ? num(cell.count) ?? 0 : null;` | 改为 `cell ? num(cell.count) : null`，缺读数继续走 `—` 分支。 |
| `modules/employee-detail/EmployeeDetailModulePage.tsx:2703` | 员工详情「运行成本汇总」 | `costUsd` 合计把「没有 costUsd 的行」当 0 相加，只要有一行有值就显示合计 | `const sum = page.rows.reduce((acc, r) => acc + (r.cost ?? 0), 0);` + `anyCost = page.rows.some(...)` | 缺值行计数并附注「N 行无金额未计入」，或任一行为 null 时合计写「—」。 |

---

## C. 真数据错语义

| 文件:行 | 模块/卡片 | 问题一句话 | 证据原文 | 建议修法 |
|---|---|---|---|---|
| `modules/overview/overview.ts:321` | 首页「今日 24 小时」 | 三处口径同时不成立：日界是**浏览器本机时区**（同页 KPI 用北京日窗）、数据源 `/runs` 上限 200 条且不看游标、缺 `createdAt` 的行被静默丢弃，结论却写「今日合计 N 次」 | `new Date(now.getFullYear(), now.getMonth(), now.getDate())` / `counts[new Date(ms).getHours()] += 1` / `OverviewPage.tsx:1668 今日合计 <b>{view.windowTotal}</b> 次` | 日界改 `beijingDayWindow()`；`fetchTodayRuns`（`overview/api.ts:82`）读 `nextCursor`，未取尽时把「合计」改成「已加载 N 条（非全量）」。 |
| `modules/tasks/TasksBoardModulePage.tsx:551` | 任务页页头副行 | 五个状态各 `limit=50` 合并后直接写「N 个任务 · N 待分配…」，不读 `nextCursor`；同页列内却诚实地写「N 条（本页已加载）」 | `` `${board.rows.length} 个任务 · ${counts.open} 待分配 · ${counts.inProgress} 进行中 · ${todayDone} 今日完成` `` | 与列内同措辞：加「本页已加载」，或 `loadBoard` 读游标取尽后再报总数。 |
| `modules/duty/DutyPage.tsx:1043` | 值班-活跃卡 | 卡题随区间变（「近 24 小时活跃 / 近 30 天活跃」），但取数恒为**单个星期几**的 24 小时剖面；脚注还把窗口写死成 7 天；`future` 把多周剖面里早已发生的小时标成「未发生」 | `activity24(activity…data, beijingWeekday(), beijingHour())` / 脚注 `近 7 天同小时分布 · 当前时段之后留空` | 标题改成「周内剖面（星期×小时，窗口 N 周）」，`future` 只在窗口=1 周时启用，脚注随 `range.weeks` 变。 |
| `modules/employee-detail/EmployeeDetailWorkbench.tsx:294` | 员工工作台「成功率」 | 标签写「成功率」，实为 `succeeded ÷ (succeeded + failed)`，已取消/中断/运行中不进分母；卡上只写窗口与来源，不写分母 | 注释 `130`：`成功率：同一回包现算 succeeded ÷ (succeeded + failed)`；卡面 `{ key: "success", label: "成功率", window: RUN_STAT_WINDOW, source: "/api/run-stats" }` | 照运行页 `RunsModulePage.tsx:1134` 的做法，值旁给出「成功 N / 样本 M」。 |
| `modules/approvals/PendingCards.tsx:249` | 审批-负载卡「待批」 | 审批统计读口失败时退回用**队列页已加载行**数当待批总数，而卡底仍声称来自统计读口 | `const pending = stats?.pending ?? (phase === "ready" ? rows.filter((row) => row.status.pending).length : null);` / 卡底 `待批数来自审批统计读口`（:315） | 回退分支必须换脚注（「本次统计读口未答，此数为队列页已加载条数，非全量」）。 |
| `modules/approvals/PendingCards.tsx:128` | 审批-「今日办结 N 项」 | 由单页无状态列表（`fetchAllApprovals` 一页，不追游标）算「今日办结」并配上「平均 N 分钟」 | `const done = today === null \|\| rows === null ? [] : rows.filter(...)` → `label="今日办结"`（:149） | 重命名/加脚注为「本页已加载内的今日办结」，或改为翻完游标再计。 |
| `modules/runs/RunsModulePage.tsx:1625` | 运行页首屏口径行 | 同一句里既说「共 N 条运行」又说「还有更多」，`共` 与实际范围矛盾 | `` `${sinceLabel(sinceKey)} · 共 ${rows.length} 条运行` `` + `phase === "ready" && cursor ? " · 还有更多"` | 有游标时改「已加载 N 条（另有更多）」，与 `:1845` 的措辞统一。 |
| `modules/settings/settings.ts:58` | 设置页时间格式注释 | 注释称「本机时区」，实现固定 `timeZone: "Asia/Shanghai"` | `/** ISO 时刻 → 本机时区 ... */` vs `timeZone: "Asia/Shanghai"` | 注释改成「北京时间」，避免下游照注释推理。 |

---

## D. 失败被静默吞掉

| 文件:行 | 模块/卡片 | 问题一句话 | 证据原文 | 建议修法 |
|---|---|---|---|---|
| `pages/ConfigPage.tsx:169` | 配置页（上游外壳） | 五个读口 `.catch(() => {})`，失败后表单以空值渲染，与「本就没有配置」不可区分 | `.then(setConfig).catch(() => {});`（另见 :186/:190/:200/:204） | 收一个 `loadError`，失败时在表单顶部给「读取失败 + 重试」，不要静默空表。 |
| `pages/CronPage.tsx:707` | 定时任务编辑器 | 技能/工具集读失败 → 选择器显示为空，读起来是「你没有技能」 | `api.getSkills(resourceProfile).catch(() => []),` / `api.getToolsets(resourceProfile).catch(() => []),` | 分别保留失败态，选择器内写「技能清单读取失败」。 |
| `modules/approvals/useApprovalsData.ts:302` | 审批页头/右栏总览腿 | 两个读口各自 `.catch(() => null)` 后无条件 `setPhase("ready")`，于是「读取失败」与「读口不存在」同形，屏上统一写「缺读口」 | `fetchApprovalStats().catch(() => null),` / `fetchAllApprovals().catch(() => null),` → `setPhase("ready")` | phase 增加 `partial-error`，把失败原因单独带到卡底。 |
| `modules/tasks/tasksBoard.ts:210` | 任务板行内负责人姓名 | 矩阵目录读取失败被吞，`nameMap` 变空，行内静默退回原始 handle，无任何提示 | `fetchJSON<unknown>("/agent-api/api/matrix").catch(() => null),` | 在 BoardState 记 `nameMapFailed`，行内 `title` 说明「姓名目录未读到」。 |
| `modules/employee-detail/ChatSessionsMini.tsx:81` | 会话小列表工作区筛选 | 工作区读失败吞成 `null`，筛选器消失且不说明 | `.catch(() => { if (alive) setWorkspace(null); });` | 与同文件 `:72` 的 `setError` 分支对齐，给一句可重试提示。 |

---

## E. 无来源声明

| 文件:行 | 模块/卡片 | 问题一句话 | 证据原文 | 建议修法 |
|---|---|---|---|---|
| `modules/tasks/TasksBoardModulePage.tsx:551` | 任务页页头副行 | 四个读数既不写来源也不写时间窗 | `` `${board.rows.length} 个任务 · ${counts.open} 待分配 …` `` | 副行末尾补「来源 /api/tasks（5 状态×50 条）」。 |
| `modules/approvals/PendingCards.tsx:149` | 审批「今日办结」卡 | 卡内「N 项 · 平均 N 分钟」无卡底、无来源、无窗口 | `label="今日办结"` / `aria` 动作位 `` `${done.length} 项 · 平均 ${average} 分钟` `` | 补一条 `CardFoot`：来源 `/api/approvals`（单页）、窗口「北京日今日」。 |
| `modules/duty/DutyPage.tsx:1081` | 值班-活跃卡 | 脚注把窗口写死「近 7 天」，与卡片自身区间（24h/14d/30d）脱钩 | `近 7 天同小时分布 · 当前时段之后留空 · 不补零` | 由 `range.weeks` 拼窗口名上屏。 |
| `modules/knowledge/KnowledgeModulePage.tsx:4242` | 知识-引用卡扫描范围 | 只扫「messageCount > 0」的会话且上限 10，屏上只报 `scanned`，不报被排除条数 | `.filter((row) => row.messageCount > 0).slice(0, SESSION_SCAN_LIMIT)` | 文案写「扫描 10 个会话，另有 N 个因缺消息数未扫描」。 |

---

## 优先级

**P0（会误导运营决策，4 条）**

1. `modules/overview/overview.ts:321` 首页「今日 24 小时」——本机时区日界 + 200 条上限 + 丢行，却写「今日合计」。
2. `modules/tasks/TasksBoardModulePage.tsx:551` 任务页页头把 5×50 的合并行数当任务总数。
3. `shell/sidebar-data.ts:105` 侧栏「今日成本」用跳过缺桶的部分和（全局可见）。
4. `shell/sidebar-data.ts:68` 侧栏「数字员工」用单页长度当总数、不校验游标（全局可见）。

**P1（其余 C、D，10 条）**
`DutyPage.tsx:1043`（活跃卡语义）、`EmployeeDetailWorkbench.tsx:294`（成功率分母）、`PendingCards.tsx:249`（待批回退冒充统计读口）、`PendingCards.tsx:128`（今日办结单页）、`ToolsPage.tsx:450`（搜索态发布 0 计数）、`knowledge.ts:2222`（messageCount 折 0 并被过滤）、`EmployeesModulePage.tsx:493`（生命周期桶折 0）、`ConfigPage.tsx:169`、`CronPage.tsx:707`、`useApprovalsData.ts:302`（三处失败吞掉）。

**P2（A、E 及其余低影响，10 条）**
`RunsModulePage.tsx:1625`（「共…还有更多」措辞）、`settings.ts:58`（注释时区）、`aggregate.ts:490`（热力格折 0）、`EmployeeDetailModulePage.tsx:2703`（成本汇总折 0）、`tasksBoard.ts:210`（姓名目录吞错）、`ChatSessionsMini.tsx:81`（工作区吞错）、E 类 4 条。

---

## 已核查无问题的高风险块

以下块同样「展示读数」，逐条读过取数与渲染，**未发现问题**，后续不必重复排查：

- `modules/overview/overview.ts` 的 `sourceStamp` / `trendWindow` / `provenZeroFill` / `miniDays` / `monthQuota`：缺日只在「各桶之和＝totals」算术闭合时才补 0，且要求把推导写进脚注；`sourceStamp` 明确「不接受客户端时钟顶替上游采集时间」。
- `modules/runs/runStats.ts` 全量 + `RunsModulePage.tsx` RunMixCard（:1095-1245）：四态齐、成功率在样本 0 时写「—（窗口内无样本）」、均值位显式写「上游不提供」，并给分子/分母原文。
- `modules/approvals/QueueSummaryBar.tsx` 的 `denominatorReadout`：没有 `total` 就写「已加载 N 条（非全量）」，注释明确禁止用页长推总数。
- `modules/audit/{anomaly.ts,retention.ts,useAuditData.ts}`：异常视图把「缺 outcome」单独计数不进分母，`occupancyShare` 在 used=0 / used≥limit 两端取真值而不是夹逼。
- `modules/collab/CollabDelegationsModulePage.tsx:311`：显式写「本页 N 条（只数这一页，不是全量）」。
- `modules/metrics/metrics.ts`：`present` 由 `count !== null` 派生，`heatDayRows`/`sparkSummary` 缺格保留 null；`sourceRows`/`sourceStaleness` 无采集时刻时既不说新鲜也不说陈旧。
- `modules/health/pumpStatus.ts`：只有结构化 code 才判「未接入」，其它 404 一律「这次没读到」。
- `modules/tools/useToolsData.ts` + `modules/tools/tools.ts`：两段读口分别失败只让对应分区缺席，四态由服务回答决定。
- `modules/employees/EmployeesModulePage.tsx:2014` 的今日成本：`run ? run.costToday : costCovered ? 0 : null`——游标未完时不敢断言零。
- `web/src/shell/fixtures.ts`：复现腿零请求 + `FIXTURE` 角标；`modules/demo-tenant/**` 仅被 `/demo/overview` 懒加载，真实页零引用。
