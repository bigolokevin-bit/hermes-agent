# 证据 2.4 — 今日预算读口

日期：2026-11-30　租户：`t_seakoi_pilot`（8101 domain / 8103 runtime，`X-Tenant-Id` + `X-Internal-Token`）

任务原文：`2.4 今日预算读口：接通成本/预算统计口；区分「未设预算」与「读不到」`

## 一、三个候选口，现查读数

| 口 | 形制 | 本租户实测 |
|---|---|---|
| `8103 /v1/runs?employeeId=…&limit=100`（列表第二腿已接） | 一次请求给全页运行行；`costUsd` 按 `startedAt` 落北京日 | 该员工 85 条，今日（11-30）0 条 ⇒ `costToday = 0` |
| `8101 POST /v1/policy/budget/ledger/query`（台账） | **per-employee**：body 必带 `employeeIds: []`（单传 `employeeId` 得 `request.invalid_body`）；`periodKind` day/month | day `2026-11-30`：三人 **`items: []` + 三人全在 `missingEmployeeIds`**（今日无台账行）；month `2026-11`：emp_86A8 `costUsd 1.260305`、emp_0166 `0.011498`、emp_217A **missing** |
| `8101 /v1/matrix/employees`（已接，同一条矩阵腿） | 一次请求给全页；`budget: {dailyTokens, monthlyCostUsd, perRunMaxUsd}` | 三人**都有** budget：emp_86A8 `2000000 / 100 / 1`、emp_217A `100000 / 10 / 1`、emp_0166 `100000 / 10 / 0.5` |

## 二、裁定

1. **今日已用金额仍取运行读口 `costToday`**：一次请求覆盖整页、窗口与近 7 天列同源，游标未完时能自然降级为「—」。不切台账口——它是 per-employee 查询，列表页 N 人会放大成 N 次请求，且日窗当前三人皆无行，切过去每行都只会说「今日无台账行」，反而不如「今日已花 $0 / 无」直观。
2. **预算档取同一条矩阵腿的 `budget`**：不新增请求；这就是本页「预算」的可用真值（月成本上限 / 单次上限 / 日 token 上限），悬停今日预算格可见。
3. **台账口登记为对账口**：供 3.2「计数一致」抽样（月窗 emp_86A8 `1.260305` 与 runs 85 条合计同值，已在 1.1 核过）。
4. **今日美元上限不存在**：上游只有 `dailyTokens`（token 预算，不折算美元），格内只写已花，不编日美元上限。

## 三、三态（`data-budget-state`）

| 态 | 判定 | 格内可见 | 悬停 |
|---|---|---|---|
| `set` | 矩阵腿成功、有该员工行、`budget` 对象在且有任一上限 | 不加上限标签 | 「该员工预算：月成本上限 … · 单次上限 … · 日 token 上限 …（GET /api/matrix budget）」 |
| `unset` | 同上但 `budget` **对象在、三字段全空** | 后缀「未设预算」 | 「该员工未设预算（/api/matrix budget 三字段皆空）—— 读口已通，不是读不到」 |
| `unknown` | 矩阵腿失败 **或** 回包无该员工行 **或** 行内无 `budget` 对象 | 后缀「预算读不到」 | 「预算读口 /api/matrix 读不到该员工的预算（读不到）—— 不冒充「未设预算」」 |

运行腿失败时整格仍是「未接入」（1.2 口径），预算标签不叠加。

## 四、实机读数（9122 + 登录态，`_probe-na.mjs` `FORCE=0 TAG=budget`）

- 员工 `emp_217A…`（draft）：主模型「未接入」；技能「无」；**今日预算「无」，`data-budget-state=set`，无标签**，title 尾部「该员工预算：月成本上限 $10.00 · 单次上限 $1.00 · 日 token 上限 100000（GET /api/matrix budget）」；近 7 天「无」；成功率「无」。
- 产出 `readout-budget.json` + `list-1440-budget.png`（`docs/_artifacts/employee-list-reads/`）。

## 五、诚实登记

- 台账日窗三人皆无行（真空集），**不写成 $0 台账**；月窗两人有行、draft 员工无行。
- `unset` 态本租户当前不存在（三人都有 budget），由单测覆盖（`employees.budget-state.test.tsx` 4 例）；不在页面上编造示例行。
- 矩阵回包不带 `budget` 对象也算「读不到」——只有「对象在、字段全空」才是「未设预算」，两者不互换。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `node_modules/.bin/vitest run src/modules/employees` → **21 files / 175 tests passed**（新增 `employees.budget-state.test.tsx` 5 例；`employees.availability.test.tsx` 的真空集断言改为认「无」徽标，因今日预算格多了预算档标签）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime **20:47**），entry **`assets/index-CKJ_fXi-.js`**；9122 `/` = 200 且引同一 entry、entry = 200。
