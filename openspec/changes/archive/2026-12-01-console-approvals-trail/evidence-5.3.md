# evidence-5.3：两档截图（历史决策表 / 审计深链 / 审批关系链）

任务原文：`5.3 9122 两档截图与 DOM 读数（1440×900 与 375×812）`

## 一、取图口径

- 探针：`docs/_artifacts/approvals-trail/_probe-5-3-shots.mjs`（playwright + chrome，`deviceScaleFactor:1`，375 档 `hasTouch/isMobile`，登录态 `docs/_artifacts/parity-own/storageState.json`，打 9122 现网产物）。
- 每档四个面（共 8 张，文件名含视口）：

| 面 | 地址 | 目标 testid |
|---|---|---|
| 历史决策表 | `/approvals?tab=history` | `apr5-history-count` + `apr5-auditref-*`（16 个编号格） |
| 审计深链（真事件） | `/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2` | `aud02-detail` |
| 审计深链（查无） | `/audit?detail=ev_DEADBEEF52A1B2C3` | `aud10-no-event` / `aud10-event-id` / `aud10-back-to-approvals` |
| 审批详情关系链 | `/approvals?tab=pending&id=<真 approvalId>` | `apr5-trailmap` |

- 审批详情的 `approvalId` 不是编的：探针先在浏览器会话里读一次 `GET /agent-api/api/approvals?status=all&limit=5`，取第一条真编号（本次 `ap_0C67930A766D4AA49E4B5B44EC`）。本租户**待处理队列为空**，但审批单本身可开——详情分支只看 `?id=`，与队列行数无关，所以关系链块能拿真数据，不需要合成。

## 二、机器读数（`readout-5-3-shots.json`，`ok:true / fails:[]`）

每张图的 `file / viewport / target / exists / textNonEmpty / docWidth / bodyWidth`：

| 图 | 目标 | exists | textNonEmpty | docWidth / 视口 | bodyWidth |
|---|---|---|---|---|---|
| 5-3-history-1440x900.png | apr5-history-count | ✓ | ✓（「已加载 16 条，非全量」） | 1440 / 1440 | 1440 |
| 5-3-audit-live-1440x900.png | aud02-detail | ✓ | ✓（420 字符事件正文） | 1440 / 1440 | 1440 |
| 5-3-audit-missing-1440x900.png | aud10-no-event | ✓ | ✓ | 1440 / 1440 | 1440 |
| 5-3-pending-trail-1440x900.png | apr5-trailmap | ✓ | ✓（203 字符） | 1440 / 1440 | 1440 |
| 5-3-history-375x812.png | apr5-history-count | ✓ | ✓ | 375 / 375 | 375 |
| 5-3-audit-live-375x812.png | aud02-detail | ✓ | ✓ | 375 / 375 | 375 |
| 5-3-audit-missing-375x812.png | aud10-no-event | ✓ | ✓ | 375 / 375 | 375 |
| 5-3-pending-trail-375x812.png | apr5-trailmap | ✓ | ✓ | 375 / 375 | 375 |

- **横向宽度判据**：八张全部 `docWidth == bodyWidth == innerWidth`（1440 / 375），页面无横向溢出。
- **表格容器内滚动**：两档四个面里**没有任何 `<table>` 元素**（审批台与审计页用 div 栅格：`apr5-lrow` / `console-kv` / `apr5-trailmap-nodes`），`tables: []` 逐张记录。因此「表格宽于容器要容器内滚动」这条在本 change 涉及的面里无适用对象；宽度由下面的逐元素判据兜住。
- **逐元素判据（取代「所有超宽元素都必须可滚」的粗判）**：
  - 有内容被画到视口右缘之外且无可横滚祖先 ⇒ 红（会被壳层 `overflow-x:hidden` 裁掉）；
  - 表格比容器宽却滚不动 ⇒ 红；
  - 有意截断（`text-overflow: ellipsis`、class/testid 含 `trunc`、sr-only 播报位、绝对定位）不算问题。
  八张逐张 `scrollers: []`（无红项）。
- **375 查无页三件事横向在视口内**：`aud10-no-event` / `aud10-event-id` / `aud10-back-to-approvals` 三者 `horizontallyInside === true`（编号 `ev_DEADBEEF52A1B2C3` 19 字符折行显示，不撑出右缘），两档均通过。

## 三、截图逼出来的真缺陷（已修）

375 档「审批详情关系链」首轮读数里，页面文档宽 375 但存在 `div 353/409 overflowX=visible` 的链条，最终由壳层 `overflow-x:hidden` 裁掉右缘。

定位：溢出源是待办页「发布链」卡（`apr5-chain-card`）里的 `<dd className="apr5-mono">draft → validating → approved → publishing → active</dd>`——`.apr5-mono` 带 `white-space: nowrap`，这串状态机在 375 下必然宽于 kv 值列（实测 `dd` 内容 338px / 列宽 267px），把整页撑到 409，再被裁。

修法（按总控「不许缩字号硬塞」）：

- `web/src/modules/approvals/PendingCards.tsx`：该 `dd` 加 `apr5-wrap`（并在代码里写明原因）；
- `web/src/modules/approvals/approvals-density.css`：新增 `.apr5-wrap { white-space: normal; overflow-wrap: anywhere; }`。

修后重测：`pending-trail` 两档 `docWidth == innerWidth`（375/375），逐元素判据无红项，关系链节点最右缘 347 ≤ 375。

