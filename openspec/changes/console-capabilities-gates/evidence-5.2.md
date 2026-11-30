# evidence-5.2：MCP 服务器新增/删除（真写口，不做真写探测）

任务原文：`5.2 MCP 服务器区补「添加服务器」入口，未接线时禁用 + 计划中说明（S，依赖：无）`

本拍先核清了写口现状：**写口是通的**，不是「未接线」，所以按总控四条口径做成「接真写口 + 二次确认 + 失败不改清单」，而不是禁用 + 计划中说明。

## 一、四条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 只验证路径存在与契约形状，**不做真写探测**；取证用路由/源码 + 单测 mock 200/409/500 + synthetic 腿 | `hermes_cli/web_routers/mcp.py`（`POST /api/mcp/servers`、`DELETE /api/mcp/servers/{name}`）+ `hermes_cli/web_models.py:359 MCPServerCreate` + `web_server_mcp.py:17 _normalize_mcp_server_create` | 契约：`name` 必填；`url` 与 `command` **二选一**（都给或都不给 → 400）；重名 → 409「Server 'x' already exists」；插件占用 → 409；安全校验拒 → 400；DELETE 不存在 → 404。**未对真实环境发任何写请求**（live 腿 0 写请求；synthetic 腿的 POST/DELETE 全被 `page.route` 拦在浏览器内） |
| 2) 表单能看出将写入什么：名称 / 传输方式 / 命令或 URL，按钮旁复述；空名称禁用并给原因 | `cap-server-add`（`-name` / `-transport` / `-target` / `-submit` / `-hint`） | 空态 hint「将添加：（未填名称）（stdio 本地命令） · 还不能提交：名称必填」，`submit` 带 `disabled` + `data-available="0"`；填名称后仍禁用、原因变「本地命令必填」；填齐后放开、hint「将添加：probe-mcp（stdio 本地命令）」；切到 url 后 hint 变「http / sse 远程地址」。请求体按选择分别 `{name,command}` / `{name,url}`（单测断言逐字） |
| 3) 删除必须二次确认，确认文案带名称与服务端当前状态 | 行内「移除」→ `cap-server-confirm-<key>` 行 | 文案实机读数：「确认移除 probe-srv（当前状态：已连接）？移除后这个服务器的工具在员工侧立即不可见。」；点「取消」不发请求（单测断言 DELETE 0 次） |
| 4) 失败腿写服务端原因、清单不变、不出现「已添加 / 已删除」 | `cap-server-add-note[fail]` / `cap-server-result-note-<key>[fail]` | 409：「没有添加成功：Server 'probe-mcp' already exists。清单未变，不当作已添加。 请求编号 rid-409-probe」；404 删除：「没有移除成功：Server 'probe-srv' not found。清单未变，不当作已删除。」；两腿页面均不含「已添加：」「已移除：」，删除失败后行数仍 1 |

## 二、落地

`web/src/modules/capabilities/ToolsPane.tsx`：

- 新增 `serverWrite(method, name, body)`：POST/DELETE 同源写口；先 `res.text()` 再 `JSON.parse()`——非 JSON 错误体（网关页/空体）不会把真实状态码丢掉、也不会让 `detail` 退化成「HTTP 409」；失败原因优先 `detail → message → code → HTTP <status>`，并回传 `x-request-id` / `x-console-request-id`。
- 新增表单 `cap-server-add`（三个字段 + 提交按钮 + 复述行）；`addBlockedReason` 三档（名称必填 / 本地命令必填 / 远程地址必填）。
- 服务器表新增「操作」列：行内「移除」→ 二次确认行（名称 + 当前状态 + 「工具在员工侧立即不可见」）；`serverCols` 按可见列数算 `colSpan`，供确认行与结果行使用。
- 写后一律 `servers.reload()`（走既有 `usePort` 重读，不在前端乐观改行）；成功后清空表单、失败保留输入便于改名重试。
- 新增 UI **不自取数**：只在点击提交/确认时写，因此既有用例的请求集合不变（只有 `panes.test.tsx` 的表头/单元格断言需要跟着多一列）。

## 三、单测与变异

新增 `web/src/modules/capabilities/capabilities.server-writes.test.tsx`（6 例，`// @vitest-environment jsdom`；`stub()` 支持 `"METHOD /url"` 键并记录 `calls`）：

