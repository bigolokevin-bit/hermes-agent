# evidence · console-approvals-trail 3.2（审计页按编号定位唯一事件）

2026-12-01。一句话：`/audit?detail=<ev_id>` 现在按编号精确落一条；查无时写全「结论 + 原编号 + 返回审批台」，
筛选参数不被吞、目标不被过滤掉，且全程只读一次列表窗口 + 一次编号直查。

## 一、四条硬口径与落点

| 口径（总控 2026-12-01） | 落点 |
|---|---|
| ① 入口只认 `/audit?detail=<ev_id>`，按 eventId 精确匹配，不用模糊搜索顶替 | `AuditEventsModulePage.tsx` 的 `selected = params.get("detail") ?? params.get("id")` 原样沿用（R31 已定 `?detail=` 为文档形制，`?id=` 留给老链接）；详情读口 `GET /agent-api/api/audit-detail?id=<eventId>` 只按 id 取一条，没有任何搜索/模糊参数 |
| ② 查无写全三件事，不给重试键 | 新块 `NoSuchEvent`（`aud10-no-event`）：结论「审计侧无此事件」+ `编号：<code data-testid="aud10-event-id">` 原样回显 + `返回审批台` 链 `/approvals?tab=history`；块内**零 button** |
| ③ 与筛选互不污染 | 带 `detail` 进入时筛选参数原样留在地址上、目标不被过滤掉（探针腿 3 实测三者同时在）；`closeDetail` 只 `delete("detail")` 与 `delete("id")`，筛选参数全保留 ⇒ 清掉编号即回普通列表且条件还在 |
| ④ 取数只一次，并注明「已核对：窗口内 + 编号直查」 | 列表窗口一次（`/api/audit?…`）+ 编号直查一次（`/api/audit-detail?id=`）；块内 `aud10-checked` 逐字写「已核对：窗口内 + 编号直查。两处都没有这条编号的记录…」 |

### 编号形制的取舍（诚实登记）

审计读口把 403 与 404 合流成同一个「对你不可达」答复（`api.ts:214 isDenied`），所以控制台从答复本身分不出
「没有这条记录」与「你没有这个范围」。查无块只对**审计读口自己产的编号形制**（`/^ev_[0-9A-Fa-f]{8,}$/`）生效：

- 命中：`ev_…` 且不在本页窗口 ⇒ 走 `aud10-no-event`（三件事）。审批台的「审计编号」列逐字取回的就是这个形制。
- 其它形制（例如人手敲的探测串、或从列表点开的尘封编号）⇒ 仍走通用 `aud02-detail-denied` / 详情面板。

这样既不把「权限受限」说成「不存在」，也不给枚举探测留下「有没有这条」的差别。若将来 BFF 能把 403 与 404 分开，
这条闸可以去掉，只按状态码分支。

## 二、改动

1. `web/src/modules/audit/AuditEventsModulePage.tsx`
   - 新增常量 `APPROVAL_TRAIL_EVENT_ID = /^ev_[0-9A-Fa-f]{8,}$/` 与本地组件 `NoSuchEvent({ eventId })`（`aud10-no-event` /
     `aud10-event-id` / `aud10-checked` / `aud10-back-to-approvals`）。
   - `detail.phase === "denied"` 分支前置一条判据：`selected` 命中 `ev_…` 形制且**不在本页已取窗口**里 ⇒ 渲染 `NoSuchEvent`；
     否则维持既有 `DeniedPanel`（从列表点开的记录、或非 `ev_` 形制都走这条）。
2. 新增 `web/src/modules/audit/audit.detail.approvals.test.tsx`（3 例）：命中（直查 URL 含该编号、详情展开、筛选与 detail 同时在地址上）、
   查无（三件事齐、块内 0 button、列表 1 次 + 直查 1 次、筛选保留）、本页窗口内的记录 404 ⇒ 通用面板（不被查无块顶替）。
3. 探针 `docs/_artifacts/approvals-trail/_probe-3-2-audit-detail.mjs`（1440×900 + 真登录态）：腿 1 真编号、腿 2 拦成 404 的 `ev_` 编号、
   腿 3 带 `window=30d&type=task.created` 进入。

## 三、读数

### 单测

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**
- `node_modules/.bin/vitest run src/modules/audit` → **97 files / 763 passed**（含既有 `AuditEventsModulePage.test.tsx` 211 例，其中
  「403 and 404 read the same body on the detail too」保持绿：该用例的编号不是 `ev_` 形制，按上面的取舍仍走通用面板）
- `vitest run src/modules/approvals` → 584 passed / 3 failed（既存红：ApprovalParity R78×2、caliber R92，非本 change 引入）

### 实机（`readout-3-2-audit-detail.json`，`ok: true / fails: []`）

| 腿 | 地址 | 结果 |
|---|---|---|
| 1 真编号 | `/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2` | `aud02-detail` 展开、无查无块；1440/1440 |
| 2 查无（404 注入） | `/audit?detail=ev_000000000000000000000000` | `aud10-no-event` 在；编号逐字回显；`aud10-checked` 含「已核对：窗口内 + 编号直查」；回链 `/approvals?tab=history`；块内按钮 0；详情不再展开；1440/1440 |
| 3 带筛选 | `/audit?window=30d&type=task.created&detail=ev_954362D9A8FF4DB8AA5430F9E2` | 三个参数同时在地址上、目标仍展开、无查无块；1440/1440 |

图：`3-2-audit-live.png`、`3-2-audit-missing.png`、`3-2-audit-filtered.png`。

## 四、自验

- `npx tsc --noEmit -p tsconfig.app.json` → 0
- `npm run build` → entry `assets/index-r_aTcT56.js`；`curl 127.0.0.1:9122/` = 200 且引用同一 entry，entry = 200
- 本拍未改任何路由表（附录 A 计数法未动），未新增读口、未新增请求。
