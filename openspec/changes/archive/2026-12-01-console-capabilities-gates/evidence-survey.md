# evidence-survey：console-capabilities-gates 只读勘查（22 条逐项定性）

口径来自总控：**每条先写清「哪个读口、回包什么形状、有没有写口」；写不出取证方式的条目标 blocked，不许先画 UI。**
本拍零源码改动，只取证与标注。

## 一、先说一个路由事实（本次勘查的关键岔口）

9122（`l7-ops/ops/v4_proxy.py`）把两类请求分给不同上游：

| 前端写法 | 实际落到 | 说明 |
|---|---|---|
| `/agent-api/api/*` | console BFF 8092 | BFF 只认自己路由表里的那些；表外的路径一律 `404 console.unknown_route` |
| `/api/tools`、`/api/skills`、`/api/mcp/*`、`/api/messaging/*`、`/api/providers/*`、`/api/config`、`/api/profiles` | **Hermes 仪表盘 54458**（`HERMES_API_EXACT` / `HERMES_API_PREFIXES` 白名单） | 这些端点在 BFF 里根本没有，但走无前缀 `/api/...` 是通的 |

⇒ 本 change 里「工具 / MCP / 渠道目录」的三块，**读口存在，只是不在 `/agent-api` 前缀下**。之前几个 change 把它们记成「未接线」，是因为只探了 `/agent-api/api/...` 这一条路。

## 二、逐组取证读数（2026-12-01，本机现网）

### 1. 审计事件「异常」视图

| 候选读口 | 实测 | 形状 |
|---|---|---|
| `GET /api/audit?from&to&limit=200`（经 BFF → 域 8101 `/v1/audit/events`） | **200** | `events[]` 每条含 `eventId / occurredAt / recordedAt / actor{type,id} / action / resource{type,id} / outcome / decision / correlationId / before / after / responsibleHumanId` |
| `outcome` 分布（200 条窗口样本） | — | `success 169 / denied 20 / failure 11` |
| 上游「异常分类」（策略拒绝 / 告警）字段或参数 | **不存在** | 事件里没有 severity/分类字段；BFF `require_any` 与 `passthrough` 里都没有 outcome/severity 过滤参数 ⇒ 只能取窗口后按 `outcome` 派生，且**不能**用服务端过滤 |
| 写口 | 无 | 「异常」视图只读 |

结论：**1.1 可做**（骨架 + 用 `outcome∈{denied,failure}` 派生真计数，必须写明这是派生命名，不是上游分类）；**1.2 BLOCKED**（要「上游分类」才取数，该字段不存在）；1.3 可做（分类缺失时明说并只呈现 outcome 派生事实）。

### 2. 默认设置三表（Provider 密钥 / 最近轮换 / 检查点）

| 候选读口 | 实测 | 形状 |
|---|---|---|
| `GET /api/config`（→ hermes 54458） | **200** | `providers: {}`（本机未配置任何 provider 密钥）、`credential_pool_strategies: {}`、`checkpoints: {enabled:false, max_snapshots:20, max_total_size_mb:500, max_file_size_mb:10, auto_prune:true, retention_days:7, min_interval_hours:24}`、`toolsets:[…]`、`model`、`session`、`agent` 等 |
| `GET /api/providers`、`/api/credentials` | **404** | 无此端点 |
| 密钥「末四位 / 最近轮换 / 轮换周期」 | **无读口** | 密钥只写不读（既有 `settings.ts` 的 `noRead("key-last"…)` 也是这个原因） |
| 检查点快照列表 / 占用 | **无读口** | `/api/config` 只有策略级字段，没有快照行 |
| 写口 | 无（本版本读写口都未开放） | — |

结论：**2.1 可做**（表形制 + `providers {}` 真零 + 末四位/轮换两列写「未接入」并按列声明）；**2.2 可做**（检查点表能填真值：保留 20 / 自动 false / 保留 7 天；快照行与占用写未接入）；2.3 可做；**2.4 BLOCKED**（「配置读口开放后接真数据并核对行数」依赖一个今天不存在的按行读口，`/api/config` 只给全局默认值，给不了供应商行）。

### 3. 平台接入状态与发送门

| 候选读口 | 实测 | 形状 |
|---|---|---|
| `GET /api/messaging/platforms?limit=50`（→ 54458） | **200** | `{env_path, gateway_start_command, platforms:[{id,name,description,state,…}]}`；31 个平台；`state` 实测 `feishu=connected`、`api_server=connected`、其余 `disabled` |
| `GET /agent-api/api/hermes-summary`（→ BFF → runtime 8103 `/v1/runtime/hermes/summary`） | **200** | `gateway.platforms.{feishu,api_server}={state:"connected",needs_attention:false}`、`gateway.updated_at`、`gateway.metrics_today{requests,messages,tokens,latency_p95_ms}`、`gateway.note`（自报「重启归零、不回填历史」） |
| 发送门 / 熔断 / 最近拦截 | **无读口** | `/api/messaging/{gate,status,queue,events}` **全 404**；`/api/gateway{,/status}` 404；summary 里也没有拦截计数 |
| 写口 | 无（渠道启停不在本 change） | — |

