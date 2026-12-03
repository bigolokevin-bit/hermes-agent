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

## 第二轮追加（05:0x–05:3x，lane/hermes-console HEAD 6908da3d7c，均已推并回读 sha）

1. **工作流上下线写口 + 前端**（上一拍）：BFF `POST /api/workflow-status`（bff `a6e5557d`），
   线上实测 offline/online 均 `verified true` 并已恢复在线；前端 `modules/workflows/**` 行内
   切换 + 二次确认 + 三态文案，9 条用例，模块内 45/45。
2. **字阶棘轮清掉 151 站**（`4296179964`）：22 个 css 文件里「值恰好等于六档之一」的字面量换成
   `var(--font-size-N)`，值等价、零视觉变化。非令牌站点 **533 → 382**。
3. **内联样式棘轮真修到基线**（`b508341197`）：UsagePage 27 处 + 3 处静态站点迁成具名类，
   **全形制 54 → 24、字面量 48 → 18，两条基线首次真达标且未上调**。
4. 丁条台账按实测重刷（`64512c69a3`）：top-4 = overview 75 / approvals-density 58 / health 36 /
   employee-detail 24，注释写明「令牌化后只剩离阶站点参与排名」的换血原因。
5. 待决策⑧ 首次定义（两件 CSS 棘轮红、三选项与推荐 A），⑧ 8.2 已标完成。

### 现在的门禁读数
- `npx vitest run src`：**1 failed file / 1 failed example / 4999 passed**（649 文件）。唯一红是
  font-scale 乙条：非令牌 **382 > 292**。剩余 382 处**全部离阶**，其中 11px 类 228 处（59.7%）
  ——六档最小 12px，不加档就只能真放大 ⇒ **卡在 ⑧ 8.1 裁定**（建议 A：加 `--font-size-0: 11px`，
  落地后 382→154、离阶 154，门全绿）。
- `npx tsc --noEmit -p tsconfig.app.json` exit 0。
- `npm run build` **未能完成**：仓库的 freshness 闸报
  `Error: Build inputs changed during compilation; retry the build`，因为另一车道
  正在改 `web/src/modules/health/kpiRead.ts`（未提交，mtime 05:15）。这是闸的正确行为
  （禁拿半新树出包），不是构建坏了；其提交后重跑即可。
- 9122 现仍服务 04:48 的 `assets/index-BLS3v7v-.js`，**本轮成果尚未上屏**，等 build 通过。

## 第三轮追加（05:3x–05:4x）· 构建与 9122 上屏

**问题**：主工作树 `npm run build` 两次都撞 `freshness` 闸（`Build inputs changed during compilation`），
因为另一车道在改 `web/src/modules/health/{kpiRead.ts,kpiRead.test.ts,HealthPage.tsx}`（未提交，
还在飞）。绕过闸去 build 会把他们半成品的健康页一起打进包，等于把未验证代码上屏。

**做法**：不动主树，用 `git worktree add --detach` 在临时目录检出**本分支 HEAD `79ab42b665`**，
`ln -s` 借主树 `node_modules` 后 `vite build` 成功（7.82s，产物落在该 worktree 的
`hermes_cli/web_dist`），再把产物 `rsync -a --delete` 回主树 `hermes_cli/web_dist`
（旧产物备份在 `hermes_cli/web_dist.bak-0539`，可回滚）。这样上屏的包**恰好等于已提交的 HEAD**，
既不含他道未提交改动，也不需要绕过任何门。

**对账**：构建产物 entry `assets/index-CC99ozaF.js`；`curl http://127.0.0.1:9122/` 取到的
`assets/index-...js` 与之逐字相同；包内含 `LearningModulePage-*.js`、`WorkflowsModulePage-*.js`、
`UsagePage-*.{js,css}`（`usg4-` 类在产物里可 grep 到）。9122 是 `v4_proxy` 静态服务 dist，
换包不需重启进程。

**上屏读数**：
- `assert-375 --paths=/learning,/workflows`：routes=53 / **pass 52 / fail 0 / notMeasured 1** /
  matrixPresent=true matrixOk=true；两页 `violCount=0`、`domOverflowPx=0`、`consoleErrorsProduct=0`。
- 真渲染复核（1440 直导）：`/learning` → h1「学习」，正文「只读页面：数据来自仪表盘
  /api/learning/graph…」；`/workflows` → h1「工作流」，正文「查看 Bisheng 工作流与助手清单…
  唯一的写…」。两页内容不同、都不是兜底页。
- 未测那 1 条是表内既有项（非本次新增），详见 summary json。

**仍未上屏/未验证**：工作流行内上下线按钮需上游有可写行才出现（本轮无上游写动作，只验了页面在屏
与既有单测）；token 焦点的 375 全表扫描仍未跑全（只跑了两个新增 path 行）。

## 第四轮追加（05:2x–05:3x）· 知识面行状态不再把数字码说成「待核实」

**假状态修复（`32012c43c7`，已推）**：`web/src/modules/knowledge/knowledge.ts` 的 `pickString()`
把上游数字码转成字符串后交给只认英文词表的 `statusLabel()`，于是 Bisheng 的文件状态
（1 处理中 / 2 解析成功 / 3 解析失败 / 4 重建中 / 5 排队 / 6 超 24h 未解析 / 7 内容违规）
一律落成「待核实」——明明上游说了「解析失败」。修法：新增 `rowStatusOf()` 统一三处
（`toReadRow` / `readLibraryRows` / 空间明细），码表复用 `knowledgeUpload.ts` 的
`PARSE_STATUS_COPY`（不建第二份码表），并把上游声明 `parseStatusSource=not_applicable`
的情况译成「不适用」+ 原因。新增 `knowledge.status-codes.test.ts` 8 例。

