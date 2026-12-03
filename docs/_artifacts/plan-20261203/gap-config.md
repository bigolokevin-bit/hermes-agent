# 员工配置面/治理面 · 写口缺口（2026-12-03 只读勘查）

仓：`hermes-agent`（前端 `web/src`，BFF 前缀 `/agent-api/api/*`）+ `bff-v4-serve`（BFF `apps/console/server.py`，域 `services/domain/`）。
**结论三分法**：`走版本✅` = 写口存在且域侧接受（是否真产生新版本见"实际语义"列）；`PATCH 会被拒❌` = 只走 `PATCH /api/employee` 且字段不在 `PATCHABLE`；`无写口⛔` = 路由/域端点缺失。

`PATCH /v1/employees/{id}` 对不在其中的键整单 400 `employee.immutable_field`（`versions.py:115-121`），**不是逐字段忽略**。

> **2026-12-04 复核（本节 §1 表已被 P1 推翻，读表前先读这里）**
>
> 本文件 §1 写于 2026-12-03，当时依据的 `PATCHABLE` 只有 6 字段。此后域侧已改（live 部署实例在 `bff-v4-serve/services/domain/`，不是 `l2-dataplane`）：
>
> - `PATCHABLE` 现值 = `{"name","avatarRef","title","ownerUserId","managerEmployeeId","approvalRef","department","accessMode"}`（`services/domain/versions.py:18-31`，提交 `a0d9c6d6`「部门/accessMode 可写 + access-members 路由」）。
> - 因此 **identity（带 department）与 permission（accessMode）的 PATCH 是被接受的**：整单通过、`revision+1`、不产生版本。§1 的「PATCH 会被拒❌」对这两节**已不成立**。
> - `accessMode` 另有枚举校验（`versions.py:143-147`：切 allowlist 而名单空 → 400），不是静默接受。
> - access-members 域侧**已有** POST/GET/PUT 路由（`http_app.py:300/352/…`），P1.4 的 25 例测试在 `services/domain/tests/`；§1 的「域侧无路由 ⛔」已不成立。
> - 版本回滚端点**已有**：`POST /v1/employees/{id}/versions/{vid}/rollback`（`http_app.py:699` → `versions.py:281`，提交 `37a5b0df`），§2/§3 里「无 rollback 端点」已不成立。
> - **knowledgeScopes 仍不在 `PATCHABLE`**：`PATCH /api/employee` 送它仍整单 400；它走版本（`POST /versions` 的 `initialVersion.knowledgeScopes`，`service.py:145`）或配置提案（`config_proposals.py:39`）。§1 knowledge 那行仍然有效。
> - §5「待改」清单里 identity/permission/knowledge 三条据此已作废或只剩「走版本」这一半，动手前按现值复核，勿据旧表改镐。

## 1. 配置十节写口对照

节定义：`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:605-616`（`id/label/writable`）；分派：同文件 `3538-3572`。

