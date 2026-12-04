# 控制台收口 · 状态台账（2026-12-04 夜，末次更新 01:0x）

口径：只写磁盘/线上能看到的东西。每条给「证据」；没证据的写「未验」。
两个夜班车道同时在 `forks/hermes-agent` 干活（另一车道 PID 17835，会话 `ses_e3b112a09ffeenCqcy9OG1tKUl`），
下面区分「它做的」与「我做的」。

## 〇、一页速览（先读这段）

本夜八笔提交，**真正改变屏幕/接口行为的有五处**，其余是文档与门禁：

| # | 提交 | 行为改变 | 线上证据 |
|---|---|---|---|
| 1 | l7-ops `4ec8cc7de3` | 共享指标同意横幅能存了 | 9122 同 URL 401→200；上游 PUT 空体 422 证到达 handler（未替用户作答，`decided` 仍 false） |
| 2 | l7-ops `5ffd7baeb1` | 侧栏版本/日志/门户/系统指标四读数活了 | 9122 `/api/{status,logs,portal,system/stats}` 全 401→200 |
| 3 | l7-ops `8e0fb0e8fe` | 工具页读口不再被吞成 404 | 9122 `/api/tools` FastAPI-404 → BFF 401（BFF 侧 `_tools_probe()` 实测 26 条 toolset） |
| 4 | —（`b522840778` 已由 `897078b634` 回滚） | 安全页 config 腿**保持**如实「未接入」，并把「上游无读口」的证据钉进注释与测试 | vitest 6 passed、tsc rc=0；净行为变化=0（自纠，见第十二节） |
| 5 | bff-v4-serve `7a56bd4e` | BFF 终于有可跑的门禁 | 逐目录跑真基线 7 failed / 3136 passed，注入自检 exit 1 |

**最值得记住的一条**：`web/src/modules/channels/**` 是**孤儿模块**，没有任何路由挂载它 ⇒ 今晚三笔「渠道文案修复」全打空、屏幕零变化（真值表见 `live-vs-dead-surfaces.md`）。

**最具误导性的一条**：计划里的 BFF 门禁 `uvx pytest` **按字面跑不起来**（无 pyproject/.venv、多目录同名测试文件冲突）⇒ 过去所有「497 passed」都没有可信来源，现用 `bash scripts/check-python-tests.sh`。

**没做到的事**（不许当绿灯）：全量 vitest 未绿（15 failed 文件 / 32 例 vs 基线 11 / 18，差 4/14 未归因，另一车道在飞无法干净对照）；安全页修复未上屏；`/api/gateway-connections` 仍是死口。

## 一、仓库 tip 快照

| 仓 | 分支 | tip | 说明 |
|---|---|---|---|
| `forks/hermes-agent` | `lane/hermes-console` | `77040c152a` | 我最后一笔；本地=远端（ls-remote 回读一致） |
| `bff-v4-serve` | `lane/console-task-actions` | `c1c16714` | 另一车道三条新提交（Bisheng 工作流清单/BFF MCP 真读/组织目录），工作区仍 6 条未提交 |
| `l7-ops` | `lane/L7-t15` | `5ffd7baeb1` | 我两笔：`4ec8cc7de3`、`5ffd7baeb1`；已 kickstart 生效 |

## 二、本夜实际改变用户可见行为的三件事

1. **共享指标同意横幅能存了**（`4ec8cc7de3`）：反代 `HERMES_API_PREFIXES` 补 `/api/shared-metrics/`。
   实测 `GET /api/shared-metrics/consent` 在 9122 上 **401 → 200**；上游 54458 直连 200。
   刻意没有替用户作答（PUT 会置 `decided=true` 让横幅永久消失），只验证 `PUT` 空体 422 证路由可达。
2. **四处上游读口重新可达**（`5ffd7baeb1`）：`/api/status`、`/api/logs`、`/api/portal`、`/api/system/stats`。
   全部 **401 → 200**（同 URL 同请求），载荷分别是版本/日志/门户/系统统计；`/api/tasks` 仍 401（BFF 面未被劫持）。
   单测 `ops/tests/test_v4_proxy_passthrough.py` 31 passed。
3. **没有第三件**。其余提交都是注释/文档/死代码，见下节。

## 三、被证伪的三条说法（重要，别再重复劳动）

### 1)「`modules/channels/**` 是渠道页的实现」

**假。** 无任何路由挂载它：`grep -rn "modules/channels" web/src`（排除目录自身与 `.test`）0 命中。
`/channels` 挂的是上游 `pages/ChannelsPage.tsx`（1617 行，WhatsApp/Telegram 扫码接入等完整交互）；
能力页渠道槽挂 `capabilities/ChannelsPane.tsx`（数据源是 `/api/hermes-summary`）。
我亲自完整重建（`cd web && node scripts/check-test-helpers.mjs && node ../scripts/build/web.mjs`，exit 0，entry `index-OnfTHSPc.js`）后，
modules/channels 的全部文案仍不在 bundle 里，而同批 employee-detail 的「配置变更提案」在。
⇒ `212414f27f`、`77f0ab3ccf`、`38d0cb19d3` 三笔渠道文案修复对屏幕零效果。
真值表：`docs/_artifacts/plan-20261203/live-vs-dead-surfaces.md`；`App.tsx:185-193` 的失实注释已改实（`77040c152a`）。

### 2)「白名单补 `/api/gateway-connections` 就接通了网关连接清单」

**半假。** 白名单确实放行（另一车道 `7435773a42`），但该路由只在 **webapp 面**挂载
（`hermes_cli/web_server_surface.py` POLICIES：唯一 `gateway_connections=True` 的面；dashboard 面 False，
桌面端读同一份 `gateway-connections.json`、不走 HTTP）。9122 实测返回 FastAPI 的 `{"detail":"Not Found"}`，
即直通生效但上游无此口。**这条口子在控制台不可用是结构性的，不是白名单问题。**

### 3)「Bisheng 知识文件解析状态 1..7 未接」

**假（文档过时）。** BFF `apps/console/server.py` 已有 `_parse_status_by_file()` / `_parse_status_knowledge_id()`，
在列表响应里加性输出 `parseStatus` + `parseStatusSource`；前端 `knowledge.ts:1738,1803-1835`、
`knowledgeUpload.ts:195-209`（七态文案）、`KnowledgeUploadPanel.tsx:147,214-222` 均已消费并上屏。

## 四、计划各阶段状态

| 阶段 | 状态 | 依据 |
|---|---|---|
| P0 飞书凭据 | **卡在凭据本身** | 探针与三态已落地；`gateway.log` 仍刷 `app_id or app_secret is invalid`。需要新 app secret，agent 无法代办 |
| P1.1 identity（部门） | 未动 | 属 `employee-detail` 写域，本夜被另一车道占用 |
| P1.2 knowledge 随版本 | 未动 | 同上 |
| P1.3 accessMode | 未动 | 需域侧加字段，属 bff/域仓 |
| P1.4 access-members | 未动 | 需域 `POST/DELETE /v1/employees/{id}/access-members` |
| P2 配置提案 | **另一车道已交付 UI**（`02518ddd0d`） | 我因写域冲突让位；未复核其实现 |
| P3 按员工模型+写门 | 未动 | — |
| P4 反代白名单 | **本夜收口** | 共享指标 + 四裸口已通；剩余候选（`/api/audio/`、`ui-preferences`）前端 0 消费＝死配置，判不做；`/api/ops/`、`/api/gateway/` 前缀已覆盖 |
| P5 台账收口 | **本文** | — |
| P6 部署准备 | 另一车道在写迁移清单（`c18260df8d`） | 部署机选型仍待用户拍板 |

