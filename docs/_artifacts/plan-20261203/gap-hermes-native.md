# Hermes 原生能力 · 控制台未接 gap 清单（2026-12-03）

只读勘查。仓库 `forks/hermes-agent`；控制台前端 `web/src`（33 个 modules + 40 个 pages，1109 个 ts/tsx）；
反代 `l7-ops/ops/v4_proxy.py`（9122 → Hermes 54458；`/agent-api/*` 另转 console BFF 8092）。

**三档判据**：`已接` = web/src 有页面/调用 **且** `is_hermes_passthrough()` 放行；
`半接` = 只有 api 包装/只读/走错层（BFF 无此路由）；`未接` = web/src 0 调用或白名单不含。

## 1. 引擎能力面（命令实测）

| 层 | 规模 | 证据 |
|---|---|---|
| web_routers | 39 文件 / 32 有路由 / 297 个路由装饰器（287 HTTP + 10 WS） | `grep -cE '@router\.(get\|post…)'` |
| toolsets | 57 键 = 35 核心集 + 22 平台复合集；静态核心唯一工具名 67 | `toolsets.py:70` `TOOLSETS` |
| 核心工具 | `_HERMES_CORE_TOOLS` 41 个；`registry.register(` 调用点 53（循环注册后实收更多） | `toolsets.py:11`、`tools/registry.py:832` |
| 平台适配器 | 26 个 | `plugins/platforms/*/` |
| 技能 | 44 个（13 个分类） | `find skills -name SKILL.md` |
| 接口协议 | cron = 任务调度（jobs/blueprints/delivery）；`gateway/pairing.py` = 渠道陌生人配对审批码；`acp_adapter/` = 编辑器 ACP 服务端；`tui_gateway/` = TUI/桌面 GUI 的 JSON-RPC 宿主 | 各目录 docstring |

### 核心 toolset（35）与工具数
`coding 23 · kanban 14 · desktop_ui 11 · browser 4 · file 4 · feishu_drive 4 · video_gen 3 · skills 3 ·
web 2 · terminal 2 · debugging 2 · search/x_search/vision/video/image_gen/computer_use/cronjob/tts/todo/
memory/session_search/connections/project/onboarding/catalog/clarify/code_execution/delegation/
discord/discord_admin/feishu_doc = 各 1 · context_engine/bot_room/safe = 各 0（运行时/表面占位）`

## 2. 路由端点盘点（`hermes_cli/web_routers/`，行号为路由声明行）

