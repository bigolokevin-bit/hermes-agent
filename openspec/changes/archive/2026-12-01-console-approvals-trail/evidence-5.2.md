# evidence-5.2：编号链接触发审计深链、查无出说明

任务原文：`5.2 行为用例：编号链接触发审计深链、查无事件时出说明文案（M，依赖 3.2）`

本拍只复用 3.2 已建好的审计详情页（`/audit?detail=<ev_id>` + `aud10-no-event` 查无块），**不加新路由、不加新读口**。

## 一、五条硬口径对位

| 总控要求 | 落点 | 读数 |
|---|---|---|
| 1) 真点真跳：从历史行 `ev_` 链接真实点击 → `/audit?detail=<同一个 ev_>`，落地页编号与来源逐字相同；不许只断言 href | 单测例①（dispatchEvent 真点击，`PathProbe` 记录落点）+ 实机探针真点击 | 单测：`seenPath` 含 `/audit?detail=ev_LIVE…`、`aud02-detail` 在、`audE-link` 复制值含同一编号；实机：落点 `…/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`，链接文案与 href 目标逐字相同 |
| 2) 查无腿：形制合法但不存在的 `ev_` 编号走同一入口 ⇒ 「审计侧无此事件 + 编号原样 + 返回审批台」，且该编号不以审计行形式出现 | 单测例② + 实机探针 | `aud10-event-id` 逐字回显 `ev_DEADBEEF52A1B2C3`、回程 `/approvals?tab=history`、`aud10-no-event` 在、`aud02-detail` 为 null、该编号的审计行数 = 0 |
| 3) 不许被筛选吃掉：带 `detail` 进入后把时间窗调窄，目标事件仍在（单独用例） | 单测例③ | 点 `aud01-filter-window-24h` 后 `aud02-detail` 仍在、`seenPath` 仍带 `detail=` |
| 4) 两处变异各验红一次 | 见第二节 | M1/M2 各只打红自己那条 |
| 5) 不加新路由、不加新读口 | 只改一行链接行为 + 新增测试与证据 | `git diff --stat` 源码仅 `ApprovalLedgerRow.tsx` |

## 二、变异验红（各只打红一条，还原后全绿）

| 变异 | 改法 | 结果 |
|---|---|---|
| M1 目标改成普通列表路径 | `ApprovalLedgerRow.tsx` 的 `to={`/audit?detail=${encodeURIComponent(eventId)}`}` → `to="/audit"` | `Tests 1 failed / 2 passed`，红句「历史行的编号链接触发点: expected null not to be null」 |
| M2 删掉回程链接 | 删掉 `AuditEventsModulePage.tsx` 的 `aud10-back-to-approvals` 那个 `<Link>` | `Tests 1 failed / 2 passed`，红句「expected undefined to be '/approvals?tab=history'」 |

还原方式用 python 反向替换而不是 `git checkout`——后者会把本拍未提交的真修复（下一节）一起冲掉。

## 三、测试逼出来的真缺陷（本拍修复的唯一源码改动）

现象：真点击历史行的审计编号，地址变成 `/approvals?tab=history&status=approved&id=ap_hit_52`，人停在审批台的行内抽屉里，**到不了审计页**。

原因：`ApprovalLedgerRow.tsx` 的行主体是 `<div role="button" onClick={onOpen}>`，行内编号 `<Link>` 没有拦截冒泡 ⇒ 一次点击被两个处理器接住：链接先导航，行把手随后把地址改回本页并追加 `id=<approvalId>`。

修法：给该 `<Link>` 加 `onClick={(event) => event.stopPropagation()}`（与同一行的勾选框同一手法），只放行链接自己。

修后实机：落点 `http://127.0.0.1:9122/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`，地址里**没有** `id=ap_` 残留。

这条只有在「真点真跳」的用例里才会现形——只断言 href 字符串会一路全绿。

## 四、实机读数（`readout-5-2-jump.json`，ok:true / fails:[]）

真登录态 + chrome + 1440×900，打 9122 现网产物：

| 腿 | 读数 |
|---|---|
| 历史页 | 7 条 `a[href^="/audit?detail="]`；首条 `label === href` 指向的编号 |
| 真点击 | `url = http://127.0.0.1:9122/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`；`aud02-detail` = 1；`aud10-no-event` = 0 |
| 查无 | `url = …/audit?detail=ev_DEADBEEF52A1B2C3`；编号原样 `ev_DEADBEEF52A1B2C3`；回程 `/approvals?tab=history`；`detailCount = 0`；**该编号的审计行 = 0**；页面自身普通事件列表仍 36 行 |

图：`5-2-jump-history.png` / `5-2-jump-detail.png` / `5-2-jump-missing.png`。

## 五、诚实登记

- 「没有任何审计行被渲染」按「这条编号不能装成一条审计行」执行：审计页本来就带着自己那一页事件列表（36 行，与本次编号无关），把整张列表清空反而会让页面变成另一种谎。判据因此是 `aud01-row-<MISSING>` 计数 = 0。
- 单测里「编号逐字相同」靠点击 `audE-link`（PermalinkCopy）读复制值——详情卡正文本身不回显 eventId，这是既有设计，不是本拍缺陷。
- 本租户历史决策 16 行中 7 行能链到审计（审计窗 30 天 + 单次 200 条上限），其余写「审计侧无此事件」；该比例是窗口限制，不是缺陷（3.1 / 5.1 已登记）。
- 既有 3 红（`ApprovalParity.test.tsx` R78×2、`approvals.caliber.test.tsx` R92）与本拍无关。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/approvals/approvals.detail.jump.test.tsx` → **3 passed**。
- `vitest run src/modules/approvals` → **597 passed / 3 failed（600）**，3 红为上述既存。
- `npm run build` → entry **`assets/index-CGGZq564.js`**；9122 `/` 200 且引同一 entry、entry 200。
- 探针 `readout-5-2-jump.json` → `ok:true / fails:[]`。
