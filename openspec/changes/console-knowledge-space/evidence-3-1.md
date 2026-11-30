# 3.1 两档截图：1440×900 与 375×812（四块可见 · 状态文案 · 库明细容器内滚动 · 无横向溢出）

日期：2026-12-01 ｜ 任务：`3.1 1440 与 375 两档各拍一次：四块可见、状态文案正确、库明细容器内滚动、文档级无横向溢出（S，依赖第 2 节）`

## 一、取图前置

- 登录态：`docs/_artifacts/parity-own/storageState.json`（`node web/scripts/login-refresh.mjs` 刷新，只有 `/auth/whoami==200` 才写；凭据文件不入库）。
  - 本拍 storageState mtime 2026-11-30 23:28，**有效**：页面实况读到真数据（spaces 3 行、docs 1 行），不再是 0.1/2.x 时期「Bisheng 登录态缺失 ⇒ 知识口 404」的缺读口态。
- 页面：`http://127.0.0.1:9122/knowledge`（知识空间默认 tab=spaces，四块挂在 spaces 分组列表视图、空间表之前）。
- 取图脚本：`docs/_artifacts/knowledge-space/_probe-shots-3-1.mjs`（playwright + channel chrome，`deviceScaleFactor:1`；1440×900 无触摸，375×812 `hasTouch`/`isMobile`）。
  - 等待 `[data-testid="knw5-blocks"]` 用 `state:"attached"`（块区可能在折叠下方）+ 2.5s 让台账 settle；不用 networkidle（本页有活读口）。
  - 块区元素整图前先把视口加高到 `min(2400, scrollH+480)`，否则 `locator.screenshot()` 只拍到 bbox 可见段（4.1 踩过的同型坑）。
  - 交互腿：把库明细的表格滚动容器 `scrollLeft` 拉到 `scrollWidth`，记录 `before/after/max` 与分组标题 `left` 前后值，并拍滚到底图。
  - 判据写进脚本，输出 `readout-3-1-shots.json`（`ok / fails / reads`）。

## 二、产物

| 文件 | 用途 |
|---|---|
| `kn-space-1440-blocks.png`（229 KB） | 1440×900 视口图 |
| `kn-space-1440-blocks-full.png`（135 KB） | 1440 块区元素整图（四块全部内容） |
| `kn-space-1440-lib-scrolled.png` | 1440 库明细表格横向滚到底（证「容器内可滚」） |
| `kn-space-375-blocks.png`（76 KB） | 375×812 视口图 |
| `kn-space-375-blocks-full.png`（142 KB） | 375 块区元素整图 |
| `kn-space-375-lib-scrolled.png` | 375 库明细表格横向滚到底 |
| `readout-3-1-shots.json` | 机器读数 + 判据结果（`ok:true, fails:[]`） |

## 三、机器读数（2026-12-01 00:39，`readout-3-1-shots.json`）

| 档位 | 四块状态 | data-block-count | 页面宽（scroll/inner） | 块区宽（client/scroll） | 块区高（client/scroll） |
|---|---|---|---|---|---|
| 1440 | spaces `ok`（已接入）/ docs `ok`（已接入）/ grants `unwired`（缺读口）/ memory `unwired`（缺读口） | 4 | 1440 / 1440 | 1176 / 1176 | 525 / 525 |
| 375 | 同上四态 | 4 | 375 / 375 | 353 / 353 | 1303 / 1303 |

- 每块宽：1440 各 277px（`right` 依次 524/813/1102/1391 ≤ 1440）；375 各 321px（`right` 348 ≤ 375）⇒ 两档都无块越界。
- **库明细容器内滚动**（每张表各自一个滚动容器 `knw5-lib-scroll-<group>`，`data-scroll="x"`、`overflow-x:auto`）：

  | 档位 | 容器 clientW | 表 scrollW | 滚动腿 before→after（max） | 分组标题 left 前后 |
  |---|---|---|---|---|
  | 1440 | 251 | 420 | 0 → **169**（max 169） | 549 → **549**（不动） |
  | 375 | 295 | 420 | 0 → **125**（max 125） | 40 → **40**（不动） |

  ⇒ 表在块内横向滚，页面本身 1440=1440 / 375=375 不溢出；分组标题与「空库」说明留在原位，不随表左滚被裁（这是第三轮复核指出的问题的修法）。
- 记忆条目：表在、`data-auth="unwired"`、表头逐字 `["摘要","归属员工","来源会话","写入时刻"]`、表体 **1 行**（未接入说明）；chips `全部空间` 在、`aria-pressed="true"`、「当前范围：全部空间」**独占一行**（元素宽 = 容器宽：1440 251 = 251、375 284 = 284）。
- 权限边界：表在、`data-auth="unwired"`、表头 `["空间","可读主体","可写主体","读取时刻"]`，逐空间三列「未接入」；表在 `knw5-grant-scroll[data-scroll="x"]` 容器内滚动。
- 空间台账实况：3 个空间行（`seakoi-p0-8-probe`、`seakoi-p08-embed-probe` 等），库数「—」+「上游没有给出库数，无法核对」；文档 1 条（`seakoi-p08-doc-1.txt`，来源类型「其他类型」，条目数「—」+ 原因，状态「待核实」）。