## 五、待用户拍板（未擅自决定）

1. bff-v4-serve 本地未提交/未推的提交是否 push（计划里原有此问，本夜又多三条）。
2. 部署机：SB2(16G) 还是生产机；16G 上是否叠 Bisheng。
3. 飞书新 app secret（P0 唯一阻塞）。
4. `console-employee-soul` 5.2 是否准予归档。
5. 是否要把 `pages/ChannelsPage.tsx`（上游英文交互页）汉化——这是渠道面唯一真实的用户可感缺口，
   成本远大于文案替换，属产品取舍。

## 六、本夜门禁快照（01:5x，全量 vitest）

`cd web && npx vitest run src` → **exit 1，15 failed 文件 / 32 failed 例，626 passed 文件 / 4859 passed 例**（共 641 文件 / 4891 例）。
计划记的基线是 11 failed 文件 / 18 failed 例。**差的 4 文件 / 14 例未归因**：本 worktree 有另一车道的在飞改动（employee-detail / channels / capabilities 取证），无法在不 stash 别人工作的情况下做干净对照。
分文件：`components/ui/{font-scale,inline-style-ratchet,scrollbar-utility}`、`approvals/{ApprovalParity,approvals.caliber}`、`capabilities/{counts,counts.drilldown,cross,export,filter.persist,requests}`、`metrics/crosspage.time`、`people/EmployeeDetail`、`tools/ToolsPage`、`workflows/workflows`。

- 棘轮类失败的直接来源可定位：`web/src/modules/duty/UsagePage.tsx` 有 **27** 处 `style={{`（现算 48 vs 参考 18），该文件最后改动是 **Dec 2**（`42742e2499`），早于本夜 ⇒ 这两个棘轮在今晚之前就是红的，应计入原基线，不是今晚新增。
- 我自己的改动不涉及上述文件；`npx tsc --noEmit -p tsconfig.app.json` 在 `77040c152a` 上是 **exit 0 / 0 行输出**，`node web/scripts/lint-fake-success.mjs` violations 0。
- 结论：**本夜没有拿到全量绿**，谁接手都要先跑一次全量再判。

## 七、下夜建议的下一格

按「修假接 > 配置提案 > Bisheng 接入 > 部署准备」，且避开另一车道写域（employee-detail / channels / bff Bisheng）：

- 复核另一车道 `02518ddd0d` 配置提案面板的**假状态**风险：批准后是否真重读生效版本、`base≠head` 409 是否如实上屏。
  这是「验收别人的交付」，不是抢写域。
- 或做 P1.4 的域侧端点（bff-v4-serve），但需先与另一车道约定写域，避免同文件并发。
- 不要做的事：再改 `modules/channels/**` 任何文案（死代码）；再给 `/api/gateway-connections` 加白名单（已结构性不可用）。

## 八、BFF 侧门禁：计划里的 `uvx pytest` 跑不起来（已修，01:5x–02:0x）

夜班令写的 BFF 门禁是「用 uvx pytest（基线 7 failed / 497 passed）」。**这条命令按字面执行必然失败**，实测三种形制：

| 形制 | 结果 |
|---|---|
| `uvx pytest` / `uvx --with fastapi … python -m pytest` | `No module named 'pytest'` 或 `No module named 'fastapi'`——仓里**没有** `pyproject.toml`、`requirements.txt`、`.venv` |
| `pytest tests services`（一次跑全部） | `import file mismatch`：各服务测试目录下有同名文件 `test_pg_ddl.py` / `test_ddl_sqlite.py` / `test_skill_summary_read.py` |
| 同上加 `--import-mode=importlib` | 43 个采集错误——各目录 `conftest.py` 靠 `sys.path.insert(0, ROOT)` 注入，importlib 模式下失效 |

**正确形制（已固化为 `bff-v4-serve/scripts/check-python-tests.sh`，提交 `7a56bd4e`，已推 `lane/console-task-actions` 并 ls-remote 回读）**：按目录分别跑，每一轮带齐五个依赖：

```
uvx --with pytest --with fastapi --with httpx --with pydantic --with 'psycopg[binary]' \
    python -m pytest <dir> -q -p no:cacheprovider
```

**真实基线（2026-12-04 02:0x 实测，7 目录逐跑）**：

| 目录 | failed | passed |
|---|---|---|
| apps/console/tests | **7** | 549 |
| services/channels/tests | 0 | 349 |
| services/domain/tests | 0 | 1222 |
| services/knowledge/tests | 0 | 150 |
| services/runtime/tests | 0 | 786 |
| services/tasks/tests | 0 | 12 |
| services/workflow/tests | 0 | 68 |
| **合计** | **7** | **3136** |

⇒ 计划里的「7 failed / 497 passed」只对应 `apps/console/tests` 且 passed 已涨到 549；**服务层 2587 例全绿**，包括 P1.4 的 `services/domain/tests/test_employee_config_access_http.py` **25 passed**（`department`/`accessMode` 落版本并留审计、成员上限 50 的第 50 个成功第 51 个 409）。

脚本是**棘轮**：每个目录允许的 failed 数写死，超出即 exit 1。已做注入自检证明有牙齿——往 `services/tasks/tests` 塞一条 `assert False` 后脚本 `failed=1 … OVER(基线 0)` exit 1，删掉后复跑 exit 0。

**存量 7 红已逐条定性（全部是「实现前进了、断言没跟」，非产品缺陷；未改动——改测试前必须先证实现是对的）**：
1. `test_bff_auth.py::test_int_user_id_normalized_and_override_grants`：回包多了一个 `display: ''` 字段，测试用全等字典比对。
2. `test_bff_knowledge_not_wired.py` ×2：错误码已细化为 `knowledge.read_not_wired`（更准确），测试还断言旧的 `knowledge.not_wired`。
3. `test_bff_r45_read_ports.py` ×2：知识空间读口**已真接通**（200 + 真数据 `seakoi-p0-8-probe`），测试仍断言「配置缺失 → 404／全死名上游 → 404」。
4. `test_bff_skill_proposals.py` + `test_bff_write_proxies.py`：`base` 已从字符串改为**可调用**（提案族独立基址），测试仍按字符串断言。

第 3 条尤其重要：它说明「知识空间读口」这条在计划里记为未通的，**现在是通的**，只是测试没跟上来。

## 九、裸 `/api/tools` 不再被反代吞掉（本拍修复）

`l7-ops` 提交 `8e0fb0e8fe`（已推 `lane/L7-t15`，`ls-remote` 回读一致）。

- 病：`HERMES_API_EXACT` 里有 `/api/tools`（`98288f5175` 为「按员工档案读写工具组」加的），但**仪表盘 54458 没有这个 handler**（实测 `404 {"detail":"No such API endpoint: /api/tools"}`）。于是 `9122/api/tools` 被送到仪表盘、回一个 FastAPI 信封 404，读起来像「这类口不存在」。而 **BFF 侧是有真实现的**（`apps/console/server.py:3903`：先活体探测 `/api/tools/toolsets`，把行包成 `{"tools":[…]}`；接不上给 502 `console.upstream_unavailable`）⇒ 属于「BFF 自有路由被白名单吞掉」那一族。
- 改：裸 `/api/tools` 移出 EXACT，落 BFF。带斜杠前缀 `/api/tools/` 保留（改写面 `/api/tools/toolsets/{name}/config|provider|env|post-setup` 仍直通仪表盘，`405 console.read_only` 的规避不受影响）。
- 验：`9122/api/tools` **404（FastAPI 信封）→ 401 `console.unauthenticated`**（诚实鉴权面）；`/api/tools/toolsets` 仍 200（26 行真数据）、`/api/skills` 仍 200、`/api/mcp/servers` 仍 200、`/api/status` 仍 200。BFF 腿的 200 由直接调用 `server._tools_probe()` 证：`probe_ok=True`、26 行、首行 `web / Web Search & Scraping / tools: [web_extract, web_search]`。
- 测试：`ops/tests/test_v4_proxy_passthrough.py` 加 4 条（裸 `/api/tools` 期望 False、`/api/tools/toolsets` 与 `…/web/env` 期望 True、`/api/skills` 期望 True），`uv run --no-project --with pytest` → **45 passed**。
- 附带事实：`web/src/modules/tools/tools.ts:22-26` 的注释与此一致（「仪表盘没有裸 `/api/tools`，只保留 BFF 腿」），前端 `TOOLS_PATHS` 已只留 `/agent-api/api/tools`；本次修复让「同源 9122 裸路径」也不再是假 404。