| 模块 | 端点 | 代表端点 |
|---|---|---|
| ops | 28 | L84 `/api/pairing` · L91 `/api/pairing/approve` · L158 `/api/webhooks` · L563 `/api/ops/doctor` · L583 `/api/ops/backup` · L673 `/api/ops/hooks` · L498 `/api/memory` |
| dashboard_ui | 21 | L53 `/api/dashboard/themes` · L73 `/api/dashboard/theme` · L111 `/api/dashboard/plugins` |
| git | 21 | L50 `/api/git/status` · L84 `/api/git/gh-auth` · L110 `/api/git/worktrees` |
| status | 19 | L119 `/api/health` · L133 `/api/host/identity` · L760 `/api/learning/graph` · L787 `/api/learning/node` |
| files | 19 | L430 `/api/media` · L474 `/api/media/proxy` · L571 `/api/chat/image-upload` |
| local_models | 18 | L534 `/api/local-models/status` · L585 `…/hardware` · L664 `…/catalog` |
| profiles | 16 | L783 `/api/profiles` · L846 `/api/profiles/active` |
| cron | 14 | L734 `/api/cron/jobs` · L749 `POST` · L790 `…/pause` |
| messaging | 13 | L700 `/api/messaging/whatsapp/onboarding/start` · L759 `…/apply` |
| mcp | 12 | L94 `/api/mcp/servers` · L160 `PUT` · L183 `DELETE` |
| tools | 12 | L223 `/api/tools/toolsets` · L273 `PUT` · L338 `…/config` · L424 `…/models` |
| config_env | 11 | L122 `/api/config` · L264 `/api/env` · L737 `/api/providers/custom-endpoints` |
| audio | 10 | L89 `/api/audio/transcribe` · L298 `/api/audio/speak` · L521 `/api/audio/transcribe-stream`(WS) · L604 `/api/audio/speak-stream`(WS) |
| gateway_connections_reach | 7 | L73 `/api/gateway-connections/{id}/oauth` · L78 `…/start` · L91 `…/complete` |
| gateway_connections | 7 | L41 `/api/gateway-connections` · L63 `DELETE` · L75 `…/launch-mode` |
| models | 7 | L90 `/api/model/info` · L138 `/api/model/options` · L219 `…/auxiliary` |
| oauth | 7 | L718 `/api/providers/oauth` · L841 `…/{id}/start` · L896 `…/submit` |
| actions | 6 | L160 `/api/gateway/restart` · L169 `/api/gateway/migrate/plan` · L241 `/api/hermes/update` |
| skills | 6 | L360 `/api/skills` · L412 `/api/skills/lock` · L435 `…/toggle` · L474 `POST` · L489 `PUT content` |
| webapp | 6 | L41 `/api/host-terminal` · L155 `/api/webapp/window-ticket` · L254 `/webapp/window-session` |
| chat_ws | 5 | L241 `/api/console` · L475 `/api/pty` · L650 `/api/ws` · L728 `/api/pub` · L740 `/api/events` |
| analytics | 4 | L34 `/api/config/raw` · L149 `/api/analytics/usage` · L414 `…/models` |
| delegation | 4 | L92 `/api/delegation/routing` · L119 `…/backend` · L228 `…/model_map` · L250 `…/profile_routes` |
| desktop_plugins | 4 | L115 `/api/desktop-plugins/root` · L128 `…/list` · L133 `…/read` |
| messaging_relay | 4 | L44 `/api/messaging/relay` · L50 `…/{platform}/link` |
| webapp_access | 4 | L172 `/api/webapp-access/status` · L198 `…/start` · L238 `…/stop` |
| memory_providers | 3 | L496 `/api/memory/providers/{name}/config` · L517 `…/setup` |
| shared_metrics | 2 | L34 `/api/shared-metrics/consent` · L39 `PUT` |
| ui_preferences | 2 | L30 `/api/ui-preferences` · L38 `PATCH` |
| chat_workspaces | 1 | L72 `/api/chat/workspaces` |
| display | 1 | L76 `/api/display/ws`(WS) |
| uploads | 1 | L22 `/api/chat/file-upload` |
| webapp_relay_proxy | 1 | 代理内部会话 |

## 3. 接入判定（前端命中数 / 白名单）

白名单：`v4_proxy.py:59` EXACT、`:69` PREFIXES，判定函数 `:89-95`。