- 读数：knowledge 模块 **86 files / 380 tests 全过**；全量 **5008 passed / 1 failed**（唯一红仍是
  font-scale 乙条 382>292）；`tsc` exit 0。
- 9122 已上屏（清洁 worktree `hb-32012` 按 HEAD 构建，entry `assets/index-Dt6X8u24.js` 三方一致）。
- 1440 实测 `/knowledge`：文档行索引状态由「待核实」变「**不适用**」并带原因；console 零产品错。

### 两个坑（下拍别再踩）
1. **BFF 的「未接读口」返回 HTTP 404 + JSON body**（`knowledge.read_not_wired`）——页面按 404
   渲染「缺读口」是对的，但浏览器会记一条 `Failed to load resource: 404` 的 console error。
   若 375 闸把 console error 计数当真，这类「诚实 404」会被误判成产品红。
2. **`metrics.window.test.tsx` 在全量并发下会假红**（`keeps window switching identical at
   1440, 1280 and 375`、`MT-05 ⑥`），单跑 11/11 全过——是动画/时序在负载下的抖动，
   判定前先单跑该文件。

### 仍卡拍板
⑧ 8.1 字阶（加 `--font-size-0: 11px`，落地即 382→154 门全绿）；⑨ pages 遗留页；
⑩ 建单 paused/删除（属 bff 写域）。bff-v4-serve / l7-ops 仍是他道写域。

---

# 第二轮读数（2026-12-04 09:4x，lane/hermes-console HEAD `69bc2c90`）

前一轮（03:5x）之后又落了 10 笔，均为「不可信读数」治理：验读口 → 改说法 → 有真值就接真值。

## 门禁
| 项 | 读数 |
|---|---|
| `cd web && npx tsc --noEmit -p tsconfig.app.json` | **exit 0** |
| `npx vitest run src` | **1 failed / 5012 passed (5013)** —— 唯一红 = `components/ui/font-scale.test.ts`（`BASELINE_LITERAL`，待决策⑧，另一车道在收）；此前同族 3 文件 5 例已降到现在 1 例 |
| `node scripts/build/web.mjs` | exit 0；`web_dist/index.html` 与 9122 所服 entry 一致（9122 直服该目录，无需重启） |
| `node web/scripts/assert-375.mjs --auth-state=docs/_artifacts/parity-own/storageState.json --paths=/cron` | **routes=52 pass=52 fail=0 notMeasured=0**，exit **0**（登录态 200；产物 `T/assert-375`） |
| bff `bash scripts/check-python-tests.sh` | **TOTAL failed=0 passed=3309**（apps/console 716；基线已收为 0，新红直接打红） |

## 本段 10 笔（hermes 除注明外）
1. `e8b3cdc2` 部门页：`/api/departments` 实测 200（`deptId/name/parent_id/path`），页面却写「部门名册没有读口」⇒ 按 `departmentsWired` 分档说真话（负责人/预算字段缺、树仍拼一层）。
2. `310200fc` 声明清扫第一批：health 钩子卡（`/api/ops/hooks` 200）、检查更新、matrix 工具格（`/api/tools` 200/26 条）、metrics 预算空态、overview 今日实扣、sessions 404 态、knowledge 头注释复测。
3. `8436371c` 记账。
4. `abdc074051` version 面拆两层事实：`/agent-api/api/version` 404（逐组件清单确无），`/api/status` 200（整体版本有）。
5. `e328950d` 记账。
6. `6340eb0c` 版本页真接 `/api/status`：副行「上游版本 0.23.1」、卡体 上游版本 / 发布日期 2026.9.24 / 可更新 是 / 配置版本 53（最新 53）；读口失败明写 HTTP 码。
7. `8c4e1b28` `ConsoleCard` 徽标「N 项无读口」→「N 项缺口」（降级、字段缺、参数化读口都不叫无读口）。
8. `25f4cf45` 记账。
9. `039e3d8a` 维护操作卡：五个占位原因并不相同（重启/清理=写接口未就绪；重建索引/检查点=接口已存在待适配；检查更新=写接口未接），卡底不再统一编「写接口未就绪」。
10. `69bc2c90` 记账。
（bff `5dad2071`：`/api/tasks`、`/api/runs` 也开 `strict_query`，未知查询键 400 `console.unknown_filter` 且零上游请求。）

## 屏幕验收（Playwright `channel:'chrome'` + 登录态 storageState，1440）
- `/system?tab=version`：副行「上游版本 0.23.1」；卡体四行齐；徽标「1 项缺口」；无「可用更新 无读口」。
- `/system`（健康）：维护卡徽标「1 项缺口」+ 卡底逐条原因；五个按钮 title 各不相同。
- `/identity?tab=departments`：出现「名册读口已接线」「没有负责人字段」「没有预算字段」。
- `/identity?tab=people`：「审计读口在 /api/audit」。

## 仍未做 / 需拍板
- 待决策①–⑥⑧–⑪（唯一处 `pending-decisions-20261204.md`）；其中 ② 域双源、⑥ 重启归属另有车道刚落记账（`831275d5`、`c36e09fd`）。
- `version` 的「检查更新」写接口、cron 删除路由、`pages/` 遗留页接线、八孤儿处置都属产品取舍，夜班不动。
