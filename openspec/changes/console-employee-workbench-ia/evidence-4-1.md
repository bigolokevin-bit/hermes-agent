# 4.1 两档截图取证（1440×900 / 375×812 开合两态）

日期：2026-11-30。任务：`4.1 1440×900 与 375×812 两档截图：头部三块齐全、摘要轨不含分区全量内容、375 侧栏开合两态各一张｜依赖 2.1–3.1`。

产物目录：`docs/_artifacts/workbench-ia/`
取图脚本：`_shoot-4-1.mjs`（playwright，channel chrome，`deviceScaleFactor:1`，375 带 `hasTouch`）
读数：`readout-4-1.json`（`ok:true, fails:[]`）、`clip-probe-375.json`（归属句裁切复核）、`meter-probe-1440.json` + `probe-budget-card.png`（预算值列出界复核）

## 前置：登录态

历史 storageState 均已过期（`~/.local/state/sekoi-ops/ui-qa-auth-state.json` 过期 176h、`v4-auth-state.json` 过期 79h，cookie 为 Bisheng `access_token_cookie`）。用仓库既有脚本刷新：

```
node web/scripts/login-refresh.mjs
# → LOGIN OK: whoami=200 user=opsadmin → docs/_artifacts/parity-own/storageState.json
```

该脚本的成功判据是 `/auth/whoami == 200` 才写文件（不是拿到 cookie 就算登录）。**`storageState.json` 是凭据文件，只落本地、不入库。**

## 取图前置事实

- 工作台只在裸地址渲染：`ConsoleEmployeeDetailPage` 判定 `showWorkbench = zone === undefined && zoneQuery === ""`；带 `?zone=workbench` 会落到 `DetailModulePage` 的 OverviewZone（`ed5-overview`），不是 `EmployeeDetailWorkbench`。本拍 URL：`/employees/emp_86A81CE8FF6F42E187BCF2B540`。
- 等待条件不用 `networkidle`（本脸有活轮询）：等三块 testid 都在且正文不含「读取中」，再 settle 2s。

## 五张图与机器判据

| # | 文件 | 档位 | 用途 |
|---|---|---|---|
| 1 | `workbench-1440x900.png` | 1440×900 | 头部三块齐全 + 桌面侧栏展开 |
| 2 | `workbench-1440-rail-7cards.png` | 1440 布局（元素图 467×1764） | 摘要轨元素整图（7 张卡名全部入镜） |
| 3 | `workbench-375x812-rail-closed.png` | 375×812 | 侧栏默认收起 + 唤出控件可点 |
| 4 | `workbench-375x812-chat-scope.png` | 375×812 | 会话归属句整句（判是否只是换行） |
| 5 | `workbench-375x812-rail-open.png` | 375×812 | 侧栏唤出态 + 「关闭侧栏」在视口内 |

### 1440×900 读数

- 四门 chips 4 枚：`V1 群@ 通过` / `V2 ReBAC 通过` / `V3 引用 未接策略` / `V6 审批 未通过`。
- 四统计 4 格均有值且带窗口与来源：`近 7 天运行 0`（`/api/run-stats`）、`成功率 —`（同源，正文注「窗口内无成功/失败样本」，不写 0%）、`今日成本 今日无台账行`（`/api/budget-usage`，注「没有真实扣费记录，不是 $0」）、`待办 0`（`/api/tasks`）。
- 预算三行 + 比例：今日「今日无台账行」、本月 `$1.26`、预算线 `$100.00`、比例「用掉 1.3% · 正常」(`data-level=normal`)，脚注明写「今日无美元上限」。
- 摘要轨：`data-card-count=7`，卡序 `[id, budget, cap, recentRuns, route, talk, soul]`；13 张被移除卡（facts/comms/skills/tools/knowledge/access/approval/versions/changes/tasks/runs/steps/events）的 `edr-card-*` 一个都不在。
- 7 卡名（机器逐卡取文本，`readout-4-1.json` → `reads.1440.rail.cardLabels`）：`身份与四门` / `预算` / `能力` / `最近运行` / `模型路由` / `对话与唤起` / `提示词性格`，7 条文本均非空。
- 页高 900、`scrollWidth 1440 = clientWidth 1440`。

#### 轨整图的第一个坑（已修正，保留记录）

