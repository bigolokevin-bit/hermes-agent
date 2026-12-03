# 归档说明：employee-live-config（2026-12-04）

**裁定**：整条 change 归档，「单字段即时生效」通道不实施。依据 P1「配置即版本」
（`docs/plans/console-plan-20261203.md` P1；编号 ④ 定义在
`docs/_artifacts/plan-20261203/pending-decisions-20261204.md`）。

**为什么**：写口已收敛到版本写口。六业务字段
`knowledgeScopes / skillRefs / grantIds / budget / responsePolicy / memoryScope`
不进 `PATCH /api/employee`，只走 `POST /api/employee-versions`——见 bff
`apps/console/field_allowlist.py:31-36`（「只能走版本写口 POST /api/employee-versions (E4)，
不得进 PATCH /api/employee」），以及控制台预算按钮已改文案「保存为新版本」
（`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2801`）。

## 逐条 SHALL 处置

| 原条款 | 处置 | 承接方 |
|---|---|---|
| 单字段即时生效（六字段 PATCH 即生效） | **撤回** | `console-employee-config-write`：六字段经版本写口，保存即建新版本 |
| 版本退为快照（不再是唯一修改通道） | **撤回**（方向相反：版本就是唯一写通道） | 同上 |
| 改动可追溯（写 `live` 来源审计） | **撤回**（无 live 写 ⇒ 无 live 审计） | 版本发布审计 `employee.config_version_published` 等价可追溯 |

## 任务遗留

- 2.1「`PATCH /api/employee` 增加六字段」：撤回，不实施（域侧 `PATCHABLE` 已按 P1 收窄）。
- 3.1「左栏去掉『经版本』限制」：撤回，不实施（左栏现按版本写口呈现）。
- 其余 10 条在 `l2-dataplane` 已实现并留证（见各条 `证据：` 行）；live 存储与合并逻辑保留在域侧，
  作为将来若产品重新拍板时的既有基础，不属本 change 待交付范围。

## 生效影响

`scripts/check-scenario-evidence.mjs` 的 `walk()` 跳过 `archive/`，故本 change 的 3 条
Scenario（调整预算上限 / 主动固化 / 改预算）不再参与扫描；对应 3 条冻结已从
`scripts/scenario-evidence.baseline.json` 删除（闸只准减）。
