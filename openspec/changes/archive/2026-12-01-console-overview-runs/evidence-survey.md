# 只读勘查：三处的读口、回包形状、有无写口

2026-12-01。勘查只打真读口（租户 `t_seakoi_pilot` + 内部 token），不写、不改数据。结论先行：
**1.1 与 2.1 缺字段 ⇒ BLOCKED**；3.1/3.2/3.3、4.1/4.2 可做；5.x 依赖可做部分；6.1 归档须先得准予。

## 一、逐块对账

| 块 | 读口 | 实测（2026-12-01） | 回包形状 vs 需求 | 判定 |
|---|---|---|---|---|
| 1.1 看板卡下一步提示 | `GET /api/tasks?status=open`（BFF→8101 `/v1/tasks`，`require_any: assignee|status`） | 200 `{"items":[]}`（今日无未结任务 = 真空集，不是失败） | 行形状（`task_models.py:128 Task`）：`taskId/tenantId/title/description/assignee{type,id}/createdBy/source/employeeVersionRef/dueAt/priority/status/statusReason/progressNote/relatedTaskIds/createdAt/updatedAt/closedAt`。**没有「可派人候选」「预算」「排期」任何字段**；`dueAt` 只是截止时间，不是「已排期」 | **BLOCKED**：可派/无合适员工/预算不足/已排期四支全无取证方式 ⇒ 先交付 1.2 的「缺读口」声明；解阻需任务读口补 `suggestedAssignee{candidates,reason}` 类字段、`budget` 判定与 `scheduledAt` |
| 1.2 缺读口文案 | 无（纯前端声明） | — | — | 可做 |
| 2.1 进行中卡「第 N/M 步」+ 进度条 | `GET /api/run-events?runId=&limit=`（BFF→8103 `/v1/runs/{id}/events`）；`GET /api/run-detail?id=` | 200：`items[]` 每条 `{runId, seq, eventType, payload, occurredAt, pulledAt}`；seq 递增、**无总步数**；run 行只有 `lastEventSeq`，run 行无 steps 字段 | 需要「总步骤数 M」与「当前步 N」；现有读口只给已发生事件的序号（`lastEventSeq`），**没有总数，也没有步骤定义** | **BLOCKED**（仅「第 N/M 步」与进度条部分）：解阻需运行读口回传 `progress{current,total}` 或步骤计划；2.2（缺总步数时不画进度条）可做 |
| 3.1 运行构成卡 | `GET /api/run-stats?from&to&bucket=day`（BFF→8103 `/v1/runs/stats`） | 200：`totals{runs,succeeded,failed,cancelled,interrupted,running,pending,costUsd,unknownRuns,sampleCount,p95,successRate}`；`buckets[]{bucketStart,runs,succeeded,failed,costUsd,upstreamRuns,estimatedRuns,unknownRuns,p95DurationMs?}`。现网 11-14..11-23 窗：`runs 85 / succeeded 84 / running 1 / p95 25ms / sampleCount 84` | 成功/失败分布可出；**「待审批」不在运行统计里**（审批域 `/api/approval-stats` 需 assignee，且属审批面），**「平均耗时」无字段**（只有 P95）；失败主因无分类字段（`reasonCode` 在 run 行上，但前端现有 `failureSummary` 是文案归因） | 可做（结构+成功/失败/运行中/待运行分布+P95）；平均耗时按「缺读口」声明；「待审批」不硬塞，按审批域缺读口声明 |
| 3.2 空窗口与读失败分陈 | 同上 | 空窗（11-24..12-01）`buckets: []`、`totals.runs 0` | 空窗口 = 200 + 全 0；读失败 = 非 2xx / 超时 | 可做 |
| 3.3 样本不足与失败主因 | 同上（`sampleCount`） | `sampleCount` 有值（84）；`p95` 仅在有样本时给 | 样本不足时 P95 位置写样本数不给分位值；失败主因分类缺读口 | 可做（P95 分支 + 失败主因「分类未接入」声明） |
| 4.1 用量三项未接入 | `GET /api/hermes-usage?days=7`（BFF→8103 `/v1/runtime/hermes/usage`）；`GET /api/run-stats`（日桶 costUsd）；`GET /api/budget-usage`（ledger 金额） | hermes-usage 200：`sources.dashboard_usage{state:"degraded",reason:"timeout"}`、`tokens{total_input:null,total_output:null,total_cache_read:null}`、`cost.cost_usd:null`、`attribution.unattributed.tokens` 有值（会话统计腿，不是总量）。run-stats buckets 有 `costUsd`（真值，如 0.121198/0.459274） | token 三格 = 未接入（上游仪表盘腿 degraded），可给原因；日桶成本有真值；**月底预估无任何读口**（`UsagePage.tsx:620` 已声明「本页不做均值×天数推算，也没有预估读口」） | 可做（三格改「未接入 + 原因」，不写裸「—」） |
| 4.2 合计与推算排除未接入 | 同上 | — | 合计只累加有值项；预估不给数字 | 可做 |

## 二、写口

三处**均无写口**：任务提示是只读派生；运行构成只读统计；用量三项只读。本 change 不新增写口，也不改读口。

## 三、页面落点（现查）

- 看板：`web/src/modules/tasks/TasksBoardModulePage.tsx`（卡行在此）。
- 运行：`web/src/modules/runs/RunsModulePage.tsx`，**已有** `RunMixCard`（`:1069`，成功/失败/运行中/待运行 + 成功率 + P95 + 失败原因，`availability` 已声明「平均耗时 统计读口只回 P95」）⇒ 3.x 是在既有卡上补「待审批缺读口声明 / 空窗口与失败分陈 / 样本不足」与措辞统一，不是从零建卡。
- 用量：`web/src/modules/duty/UsagePage.tsx`（KPI 三格 `usg4-token-*`、成本、预计月底 `:648`；卡底 availability 已有多条原因）。

## 四、诚实登记

- 任务读口当前 `items: []`（今日无未结任务），行形状取自域侧 schema `task_models.py`，非实测行样本。
- 运行统计的「待审批」若将来由审批域提供，属跨域拼装，需另立 change；本 change 不拼。
- token 三格在本环境是「上游仪表盘腿 degraded」，换环境可能变成有值——文案必须跟着 `sources` 状态走，不能写死。

## 五、复现命令

```bash
TOK=$(grep -o '^SEAKOI_DOMAIN_INTERNAL_TOKEN=.*' ~/.sekoi/domain.env | sed 's/.*=//' | tr -d '"')
H=(-H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK")
curl -s "${H[@]}" 'http://127.0.0.1:8101/v1/tasks?status=open&limit=2'
curl -s "${H[@]}" 'http://127.0.0.1:8103/v1/runs/stats?from=2026-11-14&to=2026-11-23&bucket=day'
curl -s "${H[@]}" 'http://127.0.0.1:8103/v1/runs/rn_01M7DAJTBYB7BTNMK0AKEWYTGH/events?limit=3'
curl -s "${H[@]}" 'http://127.0.0.1:8103/v1/runtime/hermes/usage?days=7'
```
