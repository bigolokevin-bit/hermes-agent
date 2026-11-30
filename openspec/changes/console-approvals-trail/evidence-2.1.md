# 2.1 `?view=mine` 承接视图（按勘查降级）

日期：2026-12-01 ｜ 任务原文：`2.1 ?view=mine 承接视图：事项 / 类型 / 提交于 / 当前节点 / 状态五列，空集写「你还没有发起过申请」（M，依赖 1.1）`

## 一、总控三条硬口径与落点

| 硬口径 | 落点 |
|---|---|
| 不得渲染任何队列行，也不得复用「全部待办」再贴说明；整页只出标题 / 原因 / 恢复指引 | 页面在 `view=mine` 时**提前返回** `<MineClosedView/>`，队列组件与 chips 行都不挂载（探针实测 `apr5-board`、`apr5-page-pending`、`apr5-trail-chips` 均为 false） |
| 不得出现 0 条 / 空态插画 / 重试按钮 | 视图内无计数、无空态组件、无 `apr5-retry`；探针断言全页 textContent 不匹配 `0\s*(条\|项)` |
| 深链 `?view=mine` 仍解析到该视图，面包屑仍归「审批」模块 | 两形制（pathname 与 hash）实测落 `/approvals?tab=pending&view=mine`，`hash=""`（桥接改写），shell h1 = 「审批与发布门」 |

## 二、为何候选列为「暂未开放」

`evidence-0-survey.md` 已取证：上游 `list_approvals(assignee,status,limit,cursor,scope)` 只认收件人与状态，**没有 requestedBy / 提审人过滤参数**；控制台也没有「按发起人查询审批」的读口。审批回包行里 `requestedBy` 是展示字段，不是可过滤键。

因此五列视图（事项 / 类型 / 提交于 / 当前节点 / 状态）无法由真读口支撑。按总控口径整页做窄：标题「我发起的」、原因「上游 list_approvals 无 requestedBy 参数，本视图暂未开放。」、恢复指引「在全部待办里按提审人列自行识别，或等上游补过滤参数后自动启用。」

## 三、落地

- 新增 `web/src/modules/approvals/MineView.tsx`：`MineClosedView()`，`data-testid="apr5-mine-view"`、`data-open="0"`；内含 `apr5-mine-title` / `apr5-mine-reason` / `apr5-mine-hint`（内含 `apr5-mine-back` 链接回全部待办）。
- `ApprovalsPendingModulePage.tsx`：`if (trail === "mine") return <MineClosedView />;` 放在 release 分支之后、主 return 之前（hooks 已在上面执行完，顺序稳定）。
- `approvals-density.css`：`.apr5-mine*` 四个类（虚线边框容器 + 三级文字级别）。

## 四、实机读数（`readout-2-1-mine.json`，2026-12-01，`ok:true / fails:[]`）

| 腿 | URL | mine-view | board | pending 页壳 | chips | h1 | 0 条匹配 | 重试 | 宽 |
|---|---|---|---|---|---|---|---|---|---|
| pathname | `/approvals?tab=pending&view=mine` | true | false | false | false | 审批与发布门 | false | false | 1440/1440 |
| hash | `#/approvals?tab=pending&view=mine` → `/approvals?tab=pending&view=mine` | true | false | false | false | 审批与发布门 | false | false | 1440/1440 |

两腿正文均为：标题「我发起的」、原因「上游 list_approvals 无 requestedBy 参数，本视图暂未开放。」、指引「在全部待办里按提审人列自行识别，或等上游补过滤参数后自动启用。」；返回链接 href `/approvals?tab=pending`；非 2xx 为空。
图：`2-1-mine-path.png`、`2-1-mine-hash.png`。

## 五、单测

`web/src/modules/approvals/approvals.trail.chips.test.tsx` 7 例全绿，其中两例覆盖本条：
- `?view=mine` 落到承接视图：mine-view 在、`apr5-board` 与 `apr5-page-pending` 为 null、标题/原因/指引逐字、back href、全页不匹配 `0\s*(条|项)`、无 `apr5-retry`、无 `apr5-trail-chips`；
- 历史链接 `?view=mine` 不再与全量队列同屏（只断言 mine-view 在、chips 与 board 不在）。

## 六、诚实登记

- 本拍没有实现任何筛选，也没有新增读口；视图是「未开放 + 原因 + 恢复指引」的降级形态，等上游补过滤参数后另起。
- 队列读口在 `view=mine` 下仍被页面加载（hooks 在早返回之前），但结果不渲染；这是既有 hook 顺序约束，不构成假数据上屏。
- 自验：`npx tsc --noEmit -p tsconfig.app.json` exit 0；`vitest run src/modules/approvals` → 3 failed / 576 passed，3 红为既存（`ApprovalParity.test.tsx` R78 两例、`approvals.caliber.test.tsx` R92 一例）；`npm run build` → entry `assets/index-CC__ua-l.js`，9122 root/entry 均 200。