首版 `workbench-1440-rail-7cards.png` 用 `locator.screenshot()`（元素截图）在 1440×900 视口拍，只拍到盒高的前 4 张卡（身份/预算/能力/最近运行），后 3 张（模型路由/对话与唤起/提示词性格）落在画面外，「最近运行」卡体看起来是空白——**这是取图工具的裁剪，不是页面缺陷**：`.edw-rail` 是 `overflow: visible` 的 flex 列，内容比盒高长时元素截图按 bbox 裁剪。

修正做法（`_shoot-4-1.mjs` 内）：先量 `scrollHeight`，把视口加高（`1440 × min(3200, contentH+480)`），等重排后再打元素整图；并把 `contentH <= boxH+1`、7 个卡 id 都在元素内、每卡 `rectH>=20 且 textLen>=12`、`recentRuns` body 行数 `>=1` 写成机器判据（`reads.1440.rail.shotFails` 必须为空）。

修正后读数：元素 `467×1764`，`boxH=contentH=1763`（重排后盒已装下全部内容），7 卡 `rectH` = 293 / 261 / 191 / 170 / 230 / 307 / 237，`recentRuns` body 4 行。

#### 预算值列被挤出卡片（视觉复核发现，已修）

@observer 在轨整图里看到「本月 $1.26 /」分母不见。查证（`_probe-meter.mjs` → `meter-probe-1440.json`）：

- 值文本实际是 `$1.26 / $100.00`，`white-space: nowrap`；但值列盒宽只有 **40px**（`clientWidth 40 / scrollWidth 99`），文本溢出到盒外，越过卡片右缘（卡片 `right 1406`）约 44px ⇒ 页面上是「画在卡外」，元素截图按卡片 bbox 裁剪后就成了「$1.26 /」。
- 根因是 CSS **分块加载顺序**：`employee-detail.css` 里的 `.edw-rail-meter { grid-template-columns: 32px minmax(0,1fr) auto }` 与 `primitives.css` 的 `.console-bar { … 40px }` 同优先级，`index.html` 里 `primitives-*.css` 链接在 `index-*.css` **之后** ⇒ 默认 40px 生效，原注释「值列按内容取宽」在构建产物里其实是假的。
- 修法（提优先级，不赌打包顺序）：`.edw-rail-meter.console-bar { grid-template-columns: 32px minmax(0, 1fr) max-content; }`，并在 `_shoot-4-1.mjs` 增加机器判据：`valueScrollW <= valueClientW+1`、`valueRight <= cardRight+1`、`cardScrollW <= cardClientW+1`（任一不满足即 `fails` 非空）。
- 修后读数：值列 `clientWidth 99 = scrollWidth 99`、`valueRight 1391 <= cardRight 1406`、卡片 `464 = 464`、轨 `boxH 1763 = contentH 1763`；`readout-4-1.json` 全绿。

### 375×812 收起态

- `data-rail-open=0`、`ed5-workbench-rail-slot` `display:none`；唤出按钮 `ed5-workbench-rail-toggle` 在屏，`aria-expanded=false`。
- 四门 chips 折成两行（V1/V2/V3 一行、V6 一行），四统计与预算纵向堆叠。
- `scrollWidth 375 = clientWidth 375`，页高 812。

### 375×812 唤出态

- `data-rail-open=1`、slot 可见；抽屉滚到轨头后「关闭侧栏」在视口内（`closeInViewport=true`）。
- 卡有实内容：身份与四门「在岗 / 去配置 →」、预算「v6 额度 / 成本 → / 本月 $1.26 / $100.00」、能力「0 技能（注明空集是真 0）」、最近运行「12 条」、模型路由「—」。
- `scrollWidth` 仍 375，无横向溢出。

### 会话归属句（上轮被指「右缘裁切」的复核）

机器读数（`_probe-375-clip.mjs` → `clip-probe-375.json`）：

- 375 档：`<p data-testid="chat-profile-scope">` `rect.right=353 ≤ innerWidth 375`、`clientWidth=342 = scrollWidth=342`（`wrapped=true`）、`getClientRects().length=1`；文档 `scrollWidth 375 = clientWidth 375`。
- 聊天宿主的祖先链逐层 `overflow-x: hidden`，宽度 342/364/375 逐层收敛，无一层内部超宽。
- 结论：该句在 375 档**不横向溢出、不被右缘裁切**；上轮图里看到的「…只属于这」是截图在 812 高度处截断（句子位于对话区底部），不是版面缺陷。为消除歧义，本拍补一张滚到该句的 `workbench-375x812-chat-scope.png`。