## 十、`/api/gateway-connections` 的真相 + 本夜新增路径归属核查

**三个面各是什么**
- dashboard 面（54458）：**没有**这条路由，实测 `404 {"detail":"Not Found"}`。
- gateway 服务（52867，uvicorn，PID 85022，由 `hermes -p default gateway restart` 起）：其 openapi 有 `/api/gateway-connections` `GET/POST`、`/api/gateway-connections/{id}` `DELETE`、`/launch-mode`、`/last-used`、`/{id}/primary`、`/{id}/test`、`/{id}/oauth*`、`/{id}/ssh`——**读口真存在，但在网关这个监听器上**。
- `hermes_cli/web_server_surface.py`：`SurfacePolicy` 只有 `webapp` 面 `gateway_connections=True`，dashboard 面 False。

**探针读数（关键）**：52867 匿名 `401`；带 `~/.hermes/dashboard.token`（43 字符）`Authorization: Bearer` → **404**（鉴权通过了才轮到路由解析，说明该面未挂载，或网关认的是自有令牌）；`X-Dashboard-Token:` 与 `?token=` → 401。⇒ **拿仪表盘令牌取不到网关的这条读口**，要走它必须引入网关自有凭据。

**结论**：白名单条目 `/api/gateway-connections`（另一车道 `7435773a42` 加）在 dashboard 面永远 404，而全仓唯一引用者是 `web/src/modules/channels/**`——那个未被任何路由挂载的孤儿模块。**双重无效**：路由死了、消费者也是死的。

**三条出路（按代价）**
1. 什么都不做，文案说准「该读口只在网关的 Webapp 面挂载」。（真值表已记录，`live-vs-dead-surfaces.md`）
2. BFF 服务端直接读 `~/.hermes/gateway-connections.json`——桌面端主进程就是这么读的（不经 HTTP）。跨仓改 BFF。
3. 反过来代理到网关监听器并注入网关凭据——需要新的一类凭据，属需用户拍板项。

**本夜新增前端 `/api/*` 字面归属逐条核查（`git diff 212414f27f..HEAD -- web/src`）**

| 路径 | 实际落点 | 判定 |
|---|---|---|
| `/api/channels` | dashboard 404 | 仅孤儿模块引用，无效 |
| `/api/gateway-connections` | dashboard 404 | 同上 |
| `/api/mcp/servers` | dashboard 200 | ✓ |
| `/api/messaging/platforms` | dashboard 200 | ✓ |
| `/api/tools` | BFF（本拍移出 EXACT 后） | ✓ |
| `/api/tools/toolsets` | dashboard 200 | ✓ |
| `/api/workflows` | BFF，匿名 401 预期 | ✓ |

无一条落在「两端都不处理」的桶里。附带复核：`/api/audio/*` 前端消费仍为 0（9122 匿名 401 BFF），`/api/learning/graph` 200 且 `nodes/edges/clusters` 全空、`stats.nodes=0`（真零，不是降级假零）。

**上屏核查（00:50 取图前一步）**
- 9122 `GET /` 所引 entry `assets/index-DEuy9hv3.js` 与 `hermes_cli/web_dist/index.html` 引用一致；dist 于 **00:44** 由另一车道重建（`hermes-build.json` outputHash `f285ccd9…`）。
- 产物 grep：「配置变更提案」1 文件、「工作流清单」1 文件 ⇒ 今晚两个新功能**真上屏**。
- 「共享指标」中文 0，但 `shared-metrics-consent-banner` 命中 `index-DEuy9hv3.js`（横幅文案是英文 `Help improve Hermes?` / `No thanks`）⇒ 横幅在产物里，配本夜白名单修复后 PUT 不再 404，同意能存下。
- 「网关连接清单」「只在 Webapp 面挂载」0 命中 ⇒ 独立第三次证明 `modules/channels/**` 是死代码。

## 十一、终检读数与交班（01:2x）

**终检（在共享工作区跑，读数带污染说明）**
- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 2，4 条错**，全部在 `src/modules/workflows/workflows.test.tsx`：`'selectValue'/'urls'/'routeBy'/'pickType' is declared but its value is never read`（TS6133）。
  - **不是已提交回归**：`git show HEAD:web/src/modules/workflows/workflows.test.tsx | grep -c "selectValue\|routeBy\|pickType"` = 0，HEAD 版没有这些符号；该文件 mtime 00:50 且 `git status` 为 ` M`，属另一车道**未提交的在飞编辑**。同一个文件还有 `WorkflowsModulePage.tsx`、`workflows.ts` 也是 ` M`。
  - 因此 **HEAD 级 tsc 未能独立复跑**（共享 worktree 禁 stash 别人的工作）。接手者在该车道提交后必须重跑一次；不要把这 4 条记成任何人的债。
- `node web/scripts/lint-fake-success.mjs` → **ok: true，violations 0**（扫描 9252 行，规划中 188 / 未接入 22 / 不会保存 1）。
- 全量 `npx vitest run src` 的读数见第六节（15 failed 文件 / 32 例；基线 11 / 18；差的 4 / 14 未归因）。

**Bisheng 工作流读口（新增功能）端到端真通，非纸面**
- `~/.local/state/sekoi-ops/v4-auth-state.json`（Dec 3 15:58）含 `access_token_cookie`（252 字符，session cookie `expires:-1`）；7860 是 SSH 隧道（`ssh` PID 33615 监听）。
- 用 BFF 自己的 `_bisheng_cookie()` + `_bisheng_get_json()` 直打 `http://127.0.0.1:7860/api/v1/workflow/list` → **http 200，status_code 200 SUCCESS**，`data.data` 2 行，`page_size:10`、`has_more:false`；首行 `flow_type:5`、`status:2`、`name:L4V22B3`（截断）、`id:285e7a0d82134b7c9d14b9412b50e1f8`。
- 对照 `web/src/modules/workflows/workflows.ts`：`status` 原样下发不翻译（文件头注释明写「no semantic mapping in this repo」，并给 title 提示），`flowType` 由 BFF 解码成 `5 助手 / 10 工作流 / 35 托管` 的 `flowTypeLabel`。⇒ 页面上类型可读、状态是原始码且带提示，口径诚实。
- 结论：`/api/workflows` 不是「有路由没数据」的空壳，上游真有 2 条工作流。