## 四、视觉复核（两轮，1 个真缺陷组 + 1 处被复核抓出的漏列）

### 第一轮（@observer 逐张看 8 图）

| 图 | 结论 |
|---|---|
| history-1440 | 通过：汇总条完整、9 列表头齐、编号列混排（真 `ev_` 省略号截断 + 多行「审计侧无此事件」） |
| history-375 | **不通过**：375 档只剩「时间 / 事项 / 结果」三列，**编号列整列不见** ⇒ 历史决策在这一档失去审计反查入口 |
| audit-live-1440 / 375 | 通过：详情面板字段、关联 chip、完整性摘要均完整；375 为向下滚动态（顶部在画外属截图落点，非裁切） |
| audit-missing-1440 / 375 | 通过：三件齐（结论 / 编号 `ev_DEADBEEF52A1B2C3` 单行完整 / 返回审批台），375 无右缘裁切 |
| pending-trail-1440 | 通过：三节点 + 两边 + 决策行 + 缺字段说明齐，审计编号完整 |
| pending-trail-375 | **不通过**：节点内容齐全且无溢出，但「员工」chip **竖排单字**、「审批单」chip 折成 2+1 |

同时确认：四张 375 图**均无横向溢出、无右缘裁切、无压边重叠**；图 4/6/8 顶部半截文字属截图滚动落点。

### 两处修复（都不缩字号）

1. **375 历史表丢了「编号」列**：原 `@media (max-width:639.98px)` 把 `apr5-lrow__ref` 一并 `display:none`，只留三列。改为四列常驻 `time / item / status / ref`（`48px minmax(0,1fr) 52px 88px`），只让两人列、耗时、备注、操作让位。
2. **关系链 chip 被压成竖排**：节点是 `inline-flex` 且编号很长，chip 作为可压缩项被挤到 20px 以下。改为 `.apr5-trailmap__kind { flex:0 0 auto; white-space:nowrap; }`。

### 新增机器判据（把这两条钉进探针，不靠肉眼）

- `pending-trail`：三个 chip 必须 `white-space === "nowrap"` 且高度 ≤ 24px（> 24 即竖排单字）；
- `history`：`apr5-list` 里的 `apr5-lrow__ref` 必须 `display !== none`、宽度 > 20px、右缘 ≤ 视口宽。

修后读数（`readout-5-3-shots.json`）：两档 chip 均 `32/42/52 × 20px, nowrap`；375 history 编号列宽 **88px、右缘 355 ≤ 375**；8/8 图仍 `docWidth == bodyWidth == innerWidth`，`fails: []`。

### 第二轮（@observer 复查修复后的两张 375 图）

`5-3-history-375x812.png` / `5-3-pending-trail-375x812.png`：

- **A 通过**：表头四列「时间 / 事项 / 结果 / 编号」，编号表头在 x≈320 完整；值逐行齐（`ev_954362D9A…` 省略号形态、「审计侧无此事件」七字完整、`ev_E63AF7AEA…` 等），最右内容止于 ≈355，未出 375。
- **B 通过**：「员工」「审批单」均横向一行，竖排单字已消除；三节点 + 两边 + 决策行 + 缺字段说明齐，审计编号单行完整止于 ≈340。
- **C 无新增缺陷**：无裁切、无重叠、无错位。

遗留（旧状，未变坏、本拍不处理）：边标签的「→」仍单独折行、长 ID 在串中自然折行；375 加了编号列后「事项」列变窄，事由句带省略号（标题仍完整）——这是列宽取舍，不是裁切。

**总结账**：第一轮 2 处不通过（375 丢编号列 / chip 竖排单字）已在源头修掉，并各补一条机器判据；第二轮两张全部通过，未带缺陷勾选。

## 五、诚实登记

- 本租户待处理队列为空，审批详情是用真 `approvalId`（从 `/api/approvals?status=all` 取回）直接以 `?id=` 打开的真实单据，关系链块的审计腿是 `data-audit=ok` 且带真 `ev_` 链接——不是合成数据。
- 审计深链「真事件」用的是历史页首条真实编号 `ev_954362D9A8FF4DB8AA5430F9E2`；「查无」用的是形制合法但不存在的 `ev_DEADBEEF52A1B2C3`。
- 历史页 375 档的编号列按既有密度样式做省略（`ellipsis` + `title` 全值），属有意截断，不是裁切；判据里已把这类显式豁免，避免「为了绿而绿」的粗判。
- 截图均为视口图（`fullPage:false`）：壳层锁 `h-dvh` + 内层 pane 滚动，`fullPage` 在本应用是 no-op。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/approvals` → 597 passed（另 3 条为既存红：`ApprovalParity.test.tsx` R78×2、`approvals.caliber.test.tsx` R92，非本 change 引入）。
- `npm run build`（修复后重跑）→ entry **`assets/index-DY7LxLCH.js`**、主样式 `assets/index-DzgkZGVJ.css`；`.apr5-wrap`、`.apr5-trailmap__kind{white-space:nowrap;…;flex:none}` 与 `grid-template-areas:"time item status ref"` 均已在构建产物 `assets/approvals-density-C9vysrWv.css` 里 grep 到；9122 `/` = 200 且引同一 entry，entry / 主样式 / density 块三者均 200。
- 探针 `readout-5-3-shots.json` → `ok:true / fails:[]`（8/8 图 `docWidth == innerWidth`）。
