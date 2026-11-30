# 证据 2.1 · 技能列读口：接通判定与列语义裁定

日期：2026-11-30。租户 `t_seakoi_pilot`。任务原文：`2.1 技能列读口：接通知识/技能侧（当前 knowledge/spaces 404）；若回包不给按员工技能数，先裁定列语义｜M｜依赖 1.1`。

## 一、两个候选读口的现状（现查，非引用旧结论）

| 候选口 | 直连读数（8101，带 `X-Tenant-Id` + `X-Internal-Token`） | 性质 |
|---|---|---|
| `GET /v1/knowledge/spaces` | **404 `{"detail":"Not Found"}`** | 域服务无此路由；BFF 侧再把 `/api/knowledge/{spaces,sources,citations}` 列入 `_KNOWLEDGE_NOT_WIRED_ROUTES`，fail-closed 回 404 信封。接通要改 `bff-v4-serve` 仓 + 域服务加路由，属另一条 lane |
| `GET /v1/matrix/employees` | **200**，item 键 `budget, currentVersionId, effectiveFrom, employeeId, lifecycleState, name, skillCount, skillRefs, title` | 已接线、按员工归组；`skillRefs[]` 是引用编号数组，`skillCount` 是声明计数 |

技能列当前实际取数腿就是 `/agent-api/api/matrix`（`EmployeesModulePage.tsx` 的 `readMatrixFacts`），没有走知识侧。

## 二、列语义裁定

**裁定：技能列的语义＝「该员工已挂载的技能引用数」，读口取 `/api/matrix` 的 `skillRefs[]` / `skillCount`；知识侧的 `knowledge/spaces` 不作为技能列读口，其 404 不阻塞本列。**

理由三条：

1. **语义对得上**：`matrix` 按 `employeeId` 归组，`skillRefs` 就是该员工挂载的技能引用，`skillCount` 是其声明计数 —— 正是「技能」列要表达的量。`knowledge/spaces` 表达的是「知识分区目录」，是知识覆盖面，不是技能挂载，两者不可互换（1.1 已把主模型列的同型误配否掉，这里不重蹈）。
2. **matrix 已经接线且在产出真值**：本租户两名员工实测 `skillRefs: []`、`skillCount: 0` —— 是**真零**（订阅关系确实为空），不是读不到。1.2/1.3 已把三态做全：矩阵腿失败 → `未接入`（点名 `/api/matrix`）；口通但回包无该员工行 / `skillRefs` 空 → `无`（真空集）；加载中 → `—`。
3. **知识侧要改仓才能接，且不是本列的前置**：`/v1/knowledge/spaces` 在域服务上 404，BFF 侧是 fail-closed 白名单；接通需同时改 `bff-v4-serve` 与域服务，跨 lane、且不会让技能列多出任何信息（最多多一个「技能目录条数」，那是目录规模，不是该员工挂载数）。

## 三、诚实登记（不把未接线说成已交付）

- `knowledge/spaces`、`knowledge/sources`、`knowledge/citations` 仍 **404**；`mcp/servers` 仍 **404**（8101 直连同为 `{"detail":"Not Found"}`）。这些属 2.2/2.3 的口，本拍不代为声明已通。
- 技能列**不需要**从知识侧补任何数字；若后续产品确要「技能目录规模」，应单列一栏并等知识口接通，不能塞进「技能」列冒充挂载数。
- 本列不显示「技能目录 N 条」这类跨员工同值信息（那是平台面，不是员工面）。

## 四、本拍结论

- 2.1 为**裁定类**产出，零源码改动：技能列读口已在 `matrix` 上接通，三态文案 1.2/1.3 已落地，无需再改码。
- 待知识侧真接通后，本裁定不失效：技能列仍取 `matrix.skillRefs`，知识口只服务「知识与范围」类展示。

## 五、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → exit 0（本拍零源码改动，形式门槛）。
- 未 `npm run build`（未动 `web/src`），9122 仍引上一代 entry。
