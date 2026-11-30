# 2.1 对外上线动作的可观察字段（契约落档）

日期：2026-12-01 ｜ 任务：`2.1 定义「对外上线动作」的可观察字段：生效目标（渠道/对客面）、生效时刻、操作者、回滚基线；落成 docs/contracts/（M，依赖上线写口契约）`

## 一、产物

`docs/contracts/release-surface-observable-fields.md`（四节：可观察字段表 / 动作→审计 action 码 / 不可观察字段与原因 / 2.2 渲染约束 + 复现命令）。

## 二、四字段裁定（口径＝总控 2.1：写不出取证方式的一律改「不可观察」）

| 字段 | 裁定 | 取证方式 |
|---|---|---|
| 操作者 | **可观察** | `GET /api/audit?action=<本动作>&resourceId=<裸 employeeId>&from&to&limit` → `events[].actor{type,id}`，责任人另取 `responsibleHumanId` |
| 生效时刻 | **可观察** | 同一读口 → `events[].occurredAt`（缺则以 `recordedAt` 旁证并标注） |
| 生效目标（渠道/对客面） | **不可观察** | 无渠道/对客面实体：控制台与上游均无 `/api/channels`、无 connector 族；审计 `resource.type` 只有 employee/grant/task 类，指不到对外面 |
| 回滚基线（上一生效版本） | **不可观察** | 版本读口只有 `currentVersionId` + 历史列表，无「上一生效版本」指针；写侧无对外上线回滚口（`employee.version.rolled_back` 是员工版本回滚的既存标签，不是本语义）；审计里的 `employeeVersionRef` 只是那一刻的版本引用，不能反推成可回滚目标 |

## 三、动作 → 审计码映射（实测取值，2026-12-01）

| 上线动作 | 真实写口 | 取证 action 码 |
|---|---|---|
| 生命周期切换 | `POST /api/employee-transitions`（`{employeeId,to,reason}`，BFF `EMPLOYEE_EDIT_ROUTES`） | `employee.lifecycle.transitioned` / 被拒 `employee.lifecycle.denied` |
| 访问三态 | `POST/DELETE /api/employee-access-members`、`POST /api/employee-grants`、`PATCH /api/employee` | `employee.access_mode_changed`；授予 `grant.created` |
| 实时配置 | `PATCH /api/employee`、`POST /api/employee-versions` | `employee.live_config_changed`、`employee.version.created` |
| 审批决策 | `POST /api/approval/decision?id=<approvalId>`（→ 域 `/v1/approvals/{id}/decisions`） | `approval.decided`（旁证 `approval.consumed` / `approval.already_decided` / `approval.expired`） |

## 四、本拍实测读数（域 8101 直连，租户 `t_seakoi_pilot` + 内部 token）

- `?action=employee.lifecycle.transitioned&limit=1` → **200**，1 条；键：`eventId / schemaVersion / tenantId / occurredAt / recordedAt / sourceSystem / actor{type:"system",id:"employee-api"} / action / resource{type:"employee",id,ownerRef} / outcome / responsibleHumanId / employeeVersionRef / before{lifecycleState:"onboarding"} / after{lifecycleState:"active"} / correlationId / prevHash / hash`。
- `?resourceId=emp_86A81CE8FF6F42E187BCF2B540&limit=1` → **200**，1 条（`employee.live_config_changed`）⇒ **`resourceId` 取裸 id**。
- `?resourceId=employee:emp_86A81CE8FF6F42E187BCF2B540&limit=2` → **200 但 `{"events":[]}`** ⇒ 带类型前缀即空集（契约里已写明）。
- `?actorId=employee-api&limit=1` → 200，1 条 ⇒ 操作者维度也可过滤。
- 同员工最近 40 条的 action 分布：`budget.ledger_entry_applied` 24、`employee.updated` 8、`employee.live_config_changed` 2、`employee.lifecycle.denied` 2、`employee.access_mode_changed` 1、`employee.version.created` 1、`grant.create.denied` 1、`budget.ledger_ensured` 1。
- 读口红线（现查 BFF）：`/api/audit` `require_any: runId|taskId|actorId|resourceId|action|from|to`，无过滤 400；`limit` 缺省 50、上限 200。

## 五、诚实登记

- 本拍**零源码改动**：只定义契约，不改页面；2.2 才按契约渲染（两列可观察 + 两列不可观察说明）。
- 「生效目标」「回滚基线」在本 change 内保持不可观察：**不造读口、不摆示例行、不把「已保存」写成「已上线」**；接渠道绑定写口后另立 change 补。
- 审批决策写口路径以 BFF 现查为准（`POST /api/approval/decision?id=` → 域 `/v1/approvals/{id}/decisions`），未在写侧另造别名。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（project references 空跑）。
- `openspec validate --strict console-release-surface` → valid。
- 零源码改动，未重建 dist；9122 `/` 200 仍引 `assets/index-Bl6ilSPK.js` + css `index-lsZO16Vn.css`。
