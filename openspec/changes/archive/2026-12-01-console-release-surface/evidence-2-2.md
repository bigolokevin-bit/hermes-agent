# 2.2 上线动作记录：接审计读口，只渲染两列可观察字段

日期：2026-12-01 ｜ 任务原文：`2.2 发布面渲染上线动作清单与详情（目标/时刻/操作者/当前生效版本；L，依赖 2.1）`

## 一、落点与口径

契约：`docs/contracts/release-surface-observable-fields.md`（2.1）。按总控批文三条硬要求：

1. 只渲染契约里可观察的两列（操作者 / 生效时刻）；「生效目标」「回滚基线」显式写「不可观察 + 原因」，不为对齐四列补占位。
2. 列表有空态：查不到动作写「所选窗口内没有上线动作。」并注明窗口与过滤条件，不留白、不塞示例行。
3. 动作码与 resourceId 形制写死为常量（裸 employeeId，禁 `employee:` 前缀），并有单测逐字钉住 URL。

## 二、落地（`web/src/modules/approvals/ReleaseSurface.tsx`，137 → 约 430 行）

- 保留 1.1 的动作入口块（`apr5-release-actions` / `apr5-release-action-<key>` / `-port-<key>`，四 key：lifecycle / access / live-config / decision）。
- 新增常量：
  - `RELEASE_AUDIT_ACTIONS`：`employee.lifecycle.transitioned` / `employee.access_mode_changed` / `employee.live_config_changed` / `approval.decided`。
  - `RELEASE_AUDIT_WINDOW_DAYS = 7`、`RELEASE_AUDIT_LIMIT = 20`。
  - `releaseAuditUrl(code, employeeId, now)` → `/agent-api/api/audit?` + URLSearchParams，参数顺序 action → resourceId → from → to → limit；resourceId 为裸 id（注释写明带 `employee:` 前缀实测回空集）。
- 员工范围选择器 `apr5-release-picker`：chips `apr5-release-pick-<id>`（`aria-pressed`，点击写/删 `?employeeId=`，`setParams(next, {replace:true})`）；未选时 `apr5-release-needs-scope`「先选一位员工……不凭想象列行」；另有 `-picker-loading` / `-picker-empty` / `-picker-fail`。员工源 `/agent-api/api/employees?limit=50`。
- 动作加载 `useReleaseActions(employeeId)`：`Promise.all` 四个动作码各一次 `releaseAuditUrl(...)`，`readAuditRows` 读 `events[]`（eventId / action / actor{id|type} / occurredAt / resource.id），按发生时刻降序。
- 三态：`apr5-release-log-loading` / `apr5-release-log-fail`（`data-fail-kind` = login|unwired|error，文案前缀「需重新登录：/读口未接通：/这次没能读到：」）/ `apr5-release-log-empty`（「所选窗口内没有上线动作。」+ `-empty-cond` 写窗口 ISO、四个动作码、员工 id）。
- 表格 `apr5-release-log-table`：四列表头 动作 / 操作者 / 生效时刻 / 审计编号；行 `apr5-release-log-row-<i>`，单元格 `-actor-<i>` / `-at-<i>` / `-link-<i>`（`/audit?detail=<eventId>`）；动作列下附「员工 <resource.id>」。缺 `occurredAt` 写「记录里没有给出发生时刻」，不拿 `recordedAt` 冒充。
- 不可观察两块 `apr5-release-unobservable`：`-target`「生效目标（渠道 / 对客面）· 不可观察：上游没有渠道或对客面实体」、`-baseline`「回滚基线（上一生效版本）· 不可观察：版本读口没有「上一生效版本」指针，也没有对外上线回滚写口」。
- `apr5-release-gaps` 保留三块，`-gap-history` 文案改为「部分可读：上面只列四个已实测动作码在窗口内的审计事件；更早的历史与其它动作码需另翻审计，本页不拼台账」。

## 三、实机取证中发现并修复的真 bug：员工台账行键是 `employeeId`

