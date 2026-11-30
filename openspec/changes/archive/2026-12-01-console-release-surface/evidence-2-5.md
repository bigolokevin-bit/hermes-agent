# 2.5 值班台「发布」链节：带员工与动作上下文

日期：2026-12-01 ｜ 任务原文：`2.5 值班台「发布」链节改指发布面并携带对象上下文，不再落回 /approvals 全量（S，依赖 2.2）`

## 一、活面勘误（先说清，避免改造错文件）

值班台不是 `web/src/modules/duty/DutyPage.tsx`：

- `App.tsx:101-106` 的注释写明 `#/overview` 的 duty 标签页渲染 `modules/overview/OverviewPage`（ov6 面）。
- `routes.ts:124` 的 `"/duty": "/overview"` 别名把 `/duty` 一并重定向到 `/overview`。
- `duty/DutyPage.tsx` 只是保留文件（测试面锚定在它的 testid 上），线上不挂载。

首轮我在 `DutyPage.tsx` 的 `HealthStrip` 里加了链节，实机探针打开 `/overview` 才暴露改动无效；已 `git checkout -- web/src/modules/duty/DutyPage.tsx` 撤销，改落 `OverviewPage` 的 `ChainStrip()`（发布 / 出站 / 账本三条细长条）。

## 二、总控三条硬要求与落点

| 要求 | 落点 |
|---|---|
| 链节带对象上下文（员工 id + 动作类型），跳后能直接定位该员工 | href `?tab=pending&view=release&employeeId=<裸 id>&action=lifecycle`；发布面读两参数后标题写「对外上线 · <员工名>」并给对应动作打 `data-picked="1"` |
| 值班台不为「链得通」新增请求 | `ChainStrip` 复用页面既有的 `data.employees: Loadable<EmployeeRow[]>`，未新增任何 fetch |
| 文案用动作词、标题能看出员工 | 链节尾部「· 去上线 <名>」、title「去上线：<名>（生命周期切换）…」；发布面标题带员工名 |

实现细节：

- `ChainStrip` props 增 `employees`；`releaseCandidate = employees.k === "ready" ? employees.data.find(e => e.lifecycleState === "draft" || e.lifecycleState === "onboarding") ?? null : null`。
- `ov5-chain-release` 链接：`data-employee-id`、`data-release-action="lifecycle"`、`to={releaseHref}`；无候选时 href 退回不带 `employeeId` 的 `?tab=pending&view=release`，title 追加「花名册里没有草稿或入职中的员工」。
- 值区尾部 `ov5-chain-release-go`「· 去上线 <名>」只在有候选时渲染。
- `ReleaseSurface`：`pickedAction = params.get("action")`；四个 `apr5-release-action-<key>` 中命中者带 `data-picked="1"`；标题 `对外上线 · <pickedName>`（名字取 `/api/employees` 台账，取不到回退短 id）。

## 三、单测

`web/src/modules/approvals/approvals.release.link.test.tsx`（2 例）：

1. 带 `employeeId` + `action=lifecycle` ⇒ 标题含「对外上线」与「王芳」、`apr5-release-action-lifecycle` 的 `data-picked="1"`、`apr5-release-action-access` 无 `data-picked`。
2. 不带上下文 ⇒ 标题逐字「对外上线」、四个动作均无 `data-picked`。

## 四、实机读数（`docs/_artifacts/release-surface/readout-2-5.json`，2026-12-01 02:41，`ok:true / fails:[]`）

链节（`/overview`，1440×900，真登录态）：

- 文案：「发布0 待批 · 草稿/校验失败/超时 未接入 · 去上线 QA2 契约验证 1794894768→」
- href：`/approvals?tab=pending&view=release&employeeId=emp_217A91BA995044DFBB3E2E940B&action=lifecycle`
- `data-employee-id`：`emp_217A91BA995044DFBB3E2E940B`
- title：「去上线：QA2 契约验证 1794894768（生命周期切换） · 待批 0 · 草稿 / 校验失败 / 发布超时：发布链读口未接入」

点击后：

| 项 | 读数 |
|---|---|
| URL | `/approvals?tab=pending&view=release&employeeId=emp_217A91BA995044DFBB3E2E940B&action=lifecycle` |
| 页面标题 | 对外上线 · QA2 契约验证 1794894768 |
| `data-picked` | lifecycle = `1`，access = null |
| 页面宽 | 1440 = innerWidth 1440 |
| 非 2xx | 无 |

图：`release-2-5-duty.png`、`release-2-5-after.png`。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/overview` → **11 files / 78 passed**；`vitest run src/modules/approvals/approvals.release` → **6 files / 21 passed**；`vitest run src/modules/duty` → **18 files / 257 passed**（DutyPage 已还原）。
- `npm run build` → `hermes_cli/web_dist/index.html`，entry **`assets/index-BfQtEOx3.js`** + css `index-lsZO16Vn.css`；9122 `/` = 200 且引同一 entry、entry = 200。

## 六、诚实登记

- 发布链本身仍无读口（「待批 · 草稿 / 校验失败 / 发布超时」维持「未接入」），本拍只接「去上线」这条可执行路径，不伪造发布状态。
- 候选员工按「首个 draft/onboarding」挑；多个待上线员工时本拍只链第一位（选择器仍在发布面内，未在值班台扩张交互）。
- 上线回滚仍 blocked（2.4a），链节不指向回滚。