| 能力 | 前端证据 | 白名单 | 判定 |
|---|---|---|---|
| 工具集/工具开关 | `modules/employee-detail/…Page.tsx:2399,2418` 按员工 `?profile=` 真读写 | `/api/tools` L64 | **已接** |
| 技能开关/内容 | `…Page.tsx:2258,2272`；`modules/capabilities/SkillsPane.tsx:208` | `/api/skills` L64 | **已接**（读） |
| 技能锁定/新建/改写 | `grep skills/lock` = **0**；POST/PUT 无 UI | 放行 | **半接** |
| MCP 服务器 CRUD | `capabilities/ToolsPane.tsx:162,333`、`modules/tools/ToolsPage.tsx:212` | `/api/mcp/` L71 | **已接** |
| MCP（员工详情） | 读走直通 `/api/mcp/servers`（`…Page.tsx:2440`，`/api/mcp` 在档案作用域前缀内 ⇒ 自动带 `?profile=`）；BFF 侧 `server.py` 已有 GET 真读探针 + POST/DELETE dashboard 级写门（`dashboard.mcp-server-create/delete`，**不**放行 body profile）；右轨聚合另走 `/agent-api/api/mcp/servers` 仅作可用性探测 | `/api/mcp/` L71 | **已接（读）；员工级写未接** |
| 定时任务+蓝图 | `lib/api.ts:796,832`、`components/AutomationBlueprints.tsx:179` | `/api/cron/` L77 | **已接** |
| 配对审批 | `pages/PairingPage.tsx:42`、`lib/api.ts:1340-1352` | `/api/pairing` L67 | **已接** |
| 出站 webhook | `pages/WebhooksPage.tsx:96,110` | `/api/webhooks` L67 | **已接** |
| 运维 doctor/审计/备份 | `lib/api.ts:1457-1459`（仅 3 个） | `/api/ops/` L79 | **半接**（`gateway/drain` 0 命中、`ops/import-upload` 无入口） |
| 用量分析 | `pages/AnalyticsPage`、`lib/api.ts:695` | `/api/analytics/` L81 | **已接** |
| 学习图（技能+记忆图谱） | `grep api/learning` = **0**；端点注释 `status.py:760` 写明 “for the desktop panel” | 放行 L82 | **未接（轨道空跑）** |
| 委派路由/后端选择 | `grep delegation/routing` = **0**；控制台只读 BFF `/api/delegations` | 放行 L83 | **未接** |
| 本机模型 | 仅 `lib/api-request-scope.ts:52` 登记，无页面 | 放行 L85 | **未接** |
| 渠道连接（OAuth 接线） | 真身是 `pages/ChannelsPage.tsx`；`modules/channels/**` 是**孤儿模块**（无路由引用，见 `orphan-surfaces-20261204.md`）。`/api/gateway-connections` 路由只在 Webapp 面挂载，dashboard 面 404（现查 9122 直通后为 FastAPI 信封） | 不在表内（`/api/gateway/` 不匹配） | **结构性缺席**（不是白名单缺口） |
| 共享指标同意 | `components/SharedMetricsConsentBanner.tsx:80` + `lib/api.ts:751` | `/api/shared-metrics/` **缺** | **半接（被白名单挡）** |
| 记忆状态 | `getMemory` 包装无消费者；仅 `PluginsPage.tsx:347` 用 provider config | `/api/memory` L72 | **半接** |
| 语音 TTS/STT/实时 | web/src 0 命中；仅桌面 `apps/desktop/src/hooks/use-auto-speak-replies…:70` 用 `/api/audio/speak` | 不在表内 | **未接** |
| Git 面板（21 端点） | `grep api/git/` = **0** | 不在表内 | **未接** |
| 桌面显示/桌面插件 | `grep api/display\|desktop-plugins` = **0** | 不在表内 | **未接**（桌面宿主专属） |
| webapp / webapp-access / host-terminal | `grep` = **0** | 不在表内 | **未接**（桌面窗口宿主） |
| ui-preferences | `grep` = **0** | 不在表内 | **未接** |
| curator（技能策展） | `lib/api.ts:1504-1512` 有包装，无页面消费者 | `/api/curator` L73 | **半接** |
| kanban 看板 | 无 `/api/kanban` 路由；仅 CLI `hermes kanban`（`hermes_cli/kanban.py:1`） | — | **未接** |
| 个人档案/配置/环境变量 | `lib/api.ts:796` 等、ConfigPage/EnvPage/ProfilesPage | 放行 | **已接** |

## 4. Agent 体验面（会话里要用、但控制台无员工级开关）

| 能力 | 员工级开关 | 会话内暴露 | 证据 |
|---|---|---|---|
| 工具集（含 memory/session_search/delegation） | 有 | 有（下一新会话生效） | `employee-detail…Page.tsx:2494` 注释 |
| 技能 | 有（enable/lock 读） | 有 | 同上 `:2258` |
| MCP | 有（经 BFF，BFF 无路由→实际失败） | 有 | `:2396` |
| 记忆 provider（context engine） | 无 | 仅 `PluginsPage` provider 配置 | `PluginsPage.tsx:347` |
| 委派后端/模型映射 | **无** | 引擎已有 | `delegation.py:119,228,250` |
| kanban 板 | **无**（只 CLI） | 工具集可开 14 个工具 | `toolsets.py` kanban |
| computer_use 驱动状态 | 仅工具集开关，无宿主/权限页 | 引擎已有 | `toolset: computer_use` |
| bot_room / project / catalog / onboarding / safe | **无**（0 工具占位或客户端面） | 客户端表面 | `toolsets.py:67` `CLIENT_SURFACE_TOOLSETS` |
| 平台复合工具面（hermes-telegram 等 22 个） | **无**（`CONFIGURABLE_TOOLSETS` 不含） | 各渠道独立 | `tools_config.py:154` |
| 语音（TTS/STT/voice-live） | 仅 tts/stt 工具集开关 | 桌面聊天才有 | `audio.py` 10 端点 |

