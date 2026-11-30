# 证据 2.3 — 引用 / 成功率读口

日期：2026-11-30　租户：`t_seakoi_pilot`（上游 8101 domain / 8103 runtime，带 `X-Tenant-Id` + `X-Internal-Token`）

任务原文：`2.3 引用/成功率相关读口：接通 knowledge/citations 与近 7 天运行统计口，确认成功率分母口径`

## 一、两个候选读口现状（现查）

| 口 | 直连读数 | 结论 |
|---|---|---|
| `/v1/knowledge/citations?limit=3`（8101） | **404** `{"detail":"Not Found"}` | 域服务无此路由；BFF 侧 `/api/knowledge/citations` 亦在 `_KNOWLEDGE_NOT_WIRED_ROUTES` 里 fail-closed 404 |
| `/v1/runs/stats?from=2026-11-14&to=2026-12-01&employeeId=emp_86A8…`（8103） | **200** | totals `{runs:85, succeeded:84, failed:0, cancelled:0, interrupted:0, running:1, pending:0, costUsd:1.260305, unknownRuns:0, sampleCount:84, successRate:1.0}` |

同员工 runs 列表（8103 `/v1/runs?employeeId=emp_86A8…&limit=100`）：**200**，`items 85`，`Counter({'completed': 84, 'running': 1})`。

## 二、成功率分母口径（裁定）

- **分子 = succeeded**；在列表页落地的等价实体是 runs 条目 `status === "completed"`。
- **分母 = succeeded + failed**（`completed + failed`）。
- **不入分母**：`running` / `cancelled` / `interrupted` / `pending` / `unknownRuns`——不把未终态当失败，也不把它们当样本。
- 分母为 0 → 列写「无」（真空集文案已由 1.3 落地，`title` 含「真空集，不是未接入；不补 0%」），**不补 0%**。

**词表映射的实测对照**（本拍现查，非推断）：

| 来源 | runs | succeeded/completed | failed | running | 成功率 |
|---|---|---|---|---|---|
| `/v1/runs` 列表聚合（页面实现） | 85 | 84（`completed`） | 0 | 1 | 84 ÷ 84 = **100%** |
| `/v1/runs/stats`（同窗同员工） | 85 | 84（`succeeded`） | 0 | 1 | `successRate` **1.0** |

两馆逐项吻合 ⇒ `completed ≡ succeeded`，页面 `runRate()`（`EmployeesModulePage.tsx:414-418`）的口径与统计口一致。

## 三、裁定：不新增前端腿，`run-stats` 作对账口

- 页面成功率取的是**同一窗口（近 7 天）同一员工**的 runs 列表聚合，与 `/api/run-stats` 同口径同结果；再加一条 `run-stats` 请求对本列**不增加任何信息**，只增加一次往返与一处口径分叉风险。
- 因此 `run-stats` 登记为**对账口**（本文件读数即对账证据，供 3.2「计数一致」复用），不进页面渲染路径。
- 若未来需要「按日分的成功率曲线」，再单独接 `bucket=day`，那是新列/新图，不属本 change。

## 四、引用（citations）判定

- 列表页表头八列：员工 / 部门·岗位 / 可上岗 / 主模型 / 技能 / 今日预算 / 近 7 天 / 成功率——**没有引用列**。
- `knowledge/citations` 的 404 属「路由未接」（BFF fail-closed + 域服务无路由），接通需跨 lane 改 `bff-v4-serve` 与域服务；对**本页**无字段可填，故**不阻塞本 change**。
- 知识/引用类数据的真实消费面在能力页与知识页（各自 change），本文件只登记，不代声明已通。

## 五、诚实登记

- 未接线且本次未接的：`/api/knowledge/{spaces,sources,citations}`、`/api/mcp/servers`、`/api/tools`（均 404/fail-closed）。
- 本拍**零源码改动**（口径与实现已一致，改码只会重复取数）；成功率列的三态（未接入 / 无 / —）在 1.2、1.3 已做全。

## 六、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- 零源码改动，未 `npm run build`，9122 仍引 `assets/index-wbY3UcfI.js`（`/` 200）。
