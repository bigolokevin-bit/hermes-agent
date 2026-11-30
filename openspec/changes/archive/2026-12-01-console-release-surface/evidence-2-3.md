# 2.3 上线前检查：可取证项参与判定，无读口项降级为提示；拦截由服务端闸执行

日期：2026-12-01 ｜ 任务原文：`2.3 上线前检查：未过项列出并阻止上线，对客状态不变（M，依赖 2.1、检查项读口）`

## 一、总控三条硬要求的落点

1. **拦截必须是服务端拒绝** —— 已查实存在服务端闸：`l2-dataplane/services/domain/lifecycle.py` 的 `transition()` 在写事务**之前**用 `_guard` 校验，失败抛 `DomainError("employee.transition_guard_failed", msg, 409)`，生命周期不写、审计不落。本拍据此给出端到端取证（见第四节），未声称「前端按钮阻止」。
2. 端到端取证含拒绝码与随后读回：`before=draft → POST → 409 / employee.transition_guard_failed → after=draft`，审计事件 0 条。
3. 检查项逐项写清读口与阈值；写不出取证方式的两项（身份绑定、未决审批）降级为「提示，不参与拦截」并在界面标明（`data-blocks="0"` + 文案「提示，不参与拦截」）。

## 二、服务端闸（现查，权威来源）

- 位置：`l2-dataplane/services/domain/lifecycle.py`（`POST /v1/employees/{id}/transitions`；经 BFF `POST /api/employee-transitions` 透传）。
- 状态机：`STATES=(draft,onboarding,active,paused,offboarding,archived)`；`LEGAL={draft→onboarding, onboarding→active, active→{paused,offboarding}, paused→{active,offboarding}, offboarding→archived, archived→∅}`。
- 守卫：
  - `to=onboarding`：需 `list_versions > 0` 且有 `pending|active` 工位。
  - `to=active`（对外上线）：需 **active 工位** 且 **active 身份绑定**。
  - `to=offboarding`：需 `handoverTo`。
  - `to=archived`：恒 fail-closed（未实现交接校验）。
- 其它拒绝：`employee.illegal_transition` 409；缺 `reason` ⇒ guard_failed 409；缺幂等键 400 `request.missing_idempotency_key`；缺租户 400。
- BFF 写门在域闸之前：身份 → CSRF（`X-Console-CSRF` 与 cookie `console_csrf` 双提交）→ `Idempotency-Key` → `Content-Type: application/json` → `X-Console-Write: 1`。

## 三、检查项与取证方式（界面逐项显示「取证方式：」）

| 项 | 读口 / 表 | 判定阈值 | 参与拦截 |
|---|---|---|---|
| 生命周期可迁移 | `GET /agent-api/api/employee?id=`（`lifecycleState`）+ 域 `LEGAL` 镜像 | `LEGAL_NEXT[state]` 非空 ⇒ 过 | 是（`data-blocks=1`） |
| 有生效版本 | `GET /agent-api/api/employee-versions?id=` | 行数 > 0 | 是 |
| 有活跃工位 | `GET /agent-api/api/workstations?id=` | 任一行 `status === "active"` | 是 |
| 身份绑定有效 | 无读口（只有写口 `POST/DELETE /api/employees/{id}/identity-links`） | — | **否，提示**（服务端在 `to=active` 时仍会校验） |
| 未决审批已清 | 无读口也无闸（审批决策只作用于自身单据） | — | **否，提示** |

结论句三分支：有「参与拦截」项未过 ⇒「有可取证的前置项未通过：按当前条件执行上线会被服务端拒绝…」；有参与拦截项读不到 ⇒「有前置项读不到：不当作通过…」；否则 ⇒「可取证的前置项都已通过；服务端仍会在写入时复验（含身份绑定等无读口项）。」

## 四、实测读数（`docs/_artifacts/release-surface/readout-2-3-precheck.json`，`ok:true / fails:[]`）

草稿员工 `emp_217A91BA995044DFBB3E2E940B`（五项）：

| 项 | state | blocks |
|---|---|---|
| lifecycle | pass | 1 |
| version | pass | 1 |
| workstation | **fail** | 1 |
| identity | hint | 0 |
| approval | hint | 0 |

结论句：「有可取证的前置项未通过：按当前条件执行上线会被服务端拒绝，先把未通过项补齐。」

服务端闸端到端（页内 fetch，带真实写门头）：

| 步骤 | 读数 |
|---|---|
| 迁移前 | `GET /api/employee?id=` → `lifecycleState: "draft"` |
| 动作 | `POST /api/employee-transitions` `{employeeId, to:"onboarding", reason:"2.3 服务端闸取证（预期被拒）"}` |
| 响应 | **HTTP 409**、`code: "employee.transition_guard_failed"`、`message: "onboarding requires version and workstation"` |
| 迁移后读回 | `lifecycleState: "draft"`（**对客状态未变**） |
| 审计 | `action=employee.lifecycle.transitioned&resourceId=<裸 id>` 窗口内 **0 条**（被拒未落审计） |

图：`release-2-3-precheck-draft.png`（草稿员工五项与结论）、对照腿 `emp_86A8…`（在岗，workstation=pass）。

## 五、诚实登记

- 「身份绑定有效」无读口：控制台只有写口，服务端闸用 `repo.list_identity_links` 内部判定；本页只提示，不冒充已检查。
- 「未决审批已清」既无读口也无服务端闸，纯提示，不代表可以跳过审批。
- `LEGAL_NEXT` 是域侧 `LEGAL` 的**镜像**，域侧改表须同步本文件（已在代码注释写明）；不一致时的兜底是服务端 409。
- 拦截由服务端执行；前端不置灰按钮、不拦截点击——要求就是「拒绝发生在服务端」，前端只提前提示并在结论里说明会被拒。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/approvals/approvals.release` → **4 files / 15 passed**（含新 precheck 3 例：可取证项 pass/fail、无读口项 hint+blocks=0、读口失败落 unknown 不冒充通过）。
- `npm run build` → `hermes_cli/web_dist/index.html`，entry 见提交回执；9122 `/` 与 entry 均 200。
