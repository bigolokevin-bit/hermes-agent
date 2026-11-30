# 0.2 blocked · 1.1 连接器表接真实读口 · 1.2 连接状态与探测时刻绑定 · 4.2 反例腿

日期：2026-12-01 ｜ 总控裁定：0.2 记为 blocked（无探测读口，没有真实握手可跑），改序做 1.1 + 1.2，并把 4.2 反例一并做成可复现判据。

## 一、0.2 为什么 blocked（不是不达标，是没有对象可验）

- `/api/connectors/{id}/probe`、`/api/knowledge/sources/{id}/probe` 实测 **404 `console.unknown_route`**（0.1 契约表第 3 行）；8101/8103 上游同族也 404。
- 0.2 要求「以一次『声明已启用但探测失败』的实跑截图作证」——**没有探测腿就没有真实握手可跑**，任何截图都只能靠伪造请求，不构成证据。
- 处置：本条记 `blocked`，不勾选；等 BFF 补 `/probe` 路由后另起一拍执行真实握手取证。阻塞期间同一份判据改由 4.2 的合成反例覆盖（页面行为正确性先钉死）。

## 二、1.1 连接器表接真实读口

读口不变：`GET /api/knowledge/sources?limit=20`（`knowledge.ts:239`），fail-closed 404 时**不画行**、不显示空表当真 0，正文点名「数据源接入读口未接入」。

行形按真实回包定列（总控裁定：不为对齐表头编字段）：

| 列 | 取值 | 上游没给时 |
|---|---|---|
| 连接器（名称） | `name/title/sourceName/displayName` | 「上游没有给出这个数据源叫什么」 |
| 类型 | `kind/type/sourceType/provider/mimeType`（译人话） | 「上游没有给出来源类型」 |
| 目标库 | **仅当**回包给空间 id（`spaceIds/space_ids/knowledgeSpaceIds/…`，数组/数字/逗号串）才派生，写法 `空间 <id 列表>`（上游不给空间名称，不编） | 「未标注（上游无此字段）」+ 说明「不拿「—」冒充 0 个库」 |
| 负责人 | `owner/ownerName/ownerUserId/createdBy/updatedBy` | 「未标注（上游无此字段）」 |
| 最近同步 | 时间别名序（`lastSyncAt→syncedAt→lastIndexedAt→…`） | 「上游没有给出时间」 |
| 连接状态 | 见第三节 | — |

派生规则已写进 `docs/contracts/knowledge-connectors-ports.md` 的清单读一节（`targetOf` → 现名 `spaceIdsOf`）。

## 三、1.2 连接状态与探测时刻绑定

新增 `ConnectorConnection`（`knowledge.ts`）：**只认探测自己的字段**，不拿 `lastSyncAt` 或配置里的 `enabled` 顶。

| 回包情形 | 标签 | 附注 |
|---|---|---|
| 无探测时刻（`lastProbeAt/probedAt/probeAt/…` 全缺） | **未探测** | 配置 enabled ⇒ 「配置里说这个连接器已启用，但没有探测时刻——按探测为准记为未探测，不写「已连接」。」；否则「还没有探测过这个连接器…」 |
| 有探测时刻 + `lastProbeResult` 成功 | **已连接** | 「探测于 <北京时刻>」 |
| 有探测时刻 + 探测失败（`failed/error/unreachable/…` 或 `probeOk:false`） | **探测失败** | 「探测于 …」+ 失败原因（技术性原文进 `title`）；配置 enabled ⇒ 「配置里说已启用，但最近一次探测失败——按探测为准，不写「已连接」。」 |

冲突处置方向：**探测优先，配置只作旁证**；两边不一致时把冲突写成一句话给操作者，不给「已连接」。

## 四、4.2 反例腿（可复现）

脚本 `docs/_artifacts/knowledge-connectors/_probe-4-2-counterexample.mjs`（playwright + chrome + `docs/_artifacts/parity-own/storageState.json`，1440×900）三腿：

1. **live**（不拦截）：真读口仍 fail-closed 404 ⇒ `data-state="unwired"`、**0 行**、正文含「数据源接入读口未接入」、页面无横向溢出。
2. **反例 A**（`page.route` 合成 200 `{items:[{enabled:true,status:"active"}]}`）：连接状态标签 = **「未探测」**、「没有探测时刻」、冲突标注在场、目标库/负责人 = 「未标注（上游无此字段）」。
3. **反例 B**（`enabled:true` + `lastProbeAt` + `lastProbeResult:"failed"` + `probeError`）：标签 = **「探测失败」**、「探测于 …」、原因上屏、目标库 `空间 sp_hr`、负责人「王芳」。

读数：`readout-4-2-counterexample.json` → **`ok:true, fails:[]`**；截图 `kn-connectors-1-1-live.png`、`kn-connectors-4-2-enabled-no-probe.png`、`kn-connectors-4-2-enabled-probe-failed.png`。

单测同判据（`web/src/modules/knowledge/knowledge.connectors.test.tsx`，5 例）：六列表头齐、派生列/未标注两态、未探测（enabled 无时刻）、已连接（有时刻+ok）、探测失败（反例，且**按标签判**不扫正文——note 里的否定句会误伤词表扫描，1.2 补证已踩过同型坑）。

## 五、诚实登记

- **1.1 的「真值态」在本环境不存在**：读口仍 404，页面只能是「未接入」。本拍交付的是「接线 + 未接入态 + 列形制」，真值行仅由合成回包在 4.2 反例与单测里验证。
- 「目标库」派生只写空间 id，不写空间名——回包里没有名称字段，不做名称查找（会引入第二次读取）。
- `同步` 列仍恒「—」：上游没有「是否开启同步」字段；这是 0.1 契约里已登记的缺口，2.x 补写口时一并处理。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → **exit 0**。
- `node_modules/.bin/vitest run src/modules/knowledge` → **82 files / 340 tests passed**（原 81/335 + 新文件 5）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，01:08），entry **`assets/index-B1q-Edv6.js`** + css `index-lsZO16Vn.css`；9122 `/` 200 且引同一 entry，entry/css 取回均 **200**。
- 探针 `_probe-4-2-counterexample.mjs` → `ok:true, fails:[]`。
