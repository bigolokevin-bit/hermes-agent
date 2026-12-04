# 拍：MCP 工具清单的「上游没有 tools 字段」是假话（2026-12-04 08:2x）

## 现查证据（非回执）
- `hermes_cli/web_server_mcp.py:84-105` `_mcp_server_summary()` 第 102 行 `"tools": cfg.get("tools")`，
  注释原文「Tool selection: list of enabled tool names, or None = all.」⇒ **每台服务器都回 tools 字段**。
- `GET /api/mcp/servers` 经该函数组装（`hermes_cli/web_routers/mcp.py:94-107`），故 tools 恒在场
  （数组或 null），"没有这个字段" 只在形状漂移时成立。
- 服务器**实际注册**的工具目录另有读口：`POST /api/mcp/servers/{name}/test`
  （`web_routers/mcp.py:206-248`，docstring「Connect to the server, list its tools, disconnect.」，
  回 `{ok, tools:[{name,description,schema_chars?}], error?}`，OAuth 需 token 在盘）。
- BFF 侧只代理 GET 登记真读（`apps/console/server.py:2398` `_MCP_SERVERS_ROUTE`）与 POST 新增
  /DELETE 删除（:416、:435）；**未代理 `/test` 探针**，前端也未调 ⇒「控制台还没接这个探针」为真。

## 改了什么（hermes-agent `8c6c088220`）
`web/src/modules/capabilities/ToolsPane.tsx`
1. 展开态 listed 分支加一行说明：列表是「启用的工具名（配置层，来自回包 tools 数组）」，
   服务器实际工具目录要连上跑 `tools/list`，不拿配置当目录（`cap-server-tools-listed-note-<key>`）。
2. 缺 tools 字段的文案由「上游未在此接口返回工具清单…需要 tools 字段或单独读口」改为真事实：
   回包没有字段 + 本页认 tools 的两种含义 + 真探针 `POST /api/mcp/servers/<name>/test` 未接。
3. 描述缺失由「上游未提供描述」改为「回包未带描述」（配置层只存启用名，断言不冒充上游给了描述）。

`capabilities.server-tools.test.tsx`：listed 断言新说明含「配置层」「tools/list」；
absent 断言点名 `POST /api/mcp/servers/<name>/test`；描述缺省断言随文案改。

## 门禁读数
- `npx vitest run src/modules/capabilities`：36 文件 / 231 例全过。
- `npx tsc --noEmit -p tsconfig.app.json`：exit 0。
- pre-commit lint web 通过；push 后 `git ls-remote origin refs/heads/lane/hermes-console` = `8c6c0882206b...`。

## 遗留（下一拍的候选，均同属假接文案，未动）
- `web/src/modules/models/tabNav.ts:20`：dataSource 写「/api/models 目录 + /api/models/pricing 价目表」，
  9122 实测两者 404 ⇒ 高估读口；先确认 models 页是否活面（真身疑为 capabilities/ModelsPane）。
- `web/src/modules/audit/AnomalyView.tsx:7`：「/api/messaging/{gate,queue,events}、/api/gateway* 全 404」
  需收窄——`/api/messaging/platforms` 实测 200。
- 真功能格（更大，需另拍）：把 `POST /api/mcp/servers/<name>/test` 经 BFF 接成"展开即探测"，
  回读校验 ok + tools，失败写上游 error；涉及写门/权限与 15s 阻塞，先立待决策再动。
