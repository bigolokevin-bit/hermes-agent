# 证据 1.1 · 员工列表四列读口对账

日期：2026-11-30。租户 `t_seakoi_pilot`；员工样本 `emp_86A81CE8FF6F42E187BCF2B540`（在岗）、`emp_217A91BA995044DFBB3E2E940B`（草稿）。
取数：`127.0.0.1:8092`（BFF）直连需登录态，故列读口实测走其上游 `8103`/`8101`（同一 passthrough，带 `X-Tenant-Id` + `X-Internal-Token`）。

## 四行清单

| 列（实现位置） | 当前读口 | 实测状态 | 回包形制 vs 列语义 | 结论 |
|---|---|---|---|---|
| 主模型 `emp-model-<id>`（`EmployeesModulePage.tsx:2041`） | **无** | 无任何取数腿；`matrix` 200 但 item 键为 `budget/currentVersionId/effectiveFrom/employeeId/lifecycleState/name/skillCount/skillRefs/title`（**无 model**）；`/v1/employees/{id}` 顶层键 `accessMode/createdAt/currentVersionId/department/id/lifecycleState/memberCount/name/ownerUserId/revision/tenantId/title/updatedAt`（无 model）；`/v1/employees/{id}/versions/current` 只回 `{detail}`（无 model 字段） | 列语义是「员工的主模型」，而唯一带 `model` 的口是 `/api/profiles`（9122 直供、不在 BFF 路由表）：`{name:"default", model:"qwen3.8-flash", provider:"alibaba-token-plan-cn", skill_count:45}` —— 那是 **Hermes 档案级**模型，不按员工区分；`/api/models/pricing` 无上游时是 404 信封 | **无员工级读口**。列只能标「未接入」并点名缺「员工级主模型字段」；若要显示档案模型须先在 1.x 裁定列语义（跨员工同值） |
| 技能 `emp-chiprow`（`:2063`） | `/agent-api/api/matrix` → 8101 `/v1/matrix/employees` | **200**；两名员工均 `skillRefs: []`、`skillCount: 0` | 形制对得上（按员工 `employeeId` 归组，引用编号数组 + 声明计数）；当前是**真零**（该租户两名员工确实未挂技能） | 读口通，**真零**。但渲染层把 0 与「读不到」都写成「—」（`mp===null || skillRefs.length===0`），两点不可区分 —— 1.2/1.3 的活 |
| 今日预算 `emp-cost-<id>`（`:2077`） | `/agent-api/api/runs?since=<近7天>&limit=100` → 8103 `/v1/runs`，客户端按 `startedAt >= 北京今日 00:00` 累加 `costUsd` | **200**，近 7 天窗口 items **0**（该员工最新 run `2026-11-22T09:56:53Z`，今天 11-30）⇒ 每行 `todayCost=0`（`costCovered=true`），格内 `$0.00` + title「今天没有该员工的运行记录即真零」 | 列语义＝今日已花；实现是 **`costToday` 只累加当日窗口**（`startedAt >= 北京今日 00:00`，`:399-405`），**近 7 天窗口只服务运行次数/成功率**，不是把 7 天按日摊开。窗口只有 100 条且无翻页：真超 100 条时 `partial=true` ⇒ 运行列前缀「≥」、预算格回退「—」，不会把截断当 0（口径表述经总控复核后更正） | 读口通，今日**真零**。与账本 `/api/budget-usage` 可对账：85 条 run 的 `costUsd` 合计 `1.260305` = 账本月窗 `costUsd 1.260305`（同源一致） |
| 成功率 `emp-rate-<id>`（`:2084`） | 同上 runs 窗口，`runRate = completed ÷ (completed + failed)` | **200**；窗口空 ⇒ `runRate=null` ⇒ 「—」；员工全量 85 条为 `completed 84 / running 1` ⇒ 若计入则 100% | 词表不同但要核清：runs 列表用 `completed/running`，`/v1/runs/stats` 用 `succeeded/failed/cancelled/interrupted/running/pending`。**已实测对账**：`/v1/runs/stats?from=2026-11-14&to=2026-12-01` → `totals {runs:85, succeeded:84, failed:0, running:1, costUsd:1.260305}`，与 runs 列表 85 条（84 completed / 1 running）逐项吻合 ⇒ **两端口径一致，不存在矛盾** | 读口通；分母 0 时不补 0（写「—」）。列限制：窗口 100 条 + 7 天，超出即 partial（成功率不降级，仍按已取样本算，需在文案里区分） |

## 三条要点

1. **主模型是唯一真缺口**（无员工级读口），其余三列读口都通。
2. **「—」当前是四义的**：无读口（主模型）、真零（技能 0、今日预算 0）、无样本（成功率）、读口失败（两腿 catch）。1.2/1.3 要拆成「未接入」「无」「失败」三态。
3. **早前「runs 与 run-stats 数据面不一致」是我取窗错误**：近 7 天确为空窗（最新 run 11-22），换到 11-14 起统计后两端逐项吻合。此条记录在此，避免后续把假差异当缺陷。
4. **（总控复核后更正，2026-11-30）今日预算口径**：实现是 `costToday` 只累加**当日窗口**（`startedAt >= 北京今日 00:00`，`EmployeesModulePage.tsx:399-405`），**近 7 天窗口只用于运行次数/成功率**。本文 1.1 版曾把该行写成「近 7 天内的 run 里今天开始的求和」，易被读成「把 7 天按日摊开」；已按总控复核改正。实现本身无缺陷，无需改码。

## 顺带复核（2.x 相关的口）

- `/api/knowledge/spaces`、`/api/knowledge/sources`、`/api/knowledge/citations`：BFF `_KNOWLEDGE_NOT_WIRED_ROUTES` 里 fail-closed **404 信封**，要接必须先删拦截。
- `/api/mcp/servers`：**未接线**（`mcp.read_not_wired`）。
- `/api/models/pricing`：优先 Bisheng，无上游时 404 信封。