## 5. Top 10 未接能力（按缝合成本升序）

> **2026-12-04 夜复核：本表有 3 条已过时，先读 §6 再按本表派工。**

1. **共享指标同意**：`l7-ops/ops/v4_proxy.py:69` 加一条 `/api/shared-metrics/`，前端已就绪。
2. **ui-preferences**：同文件加 `/api/ui-preferences`，`web/src/lib/api.ts` 加 2 个包装。
3. **学习图**：白名单已放行，只缺 `web/src/modules/knowledge/` 新页面消费 `/api/learning/graph`（`status.py:760`）。
4. **渠道连接**：把 `web/src/modules/channels/channels.ts:159` 指回 `/api/gateway-connections`，或在 `apps/console/server.py` 补该代理路由。
5. **员工详情 MCP**：`employee-detail…Page.tsx:2396` 去掉 `/agent-api` 前缀，直连 `/api/mcp/servers`。
6. **技能写面**：`web/src/modules/skills/SkillsPage.tsx` 接 `POST /api/skills`、`PUT /api/skills/lock`（端点已在 `skills.py:412,474`）。
7. **ops 剩余端点**：`pages/` 现有 doctor/审计页补 `POST /api/ops/import-upload`、`/api/gateway/drain`（`ops.py:648`、`actions.py:187`）。
8. **本机模型**：`web/src/modules/models/` 增页接 `local_models.py:534` 起 18 端点，并加白名单（已有 `/api/local-models/`）。
9. **语音**：`web/src` 新 voice 面板接 `audio.py` 10 端点 + `v4_proxy.py` 加 `/api/audio/`；桌面实现可参照 `apps/desktop/src/store/voice-live`。
10. **桌面宿主类（display/desktop-plugins/webapp-access）**：需先有控制台侧窗口宿主，`v4_proxy.py` 加三条前缀 + 新宿主页，成本最高。

**未确认**：`/api/chat/workspaces`、`/api/pub`、`/api/events` 的实际消费方在 `ChatPage` 内部，未逐条追踪；`gateway_connections_reach` 的 OAuth 回跳是否依赖桌面壳，未验证。

## 6. 2026-12-04 夜复核（逐条现查，覆盖 §3 表与 §5 Top10）

判据：源码命中 + `web/src/shell/routes.ts` 路由表 + 带登录 cookie 打 `127.0.0.1:9122` 实测 + playwright 上屏。