**交班三条**
1. **别再改 `web/src/modules/channels/**`**：孤儿模块，改文案零上屏。要改文案只能改在屏的 `pages/ChannelsPage.tsx`（上游交互页）或能力槽 `modules/capabilities/ChannelsPane.tsx`。
2. **别再加 `/api/gateway-connections` 白名单**：dashboard 面永远 404，该口在 gateway 服务（52867）自有凭据后面。要真做只有两条路——BFF 服务端直读 `~/.hermes/gateway-connections.json`（桌面端就是这么读的，跨仓、属 bff 写域），或代理到 52867 并注入网关凭据（需新凭据 ⇒ 用户拍板）。
3. **门禁命令照抄**：前端 `cd web && npx tsc --noEmit -p tsconfig.app.json` + `npx vitest run src` + `node scripts/lint-fake-success.mjs`；BFF 侧不要用 `uvx pytest`（跑不起来），用 `bash scripts/check-python-tests.sh`（逐目录、棘轮基线 7 failed / 3136 passed）。反代改动后必须 `launchctl kickstart -k gui/$(id -u)/cn.seakoi.v4-serve` 再用 9122 同 URL 前后对比取证。

## 十二、安全页 config 腿：从「我改错了」到「如实未接入」（`b522840778` → 回滚 `897078b634`）

**先说结论**：`b522840778` 那笔我改错了，`897078b634` 已回滚，并把「为什么不能这么改」钉成测试与注释。这是本夜唯一一次自纠，性质属优先级第一档（假接），记录在此以免下一位重犯。

**原状态（其实是对的）**：`SecurityModulePage.tsx` 请求 `/agent-api/api/config` → BFF 无此路由键 → 404 → 组件走 `phase:"gap"`，上屏文案是「安全配置未接入 / 上游配置读取尚未对控制台开放；下面按未知显示，不猜成已配置或未配置」——**这段文案本身就是诚实的**。

**我当时的错误推理**：只看到「BFF 没有 `/api/config`，而直通口 `/api/config` 200」，就把请求改到直通口。漏了一步：**200 的 payload 形状对不对**。

**取证后的事实（2026-12-04 实测）**：
- dashboard 54458 上 `/api/security`、`/api/security/settings`、`/api/config/security`、`/api/settings/security`、`/api/auth/security` **全 404** ⇒ 上游根本没有安全设置读口。
- 直通口 `/api/config` 确实 200，也有 `security` / `session` / `auth` / `secrets` 节点，但内容是 `{"security":{"allow_private_urls":false,"redact_secrets":true,"approval":{…}}}`、`{"session":{"terminal_continue":true}}` —— **没有** `readSecurity()` 要读的 `sessionMinutes` / `maxConcurrentSessions` / `twoFactor` / `modelKeyConfigured`。接上去的结果是：横幅消失 + 六行全「未知」+「上游配置没有带采集时间」⇒ 读者会以为口通了，属**用 200 冒充接通**，比原本的 gap 横幅更差。

**回滚后的改动（2 files，测试加强）**：
1. 路径恢复 `/agent-api/api/config`，注释换成五次 404 探测 + `/api/config` 形状不符的实证，明写「别再往 /api/config 上改」；
2. 桩从 `url.includes("/api/config")` 改成精确匹配 `/agent-api/api/config`（旧写法把真实前缀遮住了）；
3. 两条新钉桩测试：①请求路径必须是 BFF 前缀那一条、且**不得**含 `/api/config`（防止有人再拿形状不符的 200 把横幅换掉）；②404 时 `sec5-gap` 必须出现、文案含「不猜成已配置或未配置」、会话两项读数为「未知」。

**读数**：`npx vitest run src/modules/security` → **6 tests passed**；`npx tsc --noEmit -p tsconfig.app.json` → **rc=0（全仓 0 错，此时另一车道已把 workflows.test.tsx 的 TS7017 修掉）**。已推 `897078b634`，`ls-remote` 回读 `897078b63478540a45edbaa6805205e4b143cd10`。

**净结果**：安全页 config 腿仍是「未接入」，但现在是**有据可查的未接入**（五个端点 404 + 一个形状不符的假 200 都写在注释与测试里）。要真接通，只有等上游加安全读口，或在 BFF 里新写一个把 `/api/config` 的 `security` 节点映射成六项的只读口——后者是 bff 写域，属下一夜的事。

## 十三、上屏验证（01:03 重建，本夜唯一一次成功构建）

另一车道的在飞编辑在 01:00 前全部提交（`git status` 只剩我自己改的计划文档），构建新鲜度闸不再报 `Build inputs changed during compilation`，于是重建一次。

**构建**：`cd web && node scripts/check-test-helpers.mjs && node ../scripts/build/web.mjs` → **rc=0**（check-test-helpers 扫 459 个测试文件，未发现假真空兜底）。
**产物换代**：entry `assets/index-BslHS0qt.js` → **`assets/index-dZIXuWlB.js`**；`hermes-build.json` outputHash `f285ccd9…` → **`f7ed6001a7b9…`**；`index.html` mtime 01:03。
**9122 一致**：`GET /` 引用 `assets/index-dZIXuWlB.js`（与磁盘一致，说明 9122 直读磁盘、无缓存层）；`/` 200、entry 200（236812 B）。

**产物字符串核查（`hermes_cli/web_dist/assets/*.js`）**
| 串 | 命中 | 判定 |
|---|---|---|
| 配置变更提案 | 1 | 配置提案面已上屏 |
| 工作流清单 | 1 | Bisheng 工作流只读面已上屏 |
| 安全配置未接入 | 1 | 我回滚后的诚实 gap 横幅在屏上（证明 `897078b634` 真生效） |
| `shared-metrics-consent-banner` | 1 | 同意横幅在包里（文案是英文 `Help improve Hermes?`，所以中文串「共享指标」0 命中属预期） |
| 网关连接清单 | 0 | 第四次独立证明 `modules/channels/**` 是孤儿模块 |

**上屏后的活表面测试**：`npx vitest run src/shell src/modules/security src/modules/workflows src/modules/employee-detail` → **37 files / 449 tests passed，rc=0**。即 App 级挂载、安全页、工作流页、员工详情（含配置提案）在**当前这份已上屏的代码**上全绿。

**顺带测量的 P0 事实（飞书凭据）**：`~/.hermes/logs/gateway.log` 里 `app_id or app_secret is invalid` 累计 **19762 次**，最新一条 `2026-12-04 01:02:55`，`[Lark]` 行与裸行成对写入，**每约 5.2 秒一轮**（01:02:50 / 01:02:55 / 01:03:01）。这不是新故障，是同一凭据被上游持续拒绝的稳态重试。⇒ 用户换上新 secret 后，应看到这串日志停止增长才是真的复位成功；只看 `/test` 返回 Connected 不够（见 memory：三层口径）。

## 十四、登录态全量读口扫描（01:0x，whoami 前置断言已过）

**形制**：从 `web/src` 抽所有字面 `/agent-api/...` 串（跳过模板与测试），逐个带 `~/.local/state/sekoi-ops/v4-auth-state.json` 的 `access_token_cookie` GET `http://127.0.0.1:9122`。**先断言 whoami**：`/agent-api/api/auth/me` → 200 `{"user_id":"1","display_name":"opsadmin","org_id":"t_seakoi_pilot","provider":"bisheng"}`（其它 whoami 拼法全 404，唯一口就是这条）。

| 分类 | 条数 | 说明 |
|---|---|---|
| 200 且带真数据 | 24 | 见下表 |
| 200 但 list 为空 | 2 | `delegations`、`skills`（域侧台账真的是空，非假 0） |
| 400 | 11 | 全是 POST-only 路由被 GET 到，路由存在（非缺陷） |
| 404 | 一批 | 路径模板/子路（`/api/employee`、`employee-grants`、`task-assign`、`run-retry`、`knowledge/process`…）与已知未接入（`datasources`、`gateway-connections`、`config`） |

