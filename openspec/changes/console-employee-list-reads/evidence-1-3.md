# 1.3 真 0 文案落地：三态文案分陈（真空集 / 未接入 / 加载或窗口未取全）

## 一、三态口径（本 change 的唯一分界）

| 态 | 触发条件 | 列内文案 | title 口径 | class |
|---|---|---|---|---|
| **真空集** | 读口成功，且该员工确实为空（技能 refs 0 项 / 今日无扣费 / 近 7 天无 run / 无成功失败样本） | `无` | 必含「真空集」，并点明「不是未接入」 | `.emp-zero` |
| **未接入** | 读口失败或该列根本没有读口（主模型列） | `未接入` | 必含「未接入」并点名缺的口 | `.emp-na` |
| **加载中 / 窗口未取全** | `runsPhase==="loading"`，或 `runsPartial` 且缺行 | `—` | 口径说明（窗口未取全、缺行留 —） | `.emp-dim` |

三者互不冒充：真空集不再写 `—`（1.2 及以前）、不再写 `0`/`$0.00`；未接入不再落 `—`。

## 二、代码改动（`web/src/modules/employees/EmployeesModulePage.tsx`）

1. **技能列**：`mp === null`（矩阵回包里没这一行）与 `mp.skillRefs.length === 0` 两处，由 `—` 改 `无`，title 分别为「矩阵读口已回传，但回包里没有该员工的技能行 —— 真空集，不是未接入。」与「该员工未挂载技能 —— 真空集（0 项），不是未接入。」；读口失败仍是 `未接入`。
2. **今日预算列**：`costCovered && todayCost === 0` → `无`，title「今日（北京日）窗口内该员工没有真实扣费记录 —— 真空集（$0），不是未接入。」；`runsPartial` 且无行仍 `—`；读口失败仍 `未接入`。
3. **近 7 天列**：`runsReady && run === null` → `无`（原来写 `0`），title「近 7 天该员工没有运行记录 —— 真空集（0 条），不是未接入。」；有行仍写 `N`（窗口部分时前缀 `≥`）。
4. **成功率列**：`runsReady && rate === null` → `无`，title「近 7 天该员工没有成功/失败样本 —— 真空集，不是未接入；不补 0%。」；`runsPhase==="loading"` → `—`（原先把加载中也渲染成 `—` 但 title 说「没有样本」，属口径混写，本次分开）。
5. `web/src/modules/employees/employees-density.css` 新增 `.emp-zero { color: var(--color-text-faint-ls); font-size: 11px; }`（与 `.emp-na` 并列，注释写明三态分工）。

## 三、测试（`web/src/modules/employees/employees.availability.test.tsx`）

- 原「0 个就写 —」用例改为「0 个就写「无」并说明真空集」，断言 `emp-skills-<LIMITED_ID>` 文本 = `无`、title 含「真空集」。
- 新增用例「读口成功但该员工确实为空时写「无」并说明真空集，与「未接入」可区分（列表读口对账 1.3）」：一页之内同时断言 `emp-skills-<LIMITED_ID>` / `emp-cost-OK` / `emp-runs-OK` / `emp-rate-OK` 四格 = `无` 且 title 含「真空集」且**不含 `.emp-na` 节点**，而 `emp-model-OK` 仍是 `未接入` 且 title 含「员工域读口」——证明两种文案不可互换。

## 四、实机取证（`docs/_artifacts/employee-list-reads/`）

- `_probe-na.mjs` 的 `FORCE=0 TAG=-zero` 分支（走真读口，不拦截）：输出 `readout-zero.json` + `list-1440-zero.png`。
- 读数（员工 `emp_217A91BA995044DFBB3E2E940B`，1440×900）：
  - 主模型 `未接入`（title 点名员工域三个读口无 model 字段）；
  - 技能 `无`（「该员工未挂载技能 —— 真空集（0 项），不是未接入。」）；
  - 今日预算 `无`（「今日（北京日）窗口内该员工没有真实扣费记录 —— 真空集（$0），不是未接入。」）；
  - 近 7 天 `无`（「近 7 天该员工没有运行记录 —— 真空集（0 条），不是未接入。」）；
  - 成功率 `无`（「近 7 天该员工没有成功/失败样本 —— 真空集，不是未接入；不补 0%。」）。
- 对照：`readout-na.json`（两腿拦 502）五格全 `未接入`；`readout-healthy.json` 是 1.2 时代读数（当时真零还写 `$0.00` / `0` / `—`），保留作前后对照，本次不覆盖。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**（`-p tsconfig.json` 为 project references 空跑，亦 0）。
- `node_modules/.bin/vitest run src/modules/employees` → **20 files / 170 tests passed**（原 169 + 新增 1）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，2026-11-30 19:22），entry **`assets/index-wbY3UcfI.js`**；9122 `/` = 200 且引用同一 entry，entry = 200。
- `.emp-zero` 落在 employees 懒加载样式块，构建后 `grep -r "emp-zero" hermes_cli/web_dist/assets/*.css` 有命中（随页面 chunk 加载）。