| §5 项 | 今夜判定 | 证据 |
|---|---|---|
| 1 共享指标同意 | **已闭环** | `l7-ops/ops/v4_proxy.py` PREFIXES 已含 `/api/shared-metrics/`；`SharedMetricsConsentBanner` 由 `App.tsx:81/1026` 挂载，上屏可见（学习页首屏即渲染该横幅） |
| 2 ui-preferences | **仍未接** | `grep -rn "ui-preferences\|uiPreferences" web/src` = 0 命中 |
| 3 学习图 | **已闭环（本表原判「未接」已过时）** | `web/src/modules/learning/{learning.ts,LearningModulePage.tsx,learning.test.tsx}`；`App.tsx:234,358` lazy 注册 `/learning`；`shell/routes.ts:459` 导航「学习」；playwright 打 `/learning` → h1「学习」、`edlearn-*` 全套 testid、空态文案「当前没有带学习信号的节点」；`GET /api/learning/graph` 200/267B 真回包（nodes/edges 空 + stats 真值） |
| 4 渠道连接 | 仍未接（结构性） | `GET /api/gateway-connections` 404 `{"detail":"Not Found"}`；`capabilities/ChannelsPane.tsx` 以声明式缺口语义处理；`modules/channels/**` 仍是孤儿模块 |
| 5 员工详情 MCP | **已接读** | 读 dashboard `/api/mcp/servers`；`EmployeeDetailModulePage.test.tsx:2934` 已钉「不再问 BFF 的幻影路由」 |
| 6 技能写面 | 仍未接 | `#/skills` 在 `shell/routes.ts:334` 重定向到 `#/capabilities`（`SkillsPane` 只读开关）；lock/新建/改写无 UI |
| 7 ops 剩余端点 | 仍未接 | `gateway/drain`、`ops/import-upload` 在 web/src 仍 0 命中 |
| 8 本机模型 | 仍未接，且上游缺席 | `grep local-models` 仅 `lib/api-request-scope.ts:52` 登记；**`GET /api/local-models/` 今夜实测 404** |
| 9 语音 | 仍未接 | web/src 0 命中；`/api/audio/` 不在反代前缀 |
| 10 桌面宿主类 | 仍未接 | 需窗口宿主，成本最高 |

**其余今夜顺手核过、与本清单无关的读数**（判据同上）：
- `GET /api/knowledge/spaces` 200（3 个空间，`document_count_source` 有 `space_info`/`file_list` 两口径）；`GET /api/documents` 200；`GET /api/knowledge/documents?q=seakoi` 200 且 **`count=1` ⇒ 服务端现已解析关键字**（`knowledge.ts:177-185` 的 2026-11-20 注释「无服务端关键字过滤」已过时；页面仍按本地过滤实现，行为无误，待将来接线时改注释）。`/api/knowledge/search`、`/api/knowledge/retrieve`、`/api/knowledge/grants` 仍 404，`/api/knowledge/sources` 仍 `knowledge.not_wired` ⇒ 页面「检索未接入 / 授权读口未接入 / 数据源接入读口未接入」三条声明**与实测一致**。
- `/api/memory/entries` 404 `{"detail":"No such API endpoint: /api/memory/entries"}` ⇒ 记忆条目块声明一致。
- `/api/analytics/employees|overview|summary` 全 404 ⇒ overview「按人聚合的今日运行没有读口」声明一致。
- `/api/system/stats` 200 但字段只有 os/cpu/python 等，无客户端数与队列长度 ⇒ 两页对应「没有读口」声明一致。
- `/api/model/info?profile=emp_…` 200（`qwen3.8-flash` / `alibaba-token-plan-cn`）⇒ 员工列表主模型列指针可用。
- `/api/model/options` 503 `Restart required: running 8592dac221 but the checkout on disk is now ebc5ff6915` ⇒ dashboard stale-code 守卫诚实应答，需重启才恢复（P6，非缺陷）。

**§6 附注（2026-12-04 07:3x，现查）——第 8 条「上游缺席」是误判，已接只读卡**
- 误判来源：当时只打了裸路径 `GET /api/local-models/`（带尾斜杠、无叶子）→ 404，就记成整族缺席。叶子路径实测全在。
- 现查（fresh cookie，9122 同源）：`/api/local-models/status` **200**（`runtime_installed:false` / `server_running:false` / `tag:"b11671"`）、`/api/local-models/hardware` **200**（`vram_label:"36.0 GB"` / `vram_usable_bytes:10224585932` → 可用 9.5 GB）、`/api/local-models/catalog` **200**（5 个候选）、`/api/local-models/jobs` **200**（`{}`，空对象，形状含糊）；**只有 `/api/local-models/server` 真 404**。
- 已接：`web/src/modules/capabilities/LocalModelsCard.tsx`「本机模型」只读卡（status / hardware / catalog 三条腿，各自失败各自标「—」），插在 `ModelsPane` 的「可用模型」与「调用分布」之间；`panes.test.tsx` 卡数 8→9、价目表序 1→2。
- 仍开：启动 / 下载 / 切换 / 卸载（写口，未开，卡底 availability 点名）。