**200 真数据**：`approvals` items=16、`employees` items=5、`matrix` items=5、`v1/user/list` items=3、`knowledge/spaces` rows=3、`tasks` items=3、`workflows` items=2、`v1/departments`/`dept/list`/`dept/tree` items=2、`knowledge/documents` rows=1、`console-sessions` items=1、`approval-stats`（pending/dueSoon 有值）、`employee-stats`、`health`、`health/sources`、`hermes-summary`、`knowledge/auth-state`、`mcp/servers`、`sessions`、`tools`、`tools/toolsets`、`auth/me`。

**两个空集的定性（都诚实）**：
- `delegations` 0：BFF → 域 `GET /v1/delegations`（`services/domain/http_app.py:1260`），域表空即真空，BFF 不造数。
- `skills` 0：BFF → 域 `GET /v1/skills`（技能**治理台账**，`http_app.py:1405`）。**注意这不是假 0**——Hermes dashboard 的 `GET /api/skills` 有 44 条，那是**本机运行时已装技能**，与域台账「已登记」是两件事。`SkillsPage.tsx:398` 副标题写「已登记的技能、共享范围与版本状态。只读。」，页脚 `skl4-source` 写「来源：技能台账 · 读取于 …」，口径已分开、未把两个数混为一谈 ⇒ 判定诚实。若将来要展示「已安装 44 / 已登记 0」，必须两列分开命名，否则会变成读者眼里的自相矛盾。

**结论**：登录态下没有任何一条是「200 假数据」。本夜能查到的假接/假状态只剩已记录的两处（网关连接清单=孤儿模块死代码；`/api/gateway-connections` 白名单在 dashboard 面恒 404）。

## 十五 · 拍记 02:30–02:36（员工详情两处词表 + 孤儿面纠正）
- **98083e681f**（活面）员工详情任务页签不再把已指派任务说成「待分配」：`TaskZoneRow` 增 assignee + `taskActorOf` 容错读，渲染点传 `row.assignee ?? {type:"employee",id:empId}`（清单本身按 assignee 过滤，口径行同屏可见）；测试 747 改钉「已指派」并否定「待分配」。证据 `beat-tasks-zone-assignee-20261204.md`。
- **190a7e3e76 定性纠正（必须记住）**：改的 `modules/people/EmployeeDetailPanel.tsx` 是**孤儿面**（`PeopleModulePage` 无产品入口，同 `modules/channels` 类），死码中的真 bug、屏幕零效果；不得再据该类提交宣称屏幕修复。
- 屏幕：构建 98083e68 · 02:35、entry `assets/index-oEn8tatj.js` 与 9122 同条；`/employees/emp_0166…/tasks` 1440 与 375 均 `worst=0`、pageErrors=[]、chip 措辞「已取消」。域内 `status=open` 任务 = 0 ⇒「已指派」今日屏幕无对象可对照，只宣称不再输出错误词。
- 门禁：tsc exit 0；定向 27 files / 367 tests passed。

## 十六 · 登录态 GET 全量扫描（02:45）＋ gap-config 复核纠正
- **方法**：从 `web/src` 非测试源抽静态 `/agent-api/*` 路径 76 条（去模板后 70 条），带 `access_token_cookie`（`~/.local/state/sekoi-ops/v4-auth-state.json`）逐条 GET `127.0.0.1:9122`。
- **读数**：200 真数据 28 条；非 200 共 42 —— 14 条 POST-only（GET 回 `console.unknown_route`，正常）、19 条 400 缺必填参数、4 条诚实 `not_wired`（`knowledge/ingest-status`、`knowledge/sources`、`models/pricing`、`pump-status`，UI 均有专门「未接入」面 + 理由 + 重试）、3 条孤儿面（`datasources`、`employee-grants`、`employee-transitions` 的 GET 404，产品入口 0）。
- **结论**：登录态下**没有新的假接/假读数**；每个非 200 都能归因到 POST-only／缺参／设计性未接／孤儿面之一。`workbench/summary?range=1d` → 200（有 kpis、prevWindow），裸 `/api/workbench` 404 而代码只调 summary，不是假接。`/api/version`、`/api/retention` 的 404 是**设计性诚实未接**（`modules/audit/retention.ts` 文件头写明 BFF 路由表无 retention 行；`versionHealth.ts` 接错即出失败面），不拿 0 顶替。
- **孤儿模块新增两处台账**：`modules/access/access.ts`（`v1/roles`、`v1/role/list`，无产品入口）、`modules/channels/**`（已记）。`modules/people/**`（ppl5d）同列，见十五节。
- **gap-config.md 复核纠正**（该文件当时 untracked，本拍一并入库）：§1 表写于 12-03，依据的 `PATCHABLE` 只有 6 字段；live 域实例（`bff-v4-serve/services/domain/`，不是 `l2-dataplane`）现值 `versions.py:18-31` 已含 `department`、`accessMode`（提交 `a0d9c6d6`），access-members 路由在 `http_app.py:300/352`，版本回滚在 `http_app.py:699`（`37a5b0df`）。⇒ identity/permission 的「PATCH 会被拒」与「域侧无 access-members 路由」「无 rollback 端点」**均已不成立**；**knowledgeScopes 仍不在 PATCHABLE**（PATCH 仍整单 400，走 `POST /versions` 或配置提案）。
- **未做 live 写探针**：PATCH 通过与否只凭部署树源码 + 提交 + P1.4 25 例测试；不对试点员工发 PATCH（会 `revision+1` 改真数据）。首次真实保存时以「写后回读」为准。

## 十七 · /sessions 顶部入口死胡同修掉（02:47）
- **症状（实测）**：侧栏网关/会话状态条（`SidebarStatusStrip.tsx:24` `<Link to="/sessions">`）与导航表（`App.tsx:514`）都不带 employeeId；`SessionsList.tsx:103-108` 见空串直接 `phase:"error"` 并 return（零请求）⇒ 整屏「读取失败 · 缺少员工编号」。
- **真值**：读口支持全局——`GET /agent-api/api/console-sessions?limit=5`（不带 employeeId）→ 200 带 items。故为「屏幕比读口窄」的死胡同，不是上游缺口。
- **改动**：`sessionsApi.ts` 空 employeeId 整项不发；`SessionsList.tsx` 空即读全局 + `globalScope` 只分叉文案（加载语、口径行 `se2-sessions-global-scope`、全局空态「当前没有可查会话」）；`SessionsList.test.tsx` 原「不发请求」例改钉新语义并补全局空集例。
- **验证**：定向 3 files / 31 tests passed；tsc exit 0；vite build exit 0 → entry `assets/index-D5rr_OGE.js`（磁盘与 9122 同条）；登录态 1440/375 均 worst=0、pageErrors=[]、无 error 块、口径行在屏、真实行 1 条。
- **边界**：未改入口指向；未加全局按员工筛选控件（新功能）；页面顶部 Hermes 遥测横幅属上游既有面，不在本格。

## 十八 · 域服务双源：8101 跑的是 bff-v4-serve 副本（03:0x，只文档）
- **判定**：`ps`/`lsof` 三证 → 8101 = `bff-v4-serve/ops/domain-dev-server.py`（cwd 即该仓），导入该仓 `services/domain/`；真实库 `~/.local/state/seakoi-ops/domain-dev.db`（1.6 MB，02:00 仍在写）。`~/.local/state/sekoi-ops/domain-dev.db` 是 0 字节诱饵。
- **分叉**：l2 独有 access_mode/live_config 层与 `023/024` 迁移；bff 独有 config_proposals/access_members 与 `023~027` 迁移；**两仓 023/024 语义不同**。
- **后果**：l2 的实时配置层（`4464c3170a`+`1702f822ab`，后者仍未推，远端 42872c4f00）在 8101 未生效；bff 的提案/成员读口在 l2 不存在。
- **不是故障**：`GET /agent-api/api/config-proposals?employeeId=emp_86A8…` 200 `{"items":[]}` 是真实空集（库内 3 行属别的员工）；日志 4 次 `no such table: employee_config_proposal` 全在启动 ensure 之前，属旧迹。前端 liveConfig 缺键即 null、预算写走建版本，页面不承诺「立即生效」⇒ 本格无代码改动。
- **产物**：`docs/_artifacts/plan-20261203/domain-dual-source-20261204.md`；待裁定项同步写 note（待决策｜域服务唯一事实源）。

