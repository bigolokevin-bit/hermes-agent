# 6.1 归档前修正：删掉未实现的 Scenario + 机械闸

2026-12-01。总控第四次抓到同一毛病（delta 里留着未实现的 Scenario），本次是第 1 条 Requirement 的两支。本文件记录删改与防复发措施。

## 一、被删两支原文（删前自 `specs/overview-runs/spec.md` 第 14–21 行）

```
#### Scenario: 任务可派
- **WHEN** 任务处于待派且存在合适员工
- **THEN** 卡片显示建议派发对象与该建议依据
- **AND** 提示与任务详情中的可派判定一致

#### Scenario: 任务不可派
- **WHEN** 任务因无合适员工或预算不足而不能派发
- **THEN** 卡片写明具体原因
- **AND** SHALL NOT 显示空白提示区或通用的「待处理」字样
```

删除理由：1.1 是 BLOCKED（任务读口 `Task` 无候选人、无预算、无排期时刻），5.2 的「下一步建议四支」也未勾。这两支既无实现也无取证，并入主 specs 就是无人守的承诺。

## 二、同条 Requirement 的 SHALL 句一并收窄

原句「The system SHALL 在任务看板卡呈现下一步提示，每种结论都带原因（如无合适员工、预算不足、建议派给某人、已排期等待触发）」跨到了未实现能力，改为只承诺已实现的部分：

- 标题：`### Requirement: 看板卡声明派人建议的能力边界`
- SHALL：常驻一块声明，写明本视图不提供派人建议（上游无候选人与预算字段、只有截止时间，排期需在任务系统里做）；不编造人选，也不以空白区代替说明。
- 保留唯一 Scenario：`提示字段无读口`（并在 `web/src/modules/tasks/tasks.plan.gap.test.tsx` 里以 `// 覆盖规格 Scenario: 提示字段无读口` 引用）。

## 三、计数与校验

- 删后：**4 条 Requirement / 11 条 Scenario**（删前 4 / 13；2.2 那拍已把「第 N/M 步」支转出）。
- `openspec validate --strict console-overview-runs` → `Change 'console-overview-runs' is valid`，exit 0。
- `openspec validate --all` → `Totals: 17 passed, 0 failed (17 items)`。

## 四、机械闸（防第四次）

新增 `scripts/check-scenario-evidence.mjs`：扫未归档 change 的 `specs/**/spec.md` 中每个 `#### Scenario:` 标题，去 `web/src/**/*.test.tsx` 与 `docs/_artifacts/**` 找同名引用；找不到打印 `Scenario 无证据 | <change> | <spec> | <名称>` 并非零退出。

- 首次运行（本 change）：`Scenario 无证据 …` 共 7 条（提示字段无读口、回包带执行步数、回包缺执行步数、窗口内有运行、窗口内无运行、token 读口 degraded、回包缺 token 字段）→ 说明这些用例确实没被任何文件按规格名引用。
- 处置：在对应测试文件头部加 `// 覆盖规格 Scenario: <名称>` 引用（5 个文件：`tasks.plan.gap.test.tsx`、`runs.behaviour.steps.test.tsx`、`runs.mixcard.test.tsx`、`runs.behaviour.empty.test.tsx`、`usage.tokens.na.test.tsx`），未动任何产品代码。
- 复跑：`OK：1 个 change、11 条 Scenario 均有证据引用。`，exit 0。
- 全仓复跑（不带参数）：77 条 Scenario / **53 条无证据**，集中在 shell-navigation、knowledge-connectors、employee-live-config、employee-soul、release-rollback —— 本闸按 change 逐个启用，各条 change 在自身归档时补，不在本拍顺手改。

## 五、自验

- `tsc --noEmit -p tsconfig.app.json` = 0；`vitest run src/modules/runs src/modules/duty src/modules/tasks` → **46 files / 540 passed**。
- 本拍零产品代码改动（只加注释与规格文档 + 新脚本），未重建 dist；9122 仍引 `assets/index-DapzmI7X.js`。