| 节 id（行） | label / writable | 前端保存函数（行） | BFF 路由（server.py 行） | 域侧 handler（行） | 结论 | 实际语义 |
|---|---|---|---|---|---|---|
| `identity`（606） | 身份与组织 / true | `saveEmployeeIdentity`（`employeeEdits.ts:171`，页面调 `1060`） | `PATCH /api/employee`（262） | `http_app.py:567` → `versions.patch_employee`（`versions.py:27`） | ~~PATCH 会被拒❌（改到部门时）~~ **PATCH 接受**（复核见上：department 已入 PATCHABLE） | `name`/`title` 可过；`buildIdentityPatch` 会带 `department`（`employeeEdits.ts:147-155`，字段存在见 `employee_list.py:175`），只要部门一变整单 400。live patch：`revision+1`，不产生版本（`versions.py:96-120`） |
| `lifecycle`（607） | 生命周期 / true | `postTransition`（`employeeEdits.ts:265`，页面 `1365`） | `POST /api/employee-transitions`（269） | `http_app.py:237` → `lifecycle.transition`（`lifecycle.py:32`） | 走版本✅ | 状态机独立写口，非版本；审计 `employee_version_ref`（`lifecycle.py:159`） |
| `permission`（608） | 权限与授权 / true | 三族：`saveEmployeeAccessMode`（`employeeEdits.ts:501`，页 `1707`）／`addAccessMember`（`525`，页 `1735`）／`removeAccessMember`（`538`，页 `1755`）／`createGrant`（`440`，页 `2005`）／`revokeGrant`（`452`，页 `2029`） | `PATCH /api/employee`（262）／`POST|DELETE /api/employee-access-members`（309；DELETE 族 320-322）／`POST /api/employee-grants`（277） | accessMode 无域端点；access-members **域侧无路由**（`http_app.py` 无 access）；grants → `http_app.py:256/275` → `grants.py:85/207` | accessMode ~~PATCH 会被拒❌~~ **PATCH 接受**；成员 ~~无写口⛔~~ **域侧已有路由**；grants：走版本✅ | `accessMode` 不在 `PATCHABLE`（`versions.py:18`），域侧也无该列；`/v1/employees/{id}/access-members` 在 `http_app.py` 不存在，BFF 转发必 404。grants 是独立写口，新 grant 下一次发版才进 `grantIds` |
| `capability`（609） | 能力与技能 / true | `toggleSkill`（页 `2258-2278`，`PUT /api/skills/toggle`） | **BFF 未注册**（`server.py` 只有 `GET /api/skills`：683；`do_PUT=_reject_write`：2115） | Hermes dashboard `PUT /api/skills/toggle`（`hermes_cli/web_routers/skills.py:435`，`profile` 参数） | 走版本✅ | 绕 BFF 直写 dashboard（页面注释 `2386`），按 profile 落 `config.yaml`；不随版本 |
| `tools`（610） | 工具与 MCP / true | `toggleToolset`（页 `2403-2419`，`PUT /api/tools/toolsets/{name}?profile=`） | **BFF 未注册**（只有只读探测 1628/1632） | dashboard `tools.py:273` `toggle_toolset` | 走版本✅ | 同上，profile 级；不随版本 |
| `budget`（611） | 预算与成本 / true | `postEmployeeVersion`（`employeeEdits.ts:1298`，页 `2649`）+ `buildBudgetVersionBody`（`1259`） | `POST /api/employee-versions`（287） | `http_app.py:588` → `versions.create_version`（`versions.py:167`） | 走版本✅ | 真新版本；`budget` 形状校验 `versions.py:198-201`；`effectiveFrom` 必须晚于最新版（`222`） |
| `versions`（612） | 历史版本与对比 / **false** | 无（只读+diff：页 `2893`、`2981`） | `GET /api/employee-versions`（564） | `http_app.py:609` → `versions.list_versions`（`versions.py:38`） | 走版本✅（只读） | 版本链只读，无写口即设计如此 |
| `knowledge`（613） | 知识与范围 / true | `saveEmployeeKnowledgeScopes`（`employeeEdits.ts:1195`，页 `3172`）→ `patchEmployeeProfile`（`1160`，PATCH） | `PATCH /api/employee`（262） | `versions.patch_employee` | **PATCH 会被拒❌** | 体为 `{knowledgeScopes}`，不在 `PATCHABLE` → 400（前端注释"实时写口可改"与域侧不符）；随版本走只有 `POST /versions` |
| `model`（614） | 模型与提示词 / true | 仅 SOUL 正文：页 `3429-3430` `PUT /api/profiles/{name}/soul`；**无模型选择** | BFF 未注册（无 `/api/profiles` 路由） | dashboard `profiles.py:976`（soul） | 走版本✅（仅人格）／模型本身：**无写口⛔** | 见 §2 |
| `channels`（616） | 通信桥 / true | `bridgeWriteUrl`（`commBridgeWrite.ts:220`）`PUT /api/messaging/platforms/{id}`（页 `3563`） | BFF 未注册（无 `/api/messaging`） | dashboard `messaging.py:1046` | 走版本✅ | profile 只走 body（`commBridgeWrite.ts:224-232`）；不随版本；绕 BFF 写门（无 CSRF/幂等） |

