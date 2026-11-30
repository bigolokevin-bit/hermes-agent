# 证据 4.1 — 三态行为用例

日期：2026-11-30　文件：`web/src/modules/employees/employees.behavior-states.test.tsx`（新增，3 例）

任务原文：`4.1 行为用例：缺读口显示「未接入」、部分可用逐列分陈、真 0 与失败分文案，三态各一例`

## 一、为什么新写一份，而不是只引用已有三份

已有单测各自盯一个面（`employees.availability.test.tsx` 管 1.2 未接入 + 1.3 真空集；`employees.budget-state.test.tsx` 管 2.4 预算档三态；`employees.truth-format.test.tsx` 管 3.1 格式；`employees.counts.test.tsx` 管 3.2 计数），但**没有一份把三态摆在同一张表上并列断言**，也没有「一腿通、一腿断」的部分可用样本。4.1 补的正是这两点。

## 二、三例各断言什么

| 例 | 场景 | 断言 |
|---|---|---|
| 1 缺读口 | 矩阵腿 **fail** / 运行腿 ok | 主模型格 = 「未接入」且 title 含「员工域读口」（该列本就无员工级读口，不随腿变）；技能格 = 「未接入」且 title 含 `/api/matrix` |
| 2 部分可用逐列分陈 | 矩阵腿 ok（2 条 skillRefs）/ 运行腿 **fail** | 技能格是真值（含「检索」，既非「未接入」也非「无」，无 `.emp-zero`）；成本/近 7 天/成功率三格各自「未接入」，title 分别含「不是 $0」「不是 0」「不是 0%」 |
| 3 真 0 与失败分文案 | 先 两条腿都 **empty**（新挂载）；再 两条腿都 **fail**（重新挂载） | 真零态：成本/近 7 天/成功率 = 「无」、成本格带 `.emp-zero`、title 含「真空集」、四格均无 `.emp-na`；失败态：三格 = 「未接入」、成本格带 `.emp-na`、title 含「未接入」、全页无 `.emp-zero` |

## 三、写用例时踩到的两点（已修正，记录以免重踩）

1. **主模型列的「未接入」是合法的 `.emp-na`**：首版在真零态断言「全页无 `.emp-na`」直接红——主模型列永远没有员工级读口，它本来就该是「未接入」。正解：只对**有读口**的四个格（技能/成本/近 7 天/成功率）断言不出现失败标记，主模型列单独按缺口断言。
2. **同一 root 重渲染不会重跑第二腿**：第三例首版在一个 root 上换 mock 再 `render()`，成本格仍显示首态「无」——组件状态不随 mock 变化重置。正解：第二态前 `unmount()` + 新建 container/root 重新挂载。

## 四、诚实登记

- 例 2 的「部分可用」是**两条腿一通一断**，不是「同一列内部部分可用」；后者本页不存在（每列只有一个读口）。
- 主模型列在任一例里都是「未接入」——这是**已知唯一缺口**（1.1 结论），4.1 不把它当作可变的第三态。
- 本拍只新增测试文件，无源码改动；dist 重建仅为满足门槛核对，内容与上一拍一致（见下）。

## 五、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → **exit 0**（空跑，两者都记）。
- `node_modules/.bin/vitest run src/modules/employees` → **24 files / 185 tests passed**（原 23/182 + 新 3）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 21:22），entry **`assets/index-PdblU5Dq.js`**；9122 `/` = 200 且引用同一 entry、entry = 200。
