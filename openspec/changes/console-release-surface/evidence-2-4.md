# 2.4 回滚：上线回滚（无写口，阻塞）+ 配置回滚（真写，留痕）

日期：2026-12-01 ｜ 按总控 2026-12-01 裁定拆半执行（原任务「回到上一生效版本并留痕」按能力一分为二）。

## 一、上线回滚（2.4a）：BLOCKED，页面只声明不可回滚

依据 2.1 契约 `docs/contracts/release-surface-observable-fields.md`「不可观察字段」节：

- 没有对外上线的回滚写口；
- 没有「上一生效版本」指针（版本读口只有 `currentVersionId` + 历史列表；`employee.version.rolled_back` 是员工版本回滚，语义不同）。

页面落地（`apr5-release-rollback-launch`，`data-blocked="1"`）：

- 状态行：**「当前不可回滚」**；
- 原因行：「没有对外上线的回滚写口，也没有『上一生效版本』指针（2.1 契约已逐项取证）。这里不给按钮——点了没反应的按钮等于假装能回滚。」
- **块内按钮数 = 0**（探针实测，机器判据之一）。

## 二、配置回滚（2.4b）：走既有实时配置写口，写前写后各读一次

写口链路（复用现网真写门）：`PATCH /api/employee?id=<emp>` → 域 `PATCH /v1/employees/{id}`：

- 头：`If-Match: <revision>`（裸数字）、`Idempotency-Key`、`X-Console-Write: 1`、`X-Console-CSRF`（双提交 cookie 同名）、`content-type: application/json`；
- 体：只带一个字段（如 `{ knowledgeScopes: [...] }`）；
- 域侧把六个实时配置字段（`knowledgeScopes/skillRefs/grantIds/budget/responsePolicy/memoryScope`）落到 `employee.live_config` 覆盖层，并写审计 `employee.live_config_changed`（`services/domain/versions.py:279`）。

前端落地：

- `employeeEdits.ts` 新增导出 `saveEmployeeLiveField(empId, revision, field, value)`（复用内部 `patchEmployeeProfile`，体里只带该字段）；
- `ReleaseSurface.tsx` 新增 `RollbackPanel`：字段 chips（六字段）→ 按版本历史逐行列出历史值（与当前生效值相同的行禁用并写「与当前相同」）→「回退到此值」；
- 写后**重新读** `/api/effective-config?id=`，结果行写「写前 X → 写后 Y（vN 的历史值）。这是配置回滚，不是对外上线回滚；对外上线仍不可回滚。」；
- 失败（写口拒绝）：`apr5-release-rb-fail`「回退没有成功：<原因>。当前生效值未变，不要当作已回退。」，**不出结果行**；
- 版本历史为空：`apr5-release-rb-nohistory`「版本读口没有回传历史行：不清楚这个字段的历史值，不猜。」

## 三、实机读数（`docs/_artifacts/release-surface/readout-2-4-rollback.json`，`ok:true / fails:[]`）

员工 `emp_86A81CE8FF6F42E187BCF2B540`（在岗，v6 知识范围 = `["product_assistant","nist-ai-rmf-100-1"]`，v4 = `["product_assistant"]`）。

| 项 | 读数 |
|---|---|
| 上线回滚块 | 状态「当前不可回滚」；原因点名缺写口与缺「上一生效版本」指针；**按钮 0 个** |
| 配置回滚块 | 声明「这是配置回滚…它不是对外上线回滚，两者不混为一谈」 |
| 当前生效值（写前） | `["product_assistant","nist-ai-rmf-100-1"]`（来源：version v6，无 live 覆盖） |
| 真写 | 点 `apr5-release-rb-apply-knowledgeScopes-4` → `PATCH /api/employee?id=<emp>`，`If-Match: 7`，体 `{knowledgeScopes:["product_assistant"]}`（只这一个字段） |
| 写后读回 | `/api/effective-config` → `liveConfig.knowledgeScopes = ["product_assistant"]`，`overrides=["knowledgeScopes"]` |
| 审计 | `employee.live_config_changed` 窗口内事件 **2 → 3**（写前 2 条，写后 3 条） |
| 结果行 | 「已写入实时配置覆盖：knowledgeScopes 写前 […] → 写后 ["product_assistant"]（v4 的历史值）。这是配置回滚，不是对外上线回滚；对外上线仍不可回滚。」 |
| 恢复写 | 再用同一写口写回 `["product_assistant","nist-ai-rmf-100-1"]`（= 当前版本值），读回确认 live 覆盖已等于版本值；该次写入同样留审计（不称「撤销」） |
| 失败腿（PATCH 拦为 409） | 「回退没有成功：版本前置条件不满足。当前生效值未变，不要当作已回退。」；结果行**不存在** |
| 页面宽 | 1440 = innerWidth 1440 |

图：`release-2-4-before.png`、`release-2-4-after.png`、`release-2-4-write-failed.png`。

## 四、诚实登记

- 上线回滚无写口，本拍只声明「不可回滚 + 原因」并**不放按钮**；2.4a 保持未勾（BLOCKED），等产品侧定写口后另起一拍。
- 配置回滚是「把字段写回历史版本的值」，与「对外上线回滚」不是同一件事，页面与结果行都逐字标明。
- 恢复写留下的是「与版本值相同的 live 覆盖」而非删除覆盖——现有写口没有「清空覆盖」语义，不假装撤销。
- 历史值以版本快照为准（`/api/employee-versions`）；该读口不回传的字段不猜。
- 2.6 已按裁定收窄为两条反例（未过检查被阻止 / 配置回滚失败不显示已回滚），上线回滚那条随 2.4a 挂起。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/approvals/approvals.release.rollback.test.tsx` → **4 passed**；`vitest run src/modules/approvals/approvals.release` → **5 files / 19 passed**。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes），entry **`assets/index-DhA2of98.js`**；9122 `/` = 200 且引同一 entry，entry = 200。