## 十九节 · 375 全量扫掠（02:5x）

命令与读数：`node web/scripts/assert-375.mjs --base=http://127.0.0.1:9122 --auth-state=~/.local/state/sekoi-ops/v4-auth-state.json --paths=/sessions,/tasks,/cron` → **routes=54 pass=53 fail=0 notMeasured=1 matrixPresent=true matrixOk=true**；登录态前置断言 `GET /agent-api/api/employees → 200`（非匿名）。

唯一 NOT_MEASURED 是 `#/sessions`：mainTextLen=9（=「正在读取会话列表…」加载态），截图同刻也停在加载行 ⇒ 54 路并发下的采样时序工件；`--only-routes=#/sessions` 单跑 **pass=1 / fail=0 / notMeasured=0**。不计产品红，不为过闸改文案。

其余 53 路全 PASS；本轮 `/sessions`（path 型）、`/tasks`、`/cron` 均在列。构建一致性：磁盘与 9122 同 entry `assets/index-D5rr_OGE.js`，`未按员工筛选` 命中 `SessionsList-C9A8fChl.js`；页脚「构建 4abd974b6」是构建时 HEAD 盖章，判包内容以 entry + chunk 符号为准。详见 `beat-375-sweep-20261204.md`。


## 20. 收尾复验（03:1x，本车道）与一条未修的发现

**门禁复验**（HEAD `93c313b58a` 工作区，web/src 只有他人一笔未提交的 KnowledgeUploadPanel 改动）：
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0。
- `node_modules/.bin/vitest run src` → **Test Files 3 failed | 643 passed (646)；Tests 5 failed | 4952 passed (4957)**；三个失败文件全是棘轮存量（`font-scale.test.ts` 乙/丁、`inline-style-ratchet.test.ts` 双口径、`scrollbar-utility.test.ts` 定义点），相对基线 11 failed 文件 / 18 例无新红。
- 构建一致性：磁盘 `hermes_cli/web_dist/index.html` 与 `curl 127.0.0.1:9122/` 同 entry **`assets/index-BDaHEdf7.js`**（他车道 knowledge 上传面板那笔的构建）。

**未修的一条发现（本车道判定：低优，不为它改反代）**：`OPTIONS` 打到 `/agent-api/api/*`（含纯 GET 路由如 `employees`）一律 **501 + Python `http.server` 的 HTML 错误页**，两种写法都复现（`approval/decision`、`workflow-status`、`task-assign`、`config-proposals`、`employees`）。同一浏览面下控制台是**同源**，浏览器不为此发预检 ⇒ 今日零用户体验影响；它只会在“控制台被跨源嵌入/第三方页面直调”时成为隐患。修它要动反代的未知方法兜底（v4_proxy / BFF 都属他车道路径），收益低于风险，故只记不修。判据留档：`curl -X OPTIONS -H 'Origin: http://127.0.0.1:9122' -H 'Access-Control-Request-Method: POST' http://127.0.0.1:9122/agent-api/api/employees` → 501。

**本车道今夜交付清单（8 笔，全部已推，远端 tip 与本地 HEAD 逐笔回读一致）**：
`f5bbcf5846` 工具页计数条跟可见行 / `98083e681f` 员工详情任务状态词带 assignee / `1852e12b9c` 十五节+拍记 / `4abd974b6a` gap-config 纠正+十六节 / `f92bc6ca5c` `/sessions` 顶部入口读全局 / `61f8c6ac11` 十七节 / `1d070b9661` 十八节+域双源文档 / `3cdc3a02a2` 十九节+375 全量扫掠。

## 21. 06:5x · metrics「按供应商」禁用理由改说真阻塞（P0 假声明，本车道）
- **假声明**：`web/src/modules/metrics/MetricsModulePage.tsx:3255` 按钮 title 原称「按供应商拆分未接入：缺模型→供应商映射读口（GAP-MET6-01）」。
- **实测证伪**（带 `docs/_artifacts/parity-own/storageState.json` 的 cookie 打 9122）：`GET /api/analytics/models?days=7` 每行自带 `provider`（qwen3.8-flash→alibaba-token-plan-cn；30d qwen-plus→alibaba-cn）；`/api/model/options` 亦有 `providers[].models[]`。映射读口**存在**。
- **真阻塞**：本页分摊表单源 `/agent-api/api/hermes-usage?days=7` 的 `by_model[]` 无 provider（`cost.source=cost_ledger`，`cost_usd=0.199636`）；analytics 同窗 `actual_cost=0.0`、`total_actual_cost=0`，且 `totals.total_input=35207` 与行内 `input_tokens=52385` 自相矛盾 ⇒ 混算=双源且成本不可信。故按钮**仍应禁用**，只改理由。
- **改动**：title 改为「按供应商拆分未接入：本页分摊表单源 /agent-api/api/hermes-usage 的 by_model 不带 provider；/api/analytics/models 带 provider 但成本口径与账本冲突，不做双源混算（GAP-MET6-01）」；`metrics.provider.gap.test.tsx` 头注记实测数字、it 改名、断言钉新全文并 negate 旧句、要求含 `/agent-api/api/hermes-usage`/`双源`/`GAP-MET6-01`。
- **顺带解 build 闸**：`node scripts/check-test-helpers.mjs` 抓到本车道 `e8b3cdc24e`/`6340eb0c3f` 遗留 4 处假真空 `?.textContent ?? ""`（identity 2 处 → `text()` 助手；version 2 处 → `must()`），`npm run build` 第一步原本 exit 1、无 dist 产物。
- **门禁**：check-test-helpers OK（463 文件）；目标 3 例 PASS；两测试文件 28 例 PASS；`npx tsc --noEmit -p tsconfig.app.json` exit 0；全量 vitest 两轮无本 diff 新红（唯一余红 `font-scale.test.ts` 382 vs 基线 292 = 待决策⑧；`ConfigProposalSection` 并行 2 例红、单跑 17/17 PASS ⇒ flaky）；`npm run build` exit 0 → `hermes_cli/web_dist/index.html`，entry `assets/index-CGN9Oaj8.js` 与 9122 所引**同名**，新文案落 `assets/MetricsModulePage-Ci6urv__.js`，9122 取该 chunk 命中 1。
- **上屏**：playwright(`channel:'chrome'`) 打 `http://127.0.0.1:9122/metrics` → h1「运行分析」、按钮 count=1、`disabled=true`、title 即新全文（含「双源混算（GAP-MET6-01）」）。
- **坑**：9122 是 history 路由，`#/metrics` 会被清空 hash 落回首页，深链必须 `/metrics`；本树 playwright 无 headless_shell，用 `chromium.launch({channel:'chrome'})`。
- **提交**：`601d540f96`（4 files，+22/−11），已非 force 推送；`git ls-remote origin refs/heads/lane/hermes-console` = `601d540f96b8ab39cdca0e4344f5affe593fafb1` = 本地 HEAD。
- **同批已核但不动**：`modules/settings/ConfigTables.tsx` 的「/api/config 无 checkpoints 段 / 快照列表无读口」与实测一致（`/api/config/snapshots`、`/api/snapshots`、`/api/checkpoints`、`/api/config/checkpoints` 全 404）；`/api/learning/graph` 200 有真数据但无页面消费（gap ③ 的实证，留待新页面格）。

