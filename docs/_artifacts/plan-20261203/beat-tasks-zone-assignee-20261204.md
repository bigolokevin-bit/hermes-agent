# 拍记：员工详情「任务」页签状态词（2026-12-04 02:35，提交 98083e681f）

## 改了什么（活面）
`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx`
- `TaskZoneRow` 增 `assignee: Actor | null`；新增 `taskActorOf(item)` 容错读 `assignee.{type,id}`、裸 id、`assigneeId/assignee_id`（无 id → null）。
- 渲染点（原 `statusLabel(row.status ?? "")`）改 `statusLabel(row.status ?? "", row.assignee ?? taskRowAssignee)`，并补 `statusLabelTitle(...)` 悬停说明（与任务看板同一词表）。
- `taskRowAssignee = { type: "employee", id: empId }`：这份清单由服务端按 `assignee=employee:<工号>&status=all` 过滤（口径行同屏可见），上游行不带指派对象时该行的指派对象就是本员工。

`EmployeeDetailModulePage.test.tsx:747` 原断言「待分配」改钉「已指派」，并否定该段出现「待分配」。

## 为什么要兜底，而不是只读上游字段
`GET /agent-api/api/tasks?assignee=employee:<工号>&status=all` 实测返回行**不含 assignee 字段**（该员工 2 行）。若只读上游字段，页面会把已指派的任务继续标成「待分配」——正是用户投诉的根因，留在活面上。

## 屏幕取证（登录态 playwright，storageState `~/.local/state/sekoi-ops/v4-auth-state.json`）
- 路由 `/employees/emp_0166858D562149938FBDA22649/tasks`；页脚「构建 98083e68 · 2026-12-04 02:35」；entry `assets/index-oEn8tatj.js`（`hermes_cli/web_dist/index.html` 与 `curl 127.0.0.1:9122/` 同一条）。
- 1440×900：`worst=0` 横溢，`pageErrors=[]`，两行 chip「已取消」（title=cancelled 原值）。
- 375×812：`worst=0`，`pageErrors=[]`，同形；截图 `ed5-tasks-1440.png` / `ed5-tasks-375.png`（临时目录）。
- **域内当前 `status=open` 任务 = 0**（`GET /api/tasks?status=open` → items 0）⇒「已指派」这一行今天在屏幕上没有对象可对照。语义由单测钉住，**不宣称屏幕可视修复**（只宣称不再输出错误词）。

## 同拍纠正（须入账）
前一笔 `190a7e3e76` 改的是 `src/modules/people/EmployeeDetailPanel.tsx`，属**孤儿面**：`/employees` 实际走 `@/modules/employees/EmployeesModulePage`，`PeopleModulePage`（ppl5d 五页签）只被 `EmployeeDetail.test.tsx` / `people.states.forced.test.tsx` 与 docs 引用，产品入口 0 命中（与 `modules/channels` 同类）。该笔是死码中的真 bug 修复，**屏幕零效果**，不得据以宣称屏幕修复；活面缺陷由本笔 98083e681f 修。

## 门禁
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0
- `vitest run src/modules/employee-detail src/modules/people src/modules/tasks` → 27 files / 367 tests passed
- `node_modules/.bin/vite build` → exit 0
