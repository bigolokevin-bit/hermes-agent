# 1.2 缺读口文案骨架：看板「不提供派人建议」的常显声明

2026-12-01。对应 1.1 的读口缺口：上游任务读口只有截止时间（`dueAt`），**没有候选人、没有预算、没有排期时刻**，
所以这一栏不画建议人选，改成一块常显的能力边界声明——降级，但真实。

## 一、落地

`web/src/modules/tasks/TasksBoardModulePage.tsx`，紧跟页头、在建单表单之前：

```
<section className="tsk4-plan-gap" data-testid="tsk4-plan-gap"
         data-capability="assignee-schedule" data-missing="candidates,budget,schedule">
  <p data-testid="tsk4-plan-gap-title">本视图不提供派人建议：上游任务读口没有候选人与预算字段，只有一个截止时间。排期需在任务系统里做。</p>
  <p data-testid="tsk4-plan-gap-detail">任务读口现有字段：标题、指派对象、来源、状态、优先级、截止时间、进度备注；没有候选人、预算与排期时刻，所以这一栏不画建议人选。</p>
</section>
```

- 位置在页头之后、筛选 chips 之前 ⇒ 不受状态列筛选/搜索/空集影响，**永远在屏**。
- 明细行把「上游实际有哪些字段」列出来，读者能自己核对缺口，而不是只看到一句结论。
- 样式 `tasks-density.css` 的 `.tsk4-plan-gap*`（虚线框、12px/11px 两档字号），窄屏自然折行，不缩字号。

## 二、单测（`web/src/modules/tasks/tasks.plan.gap.test.tsx`，2 例）

1. **有任务时**：块存在、`data-capability=assignee-schedule`、`data-missing=candidates,budget,schedule`、
   标题逐字等于总控给的那句、明细含「没有候选人、预算与排期时刻」；整页不含「建议人选：」「建议指派」。
2. **空看板（真空集）**：声明仍在，且与列内空态「还没有任务」并存（谁也不顶替谁）。

`vitest run src/modules/tasks` → 3 files / 27 passed。

## 三、实机（`_probe-1-2-plan-gap.mjs` → `readout-1-2-plan-gap.json`，ok:true / fails:[]）

| 视口 | 块在 | 标题 | 高度 | 文档宽 | 编造人选 | 非 2xx |
|---|---|---|---|---|---|---|
| 1440×900 | 是 | 逐字 | 57px | 1440 = 1440 | 无 | 无 |
| 375×812 | 是 | 逐字 | 111px（两行折行） | 375 = 375 | 无 | 无 |

图 `or-plan-gap-{1440x900,375x812}.png`。

## 四、诚实登记

- 本环境看板 `GET /api/tasks?status=open` 为真空集，所以「有任务」的腿由单测夹具覆盖，实机腿看的是空集下的常显性。
- 这块只声明边界，不提供任何建议；解阻（读口补候选与预算字段）后 1.1 才有事可做，届时声明换成真分支。

## 五、自验

`tsc -p tsconfig.app.json` = 0；`vitest run src/modules/tasks` 27 passed；`npm run build` → entry `assets/index-CtsN8PJt.js`，
9122 `/` = 200 且引用同一 entry、entry = 200。
