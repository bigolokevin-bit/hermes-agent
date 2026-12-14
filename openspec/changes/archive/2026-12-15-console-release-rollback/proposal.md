# console-release-rollback

## 背景

`console-release-surface`（对外上线面）在归档前自查发现：其 delta 里含 A3「上线动作可回滚」，
措辞是 `The system SHALL 允许回滚最近一次上线`；但实现侧在 2.4a 被标记 BLOCKED，
理由是上游与域侧都没有对外上线的回滚写口，也没有「上一生效版本」指针。

若照原样归档，这条从未实现的 SHALL 会并入主 specs，等于对外宣称具备一个并不存在的能力。
因此 A3 从该 change 转出，由本 change 承接，主 spec 里不留未实现的 SHALL。

## 依据

`docs/contracts/release-surface-observable-fields.md` 的「不可观察字段」节：

- **回滚基线（上一生效版本）**：版本读口只给 `currentVersionId` 与历史列表，
  没有「上一生效版本」指针；也没有对外上线的回滚写口。
- `employee.version.rolled_back` 是**员工版本**回滚，与对外上线回滚不是同一语义。

## 未纳入本次变更（转出）

**A3「上线动作可回滚」整条撤回**（P5 收口，2026-12-03）：原 `specs/release-surface/spec.md`
的 `Requirement: A3 上线动作可回滚（需先有回滚写口）`、`Scenario: 回滚一次上线` 与
`Scenario: 回滚失败` 已从本 change 删除，并置 `skip_specs: true`。理由：上游没有对外上线
回滚写口，也没有「上一生效版本」指针，任何 SHALL 都只能靠猜基线实现；主 specs 不得留下
没有实现的 SHALL/Scenario。等什么解阻：0.1 二选一（新增回滚写口与上一生效版本指针；或产品
拍板「配置回滚 + 重新上线」为等价语义）后再以新 delta 重新提交。在 `tasks.md` 中 0.1
（L9）保持未勾，1.1–3.2 一并保持未勾。

## 本 change 只做一件事

在拿到回滚写口（或产品侧拍板改由员工域承接）之后，把「对外上线回滚」做成可执行、可观察、
可反例验证的动作。**在此之前不新增读口、不造历史行、不在界面上放假按钮。**

## 非目标

- 不改 `console-release-surface` 已交付的部分（上线面四块、上线前检查、配置回滚）。
- 不改其它 change 的写域。

## 产品裁定（2026-12-15，取消本变更）
产品侧决定：**取消「数字员工发布版本」概念**，员工的预算、知识范围、技能、授权等改为
「拆成独立配置项、保存即写入档案并立即生效」；对外上线回滚（A3）因此**不实现**。

- 依据：域侧 `PATCH /v1/employees/{id}` 的 `LIVE_FIELDS`（budget / knowledgeScopes /
  skillRefs / grantIds / responsePolicy / memoryScope / jobDescription）走 live 覆盖，
  立即生效、不产生新版本；BFF `PATCH /api/employee?id=` 已透传。
- 已落地：员工详情删「历史版本与对比」节、「版本发布」rail 指标、「生效版本」行；
  预算与知识范围保存改 PATCH 实时写，成功文案「已保存，立即生效」。
- 结论：本 change 不再需要回滚写口与「上一生效版本」指针，关闭为「产品裁定：不实现」。
  若将来重新引入发布/回滚语义，需以新 change 重新提交 delta。