结论：**3.1 可做**（已连接取「连接明细」`hermes-summary.gateway.platforms`，可接入取目录 `messaging/platforms` 里 `state!=="connected"` 的那些，两边按 id 扣除 ⇒ 飞书只出现在已连接侧）；**3.2 可做**（两源不一致时以连接明细为准并渲染 `gateway.updated_at`）；**3.3 可做**（三块整块声明未接入、删掉任何 0 拦截与静态全绿）；**3.4 BLOCKED**（网关账读口不存在，四个候选全 404）。

### 4. 技能提案审核链

| 候选读口/写口 | 实测 | 形状 |
|---|---|---|
| `GET /v1/skill-proposals`（8104 直连，需 `X-Tenant-Id`） | 200 | `{items:[], nextCursor:null}`（本机真零） |
| `POST /v1/skill-proposals/{id}/approve`、`/reject` | 存在（openapi 列出） | 两个动作有写口 |
| 「要求补充」动作 | **无端点** | openapi 只有 approve / reject |
| 提案详情端点 | **无** | openapi 只有 `GET/POST /v1/skill-proposals` 与两个动作，没有 `{id}` 详情 |
| 前端现用 | `/agent-api/api/skill-proposals` | 经 BFF → 8104（earlier change 已改指） |

结论：**4.1 部分可做**——「批准 / 驳回」有真写口，「要求补充」无端点 ⇒ 该钮必须 disabled 并写明原因；同时「详情读口未接入」的声明照写。**4.2 BLOCKED**（8104 无详情端点，先要端点契约）。4.3 需先定「动作成功后按服务端状态刷新」——approve/reject 两路可做，但仍受限 4.2 的详情缺口。

### 5. 工具与 MCP 治理列

| 候选读口/写口 | 实测 | 形状 |
|---|---|---|
| `GET /api/tools/toolsets`（→ 54458） | **200** | 数组，每项 `{name,label,description,platform,platform_label,enabled,available,configured,tools:[…]}` |
| `GET /api/tools`、`/agent-api/api/tools` | **404 / 未接线** | 无此端点 |
| 风险分级 / 沙箱 / 默认 三列字段 | **上游没有** | toolsets 行里只有 enabled/available/configured，没有 risk/sandbox/default |
| `GET /api/mcp/servers`（→ 54458） | **200** | `{servers:[]}`（真零） |
| `POST /api/mcp/servers` | **200** | 真写口：返回创建后的 server 对象（`{name,transport,url,command,args,env,auth,enabled,tools,source,plugin}`）——**这是真写口，不是只读** |
| `DELETE /api/mcp/servers/{name}` | **200** | `{"ok":true}` |

结论：**5.1 BLOCKED**（治理三列在上游不存在，只能整列不画 + 声明；「按读口有则画」的前提不成立）；**5.2 可做**（添加服务器入口有真写口，走无前缀 `/api/mcp/servers`，不走 `/agent-api`）；**5.3 可做**（`{servers:[]}` 真零 + 行可展开、`tools` 为 null 时写「尚未列出」而不是 0 个工具）。

## 三、勘查中的一次写副作用（如实登记）

为了确认 5.2 的写口是否真存在，我对 54458 做了一次 `POST /api/mcp/servers`（body `{"name":"probe-x","command":"echo"}`），返回 200 并创建一个 server。**随即 `DELETE /api/mcp/servers/probe-x` 清理，再 `GET` 复核 `{"servers":[]}`，并 `grep probe-x ~/.hermes/config.yaml` 无残留。**

这条记录在案的用途：以后判「有没有写口」不要只靠 GET 404 推断，但**探索写口必须当场清理并复核**；本轮之后不再对真实环境做写探测。

## 四、据此刻定的动手范围

- 可做：1.1 / 1.3 / 2.1 / 2.2 / 2.3 / 3.1 / 3.2 / 3.3 / 4.1(部分) / 5.2 / 5.3 / 6.1–6.4 / 7.1
- **BLOCKED（保持未勾，解阻条件写进 tasks.md）**：1.2（无上游异常分类字段）、2.4（无按行配置读口）、3.4（无网关账读口）、4.2（8104 无详情端点）、5.1（上游无治理三列）

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**（本拍零源码改动）。
- `openspec validate --strict console-capabilities-gates` → valid。
- 未重建 dist；9122 `/` 仍引 `assets/index-DY7LxLCH.js`。