1. 三项可见 + 空名称禁用/原因 + 填齐放开/复述 + 切换传输方式后复述跟着变；
2. 提交成功：POST 体 `{name, command}` 逐字、回执 `data-phase=ok` 含「已添加：probe-mcp」「按服务端重读清单」、GET 次数增加（证明重读）、表单清空；
3. 409：POST 体 `{name, url}`（url 模式）、回执 `fail` 含「没有添加成功」「already exists」「清单未变，不当作已添加」「rid-409-x」、页面无「已添加：」、输入保留；
4. 点移除只出确认行（名称 + 「当前状态：已连接」），取消后 DELETE 0 次；
5. 确认后 DELETE `/api/mcp/servers/notion-mcp`，回执 `ok` 含「已移除：notion-mcp」、确认行消失；
6. 删除 404：回执 `fail` 含「没有移除成功」「not found」「清单未变，不当作已删除」、页面无「已移除：」、行仍在。

变异验红：把成功分支的 `servers.reload()` 删掉 ⇒ **1 failed / 5 passed**（用例 2 红）；`cp /tmp/tp-bak.tsx` 还原 ⇒ **6 passed**。

既有用例同步：`panes.test.tsx` 服务器表头改为 `["名称","传输","工具","状态","操作"]`、首行单元格末位加「移除」。`vitest run src/modules/capabilities` → **197 passed**（4.1 时 191 + 新 6）。

## 四、实机读数（`readout-5-2-mcp-writes.json`，`ok:true / fails:[]`）

探针 `docs/_artifacts/capabilities-gates/_probe-5-2-mcp-writes.mjs`（playwright + chrome + storageState，1440×900，页面 `/capabilities?tab=tools`）：

| 腿 | 手法 | 读数 |
|---|---|---|
| live（只读） | 不拦、不点提交 | 表单四项齐；空名称 `submit disabled` + `data-available="0"`；hint「将添加：（未填名称）（stdio 本地命令） · 还不能提交：名称必填」；`docW 1440 == innerW`；**页面写请求 0** |
| synthetic 成功 | `page.route` 拦 `**/api/mcp/servers`，POST → 200 | 填齐后提交按钮放开、hint 含名称；回执 `ok`「已添加：probe-mcp（服务端已接受，随后按服务端重读清单）」；请求不出浏览器 |
| synthetic 409 | POST → 409 `{detail:"Server 'probe-mcp' already exists"}` + `x-request-id` | 回执 `fail`，文案含服务端原因与「清单未变，不当作已添加」、请求编号；页面**无**「已添加：」 |
| 删除确认 | GET 合成一行 `probe-srv`（state=connected） | 确认行文案带名称与「当前状态：已连接」 |
| 删除失败 | DELETE → 404 `{detail:"Server 'probe-srv' not found"}` | 回执 `fail` 含原因与「清单未变，不当作已删除」；页面无「已移除：」；行数仍 1 |

图：`cg-mcp-add-live-1440x900.png`（表单落位与复述行）、`cg-mcp-writes-synthetic-1440x900.png`（成功回执）。

## 五、诚实登记

- **写口存在性来自源码与路由表，不是来自一次真写**：`POST /api/mcp/servers` → `web_routers/mcp.py:add_mcp_server`，`DELETE /api/mcp/servers/{name}` → `remove_mcp_server`；形状来自 `MCPServerCreate` 与 `_normalize_mcp_server_create` 的校验分支。遵守「不得对真实环境做写探测」，本拍没有建、也没有删任何真实服务器。
- 成功腿与两条失败腿的读数全部来自 `page.route` 合成回包（`200` / `409` / `404`），属「前端行为取证」，不等于「上游今天返回这些码」。
- 现网 `GET /api/mcp/servers` 为 `{servers:[]}`（真零），所以 live 腿没有行、也没有可点的「移除」；行级确认文案由 synthetic 腿取证。
- 表单只覆盖 `name + url|command` 三项（与上游必填二选一一致）；`args` / `env` / `auth` / `bearer_token` 未做输入——写这些需要再确认一次交互与密级（密钥输入框属新面临时收窄，已记在 evidence 供后续拍决定）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/capabilities` → **197 passed**。
- `npm run build` → entry **`assets/index-BvgXXp69.js`**；9122 `/` = 200 且引同一 entry（命中 1）、entry = 200。
- 探针 `readout-5-2-mcp-writes.json` → `ok:true / fails:[]`。
