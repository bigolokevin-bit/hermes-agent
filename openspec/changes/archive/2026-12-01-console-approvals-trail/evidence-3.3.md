# evidence — console-approvals-trail 3.3（历史表计数只说已加载、续读去重）

任务原文：`3.3 历史表写出「已加载 N 条，非全量」口径，续读不重复计数`。

## 一、三条硬口径与落点

| 总控硬口径 | 落点 | 判据 |
|---|---|---|
| ① 计数只说已加载：文案固定「已加载 N 条，非全量」，不得写「共 N 条」「全部已列」 | `ApprovalsHistoryModulePage.tsx` 页头新增 `<span data-testid="apr5-history-count">`，ready 时文本 `已加载 N 条，非全量`（关键字过滤中：`已加载 N 条，非全量（关键字过滤中：命中 M 条）`） | 单测断言 `countText() === "已加载 N 条，非全量"` 且整页不含「共 N 条」「全部已列」；实机 `hasTotal:false` |
| ② 续读不重复计数：同一单据重复返回只算一次；拿不到稳定 id 时只增总量并在 title 注明「含可能重复」 | `useApprovalsData.ts` append 分支去重键由 `row.key` 改为 `row.rawId`（`row.key` 对无 id 行是 `approval-<序号>` 兜底值，两页「第 1 条」会互相吞掉真行）；title 在存在无 id 行时追加「含可能重复——有行没带稳定单据标识，无法跨页判重。」 | 单测：两页含同一 `ap_p3` → 行数 3+2 去重后 4、计数「已加载 4 条，非全量」；无 id 行 → title 含「含可能重复」 |
| ③ 与筛选耦合：改筛选后计数归零重算，界面注明「计数随筛选窗口变化」 | 计数始终取 `list.rows.length`（换 status 即重新请求、行集合整体替换）；title 恒含「计数随筛选窗口变化」「读口没有给总数的字段，这里只报已加载」 | 单测：切 `rejected` 后计数「已加载 1 条，非全量」、title 仍含该句 |

## 二、一个「重复前缀」的假警报（已查明，无需改码）
首轮重跑测试时页头文本读成「已加载 1 条已加载 1 条，非全量」。追查发现第二处来自 `ApprovalsHistoryModulePage.tsx` 的 **sr-only 播报位**：
`<p className="sr-only" role="status" aria-live="polite" data-testid="apv-live">{announcement(list.phase, visibleRows.length)}</p>`，
而 `gates.ts` 的 `announcement()` 在 ready 相位返回「已加载 N 条」。视觉上只有一处，读屏会念一次播报 + 一次可见计数，属预期分工。
⇒ 结论：不改 `gates.ts`（其措辞被多处既有用例锁死），测试一律按 `apr5-history-count` 元素取值，不用 `document.body.textContent` 判。

## 三、改动清单
1. `web/src/modules/approvals/useApprovalsData.ts`：`rows: append ? [...prev.rows, ...page.rows.filter((row) => row.rawId === null || !prev.rows.some((old) => old.rawId === row.rawId))] : page.rows,`（带 3.3 注释）。
2. `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx`：页头 `<span data-testid="apr5-history-count" title={…}>`；ready 文案换新口径；title 两支（有/无稳定 id）。
3. `web/src/modules/approvals/ApprovalsHistoryModulePage.test.tsx`：新增 `countText()` helper；7 处旧文案断言（「已显示 N 条「X」记录」）改为新口径，并有一处负向断言不含「共」/「全部已列」。
4. 新增 `web/src/modules/approvals/approvals.history.counts.test.tsx`（4 例）：首屏口径 + 负向断言、两页去重（4 条）、无 id 行 title「含可能重复」、切筛选重算（1 条）。筛选按钮真实 testid 是 **`apv5-filter-status-rejected`**（`QUEUE_SHORTCUTS.map` 里 `data-testid={`apv5-filter-${choice.value}`}`）。

## 四、实机读数（`docs/_artifacts/approvals-trail/readout-3-3-counts.json`，`ok:true / fails:[]`）
探针 `_probe-3-3-counts.mjs`（playwright chrome + storageState + 1440×900）：
- 聚合视图 `/approvals?tab=history`：`已加载 16 条，非全量`；title「已加载条数：读口没有给总数的字段，这里只报已加载；计数随筛选窗口变化。」；行 16；`hasTotal:false`；1440=1440。
- 「加载更多」在本数据量下**禁用**：按钮自身 title 写明「聚合视图按 8 个状态扇出取齐，跨状态没有续页游标：这里已到末页，但合并结果按单页上限截断，服务端并不承诺这就是全量。切到单一状态可按游标续取。」⇒ 探针如实记 `skipped:"load-more-disabled"`，不假装点过。
- 单一状态 `/approvals?tab=history&status=approved`：该状态当前无记录（`「已通过」没有记录`），无游标可续 ⇒ `paged.skipped`，同样如实登记。
- 图：`3-3-counts-history.png`。

**诚实登记**：续读去重（口径 ②）在本环境没有可复现的真数据（聚合视图无跨状态游标、单一状态当量为空），故该条由单测（两页含重复 `ap_p3` → 4 条）承接，实机只证明「聚合视图不虚报全量、更页禁用且说明原因」。不拿合成点击冒充实机续读。

## 五、自验
- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `node_modules/.bin/vitest run src/modules/approvals/approvals.history.counts.test.tsx` → **4 passed**。
- `node_modules/.bin/vitest run src/modules/approvals` → **588 passed / 3 failed（591）**；3 红为既存：`ApprovalParity.test.tsx` R78×2（ed8 标题/未标注风险）+ `approvals.caliber.test.tsx` R92（cap sentence null），与本 change 无关。
- `npm run build` → entry **`assets/index-CS2O8TK9.js`**；`curl 127.0.0.1:9122/` root=200 且引用同一 entry、entry=200。