首跑探针时 DOM 里 `[data-testid^="apr5-release-pick-"]` 为 **0**，选择器显示「员工台账里没有可选的员工」，而同一刻浏览器内 `GET /agent-api/api/employees?limit=50` → 200 且 items 非空。

- 回包行键：`{employeeId, name, title, lifecycleState, ownerUserId, updatedAt, department}` —— **`employeeId`，不是 `id`**。
- 根因：`useEmployees()` 只读 `str(row.id)` ⇒ 全部滤空（台账 200 却一枚 chip 都渲染不出来）。
- 修法：`id: str(row.employeeId) ?? str(row.id) ?? ""`；测试夹具改为真形状 `{ employeeId: EMP, name: "王芳" }`，并加断言 `apr5-release-pick-${EMP}` 存在且 `aria-pressed === "true"`（用真形状做夹具，免得解析器写错也全绿）。

## 四、机器读数（`docs/_artifacts/release-surface/readout-2-2.json`，2026-12-01 02:04，`ok:true / fails:[]`）

- 员工选中：`picked = ['apr5-release-pick-emp_86A81CE8FF6F42E187BCF2B540']`。
- live 腿（真审计，员工 `emp_86A81CE8FF6F42E187BCF2B540`）3 行：

| 动作 | 操作者 | 生效时刻 | 审计编号 |
|---|---|---|---|
| 改实时配置 · 员工 emp_86A81CE8… | employee-api | 2026/11/30 11:52:13 | `/audit?detail=ev_B6EDBAE0626A41908CFF689936` |
| 改实时配置 · 员工 emp_86A81CE8… | employee-api | 2026/11/30 11:49:44 | `/audit?detail=ev_DEB8EC74AD4043F48730750D99` |
| 调访问三态 · 员工 emp_86A81CE8… | employee-api | 2026/11/30 10:49:06 | `/audit?detail=ev_1CB6903D77A14278BDAB0DF2B8` |

- empty 腿（route 合成 `{events:[]}`）：空态句「所选窗口内没有上线动作。」+ 条件行「窗口 2026-11-23T18:05:43.036Z → 2026-11-30T18:05:43.036Z；过滤：动作码 employee.lifecycle.transitioned / employee.access_mode_changed / employee.live_config_changed / approval.decided；员工 emp_86A81CE8FF6F42E187BCF2B540。」
- 审计请求 4 次，每次均带正确 `action=<动作码>&resourceId=emp_86A81CE8FF6F42E187BCF2B540`，URL 中无 `employee%3A` 前缀。
- 两腿页面宽 1440 = innerWidth 1440；非 2xx 为 0（外壳既知 404 单列白名单）。
- 图：`release-2-2-live.png`、`release-2-2-empty.png`。

## 五、诚实登记

- 只渲染两列可观察字段；「生效目标」「回滚基线」两块是「不可观察 + 原因」的说明，不是取值格（2.3/2.4 若补口需另立 change）。
- 1.2 的「上线面零新增请求」属性已被 2.2 取代（现在读员工台账 + 四次审计），已在 `approvals.release.deeplinks.test.tsx` 的 EXISTING 白名单加 `/agent-api/api/employees?limit=50` 并注明原因。
- 动作列只覆盖 2.1 实测的四个动作码；其它动作码与更早历史需另翻审计，本页不拼台账。
- `vitest run src/modules/approvals` → 98 files / 563 tests，**3 failed**（`ApprovalParity.test.tsx` R78 两例 + `approvals.caliber.test.tsx` R92 一例），与 1.1 用 `git stash push -u` 复验过的既存 3 红同名同文件，本拍未新增红。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**（根 tsconfig 为 project references 空跑）。
- `vitest run src/modules/approvals/approvals.release.{actions,surface,deeplinks}.test.tsx` → **3 files / 12 passed**。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，02:04），entry **`assets/index-iF1EDQP4.js`** + css `index-lsZO16Vn.css`；9122 `/` = **200** 且引同一 entry、entry = **200**。
