# console-approvals-trail 3.1 证据：历史决策「审计编号」列接审计事件

任务原文：`3.1 历史决策编号列改为指向审计事件的链接，编号取回包原值（S）`

## 一、四条硬口径与落点

| 硬口径（2026-12-01 总控） | 落点 |
|---|---|
| 索引一次建完，行内禁止逐行请求 | `web/src/modules/approvals/useAuditIndex.ts` 的 `useDecidedAuditIndex()`：整页一次 `GET /agent-api/api/audit?action=approval.decided&from&to&limit=200`；单测断言 `fetch` 调用次数恒为 1；实测探针 `auditRequests = 1` |
| 编号列真值只能是审计 `ev_…`，缺失写「审计侧无此事件」 | `ApprovalLedgerRow.tsx` 的 `LedgerAuditRef`：命中渲染审计原值并链 `/audit?detail=<ev_id>`；未命中文本「审计侧无此事件」，title「本次窗口内没有这张单的已决事件：审计侧无此事件，不编造编号。」 |
| 整窗取不到时整列说明一次 + 窗口日期，不逐行重复 | `ApprovalsHistoryModulePage.tsx` 的 `apr5-audit-window`：「审计编号列：本次窗口内未取到（窗口 2026-10-31 → 2026-11-30）。已决事件不在该窗口，或超过一次读取的上限。」单元格退成「—」，探针断言该说明在整页只出现 1 次 |
| 空表与读失败分陈 | 空表：历史页空态改「所选条件下没有历史决策（…）」；读失败：表格照常出决策行，编号列统一「审计侧读取失败：审计读口返回 503，这次没有取到事件」，不整表消失 |

## 二、落地（4 个源码/测试文件）

1. `web/src/modules/approvals/useAuditIndex.ts`（新增）：`AuditIndex { state: loading|ok|error; map; reason; from; to }`、`WINDOW_DAYS=30`、`windowOf()`、`useDecidedAuditIndex()`（复用 `ApprovalTrail.tsx` 导出的 `auditIndexUrl` / `indexDecidedEvents`，`alive` 守卫）、`windowLabel()`。
   错误原因人话化：`审计读口返回 \d{3}` → 「审计读口返回 503，这次没有取到事件」，其余 → 「审计读口这次没有答上来」——历史页有「title 不得带外部读数」的闸，原始 URL 进 title 会红。
2. `web/src/modules/approvals/ApprovalLedgerRow.tsx`：props 增可选 `auditIndex`（不传时保持旧的 `requestId` 末 8 位，待办队列页不受影响）；编号单元格 testid 为 `apr5-auditref-<row.key>`。
   **testid 前缀坑**：不能叫 `apr5-row-audit-*`——行选择器是 `[data-testid^="apr5-row-"]`，会把编号格算成第二行（八态用例当场红）。
3. `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx`：挂 `useDecidedAuditIndex()` 并透传 `auditIndex`；整窗说明；空态补「所选条件下没有历史决策」。
4. `web/src/modules/approvals/approvals-density.css`：`.apr5-lrow__auditlink`（`overflow-wrap:anywhere`）/`.apr5-muted`/`.apr5-audit-window`。

## 三、单测 `approvals.history.auditlink.test.tsx`（4 例）

1. 索引只请求一次（`fetch` 调用数 = 1），URL 含 `action=approval.decided`、`limit=200`、`from=`、`to=`；命中行文本是 `ev_AUDIT_A`、href `/audit?detail=ev_AUDIT_A`。
2. 未命中（同一索引里有别的单）→ 「审计侧无此事件」、无链接、title 带说明。
3. 索引回空 → 所有单元格「—」、无「审计侧无此事件」、`apr5-audit-window` 在整页只有 1 条且含 `YYYY-MM-DD`。
4. 审计 503 → 决策行仍在（`apr5-row-ap_auditA` 存在）、编号列统一「审计侧读取失败」且带 `503`。

## 四、实机读数（`readout-3-1-auditlink.json`，`ok:true / fails:[]`）

| 腿 | 读数 |
|---|---|
| live（真数据） | 历史页 **16 行**真实决策；审计索引 1 次请求；首行编号 `ev_954362D9A8FF4DB8AA5430F9E2` → `/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`；其余「审计侧无此事件」（窗口内没有它们的已决事件）；无整窗说明 |
| synthetic 命中 | 2 行、2 个编号格；A 命中链 `/audit?detail=ev_PROBE_3_1`，B 「审计侧无此事件」；`auditRequests=1`、URL 含 `limit=200`；1440/1440 |
| synthetic 空窗 | 2 行、两格均「—」、整窗说明 1 条（含 `2026-10-31 → 2026-11-30`） |
| synthetic 失败（503） | 2 行仍在、两格均「审计侧读取失败：审计读口返回 503，这次没有取到事件」 |

图：`3-1-auditlink-live.png`、`3-1-auditlink-hit.png`、`3-1-auditlink-window.png`、`3-1-auditlink-error.png`（1440×900）。
探针：`docs/_artifacts/approvals-trail/_probe-3-1-auditlink.mjs`。

## 五、诚实登记

- 审计索引窗口固定 30 天、单次上限 200 条：窗口外或超上限的已决事件取不到，页面按「整窗未取到」说明一次，不假装全量。
- 本租户 live 腿只有 1 条决策命中审计；其余行是「审计侧无此事件」的真实结果（不是渲染故障）。
- 编号列只在历史页接审计索引；待办队列页仍沿用 requestId 末 8 位（未在 3.1 范围内）。
- 探针 synthetic 三腿是 `page.route` 合成回包，只用于覆盖「未命中 / 整窗空 / 读失败」三种真实环境不易同时出现的落态。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**
- `node_modules/.bin/vitest run src/modules/approvals/approvals.history.auditlink.test.tsx` → **4 passed**
- `node_modules/.bin/vitest run src/modules/approvals` → **584 passed / 3 failed（587）**，3 红为既存 `ApprovalParity.test.tsx` R78 两例 + `approvals.caliber.test.tsx` R92 一例（本 change 之前即红）
- `npm run build` → entry **`assets/index-DUrViv9W.js`**；9122 `/` 200 且引同一 entry、entry 200
