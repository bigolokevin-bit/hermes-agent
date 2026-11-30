# 四统计读口对账（task 1.2）

对账日期 2026-11-30，全部读数为本机现网实测（BFF 8092 背后：`CONSOLE_DOMAIN_BASE=8101`、
`CONSOLE_RUNTIME_BASE=8103`、租户 `t_seakoi_pilot`）。BFF 侧一律 GET；直连上游需
`X-Tenant-Id`，写内部面另需 `X-Internal-Token`（BFF 进程实测已带正确值，与
`~/.sekoi/domain.env` 的 `SEAKOI_DOMAIN_INTERNAL_TOKEN` 同值，故浏览器侧无需自己带）。

## 一、逐项对账

| 统计项 | 读口（BFF → 上游） | 已实测读数 | 结论 |
| --- | --- | --- | --- |
| 近 7 天运行数 | `GET /api/run-stats?employeeId=<id>&from=<北京日>&to=<北京日>&bucket=day` → `8103 /v1/runs/stats` | 200，`totals.runs` / `buckets[].runs` 可读；员工无运行行时 `totals.runs=0` 且 `sampleCount=0` | **已具备** |
| 成功率 | 无直给字段，需由同一 `run-stats` 现算：`succeeded ÷ (succeeded + failed)` | 200，`totals.succeeded/failed` 可读；分母 0（`sampleCount=0`）时无值 | **已具备，但需前端现算 + 分母为空写「—」** |
| 今日成本 | 金额唯一源 `GET /api/budget-usage?employeeId=<id>&periodKind=day&period=<北京今日>` → `8101 /v1/policy/budget/ledger/query`（BFF 合成只读 POST） | 200；今日无台账行时返回 `items:[]` + `missingEmployeeIds:[<id>]`（**不是 0**）；月窗实测有行：`costUsd=1.260305, tokensUsed=0, updatedAt=2026-11-22T09:56:56.621Z` | **已具备（择源：金额取 budget-usage）** |
| 待办任务 | `GET /api/tasks?assignee=employee:<id>&status=<态>` → `8101 /v1/tasks` | 200 `{"items":[]}`；`assignee` 必须带 `employee:` 前缀（裸 id → 400 `request.invalid_query`）；BFF 强制 `assignee` 或 `status` 至少一个（否则 400 `console.missing_filter`） | **已具备** |

三项分类（本拍要求的结论形态）：

- **已具备**：四项全部有真实读口，**没有一项需要新写口**。
- **需前端处理（非缺口）**：① 成功率要现算，分母为空写「—」；② 今日成本必须取
  `budget-usage`，且 `missingEmployeeIds` 命中时写「今日无台账行」，不得写 $0.00；
  ③ 待办任务要按非终态聚合（open / in_progress / blocked 三态，参照
  `shell/sidebar-data.ts` 的 `TERMINAL_TASK_STATUS` 口径）。
- **不存在**：无缺读口项。

## 二、口径坑（写死在 2.2 里，勿再踩）

1. **`run-stats` 的时间窗是北京日边界、`to` 排他**：实测
   `from=2026-11-23&to=2026-11-30` 的回包是 `2026-11-22T16:00:00Z → 2026-11-29T16:00:00Z`
   （即北京 11-23 00:00 起、到 11-30 00:00 止）。要含「今天」，`to` 必须取明天。
2. **空账 ≠ 0**：员工无任何运行行时 `run-stats` 回 `totals` 全 0 且 `sampleCount=0`，
   金额台账回 `missingEmployeeIds`。页面必须把「窗口内无记录」与「确实是 0」分开表述，
   否则就是把空集说成 0。
3. **金额两本账不可互换**：`run-stats.totals.costUsd` 是运行账本口径（实测该员工近 7 天
   `costUsd=0`），`budget-usage` 是实扣口径（同员工本月 `1.260305`）。
   `metrics.ts:219` 已钉死「cost → budget-usage」，工作台同此。
4. 浏览器侧四个读口都受登录门约束：匿名经 9122 打 `/agent-api/api/run-stats` 实测 401
   `console.unauthenticated`，页面需按「未登录 / 读失败」如实呈现，不回落示例数。

## 三、对 2.4 预算行的支撑（顺带取证）

- 预算线读口：`GET /api/matrix?limit=…` → `8101 /v1/matrix/employees`，每人
  `budget = {dailyTokens, monthlyCostUsd, perRunMaxUsd}`；实测 active 员工
  `monthlyCostUsd=100`、`dailyTokens=2000000`、`perRunMaxUsd=1`。
- 因此 2.4 三行可落：**本月已用**（`budget-usage` 月窗 `costUsd=1.260305`）、
  **本月预算线**（`matrix.budget.monthlyCostUsd=100`，比例 ≈ 1.26%）、
  **今日已花**（`budget-usage` 日窗；无行写「今日无台账行」）。
- **今日美元上限不存在**：`dailyTokens` 是 token 预算不是美元线，侧栏已按此口径只写
  「今日 $X」不写分母；预算行同样不得拿 `dailyTokens` 折算成美元分母。
