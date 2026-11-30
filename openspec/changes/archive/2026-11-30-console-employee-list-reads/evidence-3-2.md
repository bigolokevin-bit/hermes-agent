# 证据 3.2 — 计数一致

任务原文：`3.2 计数一致：列表行数与该页「按已加载 N 人」计数一致，四列真值与回包抽样核对｜工量 S｜依赖 3.1`

日期：2026-11-30　页面：`http://127.0.0.1:9122/employees`（登录态 `docs/_artifacts/parity-own/storageState.json`）

## 一、核对时发现的一处真实不一致

- 卡底「按已加载 N 人统计」的 N 取 `state.items.length`（已加载行）；
- 但页头四个数由 `availabilityCounts(visibleItems)` 派生（**筛选后**行数，见 `EmployeesModulePage.tsx:1280-1288`）；
- 部门桶是**前端本地筛选**（`visibleItems` 过滤 `dept`），于是筛掉部分行时，页头口径句仍写「按当前已加载 N 人逐行派生（与表格逐行一致）」——分母写的是 N，实际按可见 M 人算，且「与表格逐行一致」在筛后为假。

## 二、改动（`web/src/modules/employees/EmployeesModulePage.tsx`）

1. `emp-list-notes` 增加机器可核属性：`data-loaded-count={state.items.length}`、`data-visible-count={visibleItems.length}`。
2. 卡底文案分两支：无筛选（两数相等）仍写「按已加载 N 人统计」；有筛选写「按已加载 N 人中可见 M 人统计」。
3. 页头口径句（`emp-page-summary` 的 title）改为「按当前可见 M 人逐行派生（已加载 N 人；筛选只在已加载行内生效，统计与表格可见行逐行一致）」，与派生源一致。

## 三、机器判据（`_probe-counts.mjs`，真页面 + 真读口，`ok: true, fails: []`）

脚本先读 DOM，再在同一浏览器会话里取 `/agent-api/api/employees`、`/api/matrix`、`/api/runs?since=近7天&limit=100` 真回包，**在探针内独立重算四列期望值**（不复用页面函数），逐行比对。

| 判据 | 读数 |
|---|---|
| 卡底 loaded == `/api/employees` 去重行数 | 3 == 3 ✅ |
| 卡底 visible == 表格行数 | 3 == 3 ✅ |
| 页头口径句写「按当前可见 3 人逐行派生」 | 命中 ✅ |
| 四列/预算档逐行与独立重算一致（3 行） | 全部一致 ✅ |
| 上游状态 | employees 200 / matrix 200 / runs 200 |

逐行读数（真值，非注入）：

| 员工 | 主模型 | 技能 | 今日预算 | 近 7 天 | 成功率 | 预算档 |
|---|---|---|---|---|---|---|
| `emp_217A91BA995044DFBB3E2E940B` | 未接入 | 无 | 无 | 无 | 无 | set |
| `emp_86A81CE8FF6F42E187BCF2B540` | 未接入 | 无 | 无 | 无 | 无 | set |
| `emp_0166858D562149938FBDA22649` | 未接入 | 无 | 无 | 无 | 无 | set |

（`/api/runs?since=近7天` 真回包 0 条 ⇒ 近 7 天/成功率/今日预算均为真空集「无」；matrix 三行均 `skillRefs: []`、`skillCount: 0` ⇒ 技能「无」；预算三行均带 budget 对象 ⇒ `set`。）

筛后（`?dept=内容中心`）：loaded 仍 **3**、visible **0** == 表格 0 行，卡底文案「按已加载 3 人中可见 0 人统计」，页头 title 同步「按当前可见 0 人…（已加载 3 人…）」。

## 四、诚实登记

- 现网三名员工的部门都不是「内容中心」，所以实机筛后是 0 行；**「1 < 可见 < N」的部分可见分支没有实机样本**，该分支由单测 `employees.counts.test.tsx` 的 `?dept=内容中心`（3 行里 2 行命中）用例覆盖。
- 关键词搜索是**服务端**参数（`pageQuery` 带 `keyword`），会重新请求而不是本地筛选，故不在「可见 < 已加载」的本地口径内；本改动不影响它。
- 本次未改数据面，四列取值来源仍为 2.1–2.4 的裁定（matrix.skillRefs/skillCount、runs.costToday、runs 状态词表、matrix budget）。

## 五、新增测试 `web/src/modules/employees/employees.counts.test.tsx`（3 例）

1. 无筛选：`data-loaded-count=3`、`data-visible-count=3`、文案「按已加载 3 人统计」、表格 3 行且三个 id 都在。
2. `?dept=内容中心`（3 行中 2 行命中）：两数 3/2，文案含「已加载 3 人」「可见 2 人统计」，表格 2 行，第三行不在；页头 title 含「按当前可见 2 人逐行派生」「已加载 3 人」。
3. 筛到零行：两数 3/0、表格 0 行、文案含「可见 0 人统计」（不把 N 当行数）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → **exit 0**。
- `node_modules/.bin/vitest run src/modules/employees` → **23 files / 182 tests passed**。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 21:12），entry **`assets/index-Ce743qPy.js`**；9122 `/` = 200 且引同一 entry、entry = 200。
- 产物：`docs/_artifacts/employee-list-reads/_probe-counts.mjs`、`readout-counts.json`、`list-1440-counts.png`。