补充：BFF 写路由表注册点 `server.py:262-327`；`/api/employee` 的 `passthrough_headers=("If-Match",)`（267）保留乐观锁。

## 2. 「按员工选模型」

| 项 | 事实 | 位置 |
|---|---|---|
| dashboard 写口 | `POST /api/model/set`，`profile: Optional[str]` query，写 `~/.hermes/config.yaml`，只影响新会话 | `hermes_cli/web_routers/models.py:376-380` |
| 前端封装 | `setModelAssignment(body, profile)` → `appendProfileParam("/api/model/set", profile)` | `web/src/lib/api.ts:738-745` |
| 唯一调用方 | ChatSidebar 模型选择器（当前会话/管理 profile） | `web/src/components/ChatSidebar.tsx:764` |
| 员工→profile 映射 | 已有纯函数 `employeeProfileName(employeeId)`（`emp_9F3A`→`emp-9f3a4b7c`） | `web/src/modules/chat/employeeProfile.ts:14` |
| 员工详情模型节 | 只读写 SOUL.md，无模型字段/选择器 | `EmployeeDetailModulePage.tsx:3397-3435` |
| BFF | 无 `/api/model/set` 路由（`do_PUT` 被 `_reject_write` 拦：`server.py:2115`），故只能同源 dashboard 直连 | `apps/console/server.py:2115` |

结论：能力齐（profile 映射 + setModel API + dashboard 写口），但员工详情未接线；**无需改 BFF**（直连 dashboard 与 skills/tools 同模式），接线只需前端。

## 3. 配置提案与回滚

| 项 | 事实 | 位置 |
|---|---|---|
| 现有提案只有技能提案 | BFF `/api/skill-proposals`（写 236、读 752、详情/审批 887-891），独立服务 8104 | `server.py:172,236,752,887` |
| 域侧配置提案 | `grep proposal services/domain/*.py` = 0；配置变更无"提案"实体 | 未命中 |
| 生效版本指针 | 只有 head：`employee.current_version_id`（`repository.py:520` 更新；`policy.py:158` 用它选当前版本），**无 previous/上一生效版本指针** | `repository.py:520`、`policy.py:158` |
| 等价读径 | `GET /v1/employees/{id}/versions`（E15）返回 `jobDescription/knowledgeScopes/skillRefs/grantIds/responsePolicy/memoryScope/budget` 全字段（`projections.py:21-35`），支持 `limit/cursor`；`GET effective-config?at=` 可做时间点回看（BFF 49） | `http_app.py:609`、`projections.py:21` |
| 回滚写口 | 无 rollback 端点（BFF/域 grep `rollback` 仅 DB 事务）；`saveEmployeeLiveField` 名义"配置回滚"实为单字段 PATCH（`employeeEdits.ts:1186`），只有 `PATCHABLE` 六字段能过 | `employeeEdits.ts:1186` |
| 发旧版可行性 | `create_version` 只要求六字段在场 + `effectiveFrom` **严格晚于**最新版（`versions.py:189-191,220-223`），故"拿旧版字段+新时间再发一版"技术上可做；提权差异仍需 `approvalRef`（`212-247`） | `versions.py:167-247` |

结论：**不能"回滚"**——没有 rollback 写口、没有 previous 指针；可做的是客户端重放（读旧版本行 → 组装六字段 → 新 `effectiveFrom` → `POST /versions`）。缺：`previousVersionId`/rollback 端点、以及发布前 diff 的服务端校验（现在 diff 纯前端 `diffVersionFields`，`employeeEdits.ts:838`）。

## 4. 各治理字段的域侧字段与校验