## 22. 07:0x · 台账纠偏：gap 清单 3 条过时 + 375 全量复扫（本车道）
- **纠 §21 末句**：§21 写「`/api/learning/graph` 200 有真数据但无页面消费」**是错的**。现值查：`web/src/modules/learning/{learning.ts,LearningModulePage.tsx,learning.test.tsx}` 三件存在；`App.tsx:234,358` lazy 注册 `/learning`，`shell/routes.ts:459` 导航「学习」；playwright 打 `http://127.0.0.1:9122/learning` → h1「学习」、`edlearn-page/edlearn-stats/edlearn-empty-*` 全套 testid 渲染、空态文案「当前没有带学习信号的节点」。按「已闭环台账禁回溯改写」纪律，§21 原文不动，以本节覆盖。
- **gap-hermes-native.md §6 复核**（已追加，非改写 §3/§5）：Top10 中 **3 条已闭环**——1 共享指标同意（`v4_proxy.py` PREFIXES 已含 `/api/shared-metrics/`，banner 在屏）、3 学习图、5 员工详情 MCP 已接读（`EmployeeDetailModulePage.test.tsx:2934` 钉 dashboard `/api/mcp/servers`）；仍开 7 条——2 ui-preferences（grep 0）、4 渠道连接（404 结构性）、6 技能写面（`#/skills` 重定向 capabilities）、7 ops 剩余端点、8 本机模型（**上游 `/api/local-models/` 今夜 404**）、9 语音、10 桌面宿主。
- **375 全量复扫**：`node web/scripts/assert-375.mjs --base=http://127.0.0.1:9122 --auth-state=docs/_artifacts/parity-own/storageState.json --out=/tmp/a375` → 登录前置 `/agent-api/api/employees → 200` 有效；`ASSERT375 routes=51 pass=51 fail=0 notMeasured=0 matrixPresent=true matrixOk=true`。铁律「375 无横溢」今夜在 51 条路由上无一例外，无需修件。
- **顺手证伪/证实的声明**（同一 cookie，同日）：`/api/knowledge/documents?q=seakoi` → 200 `count=1`（**服务端已解析关键字**，`knowledge.ts:177-185` 的 2026-11-20 注释过时；页面仍本地过滤，行为无误，接线时再改注释）；`/api/knowledge/search|retrieve|grants` 404、`/api/knowledge/sources` = `knowledge.not_wired`、`/api/memory/entries` 404、`/api/analytics/{employees,overview,summary}` 404、`/api/system/stats` 无客户端/队列字段 ⇒ 知识/总览/员工三页对应「未接入」声明**全部与实测一致，不动产品码**。
- **判据**：`/api/model/options` 仍 503 `Restart required: running 8592dac221 but the checkout on disk is now ebc5ff6915` —— stale-code 守卫诚实（进程读的是重启前代码，磁盘已是本车道 tip），解铃仍是重启（P6）。

## 23. 07:3x · 本机模型读口复议 + 能力页只读卡（本车道）
- **纠 §22 与 gap-hermes-native.md §6 第 8 行**：那两处「上游 `/api/local-models/` 今夜 404」是**裸路径假阴性**——`/api/local-models/` 带尾斜杠、无叶子才 404；叶子路径现查全在：`status` 200（未装运行时装、服务未启动、tag b11671）、`hardware` 200（36.0 GB 总、可用 9.6 GB）、`catalog` 200（5 候选）、`jobs` 200（`{}`）；只有 `/api/local-models/server` 真 404。§22 原文不改写，以本节覆盖。
- **已交付**：`web/src/modules/capabilities/LocalModelsCard.tsx`（三腿各自 `usePort`，读到就上屏、读不到那一行「—」+ 卡底点名；写口一律不开）+ `ModelsPane` 插卡（「可用模型」之后、「调用分布」之前，独立一行）+ `LocalModelsCard.test.tsx` 4 例（三腿 200 / status 缺段 / 目录真零 / 三腿全未接）；`panes.test.tsx` 卡数 8→9、价目表序 `headers(1)`→`headers(2)`。
- **门禁**：`vitest run src/modules/capabilities` 35 files / **228 tests 全绿**；全量 `vitest run src` **1 failed / 4944 passed**（唯一红仍 `font-scale` 待决策⑧，本格新红 0）；`check-failure-copy.mjs` 未升；`vite build` entry `assets/index-rGQAII0t.js` 与 9122 所服同名；375 腿 51 路 fail=0。
- **真机**（playwright chrome，storageState=parity-own，`/capabilities?tab=models`，1440×1000）：四行 = 运行时「未安装」/ 推理服务「未启动」/ 可用显存「9.6 / 36.0 GB」/ 候选目录「5 个候选 · 3 个放得下 · 0 个已下载」，截图 `docs/_artifacts/parity-own/local-models-card.png`。
- **外道影响（不改不 stash）**：`web/src/modules/tenant/{TenantQuotaPage.tsx,tenant.ts}` 有他道未提交改动，`platformProblem` 导入未使用 ⇒ `tsc --noEmit` 现红 1 条（`TenantQuotaPage.tsx(22,3) TS6133`），非本车道引入；本车道四文件无型错（tsc 只报那一条）。

