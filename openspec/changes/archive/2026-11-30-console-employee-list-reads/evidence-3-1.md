# 证据 3.1 — 四列改读真值 / 显示格式与回包一致

日期：2026-11-30　页面：`/employees`（`web/src/modules/employees/EmployeesModulePage.tsx`）

任务原文：`3.1 四列改读真值：各列按 2.x 接通的口取值，显示格式与回包一致｜工量 M｜依赖 2.1–2.4`

## 一、四列的读口与「格式一致」的含义

| 列 | 读口（2.x 已裁定） | 回包给到的精度/形状 | 改前显示 | 改后显示 |
|---|---|---|---|---|
| 主模型 | **无**员工域读口（员工域全链无 model 字段） | — | 「未接入」 | 「未接入」（1.2 已定，本拍不动） |
| 技能 | `/api/matrix` 的 `skillRefs[]` / `skillCount` | 引用清单或**只有计数** | refs 空一律「无」——把「只回了计数」说成零 | refs 有 → Chip；refs 空且 `skillCount>0` → **「N 项」**；两者皆 0 → 「无」 |
| 今日预算 | `/api/runs` 近 7 天窗口的 `costToday` | `costUsd` 精度到 6 位小数 | `money()` 一律 2 位：`0.011498` → **`$0.01`**（小额被吞） | ≥$1 仍 2 位；**<$1 用 4 位** → `$0.0115` |
| 成功率 | 同口 `completed ÷ (completed + failed)` | 分母是真实样本数（如 85） | `Math.round(rate*100)`：84/85 = **99%**（虚高 0.2 个点） | 整除写整数、否则**一位小数** → `98.8%` |

## 二、代码改动

1. 新增 `USD_FMT_FINE`（4 位小数）与 `costText(value)`：`|value| < 1` 用 4 位、否则 2 位。**只用于今日已花格**，预算上限仍走 `money()`（上限是配置值，2 位足够，不改语义）。
2. 新增 `rateTextOf(rate)`：`Number.isInteger(pct)` → 整数百分比，否则 `toFixed(1)`；成功率格改用它，title 加「整除写整数百分比，否则保留一位小数」。
3. 技能格：`skillRefs.length === 0` 分两支——`skillCount > 0` 渲染 `N 项`（`data-testid=emp-skill-count-<id>`，title 说明「只回了计数、没回清单」），否则「无」；title 同步分陈。
4. 今日预算格 title 的「今天没有该员工的运行记录即真零。」只在 `todayCost === 0` 时拼上——原先把这句挂在所有成功分支上，于是格内是 `$0.0115` 而悬停说「没有运行记录」，自相矛盾（本拍修）。

## 三、实机读数

### 3.1.1 真读数（`FORCE=0 TAG=truth`，本租户真口）
`readout-truth.json` + `list-1440-truth.png`：员工 `emp_217A…` —— 主模型「未接入」/ 技能「无」/ 今日「无」/ 近 7 天「无」/ 成功率「无」（近 7 天窗口真空集，最新 run 是 11-22）。

### 3.1.2 格式实测（合成注入，`_probe-truthformat.mjs`）
本租户近 7 天没有运行样本，拿不到 84/85 这种分母，故用**真回包形状的合成值**注入两条读口，只为验显示格式（文件头已写明是合成值，不冒充真读数）：

`readout-truthformat.json` + `list-1440-truthformat.png`，员工 `emp_217A…`：

| 列 | 注入 | 渲染 |
|---|---|---|
| 技能 | `skillRefs: []`, `skillCount: 3` | **`3 项`**（不再写「无」） |
| 今日预算 | `costUsd: 0.011498`（今天） | **`$0.0115`**（不再压成 `$0.01`） |
| 近 7 天 | 84 completed + 1 failed + 1 completed | `86` |
| 成功率 | 84 ÷ (84 + 1) = 98.8235% | **`98.8%`**（不再四舍五入成 `99%`） |

今日预算格 title 也在此跑里复核：不再出现「今天没有该员工的运行记录即真零」这类与格内金额矛盾的句子。

## 四、诚实登记

- 主模型列**仍无读口**，「未接入」是唯一正确文案；4.2 的「补口后真值态」对该列只能拍「未接入」，除非另有 change 接通员工级 model 字段。
- `_probe-truthformat.mjs` 的注入值**是合成数**，只证明格式；真值面见 `readout-truth.json`（真空集）。
- 技能列在 `skillCount > 0` 但无 refs 时不显示 Chip——读口没给编号，不拼假标签。

## 五、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → **exit 0**。
- `node_modules/.bin/vitest run src/modules/employees` → **22 files / 179 tests passed**（新增 `employees.truth-format.test.tsx` 4 例：98.8%、100%、`$0.0115`、`3 项`）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 21:06），entry **`assets/index-Boo-nXop.js`**；9122 `/` = **200** 且引同一 entry，entry = **200**。