| 治理面 | 域字段/位置 | 校验位置 | 能随版本？ |
|---|---|---|---|
| 知识范围 | `knowledgeScopes`（`projections.py:27`） | `service.py:145-148`（数组字符串）；`versions.py:189`（必填） | 能（`POST /versions`）；现前端走 PATCH → 被拒 |
| 记忆 | `memoryScope`（`projections.py:31`） | `service.py:86-95`（对象/`employeeScope`/`teamScopeIds`/`retentionDays`） | 能 |
| 对话策略 | `responsePolicy`（`projections.py:30`） | `service.py:53-73`（`triggers` 子集、`mode=realtime`、`loopGuard`、`fallback`） | 能 |
| 技能 | `skillRefs`（`projections.py:28`） | `service.py:150-160`（每条需 `skillId`+`version`） | 能（引用，不含开关态） |
| 权限/授权 | `grantIds`（`projections.py:29`）+ grants 子资源 | `versions.py:208-247` 提权判定 + `approvals.verify_and_consume_version`；grant 体校验 `grants.py:26` | 部分：`grantIds` 随版本；`accessMode`/access-members 域侧无字段（grep 空） |
| 工具组 | 无域字段；profile `platform_toolsets` | 无域校验（dashboard `tools.py:273`） | 不能 |
| 模型 | 无域字段；profile `config.yaml` | 无域校验（dashboard `models.py:376`） | 不能 |
| 预算 | `budget`（`projections.py:32`） | `versions.py:198-201` → `service._validate_budget` | 能（2026-12-03 起） |

## 5. 要接通的最小改动清单（只列文件与函数）

- **identity（部门）**：`bff-v4-serve/services/domain/versions.py::PATCHABLE`、`patch_employee`（或改 `web/src/modules/employee-detail/employeeEdits.ts::buildIdentityPatch` 不送 department，二选一，取决于契约是否允许改部门）。
- **permission · accessMode**：域 `services/domain/versions.py::PATCHABLE` + `patch_employee` 落库；`services/domain/http_app.py::patch_employee` 路由已复用。前端 `employeeEdits.ts::saveEmployeeAccessMode` 不改。
- **permission · access-members**：域 `services/domain/http_app.py` 新增 `POST/DELETE /v1/employees/{id}/access-members`（BFF 路由已就绪 `server.py:309/327`）；成员存储 `repository.py`。前端 `employeeEdits.ts::addAccessMember/removeAccessMember` 不改。
- **knowledge（走版本）**：`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx::KnowledgeScopesCard` 改用 `employeeEdits.ts::postEmployeeVersion` + `buildBudgetVersionBody` 同类组装（需新增 `buildKnowledgeVersionBody`）；不间 `saveEmployeeKnowledgeScopes`。或域 `PATCHABLE` 加 `knowledgeScopes`（与"配置即版本"方向相反）。
- **model（按员工选模型）**：`EmployeeDetailModulePage.tsx::ModelSection` 增加选择器，调 `web/src/lib/api.ts::setModelAssignment` + `@/modules/chat/employeeProfile.ts::employeeProfileName`；`web/src/lib/api.ts` 无需改。BFF 不改。
- **config 提案/回滚**：域 `services/domain/http_app.py` + `versions.py` 增 rollback 端点（或 `previousVersionId`），BFF `server.py::EMPLOYEE_EDIT_ROUTES` 增路由；前端 `employeeEdits.ts::saveEmployeeLiveField` 与 `modules/approvals/ReleaseSurface.tsx::RollbackPanel`（483 行调用点）改走新端点；`diffVersionFields`（`employeeEdits.ts:838`）不动。
- **capability/tools/channels 收口（可选）**：`apps/console/server.py` 增三条 dashboard 写代理（现为直连 dashboard，绕 BFF 的 CSRF/幂等门）；对应调用点 `EmployeeDetailModulePage.tsx::toggleSkill/toggleToolset`、`commBridgeWrite.ts::bridgeWriteUrl`。

## 6. 未确认

- 控制台同源 `/api/*` 到 dashboard 的反代规则（页面注释 `2386` 自述"不经 BFF"；部署层未核）。
- dashboard 直连写口的鉴权是否在生产等价于 BFF 写门（`server.py:2115` 只证明 BFF 自身拒 PUT）。
</content>