## 四、机器判据（`ok:true, fails:[]`）

1. 四块都在、各有 `data-state`、状态文案非空、块宽 > 0；`data-block-count == "4"`。
2. 页面 `scrollWidth ≤ innerWidth + 1`（两档均等宽）；块区 `scrollWidth ≤ clientWidth + 1`。
3. 记忆条目表在、四列表头逐字齐、`data-auth=unwired`、表体只有 1 行。
4. 权限边界：表或「不凭想象补空间」声明至少其一在场；表头逐字齐。
5. 库明细：分组或「读不出」声明至少其一在场；分组在场时滚动容器 `data-scroll="x"`。
6. **交互腿**：两步都要求 `after > before`（容器真能滚），且分组标题 `left` 前后一致（标题不随表滚）。

## 五、视觉复核（@observer，三轮）

| 轮次 | 结论 | 处置 |
|---|---|---|
| 第 1 轮 | 结构/块序/状态色/375 无溢出/记忆块齐全通过；**真缺陷**：1440 四列下每块约 275px，库明细「名称」列被压到约 40px，`seakoi-p08-doc-1.txt` 逐字符折 7 行；权限边界空间名同型折 3 行。轻微：chips 与「当前范围」同行偏挤 | 两表加 `min-width`（420/360）+ 首列 `nowrap`；范围行拟用 `flex-basis:100%` |
| 第 2 轮 | 表格碎折已修（名称单行）、375 库明细不再撑宽；**不通过**：「当前范围」仍与最后一枚 chip 同行；另报 375 块区被权限表撑到 389>353 | 查真因：span 的 `className` 只有 `knw5-block-muted`，**`knw5-memory-scope` 从未挂上**（规则在、未命中）⇒ 补类；权限表外包 `knw5-grant-scroll` 容器 |
| 第 3 轮 | A「当前范围」独占一行 **通过**；B 375 权限边界不折行、块宽仍 353、页面不撑宽 **通过**；C 1440 首列单行、滚到底后右列对位 **通过**；D 一处轻微：滚动容器包了整块正文，滚到右端时分组标题与说明随容器左滚被裁（默认态不受影响） | 把滚动容器从「整块分组区」缩小到「每张表」：`knw5-lib-scroll-<group>`；交互腿补「标题 left 前后不变」判据，实测 549→549 / 40→40 |

总账：**1 个真缺陷（表格列宽压碎）+ 1 类 375 撑宽（权限表）+ 1 类样式未命中（范围行类名缺失）+ 1 处滚动范围过大（已收窄到表）**，其余为设计内裁切（表格约定在容器内横滚）与数据快照差异。

诚实登记：
- 两档截图取自不同次拉数（1440 与 375 的 `asOf` 不同、375 出现两枚同名空间 chip），属真实同名空间 + 两次快照，不是去重缺陷；逐字对账时不作跨档比对。
- 375 档表格右侧列在容器右缘被裁是「容器内滚动」的预期形态，静态图只能证明裁切位置，可滚由 `kn-space-*-lib-scrolled.png` 与 `scrollLeft` 读数证明。
- macOS overlay 滚动条静止时不显示，截图里看不到滚动条本体属正常。

### 补证（2026-12-01 00:45，第 4 轮）：滚动容器收窄后「整块」复核

收窄改动加了「表格滚到底 + 整块同框」两张图，专钉第 3 轮 D 项是否真的消除：

- 图：`kn-space-1440-lib-block-scrolled.png`、`kn-space-375-lib-block-scrolled.png`（表已滚到最右时拍的**库明细整块**）。
- @observer 第 4 轮结论：B 通过（两档分组标题均从块左缘完整起笔、空库说明完整，1440 折两行但句尾在第二行未裁）；C 通过（无重叠/串列/新裁切；表格左缘残留「型」是横滚滑出形态）。
- 探针同步补：滚动腿在滚到底后先拍表格图、再把视口加高拍整块图，然后复位 `scrollLeft=0`；`readout-3-1-shots.json` 重跑仍 `ok:true / fails:[]`（分组标题 left 549→549 / 40→40 不变）。
- 数据备注：00:45 快照里三个空间为 `[seakoi-p0-8-probe, seakoi-p08-embed-probe, seakoi-p08-embed-probe]`——上游命名本身重复，非前端去重缺陷。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（project references 空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 333 tests passed**（四次重建均同）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 2026-12-01 00:39），entry **`assets/index-DLn62vee.js`** + css **`assets/index-lsZO16Vn.css`**；9122 `/` = **200** 且引同一 entry，entry/css 取回均 **200**。
- 源码改动（本拍）：`LibraryDetail` 的每组表格外包 `knw5-lib-scroll`（`data-scroll="x"`、`tabIndex=0`、aria-label），`PermissionBoundary` 表格外包 `knw5-grant-scroll`；`knowledge.css` 加 `.knw5-lib-scroll`/`.knw5-grant-scroll` 的 `max-width:100%; overflow-x:auto; overscroll-behavior-x:contain`，两表 `min-width` 420/360 与首列 `nowrap`，`.knw5-memory-scope{flex-basis:100%}`。
