# 2.2 MCP / 工具挂载读口 —— 判定证据

任务原文：`2.2 MCP/工具挂载读口：接通 mcp/servers（当前 404），确认其是否支撑技能/工具列｜M｜依赖 1.1`

## 一、现查读数（2026-11-30，租户 `t_seakoi_pilot` + `X-Internal-Token`）

| 端点 | 结果 |
|---|---|
| `8101 GET /v1/mcp/servers?limit=5` | **404** `{"detail":"Not Found"}` |
| `8103 GET /v1/mcp/servers?limit=5` | **404** `{"detail":"Not Found"}` |
| `8101 GET /v1/tools?limit=5` | **404** `{"detail":"Not Found"}` |

BFF 侧：`bff-v4-serve/apps/console/server.py:1584-1585` 把 `/api/mcp/servers` 登记为
**未接线**（`mcp.read_not_wired`），如实返回信封而不是编数据；`/api/tools` 同族。
⇒ 两个域服务都没有这两个路由，接线的落点在 BFF + 域服务两侧，属 `bff-v4-serve` 写域（另一个 lane）。

## 二、列表页是否真的需要它

`grep -n "mcp/servers\|/api/tools\|mcpServers\|toolsets" web/src/modules/employees/*.tsx`
→ **0 命中**；`EmployeesModulePage.tsx` 表头八列为
员工 / 部门·岗位 / 可上岗 / 主模型 / 技能 / 今日预算 / 近 7 天 / 成功率，
**没有「工具」或「MCP」列**。

`mcp/servers` 的真实消费方在别处：`web/src/lib/api.ts:1284 getMcpServers()`
与 `web/src/modules/tools/ToolsPage.tsx`（能力页「工具与 MCP」tab）。那一面的读口缺口
属于 capabilities 系列 change 的范围。

## 三、判定

1. **本 change 不接通 `mcp/servers`。** 员工列表四列（主模型 / 技能 / 今日预算 / 成功率）
   没有任何一列以 MCP 服务器为数据源；接通它不会为本页增加一个字段，只会在另一个 tab 里
   多一条通路，且必须跨仓改 BFF 与域服务。
2. **技能列不依赖 MCP。** 已在 2.1 裁定：技能列语义＝该员工已挂载的技能引用数，读口取
   `/api/matrix` 的 `skillRefs[]` / `skillCount`（已接线、按员工、两名试点员工实测真零）。
   MCP 服务器是「平台装了哪些连接器」，不是「这名员工挂了哪些技能」，两者不同源也不可互换。
3. **404 保持诚实。** 不代声明已接通、不写空数组冒充成功；本页之所以看不到 MCP 数据，
   是因为本页没有这一列，而不是因为读口失败——这一点写进下方「诚实登记」，避免把
   「没有列」误读成「读不到」。

## 四、诚实登记（不作数的东西）

- `/api/mcp/servers`、`/api/tools` 仍为 fail-closed 404（BFF 注释 `mcp.read_not_wired`），
  本次**没有**打通，也没有改 BFF。
- 「平台已装 N 个 MCP 服务器」这类计数**不得**塞进技能列或技能卡底注释冒充员工级读数。
- 员工列表页若将来要加「工具挂载」列，须先裁定列语义（平台级 vs 员工级）并单开任务，
  不在本 change 范围内偷加。

## 五、本拍结论与自验

- 结论：2.2 = **判定类任务，零源码改动**。MCP/工具读口不支撑列表页任一列，不接通；
  技能列维持 2.1 裁定（matrix.skillRefs）。
- 自验：`npx tsc --noEmit -p tsconfig.app.json` → exit 0；零源码改动，未 `npm run build`，
  9122 仍引用 `assets/index-wbY3UcfI.js`。