## 24. 08:1x · ⑨ 号「假接」证伪 + gap-map 两处过时读数纠偏（本车道，纯文档）
- **⑨ 号原判三项全错**（`pending-decisions-20261204.md` ⑨ 已整段重写，原判保留在 git 历史）：`/ops` 不是路由（`App.tsx` ROUTES 只有 `/pairing` L361、`/webhooks` L363；`/ops` 探针跳 `/overview`）；写口不经 BFF 而由 `l7-ops/ops/v4_proxy.py` `CONSOLE_SESSION_WRITE_EXACT={"\/api/pairing","\/api/webhooks","\/api/ops"}` 三段判定后直通 54458，且**已在线上**；9122 带会话 cookie + 同源 Origin 实测 `POST /api/pairing/clear-pending` → 200 `{"ok":true,"cleared":0}`，匿名则 401 `console.unauthenticated`。上屏 `/pairing` h1「Pairing」、`/webhooks` h1「Webhooks」，consoleErrors 0，无「缺少/未接入」。⇒ 降级为产品取舍（两张上游英文页留不留），非 bug。
- **gap-map.md 纠三处过时**：① 第 2 行「工具组、技能、通信桥仍直写 dashboard」→ 实测三处写都带写门四件（`capabilities/SkillsPane.tsx:171` 技能提案审核、`capabilities/ToolsPane.tsx:44` MCP 工具、`employee-detail/commBridgeWrite.ts:240`），改为「写口已过 BFF 写门，仍不随版本」；② 第二节 hermes/bff 两行「阻塞于 `CONSOLE_DASHBOARD_WRITE_ENABLED`（默认关=405）」→ 8092 进程（pid 56516）环境实测 `CONSOLE_DASHBOARD_WRITE_ENABLED=1`，`apps/console/server.py:298-308` 仅启动期为 `"1"` 时注册，故三条代理路由已在线上；③ l7 行「`/api/ops` 全 POST，前端按 GET 调会 404」→ `/ops` 无前端路由，无活体问题。第四节「仍缺」同步换成真缺口（技能 lock/新建/改写 UI）。
- **未动的地方（避免超写域）**：`web/src/modules/tenant/**` 属并联车道未提交改动，本格零触碰；`pending-soul-marker-takeover`、⑧ 字阶、⑩/⑪ 维持原判。
- **本格门禁**：纯 `.md` 改动，无 `web/src` 变更 ⇒ tsc/vitest/build 读数与 §23 同（1 failed 4944 passed，唯一红 font-scale）。提交逐文件 `git add`。
## 25. 08:4x · ⑪ 号已闭环取证 + 概览冷启动实测 + 「采集时刻」空口径点名（本车道，纯文档+探针脚本）
- **⑪ 不再是待决策**（原文保留在 `pending-decisions-20261204.md` 的「原判（保留供追溯）」段）：8103 runtime pid **40148**，启动 `Fri Dec 4 06:28:55 2026`，`ps eww` 明见 `HERMES_METRICS_BASE=http://127.0.0.1:54458`；9119 `lsof` 无监听、curl `000`；54458 有监听（pid 27679）。
- **读口实测**：带 `docs/_artifacts/parity-own/storageState.json` 的 cookie 打 `GET http://127.0.0.1:9122/api/hermes-summary` 两次 → **t=0.429s / 0.279s，200**，`sources` 三段全 `"state":"ok"`（gateway_health / dashboard_system / dashboard_sessions_stats）⇒ 3s 超时与「内存恒空」双双消失。
- **持久化已落**：`systemd/cn.seakoi.runtime-8103.service:32` 的 `Environment=HERMES_METRICS_BASE=http://127.0.0.1:54458`；`systemd/verify-units.py` h) 条款把 plist EnvironmentVariables 与模板逐键对账（注释 L157 记「3s 首屏修复踩过的坑」）；`systemd/README.md:125` 同记。
- **冷启动实测（新脚本 `docs/_artifacts/plan-20261203/probe-overview-cold.mjs`，三跑每次全新 context）**：`/overview` DOM `64/37/35ms`、`ov6-kpi-strip` 落定 `482/302/375ms`、`ov6-asof` 出现 `485/305/378ms`。⇒ `gap-map.md` 第 5 行原写「今日 24h 冷启仍 ~5.7s」**作废**，同一行已换成实测区间。
- **新缺口（本轮点名，未修）**：三次采样里 `ov6-asof` 文案恒为「采集时刻 —（北京时间）」。按 `AsofLine`（`OverviewPage.tsx:346-387`）路径，这只可能是「五来源都无时间戳」；抽查 `GET /api/hermes-summary`、`/api/system/stats`、`/api/sessions/stats` 顶层键，确实一个 `STAMP_KEYS`（`overview.ts:22-35`：asOf/as_of/generatedAt/snapshotAt/updatedAt/collectedAt/lastUpdated 及下划线族）都没有。属**诚实空口径**（不编时间），但也不可用。修法：runtime `v1/runtime/hermes/summary` 顶层加 `generated_at`（前端已认该键 ⇒ 零前端改动），代价=重启 8103 ⇒ 记入待决策，不在本格动。
- **坑（工具侧）**：本环境 shell 里 `sed -n` 读 `.tsx` 会被 tokenade auto-compact 吞行，输出里 JSX 开标签整行消失，看起来像文件坏了（实际 `read` 工具读同一段完好）。**凡判「源码结构」一律用 `read`，不要用 `sed`/`cat` 流水。**
- **本格门禁**：纯 `.md` + 一个 `.mjs` 探针脚本，无 `web/src` 变更 ⇒ tsc/vitest/build 读数与 §24 同（唯一稳定红仍 font-scale 待决策⑧）。

## §26 P0 操作单落地 + ① 仍在增长 + 监督者两处假状态（2026-12-04 08:5x）

- **新交付**：`p0-feishu-secret-rotation-runbook.md` —— 把 ① 从建议变成单向操作单（备份→平台重置→改一行→重启两个消费者→三条判据）。agent 仍不代办（无凭据）。
- **① 仍是活故障**：活日志 `gateway.log.1` invalid 累计 **29226**，12s 内 +6（≈30/min）；末条 `2026-12-04 07:57:41,007 ERROR Lark: connect failed, err: 1000040345: app_id or app_secret is invalid`。
- **坑一（假空白）**：`~/.hermes/logs/gateway.log` 仅 1092B、停在 06:43；活写在 `gateway.log.1`（5.9MB，仍在长）。`lsof gateway.log.1` → pid 85022 持有旧 inode ⇒ 轮转后进程写旧文件，任何人 grep `gateway.log` 都会得到「0 次 invalid」的假绿。验收口径改为「取 size 仍在增长的那个文件」。
- **坑二（双消费者）**：同一 app secret 被 gateway（`FEISHU_APP_SECRET`，`adapter.py:1397`）与 v4-serve 的飞书 OAuth（`SEAKOI_FEISHU_APP_SECRET`，`v4_proxy.py:270/864/871`，plist 从 `$FEISHU_*` 映射）同时消费 ⇒ 只重启一侧必留半边故障（入站通但 SSO 503，或反之）。
- **监督者假状态（供 ⑥）**：gateway pid 85022 PPID=1 不归任何 launchd；`cn.seakoi.keepalive` 已加载且在跑，但磁盘 plist 的路径与 WorkingDirectory 是 `Projects/sekoi-agent-os-l0-board`（该目录不存在，正确拼写 `seakoi-…`）。加载态≠磁盘文本，迁移前须 bootout/bootstrap 回读。
- **本格门禁**：纯文档（新增 1 个 .md + 两处 .md 追加），无 `web/src` 变更 ⇒ tsc/vitest/build 读数与 §24/§25 同（唯一稳定红仍 font-scale 待决策⑧）。

## §27 假接系统性扫描：172 条被引用路径 GET 全量实测（2026-12-04 本车道）
工具：`docs/_artifacts/plan-20261203/probe-route-existence.mjs`（新，未跟踪→已随本提交入库）。

**读数**（9122 + parity-own 会话 cookie）：前端 `web/src` 引用 172 条去模板 `/api|/agent-api/api` 路径，GET 实测 **2xx 76 / 非 2xx 96**。
- 96 条非 2xx 逐条归因后**没有一条是新的「假接」**，分三类：
  1. **写路由被 GET 探到**：如 `/api/pairing/clear-pending`、`/api/approval/decision`、`/api/gateway/restart`、`/api/ops/*` 多数——GET 404 属正常，⑨ 已用带会话 + 同源 Origin 的 POST 证明可用。
  2. **只作前缀出现**：`api-request-scope.ts` 的 `PROFILE_SCOPED_PREFIXES`（`/api/analytics`、`/api/mcp`、`/api/local-models`、`/api/ops`、`/api/shared-metrics`、`/api/retention`、`/api/memory`、`/api/curator`…）是 `?profile=` 改写白名单，不是调用点；真正读口是叶子（`/api/local-models/status|hardware|catalog|jobs` 全 200，`/api/mcp/servers` 活）。
  3. **诚实缺口语义**：`/api/messaging/telegram|whatsapp/onboarding*`、`/api/models/pricing`（`models.pricing_not_wired`）、`/api/knowledge/grants|process|reconnect` 等由页面自己的失败态呈现，已被 `check-failure-copy` / `lint-fake-success` 闸覆盖（两者现绿）。
- **工具方法学教训（重要）**：本脚本第一版按「路径周边文本窗口」自动判「读口/写口」，把 95/172 扔进未分类且给出「读口 404 = 0」——那是**假绿**。共享调用点复用同一路径（读写同串）时文本归类不可靠，故最终版**只交原始状态读数**，判读口径写进脚本头注释，不产出自动结论。

**仍开的一次性真问题**（非本次扫描可判，需按方法逐条复核）：`/api/model/options` 503 `Restart required: running 8592dac221 but the checkout on disk is now ebc5ff6915` —— dashboard 进程代码落后于磁盘（P6 stale-code 守卫按设计报错，属重启类，非假接）。
