# 晨检读数（2026-12-04 03:5x，lane/hermes-console HEAD 2222e40551）

## 门禁
| 项 | 命令 | 读数 |
|---|---|---|
| 类型 | `cd web && npx tsc --noEmit -p tsconfig.app.json` | **exit 0** |
| 单测 | `npx vitest run src` | **9 failed files / 15 failed tests / 4933 passed**（基线 11 files / 18 tests ⇒ 无新红，反少 2 文件 3 例） |
| 假成功闸 | `node web/scripts/lint-fake-success.mjs` | `violations: []`（本夜三次都跑） |
| Scenario 证据 | `node scripts/check-scenario-evidence.mjs` | 50 条，**4 条无证据** |
| 构建 | `node scripts/build/web.mjs` | exit 0；entry `index-n6Y2S2Tz.js`，`web_dist/index.html` 与 `curl 9122/` 所引一致 |

## 余下 9 个红文件（均属既有基线，不是本夜引入）
- `components/ui/font-scale.test.ts`：全仓非令牌字号站点现算 **533**，冻结基线 **292**（11-23 冻结，之后未下调过）。
- `components/ui/inline-style-ratchet.test.ts`：全形制 54 处 vs 基线 24（字面量 48 vs 18）。
- `components/ui/scrollbar-utility.test.ts`：index.css 之外出现滚动条裸声明/内联形制 3 处。
- `modules/capabilities/capabilities.counts{,.drilldown,.cross}.test.tsx`、`capabilities.filter.persist.test.tsx`：
  「计数位跟着筛后的表体走」期望 2 得 4、「空集是真 0」期望 0 得 4。四个文件同族，8 例。
- `modules/metrics/crosspage.time.test.ts`：expected 2 to be 1。
- `modules/people/EmployeeDetail.test.tsx:300`：任务行状态期望「待处理」，实得「待分配」（同一字段两种措辞）。

前三条是 CSS 债棘轮（数字只降不升，当前是历史遗留超基线）；capabilities 四文件是同一条「计数位 ≠ 筛后表体」语义；
people 那条是**状态词表不统一**（`待分配`/`待处理`），是这批红里最像产品缺陷的一条，但属 people 车道写域，
今晚该域有他人在飞（`d74916611e`），未动。

## 4 条无证据 Scenario
1. `console-employee-soul` / 管理员删除受管标记 —— 与实现冲突，已写裁定书 `pending-soul-marker-takeover-20261204.md`（待老板拍板）。
2. `employee-live-config` / 调整预算上限、3. 主动固化、4. 改预算 —— 已被 P1「配置即版本」推翻，属归档候选，`openspec archive` 前需请示。

## 本夜三拍成果（均已上屏）
1. 技能页提案批准后连技能台账一起重读（`d930d90fa6`）。
2. 通信桥保存失败不再裸甩英文原文，405 映为「写口未接，已降级为只读。」（`8d6ea0aaf4`）。
3. 受管标记冲突写清裁定书（不改代码）。