## 已知差异（如实登记，不属本拍判据、不改）

1. **跨面数值口径不同**：外壳左导航的用量块（`src/shell/SidebarUsage.tsx`，数据走 `src/shell/sidebar-data.ts`）显示「本月 $1.27 / $120.00 · 1.1%」「今日成本 $0.00」，与工作台头部（账本口径：本月 `$1.26`、预算线 `$100.00`（effective-config）、今日「无台账行」）不一致。原因：侧栏用 `/api/run-stats` 的 `totals.costUsd` + `/api/matrix` 配额，工作台用预算账本 `/api/budget-usage` + `effective-config.version.budget.monthlyCostUsd`；两个面的取数与聚合都不同源。本拍不合并口径（侧栏是全站面，改动跨 change），登记待裁定。
2. **页面 4xx（已知未接线读口，非本拍引入）**：`404 /api/shared-metrics/consent`、`404 /api/status`、`404 /dashboard-plugins/{hermes-achievements,kanban}/dist/*`、`404 /agent-api/api/mcp/servers`、`404 /agent-api/api/knowledge/spaces`。

## 构建与 9122 对账

- 首轮：`npm run build` → entry `assets/index-DcGTqnmQ.js`（17:33）。
- 修预算值列后重建（17:52）：entry `assets/index-C9lhWr5d.js`，样式 `assets/index-D5coRedu.css`（内含 `.edw-rail-meter.console-bar{grid-template-columns:32px minmax(0,1fr) max-content}`）。
- 9122：`/` **200** 且引用同一 `assets/index-C9lhWr5d.js` + `assets/index-D5coRedu.css`，两者取回均 **200**。
- 注：同一源码重跑 build 会得到不同 hash 的 entry（上一拍 17:25 为 `assets/index-e2NRS6uk.js`），属构建非确定性；对账只认「页面引用 == 磁盘 index.html 引用 == 该文件可取回」。

## 视觉复核

@observer 逐张复核（session ses_dd432dd2cffeOvH9ZfPJIQLBlT），共四轮，**末轮总判：通过**。

| 轮次 | 看什么 | 结论 | 处置 |
| --- | --- | --- | --- |
| 1 | 首版三张图 | A 未见重叠/溢出但 7 卡名不可见；B 375 收起 OK，疑似「只属于这位…」右缘被裁；C 375 展开看不到「关闭侧栏」 | 归属句用探针证伪（`rect.right 353 ≤ 375`、`342=342` 折行、整页 `375/375`），是 812 高度把对话区底部截断；轨加拍整图；开态先 `scrollIntoView` 再拍 |
| 2 | 五张图 | A 不通过：轨整图只拍到前 4 卡（元素截图按 bbox 裁剪）；B/C/D 通过 | 量 `scrollHeight` 后把视口加高到 `contentH+480` 再打元素图，加 `rail.shotFails` 判据 |
| 3 | 新轨整图（467×1764） | 7 卡入镜、最近运行 4 条实体行；**遗留**：预算「本月 $1.26 /」分母被切 | 定位为 CSS 分块顺序导致值列仍 40px（真缺陷），提优先级改 `max-content`，加三条机器判据 |
| 4 | `probe-budget-card.png` + 新轨整图 | **通过**：分母「$100.00」完整在卡内、右对齐留白；7 卡仍全入镜无空白；无新挤压 | 勾 4.1 |

末轮要点（逐字取回执）：「预算卡「本月」行现为完整「$1.26 / $100.00」——元素图与整轨图中分母均逐字可见，值右对齐、与卡片右缘留有可见空隙，未贴边未越界」「整轨 7 卡按序入镜…各卡均有实内容，无空白卡」「各卡头「卡名 ▾」与右侧 meta 间距正常无重叠」。

视觉复核共发现 **1 个真缺陷**（预算值列被 40px 固定列挤出卡片，已修，见上节）与 **2 个伪缺陷**（归属句「被裁」= 纵向截断、7 卡「拍不全」= 元素截图按 bbox 裁剪），两者均用探针/脚本度量证伪并保留记录。
