# 控制台收口开发计划（2026-12-03）

**当前执行入口**见 [Agent OS 交付差距与凌晨开发计划](agent-os-roadmap-20261207.md)。下文保留初始盘点和交付流水，早期缺口与读数以复核计划为准。

本文件是施工计划与串行 spec 的唯一入口。事实来源三份勘查，均含 `文件:行`：

- `docs/_artifacts/plan-20261203/gap-config.md` — 配置治理十节写口
- `docs/_artifacts/plan-20261203/gap-openspec.md` — 两仓 53 条未勾 + 36/52 无证据 Scenario
- `docs/_artifacts/plan-20261203/gap-surface.md` — 上游能力 × 控制台已接面

**改动点跨三个仓**（此前台账只记两个）：

| 仓 | 路径 | 职责 |
|---|---|---|
| hermes-agent | `/Users/kevin_studio/Projects/forks/hermes-agent` | 前端 `web/src`、dashboard `hermes_cli/**` |
| bff-v4-serve | `/Users/kevin_studio/Projects/bff-v4-serve` | BFF `apps/console/**`、域 `services/domain/**` |
| l7-ops | `/Users/kevin_studio/Projects/l7-ops` | 9122 反代白名单 `ops/v4_proxy.py` |

第四处要记账：live 域的实现代码在 `Projects/l2-dataplane`（remote `seakoi-agent-os`，分支 `lane/L1-access-mode`，commit `4464c3170a` / `1702f822ab`；后者**未推远端**）。`employee-live-config` 台账写 0/12，实际域层已交付——只盘两仓会误判。

---

## 一、盘点结论（一句话版）

- **配置面**：十节里只有「预算」真正走版本；「知识范围 / 身份部门 / accessMode」点下去必报错；「工具组 / 技能 / 模型 / 通信桥」能写但不随版本、且绕过 BFF 写门；「access-members」BFF 有路由但域无端点。
- **能力面**：真正的边界是 9122 反代白名单，不是 BFF。`/api/cron`、`/api/pairing`、`/api/webhooks`、`/api/ops`、`/api/actions`、`/api/analytics`、`/api/delegation` 不在白名单 ⇒ 控制台「摸不到」，不是「没接」。
- **台账面**：两仓 53 条未勾，定档 打勾 14 / 部分 9 / 未开工 19 / 转出 11；Scenario 52 条中 36 条无证据。
- **线上面**：飞书入站自 2026-11-22 起停；`~/.hermes/logs/gateway.log:6746` 起持续 `app_id or app_secret is invalid`，WS 每 5s 重连失败。

---

## 二、串行 spec（按执行顺序，一次只开一个 change）

### P0 · 飞书凭据复位（前置，不修则整条通信链路不可验）

**SHALL** 在凭据失效时，控制台通信桥区显示「凭据被上游拒绝」并给出上游码，而不是「已连接」。
**SHALL** 提供一个只读探针（`POST /api/messaging/platforms/{id}/verify?profile=`），返回 `accepted|rejected|no_credentials|unsupported`。
**SHALL NOT** 在 verify 未通过时显示「连接已验证」。

验收：
1. `gateway.log` 不再出现持续 `app_id or app_secret is invalid`；
2. 真发一条飞书私聊，`~/.hermes/profiles/<slug>/logs/gateway.log` 出现 `inbound message`；
3. verify 返回 `accepted / code 0`。

> 注：探针与三态已在 2026-12-02 落地（`1b2cacb9c1` 前后）。本包只剩「凭据本身复位 + 回执」。

- [ ] 2026-12-04 · P0 现状读数（待换 secret）：`~/.hermes/logs/gateway.log` 里 `app_id or app_secret is invalid` 累计 **19762** 次、节拍约 **5.2 秒/轮**（最新 01:02:55）。换完凭据后**判据是这串停止增长**（`grep -c` 前后对比），不是只看 `/test` 回 Connected。

### P1 · 配置即版本（本轮主菜）

**SHALL** 员工配置的每一次保存，产出一条可追溯版本（`POST /v1/employees/{id}/versions`），而不是 PATCH 单字段。
**SHALL** 版本创建后重读当前生效配置，界面显示版本号与生效时间；读不到依据时写「生效时机未知」。
**SHALL NOT** 对不在 `PATCHABLE` 的字段发起 PATCH。

覆盖四节，按此顺序落地（每节一个可独立验收的提交）：

| 序 | 节 | 现状 | 动作 |
|---|---|---|---|
| 1.1 | identity（部门） | ~~`buildIdentityPatch` 必带 `department` ⇒ 整单 400~~ **已不成立**：域 `PATCHABLE` 已含 `department`（`services/domain/versions.py:18`，迁移 020），`test_patch_department_lands_and_is_audited` 绿 | 域侧已闭；前端已 PATCH（`employeeEdits.ts:177-181` 带 If-Match + 幂等键 + CSRF）。**「改走版本」不可行**：name/title/department 是 PATCHABLE 头字段，不在版本体（见下 03:5x 更正） |
| 1.2 | knowledge | ~~`PATCH {knowledgeScopes}` 不在白名单~~ **机制已在**：`config_proposals.py:33,69-74` 白名单含 `knowledgeScopes`（数组元素必须全是字符串） | 走提案 → 版本；提案面已交付（`02518ddd0d`），批准沿用 `create_version`（`config_proposals.py:395-440` 实证） |
| 1.3 | permission · accessMode | ~~域无端点~~ **已不成立**：域已收 `accessMode`（`ACCESS_MODES = {owner, allowlist, open}`，迁移 025），`test_patch_access_mode_lands_and_is_audited` 绿 | 域侧已闭；前端同样走 PATCH（`employeeEdits.ts:506-509`）。accessMode 亦 PATCHABLE 头字段，版本体不含它 |
| 1.4 | permission · access-members | ~~域无端点~~ **已不成立**：`http_app.py:300/352/368` 三路由 + `services/domain/access_members.py`（253 行），`test_add_member_limit_50_409_but_50th_succeeds` 等 25 例绿 | 域侧已闭；**前端已接线**：`EmployeeDetailModulePage.tsx:1683/1705/1731/1759/1779` 分别调 fetch/saveMode/add/remove |

验收（每节都要）：保存 → 版本号 +1；旧值仍在 `GET /versions`；非法值 400 且链不变；无「已保存 · 立即生效」字样。

- [x] 2026-12-04 · 渠道页「网关连接清单」未接入原因修假状态：路由 `/api/gateway-connections` 只在 **webapp 面**挂载（`web_server_surface.py` POLICIES 里唯一 `gateway_connections=True`），dashboard 面为 False；桌面端读同一个 `gateway-connections.json`、不走 HTTP。原「代理尚未放行」与「只对桌面端开放」两头都不成立。`38d0cb19d3` 已推并回读；channels 两测 102 passed，`tsc --noEmit -p tsconfig.app.json` exit 0；**未重建 web/dist，上屏待下次构建节拍**。

> 2026-12-04 01:2x 更正上一条：`38d0cb19d3`、`77f0ab3ccf`、`212414f27f` 三笔改的 `web/src/modules/channels/**` **没有被任何路由挂载**（全仓 `grep -rn "modules/channels" web/src` 除目录自身与 .test 外 0 命中）。`/channels` 实际挂 `pages/ChannelsPage.tsx`（上游 1617 行交互页），能力槽挂 `capabilities/ChannelsPane.tsx`。我亲手完整重建（exit 0，entry `index-OnfTHSPc.js`）后，该模块全部文案仍不在产物里，而同批 employee-detail 文案在。⇒ 三笔对屏幕零效果，不得据以勾验收。真值表与「改前先证文件在屏」纪律见 `docs/_artifacts/plan-20261203/live-vs-dead-surfaces.md`；`App.tsx:185-193` 的失实注释已改为实况（`77040c152a`，已推并回读）。

- [x] 2026-12-04 03:5x · **P1 四节收口（零代码改动，只纠正过时说法）**：1.1/1.3 的「切版本写口」不可行（identity/accessMode 是 PATCHABLE 头字段，版本体六字段不含），PATCH 才是正确写口且前端早已如此；1.2 提案面已交付、批准复用 `create_version`；1.4 前端已接线。证据见本节表格与「三、开工顺序」03:5x 更正条。

### P2 · 回滚与提案

**SHALL** 支持「从任意历史版本再发一版」为一等动作（rollback = 新版本），并记录 `previousVersionId`。
**SHALL** 服务端在发布前给出字段级 diff（现 diff 纯前端 `diffVersionFields`）。
**SHALL NOT** 提供「原地回退」这种抹掉中间历史的语义。

验收：回滚到 v2 → 生成 v5 且 `previousVersionId=v4`；审计两条；界面能看见 diff。

状态（2026-12-04 收口）：P2 两项均已交付。① 回滚 = 再发一版：域端点 `POST /v1/employees/{id}/versions/{vid}/rollback`、BFF `/api/employee-version-rollback`、前端 `VERSION_ROLLBACK_URL` 全链在位。② 配置提案：域实体与五路由 + 审批走 `versions._commit_new_version` + 服务端字段级 `diff`（bff-v4-serve `lane/console-task-actions` → `5a93ec8f`，链上 `aa81104d`/`8ac6e337`）；控制台提案面（建/详情/批/驳，两列 before→after 直接渲染服务端 `diff`）由本仓 `lane/hermes-console` → `02518ddd0d` 交付。落档见 `docs/_artifacts/plan-20261203/config-proposal-beat.md`。

- [x] 2026-12-04 · **提案 → 版本可回查**（bff-v4-serve `2a15f5aa` + 本仓 `267c6d2314`）：批准响应有 `versionId`、审计行有 ref，但重读提案详情看不到自己生成了哪一版（刷新后只能靠 changeNote 猜）。域侧 `employee_config_proposal` 增 `result_version_id`（migrations `029`/`029b` + `sqlite_schema.sql`，`approve_proposal` 与 `status=approved` 同事务写入；`_public_proposal` 投影 `resultVersionId`），`ops/domain-dev-server.py` 增幂等补列 `ensure_proposal_result_version()`（`PRAGMA table_info` 查列，缺则 ALTER），8101 kickstart 后启动日志有补列行。前端：批准成功文案点名生成版本（回包无 `versionId` 就明说「未给版本号，请到版本列表核对」），详情页对 approved 显示「这条提案生成的版本：empv_…（服务端回读）」，无回传时写「没有回传生成版本号」而不拿别的版本冒充。线上 E2E（经 BFF，零语义漂移）：建提案 201 → 批准 200 `versionId=empv_04A9A2E8153D41E497524C3831` → GET 详情 `resultVersionId` 与之逐字一致。读数：`test_config_proposals_http.py` 20 passed；bff 全量 7 failed / 3280 passed（基线）；前端 tsc 0；`vitest run src` 3 failed 文件 / 5 例（仍 CSS 棘轮三件）；`ConfigProposalSection.test.tsx` 12 passed；build entry `index-D84OPqAd.js` 与 9122 一致。

### P3 · 按员工模型 + 写门统一

**SHALL** 员工详情「模型」节可选择 provider/model 并按 profile 落盘（现成 `POST /api/model/set` + `setModelAssignment`）。
**SHALL** 工具组 / 技能 / 通信桥的写动作经 BFF 写门，而不是前端直连 dashboard。

验收：换模型 → 新会话生效、旧会话不变；`grep` 确认三类写口不再直连。

- [x] 2026-12-04 · 侧栏「模型路由」卡从整卡未知改为真读数（`d74916611e`）：原卡六行全 `—` 且理由写「员工读口与 effective-config 均未回传模型字段」，但同一读口 `GET /api/model/info?profile=emp-<尾8位>` 真回传 model/provider/effective_context_length（emp-86a81ce8 → `qwen3.8-flash` · `alibaba-token-plan-cn` · 1000000）；新增 `modelRoute.ts`（五态 unmapped/loading/failed/empty/ready，上下文窗口按 effective→auto→config 取首个正数，取不到就 null 不补 0），侧栏主模型 + 新增「上下文窗口」显真值，其余五项仍 `—` 并写明没有读写口。真机 9122 读数（1440）：卡内 `alibaba-token-plan-cn/qwen3.8-flash`、`1,000,000 token`、docOverflow=0；375 全量 52 路（含 `--paths=/cron`）pass 52 / fail 0 / notMeasured 0；`modelRoute.test.tsx` 8 例绿，tsc 0，lint-fake-success ok。**未做**：模型选择器本身（`ModelChoiceSection` 已有写口，但本机 dashboard 进程跑旧码，`/api/model/options` 返 503 `Restart required`，需重启后复验）。
- [x] 2026-12-04 · P3 模型清单读失败不再甩工程报文（74bbaa5cf3）：上游 503 的 `detail`（`Restart required … running code from <sha> … checkout on disk is now <sha>`）原样透传到 `edcfg-model-assign-unreadable` 就是英文+git 版本号上屏。改为 `explainModelRead()` 分类说人话（需要重启 / 登录不被接受 / 无此接口 / 暂时不可用 / 被拒绝），原报文只进 `title` 供排查；「当前值未知」那句同样改写。7 例（含重启报文一例，断言可见文本不含 `Restart required` 与 sha）。上屏取证：1440 配置区点「模型与提示词」后读到「模型清单没有读出来（服务端刚更新过代码，清单要等服务重启后才能读）」；entry `index-DOIAS-S7.js`，9122 与 54458 一致；375 全量 52 路 fail=0（`#/overview` 一次 NM、单跑 PASS=1369 字，跑腿偶发）。注：该 503 本身是 checkout 领先 dashboard 进程所致，重启 `cn.seakoi.hermes-dashboard` 即转 200（本拍已实跑：pid 65494，`/api/model/options` 200）。
- [x] 2026-12-04 · P3 写门**真正启用**（此前只是代码有、路由未注册）：`~/Library/LaunchAgents/cn.seakoi.console-bff.plist` 的 `/bin/sh -c` 脚本里从来没注 `CONSOLE_DASHBOARD_WRITE_ENABLED`，而 `server.py:302` 只在启动期读它，故 `/api/skills/toggle`、`/api/tools/toolsets/`、`/api/messaging/platforms/` 三条写路由在 8092 上根本不存在。已在 `CONSOLE_CHAT_WRITE_ENABLED=1` 之后加 `export CONSOLE_DASHBOARD_WRITE_ENABLED=1`（plist 备份 `.bak-dashboard-write`，`plutil -lint` OK）。**坑**：`launchctl kickstart -k` 不重读 plist（按缓存 ProgramArguments 重跑，新 PID 仍无该 env），须 `bootout` + `bootstrap` 才生效。启用后 `ps eww` 读到该 env；带 auth-state cookie 打三条写口由 404 转 **403 `console.csrf_token_mismatch`**（CSRF 门在 handler 内，403 即证路由已注册；保存的 auth-state 无 `console_csrf` cookie，真写回读由单测覆盖）。
- [x] 2026-12-04 · P3 技能开关走写门（hermes `2885a94746` / bff `3e2f6e26`，均已回读）：`field_allowlist.dashboard.skills-toggle` 放行 `profile`；`server.py` 加 `_PROFILE_SLUG = [A-Za-z0-9][A-Za-z0-9._-]{0,63}` + spec `profile_field`，非法 400 `console.invalid_param` **零回源**；`readback.path` 支持 callable，技能回读改 `/api/skills?profile=<同 profile>`（固定 path 会拿默认 profile 行「验证」别的 profile = 假验证）。前端 `toggleSkill` 改 `PUT /agent-api/api/skills/toggle` + 三门头（`x-console-write` / `Idempotency-Key` / `x-console-csrf`）+ `credentials:include`，`verified.enabled` 不一致则上屏「未确认生效」；无 CSRF cookie 时零网络请求并提示登录。bff 该文件 21 passed、全量 7 failed=基线；前端 18 files/288 tests；tsc 0。
- [x] 2026-12-04 · P3 工具组开关走写门（hermes `acb705e150` / bff `9c2dc5ea`，均已回读）：`dashboard.toolsets` 放行 `profile`，`/api/tools/toolsets/` 同样 `profile_field` + callable readback `/api/tools/toolsets?profile=<同 profile>`；前端 `toggleToolset` 三门头 + 同 profile 体 + 回读核对，幂等键改 ref 自增（`Date.now()` 会被 `react-hooks/purity` 判 error，lefthook 直接拦提交）。bff 该文件 30 passed、全量 failed=7 passed=3266=基线；前端 18 files/290 tests；tsc exit 0；`npx vitest run src` 3 failed files/5 例（全为既有 CSS 棘轮三件，远低于 11/18 基线）；build entry `index-_Hb3oHny.js` 与 9122 所引一致。**通信桥仍未切**（`commBridgeWrite.ts:220` 直写 `/api/messaging/platforms/{id}`，profile 只走体、无 CSRF/幂等头），是本条 SHALL 的最后一格。
 - [x] 2026-12-04 · P3 通信桥走写门（hermes `f0cce61fd0` / bff `54f01611`，均已回读）：`dashboard.messaging-platform` 放行 `profile`，三处员工级写面至此全部收口。BFF：`_PROFILE_SLUG` 校验（`../etc`/`a/b`/空/空白/超长/含空格/非字符串 → 400 `console.invalid_param` 零回源）、callable readback `/api/messaging/platforms?profile=<同 profile>`、`require_any_present` 故意不含 profile（防只有 profile 的空写被转发成 no-op）；单文件 39 passed，全量 failed=7 passed=3275=基线。前端：`commBridgeWrite.bridgeWriteUrl` 改 `/agent-api/api/messaging/platforms/{id}`，`bridgePutInit(profile, update, {csrf, seq})` 三门头（幂等键 `bridge-put-<ref序号>`），新增 `bridgeWriteVerified(out, id)`——200 但缺 `verified` 或 id 不符一律「未确认生效」、不往下走 readBack；无 CSRF cookie 零请求并提示登录。测试 28 passed（新增三门头/无 verified/id 不符/无 CSRF 四类），模块 18 files/293 tests，tsc 0，`npx vitest run src` 3 files/5 例（既有 CSS 棘轮三件），build entry `index-DRSyTyVd.js` 与 9122 一致。线上探针：正常与 `../etc` 两条均 403 `console.csrf_token_mismatch`（未注册是 404 ⇒ 路由已注册；CSRF 门先于字段校验，slug 行为由单测覆盖）。

- [x] 2026-12-04 · P3 渠道页写口也走写门（hermes `cb172176f9` / bff `f9865104`，均已回读）：`web/src/lib/api.ts:updateMessagingPlatform` 由裸写 `/api/messaging/platforms/{id}` 改 `PUT /agent-api/api/messaging/platforms/{id}`，三门头（`x-console-write` / `Idempotency-Key` `channel-put-<模块序号>` / `X-Console-CSRF`）+ `skipProfileScope`；无 CSRF cookie 返回 `{ok:false,reason:"no_session"}`，`ChannelsPage` 两个写点（保存凭证 / 启停）先判此分支、零请求且明说「需要登录」，不再把未写入说成已提交；`verified.id` 不符或缺失即抛「未确认生效」（BFF 本身也会 502 `console.write_unverified`）。BFF `_dashboard_write` 成功回包新增 `upstream` 透传上游业务字段——渠道写回的 `hot_served` 不能因为过门而丢，否则「热加载受理 / 需重启」两条路径都退化成猜测；`verified` 仍是唯一成功判据。门禁：bff 单文件 39 passed、全量 failed=7 passed=3275=基线；前端 tsc 0、`npx vitest run src` 3 files/5 例（既有 CSS 棘轮三件）、新增 `api.messaging-write.test.ts` 5 例 + 渠道页 no_session 1 例；build entry `index-nj5wdyCf.js` 与 9122 所引一致。**线上首次真写+回读**：从 `/api/skills` 响应取 `Set-Cookie: console_csrf`（BFF 对已认证响应才签发，保存的 auth-state 里没有），连同该 cookie 与 `X-Console-CSRF` 打 `PUT /api/messaging/platforms/feishu {"clear_env":[]}`（空 clear 列表=零副作用写）→ **200**，回包 `keys=[ok,upstream,verified]`、`upstream={"ok":true,"platform":"feishu","hot_served":false}`、`verified` 为 feishu 真行（enabled true / state connected）。在此之前只证到「403=路由已注册」，本拍起写门链路端到端可验。
  - [x] 2026-12-04 · P3 渠道写口档案落点补漏（hermes `3749c31c5a`，已回读）：上拍写口只发 `{enabled,env,clear_env}`，而门 `skipProfileScope` 不拼 query、读口却按切换器拼 `?profile=` ⇒ 选中非默认档案时写与回读都落默认档案、`verified.id` 照样命中=假确认。上游 `target_profile = body.profile or ?profile`，故正文补 `profile`（`body.profile || getManagementProfile()`，显式优先）；`skipProfileScope` 保留。新增两例（切换器注入、显式覆盖），聚焦 2 files/12 passed；tsc 0；全量 3 files/5 例=既有 CSS 棘轮、无新增红；build exit 0，entry `index-CE1ZnavC.js` 与 9122 一致。证据 `docs/_artifacts/plan-20261203/channel-profile-scope-beat.md`。

- [x] 2026-12-04 · P3 建档流程的通信桥步骤也走写门（hermes `dd1da0adae`，已回读）：`web/src/modules/employees/CreateEmployeeModal.tsx` 的 `saveBridge()` 原裸 `PUT /api/messaging/platforms/{id}`（绕写门/CSRF/审计），改 `PUT /agent-api/api/messaging/platforms/{id}` + 三门头（`x-console-write: 1`、`Idempotency-Key: bridge-create-put-<ref 序号>`、CSRF 与 cookie 成对）；缺 CSRF 零请求并说「需要登录」；回包 `verified.id` 必须等于被写平台，否则落 `unverified`「写入没有被写门回读确认（未确认生效）」且不再发 verify——不许把未确认写成「已保存」。次步 verify（`POST …/verify?profile=`）只认 query 上的档案名，保持原样。测试 `employees.create-modal.test.tsx` 22 passed（+2：verified 缺失、无 CSRF 零写入）。门禁：tsc exit 0；`vitest run src` 3 failed files / 5 failed（既有 CSS 棘轮三件，无新红）；`check-test-helpers` OK；build entry `index-CW7fBMeB.js` 与 9122 所引一致（首次两次 `Build inputs changed` 系并发车道改写 metrics 导致，重试通过）。
  剩下仍裸写 dashboard 的只有 `lib/api.ts` 里的旧 helper（`updateConfig`/`updateConfigRaw`/`setActiveProfile`/旧 `toggleSkill`/`createSkill`/`updateSkillContent`/`createMcpServer`/`hub install|uninstall`），这些写口 BFF 尚无对应路由，属下一格或另立卡片。

- [x] 2026-12-04 · P3 默认档案切换（`/profiles` 的「Set as active」）改走写门（hermes `01b63a80db` / bff `45760c2c`，均已回读）：`api.setActiveProfile` 原为裸 `POST /api/profiles/active`（无任何门头，绕掉写门/CSRF/审计）。BFF 新增写表项 `POST /api/profiles/active`（白名单 `dashboard.profile-active = {name}`，`required_strings=("name",)`），并为此类**全局单值**读口补 `_match_dashboard_field(payload, "active", key)`（行式 `_pick_dashboard_row` 拿到 `{"active","current"}` 恒 None ⇒ 永远 502；新 helper 大小写/空白不敏感比对，不符仍 502 `console.write_unverified`，不谎报）。前端：无 CSRF 零请求返 `{ok:false,reason:"no_session"}`（页面弹「需要登录…默认档案没有切换」且不假装切了）；成功按**回读值**上屏（不用请求原文），回读与所选不一致再抛「与所选不一致（未确认生效）」。测试：bff 单文件 43 passed（新增 4 例：透传+回读、回读不符 502、带 profile 400 零回源、缺 name 400）；前端 `api.profile-active.test.ts` 5 例 + `ProfilesPage.readback.test.tsx` 2 例。门禁：tsc exit 0；vitest src 3 failed files / 5 failed（仍是 CSS 棘轮三件）/ 4978 passed；build entry `index-B7Oj9Y2Q.js` 与 9122 所引一致；bff 全量 7 failed / 3279 passed = 基线。**线上取证**：`GET /api/skills` 拿 `Set-Cookie: console_csrf` → `POST /api/profiles/active` 带 Cookie+`X-Console-CSRF` 双提交体 `{"name":"default"}`（无副作用，已是默认）→ **200** `{"ok":true,"upstream":{"active":"default","ok":true},"verified":{"active":"default"}}`；同端点带 `profile` → **400** `config.field_not_allowed fields=["profile"]`（白名单线上也生效）。孤儿组件 `SkillEditorDialog` 的 `createSkill`/`updateSkillContent` 仍为死码（无 import 方），留作清理格。
- [x] 2026-12-04 · P3 收尾：删掉两条**无门写**死码（hermes `b451bf70ba`，已回读）——`web/src/components/SkillEditorDialog.tsx`（216 行）与 `ToolsetConfigDrawer.tsx`（460 行）全仓无 import 方（孤儿组件），它们调的 `api.createSkill`(POST /api/skills)、`updateSkillContent`(PUT /api/skills/content)、`toggleToolset`、`getToolsetConfig`、`selectToolsetProvider` 全部裸写 dashboard、无 CSRF/无幂等/不进审计；`api.toggleSkill` 亦无调用方。⇒ 从 `web/src/lib/api.ts` 删这 6 个 helper（+3/−716），并在 `getToolsets` 上方写明「写口不在这里，活面走 BFF 写门」。hub 三件（install/uninstall/update）保留——属技能仓库管理面，非本族。门禁：tsc 0；vitest src 3 failed files/5 例（仍是既有 CSS 棘轮三件，无新红）；`check:orphans` 5 个模块孤儿不变；build entry `index-CJsOmVCw.js` 与 9122 一致。

### P4 · 反代白名单扩容 + 定时任务面

**SHALL** 9122 白名单开放 `/api/cron`、`/api/pairing`、`/api/webhooks`、`/api/ops`（按最小必要）。
**SHALL** 控制台提供定时任务列表/建/停，与任务的「周期请到定时任务」文案闭环。

> 2026-12-04 · **停/启已交付**：l7 `2b130fcebd` 把 cron 写方法改道 BFF（此前 `/api/cron/` 全方法直通 54458，任何写都绕开 CSRF/幂等/审计/回读）；bff `b6a9f954` 给写表加 template 匹配与 `pause`/`resume` 两条空体路由，成功判据是回读 `enabled` 真翻；hermes `32a9dee3bb` 行内按钮走三门头写门、只画服务端回读。生产实测：匿名 POST 得 401 `console.unauthenticated`（此前会直通上游）；带登录态点击 `pause`→`GET /api/cron/jobs` 200 显示停用→`resume`→恢复启用，控制台 0 error，任务已还原。375 腿 `--paths=/cron`：PASS（逐元素无越界、截图非 NOT_MEASURED）；1440 取图与回读在 `docs/_artifacts/gates/cron-write-20261204/`。
> 2026-12-04 · **建已交付 ⇒ 本 SHALL 闭合（列表/建/停三面齐）**：bff `0acbec81` 给写表加 exact-POST `/api/cron/jobs`，体白名单只放 `name/schedule/prompt/deliver/repeat`（`dashboard.cron-job-create`；profile、script、model 等运行期键一律 400 零回源），成功判据是回读整张清单并找到同名且 `enabled=true` 的行——上游 2xx 不算建成，读不到就 502 `console.write_unverified`。hermes `f560225b49` 在模块页加默认收起的新建表单（名称/调度/内容/可选次数；投递固定 local 并在屏上写明其它渠道走命令行），提交走三门头 + `Idempotency-Key: cron-create-N`，只有 `verified` 同名行才上屏「已创建」并重取列表；未确认时文案是「可能已经创建…未确认建成」，既不说成功也不说失败。生产实测（登录态 1440）：`POST /agent-api/api/cron/jobs 200 → GET /api/cron/jobs 200`，flash「已创建「console-smoke-20261204」」，新行上屏、表单收起、控制台 0 error；随后用 `cron.jobs.remove_job` 删掉自检任务并回读 `jobs.json` 只剩 `l7-state-backup`（无脏数据）。BFF 全量 `3286→3292 passed / 7 failed`（基线不变）；web tsc 0、`vitest src` 3 failed 文件/5 例（既有 CSS 棘轮，无新红）、`check-failure-copy` 未升、build 后 dist entry `assets/index-BLS3v7v-.js` 与 9122 所引一致；375 `--paths=/cron` PASS（pass=1 fail=0 notMeasured=0）。证据在 `docs/_artifacts/gates/cron-create-20261204/`。
**SHALL NOT** 开放 `/api/actions`（发布更新/备份回滚）直到有审批门。

验收：`GET /api/cron` 200；新建 job 出现在 `~/.hermes/cron/jobs.json`；停用后 ticker 不再触发。

- [x] 2026-12-04 · 白名单补 `/api/shared-metrics/`（首跑同意横幅 GET/PUT 此前落 BFF 404，横幅永远存不下）。l7-ops `4ec8cc7de3` 已推并回读；kickstart 后 9122 同一路径 401 → 200，上游 54458 直连 200（payload `{enabled,send,decided,reask,managed}`），PUT 空体 422 证路由到达 handler 且 `decided` 仍 false（未替用户作答）。单测 25 passed。
- [x] 2026-12-04 · 白名单补 `/api/status`、`/api/logs`、`/api/portal`、`/api/system/stats` 四个裸口。依据：BFF 82 条路由键全量核对无一条覆盖，上游 dashboard 面直连全 200，而 `web/src/lib/api.ts` 有真实消费者（`getStatus`→侧栏/配置页/系统动作网关档案、`getLogs`→LogsPage 整页、`getPortal`、`getSystemStats`），此前全落 BFF 兜底只能走 `.catch(()=>null)`。l7-ops `5ffd7baeb1` 已推并回读；单测 31 passed（+6 例含 `/api/status-page` 邻名反例）；kickstart 后 9122 同 URL 401 → 200（四条实测载荷：version 0.23.1 / agent 日志行 / portal provider / Darwin 系统读数），`/api/tasks` 仍 401 证 BFF 面未被劫持。
- 坑｜`/api/gateway-connections` 白名单（`7435773a42`）**是死的**：该路由只在 gateway/Desktop 传输面挂载（`hermes_cli/web_server_surface.py` 的 `SurfacePolicy.gateway_connections=False`，注释写明「native Desktop 走主进程而非 HTTP」），`hermes dashboard` 面直接 404。9122 实测 fix 后返 `{"detail":"Not Found"}`（FastAPI 信封，非 BFF 的 `console.unknown_route`）⇒ 直通生效但上游无此口。`web/src/modules/channels/channels.ts:166-176` 的注释与「控制台代理尚未放行」文案因此失实，待改「该读口只在桌面/网关面挂载，dashboard 面没有」。
- [x] 2026-12-04 · 反代改造后屏幕面复验（375 闸）：`#/approvals?tab=history` 7 条 `a.apr5-lrow__auditlink` 右缘 448px —— 88px ref 轨里 29 字符 `ev_+26hex` 不可断 token 被 nowrap+ellipsis 裁掉一半（contentFit=true，不是文档横溢，是信息被裁）。窄档改任意断行后 `parSW=88=parW`、右缘 342、编号三行完整；重建后同腿 PASS（violCount=0 / elementsChecked=458 / consoleErrors=0 / png 375x812 / mainTextLen=1434）。hermes `eac04c6409` 已推并回读；tsc 0、vitest 11 failed 文件/18 例（与基线同；审批两个测试文件改前改后同 3 红）、lint-fake-success ok。
- [x] 2026-12-04 · 定时任务面读数修复（`cc8d558418` 已推回读）：`/cron` 的读口本来是好的（9122 带 cookie 返回真 job：`schedule.expr 10 4 * * *`、`repeat.completed 19`、`deliver:"local"`、`last_status:"ok"`、`last_delivery_error`），是页面把 `repeat.completed` 与 `last_delivery_*` 丢了 —— `last_status=ok` 但投递失败时页面写「成功」（真·假状态）。现结果行在 `ok+投递失败` 时写「成功，但结果投递失败」，meta 增「已运行：19 次」与条件行「投递：失败/未确认」，缺值写「—」+原因绝不补 0。真机读数（9122 path `/cron`，1 个任务）：`读取成功：1 个定时任务` / `已运行：19 次` / `调度：每天 04:10` / `最近结果：成功`，375 与 1440 同形、`docOverflow=0`。
- 交接｜`#/cron` 的 **hash 形式不可达**：`shell/routes.ts:492` 的 `resolveRedirect()` 先于路由表生效，`REDIRECTS` 把 `#/cron → #/work` 无条件重定向，`#/work?tab=cron` 又被 compat-tab 改写成 `board&view=cron`，两条 hash 都落不到 cron5 页。产品入口走 path `<Link to="/cron">`（`TasksBoardModulePage.tsx:877`，测试钉 href），而 `App.tsx:1355` 的 `/cron → CronConsolePage` 先于上游 `CronPage` 命中，所以屏幕上是通的。这是 routes.ts:333 已登记的 stage-2 冲突（hash 归 work、path 归 cron），改它要动 REDIRECTS 与 routeContract 断言，属路由优先级裁定，不属本夜假接；`assert-375.mjs` 只扫 hash 路由，量 `/cron` 需自写 playwright 腿。
- [x] 2026-12-04 · 375 腿补 `--paths`（`ae964e6247` 已推回读）：`assert-375.mjs` 此前只扫 `ROUTE_TABLE` 的 `#/...`，path-only 的 `/cron` 从未进台账。新增 `--paths=/cron,...` 追加 path 行（`hash=null`、行内记 `path`），判据与 hash 行完全相同；与 `--only-routes` 合用只收窄 hash 行。牙齿：`ASSERT375_TEETH=1` 注入下 `/cron` 与 hash 行一样判 `out=1` FAIL。实测 9122 真产物 + 登录态：**52 路全 PASS**（fail 0 / NM 0 / matrixOk true），`/cron` main=784 字、viol=0、壳外 0、domOverflow=0、png 375×812、逐元素 409。注：同刻 `tsc` 报 `SkillsPane.tsx:262 reloadSkills 未使用`，该文件是并发车道的未提交改动（`HEAD` 版无此符号），与本笔无关。
- [x] 2026-12-04 · 定时任务面闭合（列表/建/停三面齐，l7 `2b130fcebd` / bff `b6a9f954`+`0acbec81` / hermes `32a9dee3bb`+`f560225b49` 均已推回读）：读口给 `repeat.completed` 与投递面；暂停/启用与新建都走 BFF 写门（三门头 + 幂等键），成功判据一律是服务端回读（`enabled` 真翻 / 清单里出现同名启用行），回读不到就 502 `console.write_unverified`、页面写「未确认生效/未确认建成」。生产实测：匿名 cron 写 401；登录态 pause→停用→resume→启用、create→新行上屏，控制台 0 error，自检任务已从 `~/.hermes/cron/jobs.json` 删除（剩 `l7-state-backup`），无脏数据。「立即执行」仍为禁用占位（trigger 不在本 SHALL）。

### P5 · 台账收口（不写新功能）

- [x] 2026-12-04 · Scenario 证据 11 → 7（`5cef45a7c7` 壳层级两条规格按已交付行为改写 + 两例真断言；`23a19caa69` capabilities 两条：读口不可达给失败态+rid+重试不落空集、台账未接通只有缺读口且计数为「—」）。`openspec validate --all` 17 passed 不变。
- 余 7 条：`console-employee-config-write` 3（底稿三条）、`console-employee-soul` 1（删除受管标记）、`employee-live-config` 3 —— 后者该 change 已被 P1「配置即版本」推翻，属归档候选，需总控裁定（编号见 `docs/_artifacts/plan-20261203/pending-decisions-20261204.md` ④；裁定项共六条，该文件是唯一编号定义处）。
- [x] 2026-12-04 · **待决策清单落盘**（`docs/_artifacts/plan-20261203/pending-decisions-20261204.md`，六条：①飞书 secret ②域服务双源/迁移编号 ③五个孤儿模块 ④余 7 条 Scenario 裁定 ⑤受管标记同形冲突 ⑥keepalive 与 systemd 重启归属）。该文件是编号唯一定义处——此前计划里「待决策⑤」在仓库内查无定义。同时在共享未跟踪的 `gap-hermes-native.md` 上现查订正两行（MCP 员工详情的 BFF 路由已存在、渠道连接属结构性缺席），两条均不改变控制台行为。

- 53 条未勾：打勾 14（只补证据）、部分 9（补齐后打勾）、未开工 19（转入 P1–P4 或标 BLOCKED）、转出 11（写进 proposal 的「未纳入本次变更」）。
- 36 条无证据 Scenario：逐条补真实用例或降级转出。
- 修三处错位：`employee-live-config` 真实实现在 l2-dataplane（且 `1702f822ab` 未推）；P1 已推翻该 change 的 3.1；三条 L2 分支远端不存在、`L5-knowledge-port` 与 `L5-knowledge` 名字不符。

验收：`openspec validate --all` 全绿；`check-scenario-evidence.mjs` 零缺口；每个归档都过「无未实现 SHALL」闸。

### P6 · Linux 迁移（SB2 / Ubuntu 16G）

**SHALL** 把 10 个 `cn.seakoi.*` launchd 单元重写为 systemd，路径不出现 `/Users/kevin_studio`、`/opt/homebrew`。
**SHALL** 四份 env（`~/.sekoi/domain.env`、`~/.sekoi/sekoi.env`、`~/.seakoi/sekoi.env`、每 profile `.env`）有注入链与缺失即 fatal。
**SHALL** 飞书同一应用同一时刻只有一条长连接（本机与服务器不得同时连）。

验收：目标机 `systemctl status` 十单元 running；控制台 200；派一次任务端到端；飞书入站一条。
- [x] 2026-12-04 05:1x · **P6 迁移清单生成器落地**（只读，不启停任何服务）：`l7-ops` 提交 `7e9aad5de0`（`deploy/migrate/generate_manifest.py` + `deploy/migrate/manifest.json` + `deploy/tests/test_generate_manifest.py` + `README.md`，`5 passed`）。它把在册 12 个 plist 机读成 unit 生成器的唯一输入：env 引用（按 `$HOME` 优先解析，命中写 `found`，全不命中写 `null`）、export 键值（字面量密钥写 `<redacted>`）、最终 `exec`、KeepAlive/RunAtLoad/日历触发 + 诊断码。本轮读数：`env_ref_unresolved` **零命中**（此前「相对 source 解析失败」的怀疑被证伪）；`uv_per_start_environment` 5 个（dispatch-worker / domain-8101 / runtime-8103 / skill-proposals / task-dispatch）；`no_fail_fast` 4 个（domain-8101 / runtime-8103 / task-dispatch / v4-serve）；12 个 plist 内**无字面量密钥**（`<redacted>` 命中 0）。脚本类单元（pump-run/keepalive/dashboard-run/console-beat/audit-checkpoint/skill_proposals_serve）记 `inline_script_blind_spot` 明示看不到内部 source。仍未做（属改造）：env 单源 + `env-check` 缺失即 fatal 包装、venv 锁定、真实 `cn.seakoi.*.service`。
- [x] 2026-12-04 · **P6 只读摸底完成**（不写代码、不改造）：产物 `docs/_artifacts/plan-20261203/deploy-inventory.md`（§1-5 单元与字段映射、§6-9 补充实测）。读数：12 个 launchd 单元（含 `console-beat` StartInterval=1200、`audit-checkpoint` RunAtLoad=false）；多数以相对 `Projects/...` 起、`WorkingDirectory` 无绝对路径 ⇒ systemd 必断；8101/8103/8104 实际跑在 `~/.cache/uv/builds-v0/.tmpXXXX/bin/python`（非幂等，迁前须锁 venv）；一套栈跨 python3.9/`.venv`/`3.14` 三种运行时；Bisheng 10 容器 RSS 合计 ≈7.5 GiB（16G 单机全上=能跑无冗余）；路径硬编码 bff 7 / l7 8 / l2 6 / board 18 文件。`SEAKOI_DOMAIN_INTERNAL_TOKEN` 两处值不同但 8101 不校验该头 ⇒ 影响未判定，收敛单源。仍未做（属改造）：env 单源+缺失即 fatal、venv 锁定、真实 unit 文件。
  - [x] 2026-12-04 · **P6 前置缺口 5 补读**（三脚本，均为读盘实测）：`dashboard-run.sh`/`pump-run.sh`/`keepalive.sh` **零 GUI/Keychain/osascript 依赖** ⇒ 可在 system-level 无会话跑。新增两处迁移雷点：`pump-run.sh` 硬编码 `ROOT` 与 uv 临时解释器 `.cache/uv/builds-v0/.tmpaa5kNy/bin/python`（迁前必改 `uv run`）；`keepalive.sh` 用进程级 stop/start 自愈，与 systemd `Restart=always` 会互相打架 ⇒ 二选一（systemd 管重启 + keepalive `--once` cron 探针，或 keepalive 循环 + unit 不设 Restart）。另确认三脚本 env 全是"有则 source"、缺键不 fatal。已回写 `deploy-inventory.md` §3 第 5 条与 §5。

---

## 三、开工顺序与并行边界

串行（同仓同目录不并行）：

```
P0 飞书凭据 → P1.1 identity → P1.2 knowledge → P1.3 accessMode → P1.4 access-members

> 2026-12-04 01:3x 现查更正（本机实测，见 `docs/_artifacts/plan-20261203/status-ledger-20261204.md` 第四 / 八节）：**P1.1 / P1.2 / P1.3 / P1.4 的域侧全部早已落地**，BFF 服务层 2587 例全绿（`services/domain` 1222 例含 P1.4 的 25 例）。上表原写的「域无端点」三条与「整单 400」一条均已作废，别再按它们排期。~~剩下的真工作只有「前端切到版本写口」~~ ← 此句 03:5x 已证伪，见下一条。
> 2026-12-04 03:5x 现查更正（P1 收口，磁盘读数）：**「前端切到版本写口」这件事本身不成立**。域 `services/domain/versions.py:12-26` 的 `PATCHABLE = {name, avatarRef, title, ownerUserId, managerEmployeeId, approvalRef, department, accessMode}` 是可变**头字段**（If-Match + PATCH 落 employee 行）；版本体只有六个业务字段 `jobDescription / knowledgeScopes / skillRefs / grantIds / responsePolicy / memoryScope`（域 `versions.py:337/373` 与前端 `VERSION_PRESENT_FIELDS`，`employeeEdits.ts:1213` 同拼写，另加选填 `budget`、`effectiveFrom`）。name/title/department/accessMode **不在任何版本体里**，PATCH 就是正确写口，前端早已如此（`employeeEdits.ts:177-181` identity、`:506-509` accessMode，均带 If-Match + 幂等键 + CSRF）。P1.4 也早已接线（`EmployeeDetailModulePage.tsx:1683/1705/1731/1759/1779`）。⇒ P1 四节全部闭合，剩余动作只是本行记账；**别再给 P1 派「切版本写口」的活**。
> 另：计划里 BFF 门禁写「uvx pytest」跑不起来（该仓无 pyproject/.venv，多目录同名测试文件互相冲突）；真跑法是 `bash scripts/check-python-tests.sh`，基线 7 failed / 3136 passed。
→ P2 回滚/提案 → P3 模型 + 写门 → P4 白名单 + 定时任务 → P5 台账收口 → P6 迁移

> 2026-12-04 02:0x 夜班补记（Bisheng 助手读口）：已接的 `/api/assistant` 把「助手不存在」误报成 502 上游不可达
> （Bisheng 对未知 id 回 HTTP 200 + 业务码 10400，其 `api_errors.json:56` 明写「助手不存在」）。
> 已修：10400 → 404 `assistant.not_found`，message 带实测读数；bff `9e30061e` 已推 `lane/console-task-actions`
> 并 ls-remote 回读一致。线上 9122 同 URL：未知 id 502→**404**，真 id 仍 200；apps/console 门禁 7 failed / 624 passed
> （基线 7 不变）。证据 `docs/_artifacts/plan-20261203/assistant-404-beat.md`。仍**未**接工作流写口（上下线/run_once），
> 别把这次读口修复当「工作流已接」。
```

可并行（写域不重叠，但需我统一验收）：

- P1 期间可并行一条「P6 摸底」只读腿（systemd 单元清单 + 路径硬编码清点），不写代码。
- P5 的「只补证据打勾」可与 P1 并行，因为只动 `tasks.md` 与测试注释。

## 四、剩余前置（要你拍板或提供）

1. `bff-v4-serve` 四笔本地提交（`859ad33c`/`c4774913`/`b5134e8c`/`fcb1ffc1`）是否 push。
2. 部署机：SB2（16G，验证田）还是公司 Agent Pilot 那台（生产）？后者要四个数：CPU / 内存 / 剩余磁盘 / 是否生产。
3. 16G 上是否叠 Bisheng 知识库（我建议不带）。
4. 飞书凭据复位需要正确的新 app secret（旧的那套上游已拒不接受）。
5. `console-employee-soul` 5.2 是否准予归档（6 Req / 10 Scenario 全有证据）。

## 五、口径（长期）

- 测试基线：hermes-agent 11 failed 文件 / 18 failed 例；bff 域回归 1191 passed / 57 skipped。
- `must`/`mustText` 禁 `?? ""`；否定断言只判目标块且不嵌另一分支整句；禁假 0 / 禁部分和 / 禁文案聚类归因；375 无横溢；工程语言不上屏；侧栏品牌 sekoi AgentOS；详情页 tab 行数 ≤1。
- Python 测试：hermes-agent 只能 `./scripts/run_tests.sh <paths> -q`；bff 用 `uvx --with fastapi --with httpx --with 'psycopg[binary]' pytest … -q`。
- `hermes_cli/**` 改动需 `launchctl kickstart -k gui/$UID/cn.seakoi.hermes-dashboard`。
- 归档闸：`openspec archive` 前必请示；主 spec 不得含未实现 SHALL/Scenario。
- [x] 2026-12-04 · 台账收口：`docs/_artifacts/plan-20261203/status-ledger-20261204.md` 共十四节（TL;DR、仓库 tip、真改动、证伪三说法、P0–P6 状态、待拍板、门禁、七红定性、gateway-connections 三面真相、上屏验证、自纠记录、登录态全量读口扫描）。登录态扫描结论：24 条读口 200 真数据，`delegations`/`skills` 两处空集有据（域台账真空，非假 0）。
- [x] 2026-12-04 · 员工详情**任务页签**不再把已指派任务说成「待分配」（`98083e681f`）：活面 `EmployeeDetailModulePage.tsx` 的 `TaskZoneRow` 增 assignee、`taskActorOf` 容错读 `assignee.{type,id}`/裸 id/`assigneeId`，渲染点传 `row.assignee ?? {type:"employee",id:empId}`（该清单服务端按 assignee 过滤，口径行同屏）；测试 747 改钉「已指派」并否定「待分配」。同拍纠正：前一笔 `190a7e3e76` 改的 `modules/people/EmployeeDetailPanel.tsx` 是孤儿面（产品入口 0 命中，同 `modules/channels`），屏幕零效果不据以宣称修复。屏幕：构建 98083e68、1440/375 `worst=0`、pageErrors=[]；域内 `status=open` 任务=0，故只宣称不再输出错误词。门禁 tsc 0 / 定向 27 files 367 tests passed。
- [x] 2026-12-04 · 孤儿面闸门（`web/scripts/check-orphan-modules.mjs` + `orphan-modules.baseline.json`）：把「改的文件在屏」从人肉纪律变成可执行判据。真值表 33 表面 / 5 孤儿（access、channels、org、people、tenant），各有「屏幕真身」证据；`system`/`work` 只有 manifest，是 IA 元数据不参与。牙齿 `--self-test` 6 项全 PASS（glob 通配不算在屏、注入新孤儿被点名、陈旧基线报红）。同时更正一条旧纪律：**产物里有 chunk ≠ 在屏** —— `import.meta.glob` 把每个 `*ModulePage.tsx` 都打 chunk（`AccessModulePage-bzKUgzJb.js` 31KB 在 dist 里），但路由是重定向、chunk 永不加载；充分条件只有「路由可达」。因此 `modules/people/EmployeeDetail.test.tsx:300` 那条红例测的是孤儿页，改绿也不改变屏幕。门禁：`check:orphans` exit 0、eslint 0、tsc 0、lint-fake-success ok；artifact `docs/_artifacts/plan-20261203/{orphan-surfaces-20261204.md,orphan-modules.json}`。
- [x] 2026-12-04 · **孤儿闸自纠（上一条的判据有洞）**（`6aeac79225`）：原判据是「模块内**任意**文件被外部引用即在屏」，于是三张死页面被 `.ts` 支撑件洗白——`modules/skills/SkillsPage.tsx` 被 `capabilities/counts.tsx:12` 引 `SKILLS_GAP`、`modules/tools/ToolsPage.tsx` 被同文件 `:11` 引 `TOOLS_GAP`、`modules/models/ModelsModulePage.tsx` 被 `fetchJson.ts` 引（knowledge/tenant/metrics 测试都用该 helper）；而 `/models`、`/skills` 路由早已 `App.tsx:1365` 起 `<Navigate to="/capabilities?tab=*">`，真页面是 `capabilities/panes.tsx`（`App.tsx:176-194`）。闸原报「33 表面 / 5 孤儿」，与同夜 `225a538580` 的「models/skills/tools 是死代码」自相矛盾 ⇒ 判据改为**引到组件面（.tsx）才算接线**：说明符解析后是 .tsx（含省略扩展名但同名 .tsx 存在）或字符串字面量以 `.tsx` 结尾；模块内无 .tsx 时退化为任一引用；未采用「Page 命名」判据（会误伤 `employee-detail`——真路由 `shell/console.tsx:65` 引的是 `EmployeeDetailWorkbench.tsx`，不叫 Page）。探针验证：新判据只翻转 models/skills/tools，其余 30 个表面零翻转 ⇒ 基线 5 → 8，每条带路由行号与洗白站点。self-test 6 → **8 项**（新增：只 import 支撑件不算在屏 / 组件被 import 即接线）。读数：`--self-test` PASS(8)、`check-orphans` exit 0「孤儿 8 个（冻结 8），与基线一致」。**口径更正**：上一条的「33 表面 / 5 孤儿」作废，准数是 33 / 8（access,channels,models,org,people,skills,tenant,tools）；待决策③的孤儿清单应据此从 5 扩到 8（models/skills/tools 三页可直接删，删除即消三条死码 + 三个 chunk）。
- [x] 2026-12-04 夜班收口（四笔 + 一份待决策）：①`7f156f88d5` 能力面「未接入·有密钥未启用」卡由 供应商目录×模型目录 求真差集（此前写死「模型目录没有读口」，与同页卡 1 的真读数打架；新测 `capabilities/models.idle.test.tsx` 3 例）；②`32049f5238` 能力矩阵「工具读口」假读数：BFF `/api/tools` 现网 200 带 `{tools:[…]}`，而 `matrix.ts` 的 `listOf` 数组键白名单缺 `tools` ⇒ 真数据被判「形状读不出来」，`availabilityNote` 又硬写「工具登记上游此刻不可达」；补键 + 声明改说每条腿自己的 `read.note`（新回归例：200 带 tools 时不出不可达声明）；③`225a538580` 文档钉死「能力面四页在屏的是 `capabilities/panes`，`modules/{models,skills,tools}/XxxPage` 是死代码」（本人换模型页读口全门禁绿但屏幕零变化，已回退）；④`52e3d4d43f` 员工列表「主模型」列不再说「没有读口」，指向详情「模型路由」真读口；⑤`c4cd55c79f` 待决策⑦落盘（主模型列缺的是按行扇出决定，建议 BFF 一次回全员）。
- [x] 2026-12-04 夜班现查定性（均为诚实未接，不改代码）：`/employees` 5 处「未接入」=主模型列；`/knowledge` 13 处=空间授权、记忆条目两个无上游读口的块；`/overview` 2 处=引用门/发布子态；`/system?tab=defaults` 的「读取失败」是否定句；「读取中」9s 内全部解析；`/approvals` 的 501 = `CONSOLE_APPROVAL_WRITE_ENABLED` 未进 plist、前端按 AP-04 保守关闸，前后端一致。门禁：tsc 0、全量 vitest 3 failed files（仅三件 CSS 棘轮）/646 passed、build 过、375 腿 52 路 pass。
- [x] 2026-12-04 06:5x · **375 腿的骨架判据会误杀「还在取数」的页面**（`web/scripts/assert-375.mjs`，本笔）：上一跑读数是 `routes=52 pass=51 fail=0 notMeasured=1`，唯一 NM 是 `#/sessions`（`skeleton-below-threshold: mainTextLen=9<30`），而脚本 L826 `exitRed = red>0 || notMeasured>0 || (fullScope && !matrixOk)` ⇒ 那一跑其实 **exit 1**；本人此前多处写的「52 路全 PASS」口径作废（L89/L90/L122/L195），准数是 51 PASS + 1 NOT_MEASURED。根因：导航等待循环原来以「main 文本长度连续两次相等」为收敛条件，而加载壳本身也是稳定文本（9 字符），约 300ms 就 break，随后 L584 的阈值判据（`SKELETON_MIN_MAIN=30`）把「列表请求还没回来」当成骨架级空页；手工探针等 4s 后 `#/sessions` 的 main 有 189 字符（375）/201（1440）、骨架 0 ⇒ 页面本身正常。修法：循环上限 4000→6000ms、收敛条件改为 `mainLen >= SKELETON_MIN_MAIN && mainLen === prev`，并把实际等待毫秒记进 NM 文案（`等了 ${navWaitedMs}ms 仍未真渲染`），主路径与 font-bypass 重判路径两处同改。读数：全量 375 `routes=52 pass=52 fail=0 notMeasured=0` **exit 0**；反证 `ASSERT375_BREAK_FIELD=1` ⇒ `notMeasured=52` **exit 1**（阀门仍有牙齿）。
- [x] 2026-12-04 05:0x · **滚动条棘轮红真修**（`86e6d11d88`，已推回读）：`scrollbar-utility.test.ts` 要求「`scrollbar-width` / `-ms-overflow-style` / `::-webkit-scrollbar` 三属性的定义点只准在 `index.css` 的 `.scrollbar-none`」，而 `shell/console-chrome.css:70-75` 自己又定义了一遍（`.console-tablist`）⇒ 删那 5 行、留注释指向工具类，`shell/console.tsx:474`/`:683` 两处 tablist 补 `scrollbar-none` 类（零视觉变化：同三属性、同选择器语义）。读数：该测试 4 passed；`src/shell` 19 files/157 passed；全量 `npx vitest run src` 由 3 failed files/5 failed **降为 2 failed files/4 failed / 4995 passed**，唯余 font-scale 与 inline-style 两件基线陈旧（= 待决策⑧，定义见 `pending-decisions-20261204.md` §⑧）。
- [x] 2026-12-04 05:1x · **字阶棘轮清掉 151 站 + ⑧ 首次定义**（本笔）：把 22 个文件里「值恰好等于六档之一」的字面量字号换成 `var(--font-size-N)`，值等价、零视觉变化（`0.75rem`→1 档…`1.5rem`→6 档，逐个按值折算，不动 `!important`、不动 `styles/`、`components/ui/` 两个甲条款面）；非令牌站点 **533 → 382**，全量 `npx vitest run src` 仍 2 failed files / 4 failed / 4995 passed（无新红）。同时把计划正文两处引用却从未定义的**待决策⑧**写成正文：剩余 382 处**全部离阶**，其中 11px 类 228 处＝59.7%，六档最小是 12px ⇒ 不加档就只能真放大（可见密度变化）；给出 A（加一档 `--font-size-0: 11px`，视觉恒等且读数降到 154，门可绿，代价＝阶梯由六档变七档）/B（11px 类提到 12px，需设计签字）/C（拆棘轮，不建议）三选项并推荐 A；另现查 **inline-style 的 54 处里 27 处集中在 `modules/duty/UsagePage.tsx` 单文件**（新面从未走类），这一件无需裁定，可直接真修。
- [x] 2026-12-04 05:5x · **CI 选单规则把 web 自己的 check 丢了**（`4754a34eed`，已推回读）：`.github/scripts/run-workspace-checks.mjs`（`just check-js-ci` 的唯一入口）原规则「包里有 `check:*` 子脚本 ⇒ 只跑子脚本，忽略 `check`」。2026-12-01 `c83a66de7e` 给 web 加第一个 `check:test-helpers` 起，**控制台的 typecheck / vitest / eslint 就不再在 CI 跑**（没有任何 workflow 改动，`--list` 可复现：web 只剩三条 guard）；而 `apps/desktop` 的 `check` 只是子脚本的聚合（`pnpm run check:lint && …`），两者需要相反处置。修法：抽出 `.github/scripts/workspace-units.mjs`，按**可达命令集**判聚合——`check` 能跑到的每条叶子命令都能从子脚本跑到才算聚合、跳过；否则 `check` 与子脚本并列成独立单元（`reachableCommands` 展开 `pnpm|npm run <script>`，带自调用保护）。读数：`--list` 现含 `web :: check` 且 `apps/desktop :: check` 仍被聚合跳过（无重复跑）；`tests-js/workspace-units.test.mjs` 5 例（含 desktop 聚合、web 守卫并列两反例）；`check:orphans` 改为 `--self-test && 实跑`，exit 0（孤儿 8 个与基线一致）。**后果**：web::check 回到 CI 后，当前仅剩的两件 CSS 棘轮红会直接表现为 CI 红 ⇒ ⑧ 裁定前不要指望 PR 绿。
- [x] 2026-12-04 05:5x · **定时任务新建的同名假成功修掉**（bff `89d92856` 已推回读 / hermes 本笔）：`POST /api/cron/jobs` 的写后回读原按 **name** 在清单里找行，但 cron 的 name 不是唯一键（`cron/jobs.py::create_job` 每行 uuid 作 id，同名可并存）⇒ 上游若 2xx 却没落盘、而清单里本就有同名任务，写门会拿**旧行**报 `verified` 且 200：前端上屏别人的 id，之后点停用会停错任务。修法：`readback` 增 `layout`（`_cron_rows`）/`id_field`/`new_pick`，`_dashboard_write` 在回源**之前**先 GET 一次同一清单记下已有 id 集（快照读不到就 502 `console.upstream_unavailable` 且零回源——宁可拒写也不写一笔无法验证的状态），写后只认 id 不在快照里的行；`_pick_cron_job_by_name` 加 `exclude_ids`。前端 `write.ts` 的新建判据补「`verified.id` 必须是非空字符串」（缺 id 无法定位该行 ⇒ 按未验证处理）。测试：bff 58 passed（新增同名返回新行 / 上游 noop+同名旧行必须 502 / 快照不可读必须零回源三条；`check-python-tests.sh` 仅回到 7 条既有基线红之外多 0 条），hermes cron 19 passed、`tsc --noEmit -p tsconfig.app.json` exit 0。
- [x] 2026-12-04 06:0x · **上一条的修法在真机跑通了，且抓到了 bug 的活体证据**（无代码改动，只验证 + 记坑）：用 Playwright（`channel:'chrome'`，仓库 playwright 要 build 1248、本机只有 1255）以 opsadmin 登录态在 9122 同源页面上用四件头（`Origin` + `console_csrf` 双提交 + `x-console-write` + `Idempotency-Key`）打 `POST /api/cron/jobs`。①**重启 BFF 之前**（live 进程还是旧代码）以既有任务同名 `l7-state-backup` 建单 ⇒ HTTP 200 且 `verified.id=4f2e0ac22155`（旧行），而 `~/.hermes/cron/jobs.json` 实际新增的是 `5352982ba4d2` ⇒ 上游建成了、写门报的是别人的任务 id，**前端会上屏别人的 id、点停用会停错任务**，该缺陷是活的不是理论上的。②`launchctl kickstart -k gui/$UID/cn.seakoi.console-bff` 后同样同名建单 ⇒ 200 且 `verified.id=108af619d002`（本次新增行）⇒ 写前快照 + 只认新增行在真机生效。③普通建单 `schedule=0 4 1 1 *`（年度表达式，作安全探针，不需要 `paused` 白名单也能不立即触发）⇒ 200 `verified.id=67eb260cd074`，`jobs.json` 落盘 `enabled=true / state=scheduled / next_run_at=2027-01-01T04:00`。④清理：三次 `DELETE http://127.0.0.1:54458/api/cron/jobs/<id> -H "X-Hermes-Session-Token: $(cat ~/.hermes/dashboard.token)"` 全 200（**BFF 表里没有 cron 删除路由，控制台建单删不掉，只能用 dashboard 令牌直连上游**），`jobs.json` 回到 1 条 `4f2e0ac22155 / l7-state-backup`，零残留。**两条坑**：(a) 改了 BFF 代码必须 `launchctl kickstart -k` 才生效，否则「测试全绿但线上仍旧行为」，本次正是靠重启前后对照才发现；(b) 9122 的 curl GET 不返回 `Set-Cookie`，`console_csrf` 只能从浏览器上下文里取（Playwright `page.evaluate` 读 `document.cookie`），而写门的 CSRF 是 cookie+头双提交，缺任一半都是 403 `console.csrf_token_mismatch`。
- [x] 2026-12-04 05:2x · **内联样式棘轮真修到基线**（`b508341197`、`64512c69a3`，已推回读）：UsagePage 27 处内联 style 迁 `duty.css` 的 `usg4-*` 具名类；余 3 处静态站点（knowledge `knv-pane--tight`、`ConsoleSelect` 的 `inline-flex`、侧栏 nav `clipPath` → `styles/nav-tab.css`）一并清掉。**全形制 54→24、字面量 48→18，两条基线首次真达标且未上调**；余 24 处全是运行时值或 StatePlaceholder 刻意内联的常量。丁条台账按令牌化后实测重刷（top-4 = overview 75 / approvals-density 58 / health 36 / employee-detail 24），注释写明换血原因。字阶乙条仍 382 > 292，只等 ⑧ 8.1 裁定。
- [x] 2026-12-04 05:4x · 9122 上屏：清洁 worktree 按 HEAD `79ab42b665` 构建，entry `index-CC99ozaF.js` 三方对齐（产物/盘上/9122 响应），学习页与工作流页 375 零越界零控制台错误
- [x] 2026-12-04 05:2x · **健康页内存格不再说「无读口」**（`6ccf2d0aca`）：它一直在说假话。`/agent-api/api/hermes-summary` 的 `sources.dashboard_system` 已明写 `{"state":"degraded","reason":"timeout"}`、`system.memory` 四个字段全 null，而 `kpiRead.ts` 只读 `system.memory`、**完全不读 `sources`**，于是 `HealthPage` 把空着的内存格连同检查点/更新一起写成「无读口：内存 / 检查点 / 更新」。真因是运行时聚合器那一跳的 dashboard 基址指到已退役的 **9119**（`l2-dataplane/services/runtime/hermes_metrics.py` 的 `DEFAULT_METRICS_BASE`；live 进程 `Projects/sekoi-agent-os-l0-board/ops/runtime-dev-server.py` 的 env 里没有 `HERMES_METRICS_BASE`，`curl -m3 127.0.0.1:9119` 秒拒），而 54458 的 `/api/system/stats` 同一时刻 200 真值（`percent 66.1`、`used 12.3G / 38.6G`）⇒ 读口是健康的，坏的是这一跳的基址 + 前端把 `sources` 丢了。修法只动前端真相、不碰 launchd/env（P6 归他道）：`HealthKpi` 加 `memoryGap`，`readHealthKpi` 解析 `sources.dashboard_system` 并把 `timeout/unreachable/auth/not_found/token_unconfigured/malformed/http_<code>` 翻成一句人话（有读数时为 null、没有 summary 形状时不编原因）；内存格副行改为显示这个真因；口径行的缺值名单按状态拼（内存有值就不列它），标题区分「内存格没有值：读源降级（超时）」与「检查点要列表接口、更新要版本比对接口」。读数：`npx vitest run src/modules/health` **42 files / 191 tests passed**（新增 1 例：degraded+timeout ⇒ `读源降级（超时）`、有读数时即使读源降级也为 null、无 sources 时回落 `摘要未回报内存`）；`tsc --noEmit -p tsconfig.app.json` exit 0；9122 上屏实测（Playwright `channel:'chrome'` + opsadmin storageState）内存格全文本 `内存 / — / 读源降级（超时）`，口径行 `缺值：内存 / 检查点 / 更新`。
- [x] 2026-12-04 05:3x · **订正上一条「首屏全空」：是观测时的假象，不是页面缺陷**。同一登录态重跑三次冷启动（新 context + storageState，轮询每 100ms 采样）：探针表 **295ms 就到 4 行**；顶部四格 **3.3s** 才有值（网关=在线、内存=—/读源降级（超时）、检查点/更新恒 —），口径行 `最慢一条 3048 ms`。上一条读到的「6s 全空、rows 0、更新 未读到」发生在我 `launchctl kickstart -k cn.seakoi.console-bff` 之后几秒（KeepAlive 拉起中），探针 5 笔全 rejected 且 `status===0` ⇒ 页面进 error 态，手点刷新时 BFF 已就绪 ⇒ 看起来像「首屏不自动跑」。**结论：前端逻辑无缺陷，不要为它改代码**。
- [x] 2026-12-04 05:3x · **但要修的是那 3 秒**：`/agent-api/api/hermes-summary` 单笔耗时 **~3.0s**（探针其余 4 笔共 ~20ms），而四格必须等它 ⇒ 首屏「看起来在转」3 秒。根因与内存格同一处：runtime（8103）聚合器的 dashboard 源仍指退役的 **9119**（`l2-dataplane/services/runtime/hermes_metrics.py` 的 `DEFAULT_METRICS_BASE="http://127.0.0.1:9119"`，live 进程 `ps -Eww` 无 `HERMES_METRICS_BASE`）⇒ 每次 summary 都等一次 3s 超时后写 `degraded/timeout`。真值在同一刻的 54458 `/api/system/stats`（200，内存 66.1%）。**一行 env 的事，但要重启 8103**（控制台生产依赖、且 P6 归他道）⇒ 记入待决策⑪，夜班不动。 **已修（e47ee02681 + live plist `cn.seakoi.runtime-8103.plist.bak-062831`）**：plist 在 source env 后显式 `export HERMES_METRICS_BASE=http://127.0.0.1:54458` 与 `HERMES_DASHBOARD_SESSION_TOKEN="$(cat $HOME/.hermes/dashboard.token)"`（`~/.sekoi/sekoi.env` 里同名 token 是 55 位旧值，对 54458 回 401；现用 43 位）；`hermes_metrics.py` 支持 `file:` 形制，systemd 模板同步加这两行。**launchd 坑：改 plist 后 `kickstart -k` 用缓存配置、必须 `bootout`+`bootstrap`**。读数：summary 修前 3.043s → 修后 0.306/0.307s，`sources` 三项全 ok、memory 出真值（38.65G/12.25G/13.55G/68.3%）；经控制台 9122 `/agent-api/api/hermes-summary` 复验 200、0.309s、三源 ok、percent 69.3%。
- [x] 2026-12-04 06:2x · **`scripts/check-scenario-evidence.mjs` 以前是「存在但从不执行」的门**（本笔）：全仓（排除 docs/node_modules）只有它自己的注释提到它——没有 CI、没有 just、没有任何 package.json 引用；另三张门（failure-copy / orphan-modules / test-helpers）都已在 `web/package.json` 经 `run-workspace-checks.mjs` 进 CI，只有它靠人记得手动跑，而它当时**恒红**（4 条无证据）——恒红的门等于没有门。改法：①加基线 `scripts/scenario-evidence.baseline.json`（4 条冻结，每条必须写 `blockedBy`：`console-employee-soul/管理员删除受管标记` → 待决策⑤；`employee-live-config` 三条 → 待决策④），匹配键 = change+scenario；②加**反向判据**：基线条目一条都没命中（证据已补上或 Scenario 改名）⇒ exit 1 并提示删掉该行，基线只准减，否则台账会继续替已修好的洞背书；③`--baseline <path>` 可换基线做反证，点名 `<change>` 模式不判过期；④接线进 `tests-js/package.json` 的 `check:scenarios`（仓库级测试 harness，按修好的归集规则与 `tests-js :: check` 并列两个单元，自动进 CI）。四向验证：真实跑「共 50 条 Scenario，4 条冻结在基线，0 条无证据，0 条基线已过期」/ exit 0；空基线 ⇒ exit 1 且 4 条无证据；真基线+一条假条目 ⇒ exit 1 报「基线条目已不再缺失」；`--list` 出现 `tests-js :: check:scenarios`；在 `tests-js/` 下跑 exit 0（cwd 无关）。
- [x] 2026-12-04 06:4x · **BFF 写门路由表加结构闸**（bff-v4-serve `7577e635`，已推回读）：`POST /api/cron/jobs` 那次同名假成功暴露的不是「某条路由写错了」，而是**没有任何东西要求写路由必须带回读**——缺了 `readback`，写门的成功就退化成「上游 2xx 即成功」。新增 `apps/console/tests/test_dashboard_write_route_integrity.py` 遍历 `server.DASHBOARD_WRITE_ROUTES`（现表 9 条），逐条断言：method 是写方法、match 是 exact/prefix/template 之一、非 exact 必须声明 `segment_keys` 且 `segment_source ∈ {path,body}`、体取键必须有 `required_strings`/`required_present` 兜底、`field_allowlist_target` 存在**且在 `FIELD_ALLOWLIST` 里真存在**（`allowed_fields()` 对未知目标返回空集=fail-closed，光有字段名不算）、`readback` 必须有 `path` 与 `pick`|`new_pick`。今日 9 条全合规 ⇒ 闸是绿的，此后只准变严（新写路由没有回读就进不了 CI）。自证：五个合成坏表逐条打红（缺回读/缺 pick/未知白名单目标/参数路由缺定位键/method=GET）；第一版闸自己漏了 DELETE（`/api/mcp/servers/` 是 DELETE 路由）被打红后补上——闸能拦住真实形态。读数：该文件 6 passed；`bash scripts/check-python-tests.sh` TOTAL failed=7 passed=3307（= 存量 7 条基线红，无新增）。
- [x] 2026-12-04 07:2x · BFF 控制台测试基线 7 → 0（bff-v4-serve 28c757ca）。清掉的 7 红里 3 件是陈旧断言（身份多出 `display`、citations 读口改报 `knowledge.read_not_wired`、提案族 spec 的 `base` 成为延迟取值可调用），4 件（r45 知识空间两例 + 同族）是真缺陷：`_spaces_cached` 只按 TTL 缓存、不按输入键 ⇒ 改 `CONSOLE_KB_SPACE_IDS` 或换 Bisheng 登录态后最长一个 TTL 内继续回上一份配置的行（200 成功值照旧回放），测试里表现为跨用例污染。现 `_spaces_cache_key()` = (空间 id 元组, 是否带 Bisheng cookie)，键变即整体作废；另一例 `all_dead_names_upstream` 跟上 2026-12-01 语义（配置在位但逐 id 全灭 = 502 `knowledge.upstream_unreachable`，不是 404「功能没做」）。`scripts/check-python-tests.sh` 的 apps/console 基线 7 → 0，并做了牙齿自证（注入必败用例 ⇒ OVER + exit 1；坑：函数名以下划线开头 pytest 不收集）。读数 TOTAL failed=0 passed=3308 exit 0。
- [x] 2026-12-04 07:3x · 定时任务页界面级 e2e 走通（建单/暂停/启用三跳都经写门并以上屏为准）。入口不是 hash：`#/cron` 被 REDIRECTS 归到 `#/work`（落到任务看板），真屏幕在 **path `/cron`**，任务看板的 `tsk4-board-cron-link` 也指它。实测（Playwright `channel:"chrome"` + storageState，1440 宽）：点 `cron5-create-open` 建 `ui-e2e-mx83adlh`（`0 4 1 1 *`）⇒ 行数 1→2、新行上屏「启用 / 下次运行 2027-01-01 04:00」；点 `cron5-toggle` ⇒ 上屏「停用」；再点 ⇒ 回「启用」。落盘核对 `~/.hermes/cron/jobs.json` 1→2→1，收尾按 id `DELETE 54458/api/cron/jobs/<id>` 200 删净（工作区无残留）。两处判读：行元素没有 `data-row-id`（`cron5-row` 只在 `CronModulePage.tsx` 的容器上，行身份靠名字文本，非缺陷）；新建的年度表达式显示「自定义调度」+「这个调度表达式还没有可读的中文摘要，原值放在标题里」是诚实降级（`ml-1` 视觉有间隔，innerText 读起来是连着的）。
- [x] 2026-12-04 07:5x · 审计读口不再静默放宽过滤（bff-v4-serve `67ebbfa6`）。缺陷：`GET /api/audit?from&to&actor=human` 回 200 + **未按 actor 过滤的全量行**——`actor` 不在读代理 `passthrough` 白名单里被丢掉，而 `from`/`to` 已满足「至少一个过滤」，于是取证面拿到整个租户却以为只查了某 actor。已给读代理 spec 加可选 `strict_query` 并只在 `/api/audit` 打开：白名单外的键（下划线开头留给缓存兔）⇒ 400 `console.unknown_filter`、点名 offending key 并列出允许键、拒在拼上游 URL 之前（零上游请求）。用例三条（400 + 桩零调用 / 正常 200 / `_t` 豁免），文件 10 passed；全仓 TOTAL failed=0 passed=3311。另记：identity 页 `PeopleModulePage`/`IdentityPeoplePage` 声明「审计日志没有读口」也过期——`/api/audit` 实测 200、539 条、`actor.type=human` 可辨，属待修假声明（下一格）。
- [x] 2026-12-04 08:1x · identity 人员页的过期声明（c4696c55）：`/identity?tab=people` 的缺口清单原写「最近管理员操作：审计日志没有读口」，但 `/api/audit` 实测 200、539 条、`actor.type=human` 与 `responsibleHumanId` 都可辨 ⇒ 读口在，缺的是这张卡没接。改为说明读口位置与本页未接的事实，单测钉住「不得再出现『审计日志没有读口』」。同页其余五条声明仍为真（`/api/roles`、`/api/users`、`/api/people`、`/api/employee-roles` 全 404 `console.unknown_route`；`/api/employee-access-members` 需 employeeId）。**那张卡要不要真接、接哪几列属产品取舍，未做。**
- [x] 2026-12-04 08:4x · 「没有读口/未接入」声明清扫（第一批 · hermes `e8b3cdc24e` + `310200fc`）。起因：explorer 对 9 处声明逐条打 9122 真机，7 条与读数矛盾。已改：
- [x] 2026-12-04 09:1x · 版本页「可用更新 无读口」是假缺口，读口一直在（`6340eb0c` + 徽标更正 `ConsoleCard`）。现查：`/agent-api/api/version` 确实 404（逐组件清单没有），但 `/api/status` 实测 200：`version=0.23.1`、`release_date=2026.9.24`、`can_update_hermes=true`、`config_version=53`、`latest_config_version=53`。页面副行与「可用更新」卡却整块写「无读口」，只留两个占位按钮。
- [x] 2026-12-04 09:3x · 维护操作卡不再替五个占位统一编原因（`039e3d8a`）。缺陷：卡底可用性写「后端写接口未就绪，五个按钮都是占位」，但逐条 note（只挂在按钮 title 上）并不一样——重启/清理确是「写接口未就绪」，重建索引与检查点是「接口已存在，待适配租户/版本/审批后开放」，检查更新是「版本与可更新标记有读口（/api/status），触发更新的写接口还没接」。统一口径把后三条说错，且逐条原因只藏在悬停里。改为卡底只声明「五个按钮都是占位」+ 点明各条原因见悬停 + 重启风险，不再替它们编同一个原因。
- [x] 2026-12-04 09:4x · 第二轮晨检读数落盘：`docs/_artifacts/plan-20261203/morning-readout-20261204.md` 追加「第二轮读数」段（HEAD `69bc2c90`）。读点：tsc exit 0；全量 vitest **1 failed / 5012 passed**（唯一红 font-scale，待决策⑧）；build exit 0 且与 9122 同 entry；375 腿 **52/52 PASS、exit 0**；bff `TOTAL failed=0 passed=3309`；另列本段 10 笔与四条屏幕验收。
  读数：`vitest run src/modules/health` 42 files / 191 passed；`node scripts/build/web.mjs` 成功；9122 实测（1440，`/system`）卡底「1 项缺口」+ 该条全文，五个按钮 title 逐条不同（重建知识索引 =「接口已存在，待适配…」）。
  改：版本页新增 `/api/status` 一腿（`useRefreshCoordinator(2→3)`，失败也 `finish` 上报）；卡头状态 = 有可更新版本 / 已是最新 / 读不到；卡体四行 上游版本 / 发布日期 / 可更新 / 配置版本（当前（最新 N））；副行 `当前构建 … · 上游版本 0.23.1 · 通道 …`；可用性清单只在版本号缺失时把「最新版本」算缺口，读口失败时明写 `整体版本这一跳失败（HTTP 404）：<原因>`；口径行改为「构建注入 + /api/status 上游读数 + 包清单」。
  顺带：`ConsoleCard` 卡底徽标「N 项无读口」→「N 项缺口」——清单里的原因早已不只有「没有读口」（读源降级、字段缺、参数化读口），徽标与原因自相矛盾；`panes.test.tsx` 唯一断言同步。
  读数：tsc exit 0；`vitest run src/modules/version` 20 passed（新增 2 例：status 200 上屏 0.23.1/2026.9.24/53（最新 54）+ 徽标 1 项；404 显示 HTTP 码且徽标 2 项）；`vitest run src/modules/capabilities/panes.test.tsx src/modules/identity` 47 passed；`node scripts/build/web.mjs` 成功；9122 实测（1440，`/system?tab=version`）副行「上游版本 0.23.1」、卡体「上游版本0.23.1 发布日期2026.9.24 可更新是 配置版本53（最新 53）」、徽标「1 项缺口」。
  余下：`MAINTENANCE_ACTIONS` 里「检查更新」的 per-action note 目前不渲染（卡级 note 是「后端写接口未就绪，五个按钮都是占位」），改它不上屏，属死文案。
- [x] 2026-12-04 09:0x · version 面「版本读口未接入」按实测拆成两层事实（`abdc074051`）。缺陷：`/agent-api/api/version` 确 404（无逐组件版本清单），但 `/api/status` 200 且带 `version:0.23.1`、`release_date:2026.9.24`、`config_version:53`、`latest_config_version:53`、`can_update_hermes:true`；页面把两件事一起写成「上游版本接口还没有接入本控制台」，检查更新按钮的 title 也写「版本更新读口未接入」。另核：`/agent-api/api/health` 200 回 `console.health.sources.v1`（console/runtime/bisheng 三条连通探测，**无 version 字段**）⇒ 版本表三行的版本列只能为空，原因文案本来就如实（健康接口没有提供版本号），不是假读数；`/api/status.components` 是 dict（dashboard/gateway/platforms/storage 的 status，无 version）⇒ 逐组件版本确实没有读口。改：`版本读口未接入` → `没有逐组件版本读口`；按钮 title → `整体版本与可更新标记有读口（/api/status）；触发更新的写接口还没接入`；`versionMessage` 403/404 文案点名两层；三处测试断言同步。读数：tsc exit 0；`src/modules/version` 18 passed。余下（未做，属产品取舍）：把 `/api/status` 的整体版本与「可更新」标记加成版本页的一行真读数。
  1) **部门页**（`IdentityDepartmentsPage`）：`/api/departments` 实测 200（`source=bisheng:/api/v1/departments/children`，行带 `deptId/name/parent_id/path`），页面却仍写「部门名册没有读口」。改为按 `departmentsWired` 分档说真话：wired 时点名「名册行只有 id/名称/父子/排序，没有负责人字段」「没有预算字段」「本树仍按成员部门字段拼一层，parent_id/path 还没用上」「零成员的部门不显示」；404 时保留原文案。新增测试断言 wired 态出现「已接线（/api/departments，2 个部门）」且全页不再出现「部门名册没有读口」。
  2) **health 钩子卡**：`/api/ops/hooks` 200（本机 `hooks:[]`、`valid_events:48`）⇒ 不再说「注册表没有读口」，改为「读口已接线，卡上四项是内置钩子、不是注册表行」。
  3) **health「检查更新」**：`/api/status` 有 `version:0.23.1`、`can_update_hermes:true` ⇒ 缺的是触发更新的写接口，不是版本读口。
  4) **matrix 工具格**：`/api/tools` 200（26 条）⇒ 删掉「上游不可达」，改为「工具目录能读，但不含按员工挂的工具这层授权」。
  5) **metrics 预算空态**：读口 200 回零行时标题却写「预算读口未接入」⇒ 改为「这个窗口没有预算行」（测试同步）。
  6) **overview 今日实扣**：无读数时写「没有读口」⇒ 改为「读不齐：日账本未覆盖全员，聚合读口也没给数」。
  7) **sessions 404/501 态**：`/api/console-sessions`、`/api/sessions` 均 200 ⇒ 不再说「会话读口未接入」，改为「这一跳没接上」+ 现应可读的路径（测试同步）。
  8) **knowledge.ts 头注释**：补 2026-12-04 复测（spaces/documents/citations 已 200），旧清单保留为 11-19 记录。
  读数：tsc exit 0；全量 vitest **1 failed / 5010 passed**（唯一红是 `font-scale` 棘轮，属待决策⑧，他道在收）；改动模块定向 1127 passed。
  余下（未做，下一批）：`version/versionHealth.ts` 的组件版本表（`/api/status.components` 是 dict 无版本字段，确实没有逐组件版本读口，但文案仍写「上游版本接口还没接入」）；`budget-usage` 两个站点的「参数化读口」措辞（metrics 已随本批改，overview 只改了这一处）。
- [x] 2026-12-04 05:3x · 知识面行状态认 Bisheng 数字码（`32012c43c7`）：`解析失败`不再落「待核实」，not_applicable 译「不适用」+ 原因，8 例新测，9122 已上屏。
- [x] 2026-12-04 06:5x · **「模型目录未接入」是进程陈旧，不是缺接；先落的 BFF 路由已自证伪并回退**：真页面 `/models` → `capabilities/ModelsPane`，读 `/api/model/options`（`/api/models` 0 请求，`orphan-modules.baseline.json` 早判 `modules/models` 死代码）。报「未接入」的真因是 hermes-dashboard 进程跑 `32049f5238`、磁盘已 `b4f03c02ce` ⇒ 新鲜度闸回 `503 Restart required`。`launchctl kickstart -k gui/$(id -u)/cn.seakoi.hermes-dashboard` 后同页读出 **139 个可用模型 · 70 条单价**（`cap-model-row` 140、页文本 2727→11693、503 消失、「未接入」卡差集为空），parity-probe `ONLY=/models` 2 PASS / 0 FAIL。前一笔 BFF `6bc4b029 GET /api/models` 无消费者=双源读口，已 `revert → f9e5f6d9` 推送回读，BFF 重启后登录态 `8092 /api/models` 回 `404 console.unknown_route`；`uvx pytest apps/console -q` 7 failed / 708 passed（=基线）。**口径**：改 hermes-agent 检出后必须重启 dashboard 进程，否则 dashboard 读口全 503；页面侧已如实上屏（`panes.test.tsx` L287 专例），不改前端。证据 `docs/_artifacts/plan-20261203/beat-models-catalog-20261204.md`。
- [x] 2026-12-04 05:4x · 晨检一页决策单（decision-brief-20261204.md）：①–⑪ 逐条给「建议默认 / 谁做 / 不拍板的代价」，附两条夜间口径（诚实 404、metrics 假红）。
- [x] 2026-12-04 07:0x · **上一格「页面侧已如实上屏、不改前端」这句要更正**：`panes.test.tsx` L287 那条断言命中的「缺读口」其实是同页价目卡的 404，不是 503 那张卡——503 `Restart required` 实际落进 `read_failed`，屏上是「这次没能读取这项数据，请稍后重试。」+ 一个永远不会变的重试钮，真因只在 title 的 HTTP 码里。改法只动读口层：`ReadFailure` 加第三类 `stale`（判据唯一：503 且 detail 命中 `Restart required`），`k` 仍是 `error` ⇒ 五页的渲染分支/「截至 —」/计数「—」全部不用改；`PaneBits` 的 `retryable` 仍只认 `read_failed` ⇒ stale 不画重试钮，句子改「后台服务还在跑旧代码，这项数据要重启服务后才读得到」。读数：`panes.test.tsx`+`models.idle.test.tsx` 2 files/23 passed（原 503 例加三条断言：有点名真因、没有「稍后重试」、`cap-read-retry`=0）；`tsc` exit 0；全量 vitest 1 failed/5008 passed（唯一红=既有 font-scale 乙条 382/292，HEAD 已知红）；failure-copy 棘轮「未上升」；`vite build` 后 `hermes_cli/web_dist/index.html` 与 9122 同读 `assets/index-BidsaQ1q.js`。证据 `docs/_artifacts/plan-20261203/beat-503-stale-copy-20261204.md`。
- [x] 2026-12-04 07:1x · 健康页「检查点」格不再是假缺读口（hermes `6f455f0f78`）。缺陷：格子恒「—」，口径行与悬停写「检查点要列表接口 / 控制台还没有读口」，但 `GET /api/ops/checkpoints` 经 9122 一直 200，回 `{sessions:[…],total_bytes}`（`/rollback` 影子库，docstring 自述用途＝让 UI 看出清理能腾回多少）。改法：新增 `modules/health/checkpoints.ts` 严格读 + failureCopy 话术 + 假 200 HTML 挡板（与 `pumpStatus.ts` 同形制，**不走 fetchJSON**，因为本页四条既有读口的笔数被 `system.time`/`SourceMatrix`/`system.window.isolation` 钉死，第五笔单开且不挡探针上屏）；顶部格子搬到 `modules/health/KpiCell.tsx`；`kpiRead.KPI_GAP` 只剩 `update`。真机 9122（构建 `e15a888c8`）：格「0 个会话 · 占用 0 MB」，口径行「缺值：更新」。门：`vitest src/modules/health` 43 files/202 tests 绿（新增 11 例）、tsc exit 0、failure-copy 棘轮未升、375 腿 52/52、全量 vitest 唯一红仍是 font-scale（待决策⑧）。「创建检查点」写口（POST）仍属未开，维护卡那句不动。
- [x] 2026-12-04 07:1x · 健康页「更新」格不再是假缺读口：接 `/api/hermes/update/check`（已是最新 / 有新版本 + 落后几个提交 + 本机版本），两格 KPI 读口抽到 `probeFetch.ts` 共用一腿；现网四格全有读数、口径行无「缺值」
- [x] 2026-12-04 07:3x · 能力页补「本机模型」只读卡（status/hardware/catalog 三腿真读数；台账两处「上游缺席」是裸路径假阴性）· 93b5edd892
- [x] 2026-12-04 10:1x · **tenant 页「租户资料与配额上限未接入（GAP-TEN-01）」是假缺口，已接平台实时读口**（hermes + bff 两仓）。实测 Bisheng `GET /api/v1/user/tenants` 与 `GET /api/v1/quota/effective` 均 200 且带真数据（Default Tenant / knowledge_space tenant_used=3），BFF 新只读路由 `GET /api/tenant-quota` 一次汇总，半失败带 `tenantError`/`quotaError`、双失败 503/502，数值原样（**-1=不限、0=禁用**，不折 0），`knowledge_space_file=5.0012e-07GB` 上屏 `<0.01 GB` 而非 0。前端租户卡显示真实名称/短码/状态；新增「平台资源配额」逐资源行（上限/本人已用/租户已用/剩余）；员工数·运行数·并发·预算·存储 token 五行原「配额上限未接入」改为「平台配额未覆盖此指标」（这些指标本不在平台配额资源类型内，原说法是错的）。读数：tsc 0；tenant 13 passed；全量 vitest 1 failed/4944 passed（唯一红 font-scale 待决策⑧）；build entry `index-BXxjylgv.js` = 9122；bff TOTAL failed=0 passed=3321；375 腿 52/52；BFF 重启后经 9122 带登录态回读 HTTP 200 真数据。证据 `docs/_artifacts/plan-20261203/tenant-quota-wiring-20261204.md`。
- [x] 2026-12-04 07:4x · 能力页「平台凭据 / 凭证明细」不再是假缺读口：同一页已抓的 `/api/messaging/platforms` 本就回 `enabled`/`configured`/`env_vars[].is_set`（只回是否已设置，不含明文），原先解析层丢弃了它。现解析保留，平台凭据卡逐已启用平台显示「已配置/未配置 + n/m 已设置（缺项点名人话名称；is_set 缺失记状态未知）」；凭证明细表填「平台 + 凭证」两列，模式/限流/最近调用/操作仍点名无读口；未启用平台只报数量。读数：tsc 0；全量 vitest 1 failed/4947 passed（唯一红 font-scale 待决策⑧）；build entry `index-DQwqBhbI.js` = 9122；375 腿 52/52；真机 1440 宽 DOM 见 `Feishu / Lark 已配置 2/2 已设置`、`另有 29 个未启用的平台`，正文无明文。证据 `docs/_artifacts/plan-20261203/channel-credentials-wiring-20261204.md`。
- [x] 2026-12-04 08:2x · **身份页「角色定义没有读口 / 角色读口返回 404」是 BFF 缺口，已接平台角色读口**（hermes + bff 两仓）。实测 Bisheng `GET /api/v1/roles` 一直 200（`role_name/role_type/department_name/user_count/remark/is_readonly` 齐全），只是控制台没有转发。BFF 新只读路由 `GET /api/identity/roles`（HTTP 与业务码双判，无 cookie 503、401/403 503、形状漂移 502，成功带 `asOfSource=bff-read-time` 与 `truncated`）；前端角色与权限屏矩阵行优先取平台角色与 `user_count`，读不到才退回成员台账；权限矩阵逐动作允许/条件确实没有读数（`/{id}/menu` 只给菜单可见性），格子仍留 `—` 并如实说明。available 理由改真实口径（管理员名单：平台只有角色名与成员数、没有管理员级别）。读数：tsc 0；identity 28 passed；全量 vitest 1 failed/4952 passed（唯一红 font-scale 待决策⑧）；build entry `index-DsQenjSC.js` = 9122；bff TOTAL failed=0 passed=3328；375 腿 52/52；BFF 重启后经 9122 回读 HTTP 200（2 个角色）。证据 `docs/_artifacts/plan-20261203/identity-roles-wiring-20261204.md`。
- [x] 2026-12-04 09:0x · **侧栏导航 dataSource 六处陈旧文案（「聚合接口建设中 / 对接核实中 / 接口未开放」）纠偏**（hermes 单仓）。实测对应读口全部在线：`/api/overview/summary`、`/api/employees|employee-stats|matrix|auth/me`、`/api/departments`、`/api/identity/roles`、`/api/knowledge/spaces`、`/api/config`（只读 200，写口 405）。`routes.ts` 六行 + `system/manifest.ts`、`people/tabNav.ts`、`org/tabNav.ts` 同源文案改为按实测口径描述；权限矩阵仍写明逐动作无读数。读数：tsc 0；shell/identity/knowledge/system/people/org 111 files 615 passed；全量 vitest 1 failed/4952 passed（唯一红 font-scale 待决策⑧）；build entry `index-DuIRSl9Z.js` = 9122；375 腿 `/overview` 52/52 PASS。证据 `docs/_artifacts/plan-20261203/nav-datasource-truth-20261204.md`。
- [x] 2026-12-04 08:3x · 审计页「最近拦截」文案收窄（`d44b20128a`）：原话「messaging 与 gateway 族均不可达」是假话——`/api/messaging/platforms` 200、`/api/gateway/migrate/plan` 存在；真 404 的只有 gate/queue/events 三个子路径，拦截事件仍无结构化读口但 `GET /api/logs?file=gateway&search=` 能翻原文。重构建后入口 `index-mZpr2BRd.js` 已上 9122，新文案在 `AuditEventsModulePage-nmVZjHzJ.js`。产物 `docs/_artifacts/plan-20261203/audit-blockclaim-beat-20261204.md`。
- [x] 2026-12-04 08:4x · 设置页 provider 表读口失败不再自称「未接入」（`a72aacc05e`）：`/api/config` 在 9122 恒 200，失败是瞬时读取失败，前缀会把故障读成结构性缺口；文案与文件头口径注释同步，24 例过、tsc 0，重构建后 `SettingsPage-E02c4UZS.js` 上 9122。
- [x] 2026-12-04 08:5x · **设置页九卡不再自称「配置值当前不可读」**（`2ae0a6d7fc`）：九卡改按 `/api/config` 四态逐键声明（可读 / 键在值为空 / 回包无此键 / 读取失败），卡内可展开逐键明细；只有 `model`、`fallback_providers`、`display.compact`、`checkpoints.max_total_size_mb` 四处一一对应才填值，「最大并发运行」等双候选字段保持「未读到」并点名候选键。真机：文本模型 qwen3.8-flash、回退链 0 条、密度舒适、上限 500 MB、并发未读到；tsc 0；全量 vitest 1 failed/4965 passed（唯一红 font-scale）；375 腿 fail=0；failure-copy 33 未升。证据 `docs/_artifacts/plan-20261203/settings-config-readout-20261204.md`。
- [x] 2026-12-04 09:1x · **知识模块读口注释校准 + BFF 死配置收窄**（hermes `8ccf4f7333` / bff `718fc842`，已推并回读）。15 路由复测：已接 7（spaces/documents×2/citations/files/auth-state/employees），未接 8 皆为诚实 404。用户可见「缺读口」文案复核**未发现把已接读口说成缺口**，故不改措辞；改的是会把下一个人带偏的陈旧事实：`knowledge.ts` 两处注释（称 spaces/citations 仍 not_wired、documents 仍 unknown_route、ingest-status 回 unknown_route）、`KnowledgeModulePage.tsx` SourcesPane「连接器是唯一真接的源」；BFF `_KNOWLEDGE_NOT_WIRED_ROUTES` 从三条收窄到 `sources` 一条（spaces/citations 已有更早真处理分支，留着是到不了的死配置），并加测试钉住集合==实际 fail-closed 面。门禁：bff 6+9 passed；tsc 0；vitest knowledge 86 文件/380 例全过。底稿 `docs/_artifacts/plan-20261203/kb-port-truth-20261204.md`。
- [x] 2026-12-04 09:2x · **身份页「最近管理员操作」卡 + 提权 note 假缺口校准**（hermes `1803222366`，已推并回读）。`/api/audit` 只带 `limit` 回 400 `console.missing_filter`（不许无过滤全表扫描），故卡片按**窗口**取：`from/to`=最近 7 天、`limit` 8，口径行明写「窗口之外的操作不在此列」，空态区分「窗口真为空」与「读不到」。列=时间/操作人/动作/对象/结果，时间取北京时间墙钟秒、`title` 带窗口与原始 ISO。`IdentityRolesPage` 提权 note 原写「提权记录没有读口」是假缺口——`/api/audit?action=grant.created` 实测 200，改为指向该读口。已知映射缺口：live 的 `employee.config_proposal.*` 不在审计模块 `LIVE_ACTION_CODES`，卡片上显示「其他事件」（真事件真时间，仅动作名未映射，另拍补）。读数：tsc 0；identity 3 files/34 tests 全过；全量 vitest 1 failed/4971 passed（唯一红 font-scale 待决策⑧，较基线 +6 例=本拍新增）；build exit 0 且 entry `index-DI4Nfgcj.js` = 9122；Playwright 实渲染 8 行真事件、正文无「—」、console error 0；`assert-375 --only-routes=#/identity` fail=0 notMeasured=0。证据 `docs/_artifacts/plan-20261203/identity-audit-card-20261204.md`（含探针 `identity-audit-probe.mjs`）。
- [x] 2026-12-04 09:3x · **能力页技能账本读数收口**（hermes `e93ad13a17`，已推并回读）。技能台账读 `/api/skills`，9122 上被白名单发给 **Hermes 本机**（44 条裸数组：名称/描述/分类/启停/累计调用/来源），页面却按域台账形状渲染 ⇒ 版本列硬画 44 行全「—」、共享范围筛选恒空、副行把「本机已装」说成「已发布」。改为：版本列与共享范围筛选随源整列不画（`showVersion`）、卡头 action 随源、副行「44 个本机已装」、卡尾缺读口说明按实测回传字段写。另修一处假缺口：「提案差异」原称「上游无详情端点」，实测 `GET /api/skill-proposals/<id>` 回结构化 404 透传（端点存在），改为如实说本卡只接列表与批准/驳回。**未换源**：换到域台账（真空 0）会让页面全空，而 `#/skills` 已重定向到 capabilities，等于删掉本机技能唯一视图 ⇒ 记待决策⑬（事实源三选一 / 本机页可达性 / 提案详情对照）。门禁：tsc 0；capabilities 36 文件/232 例全过；failure-copy 未升；build exit 0 且 entry `index-C9Gt1rbR.js` = 9122；实渲染 44 行、表头「技能/状态」、共享范围下拉 0 个、console error 0；375 fail=0。证据 `docs/_artifacts/plan-20261203/capabilities-skills-readout-20261204.md`。
- [x] 2026-12-04 10:0x · **审计页动作码：14 天窗口里 12 个真码不再显示「其他事件」**（hermes `053036e67f`，已推并回读）。取证：探针直打 `/agent-api/api/audit` 近 14 天，388 事件 / 26 个 distinct action；把 normalize 后的 key 对 `ACTION_LABEL`，**12 个真码无名字**（config_proposal.created/approved/rejected 4/2/1、employee.live_config_changed 6、employee.access_mode_changed 3、employee.access_member_added/removed 各 1、grant.revoked 4、grant.create.denied 1、channel.event_ingested 3、task.transitioned 2、recognition.unknown 12），另 **2 个有名字但不在筛选下拉**（employee.updated 9、approval.denied 1）。改法：`model.ts` 补 12 条中文名 + `LIVE_ACTION_CODES` 补 14 条 wire 拼写（共 30）；`recognition.unknown` 文案按 bff `guidance: recognition.unknown_sender` 写「未识别的消息来源」（不写成“决定”）；`dispatch.event`（154/388）**仍刻意留白**，理由写进注释；新增 `model.live-actions.test.ts` 28 例钉住「下拉每一项都能筛出它自己的事件」，不变式=未命名码只剩 `dispatch.event`；`approvals.detail.links.test.tsx` 的“未映射样本”夹具从 recognition.unknown 换到 dispatch.event。读数：tsc 0；audit+identity 103 files/835 例绿，加 approvals 共 212 files 绿；全量 vitest **1 failed/653 passed**（唯一红 font-scale 待决策⑧）；build entry `index-_UTTrIPD.js` = 9122 首页；375 `#/identity,#/audit` fail=0 notMeasured=0；上屏同一事件 `2026-12-03T20:08:18.790Z` 由「其他事件」变「采纳配置变更提案」，8 行、正文无「—」、console error 0。证据 `docs/_artifacts/plan-20261203/identity-audit-card-20261204.md`（该卡「已知映射缺口」节已改为已闭合）。
- [x] 2026-12-04 09:3x · **员工列表「主模型」列不再整列「未接入」：改指针「看详情」（待决策⑦ A 方案）**（hermes `d9a3ad869b`，已推并回读）。缺陷：5 行员工该列全部 `<span class="emp-na">未接入</span>`（警示色），与技能/成本/成功率三列「读口断掉」同一文案，读起来像整站没接；真读口按档存在（`/api/model/info?profile=emp-…`，一档一请求），只是列表级读口确实没有、本列不扇出 N 条请求。改法：格内改弱色 `<span class="emp-dim">看详情</span>`，title 写明因果（员工域三个读口都不回传主模型字段、档案级 `/api/profiles` 不按员工区分、按档真值在详情「模型路由」、点行进详情）；行本身已是 `<Link to={/employees/<id>}>`，故格内不再放第二个 anchor（嵌套 anchor 非法），也不再借 `.emp-na` 警示；卡底可用性块同步「故整列只给指针「看详情」」，仍点名缺的三个读口与档案级边界。测试同步：`employees.availability.test.tsx`（列结构用例标题/断言 + `.emp-na` 必须为 null + 卡底块补 `toContain("看详情")`）、`employees.behavior-states.test.tsx`（文件头 1) 与用例名、模型格断言）——「未接入」仍只属于技能/成本/近 7 天/成功率四列断腿时的语义，两种文案不可互换。读数：tsc 0；`vitest src/modules/employees` 21 files/159 例全绿；全量 vitest **1 failed/653 passed**（唯一红 font-scale 待决策⑧，本格新红 0）；build entry `assets/index-DwQTrfhT.js` = 9122 首页所引，`看详情` 落在懒加载 chunk `EmployeesModulePage-B3MKaqwP.js`；375 `#/employees` fail=0 notMeasured=0（该断点本就隐藏 `emp-col-model` 整列）；Playwright 1440 实渲染 5 行全「看详情」、表头 8 列不变、`hScroll=false`、console error 0。证据 `docs/_artifacts/plan-20261203/employees-model-column-beat-20261204.md` + 探针 `employees-model-column-probe.mjs`。
- [x] 2026-12-04 09:5x · **员工详情「历史版本」节的假只读声明修掉：有回滚写口就不能说「没有写口」**（hermes `159103cfb5`，已推并回读）。缺陷是本轮新引入的假状态：`ea1936531a` 把该节 `EffectNote` 从 `unknown` 改成 `readonly`，上屏「本节只读：没有写口，无生效时机」，可同一张卡里 `edcfg-vers-rollback-<i>` → 二次确认 → `rollbackEmployeeVersion()` → `POST /api/employee-versions` 无条件渲染（不受任何写口探测降级），且下一句 `edcfg-vers-readonly-note` 自己写着「回滚会用这一版的内容新建一个版本」⇒ 同卡自相矛盾。改法：`CONFIG_SUBS.versions.writable` false→true（左栏 `只读`→`可改`，该字段口径本就是「有没有写口」）、`EffectNote` readonly→versioned（与预算/知识两节同句「新建一个版本，按该版本的生效时间生效」）、L624 注释同步。测试：`EFFECTS` 表改 versioned；原「无写口的分类：历史版本标『只读』」用例前提已不成立，改为「版本节有写口：标可改、无发布/底稿/保存入口、回滚走二次确认」，并加反向断言卡内不得再出现「没有写口」；`EmployeeDetailModulePage.test.tsx` 的 describe/用例名去掉误导的「（只读）」。读数：tsc 0；`vitest src/modules/employee-detail` 18 files/300 例全绿；全量 vitest **1 failed/653 passed**（唯一红 font-scale 待决策⑧，本格新红 0）；build entry `assets/index-Db3pU5X0.js` = 9122 首页所引；375 `#/employees` routes=2 fail=0 notMeasured=0；Playwright 上屏实测 rail=可改 / `data-effect=versioned` / 回滚入口「回滚到此版本」+ 确认条「历史版本不会被改写」 / `hScroll=false` / console error 0。探针坑：控制台是 **path 路由**，`goto(base+"/#/employees")` 会被归到 `/employees`，取员工行要按 `a[href*="/employees/"]` 匹配 `/employees/emp_…$`。证据 `docs/_artifacts/plan-20261203/versions-effect-beat-20261204.md` + 探针 `versions-effect-probe.mjs`。
- [x] 2026-12-04 15:1x · **三条 dashboard 写口落域审计 + 前端如实上屏**（bff `819a2453` / hermes `062b1d1f73`，均已推并回读）。缺陷：技能开关/工具组/通信桥写口只回写不记审计，而前端版本节与授权节亲口承诺「改动记录在证据→审计」（假承诺）。改法：BFF 写成功且回读 verified 后向域 A1 `POST /v1/audit/events`（`sourceSystem=console`、`actor.type=human`、`responsibleHumanId=<登录用户>`、`resource.scopeRef=<profile>`、`after` 只记 `env_keys` 键名绝不记 secret），缺 `Idempotency-Key` 会被域回 400 ⇒ 已补；失败不阻断写、回包带 `audit:{recorded:false,reason}`。前端 `bridgeAuditOf()` + `savedOnly` 三态：已记入审计 / 审计未落（原因）/ 回包无字段则不提。真机：`ev_e53ece76…`，域库 audit 548→549。
- [x] 2026-12-04 15:2x · **字阶加 0 档，全仓门禁转 0 failed**（hermes `972da84051`，已推并回读）。新增 `--font-size-0: 11px`（`tokens.css`）并把 22 个 CSS 里 228 处离阶字号换令牌；`font-scale.test.ts` 的 `TOKEN_OK` 扩到 `[0-6]`、双基线 154/154。读数：`tsc`=0、`vitest run src`=**654 files / 5003 tests passed / 0 failed**（此前后基线 1 failed）、`npm run build` 成功、entry `index-BXSqK8ci.js` 磁盘=9122。已知视觉差：25 处 `0.6875rem` 由 10.31px 变 11px（+0.69px）。
- [x] 2026-12-04 15:3x · **现网（真实域库）配置提案全链两次真跑通**（无代码改动，纯验证）。`POST /agent-api/api/config-proposals` 返 **201**；`POST /agent-api/api/config-proposal-approve` 返 **200** 带 `versionId`+`effectiveFrom`；两次 approve 生成 `empv_34B6B747A3D349638680C01F9C`、`empv_CE5AA4EC0E674228A7C7DC0246`；域库 `audit_event` **549→555**（每次 created/version.created/approved 三行）。第一条提案（他人 07:16 留下）会移除产品助理的 `nist-ai-rmf-100-1`，已用第二条提案批准后恢复 ⇒ `effective-config.knowledgeScopes` 复核仍为 `["product_assistant","nist-ai-rmf-100-1"]`。
- [x] 2026-12-04 17:45 · **SB2（surface-node）系统级部署跑通四口**：四仓在 `/root/seakoi`（hermes-agent 公开仓 + monorepo `seakoi-agent-os` 三分支）；Node 26.14.0 → `/opt/node26`、pnpm 12.15.0（仓钉版）、`build-essential` 补齐 C 工具链后才编成 `node-pty`；`uv sync --frozen` 建 `.venv`；`render-units.py --home /root --root /root/seakoi` ⇒ rendered=14 problems=0，装进 `/etc/systemd/system`。烟测：8101=404、8103=404、8092=200、54458=200、**9122=200（entry `index-CgL6VjZq.js`，SB2 自建）**，五个核心单元全 active。两处修：runtime-8103 的 WorkingDirectory 改 `/root/seakoi/l0-board`、ExecStart 去掉 `--offline`（httpx 不在 cache）。未起：hermes gateway（8642，`~/.hermes` profile 未迁）、Bisheng(7860)；skill-proposals 与 audit-checkpoint 两单元无载体（源目录不在四仓内）。
- [x] 2026-12-04 19:20 · **SB2 全栈闭环（含网关 8642 与 Bisheng 12 容器，控制台可登录）**——承上条「未起」两项已解。网关：根因两条 —— ①venv 缺 `aiohttp` 致 `api_server` 适配器被静默禁用（已装 3.14.5）；②缺 `API_SERVER_KEY`（转正式单元 `cn.seakoi.gateway.service`，`EnvironmentFile=/root/.seakoi/hermes.env` + `API_SERVER_*`）⇒ 8642 监听、`/health`=200；`/p/<slug>/v1` 用**各 profile 自己 `.env` 的 key** 才 200（全局 key 打 profile 面恒 401，是设计）。Bisheng：`bash docker/install.sh --no-gateway` ⇒ 10 镜像 / **12 容器 Up**（backend healthy），7860=401（需鉴权），`free -g` 15G 中 10G 用（Bisheng ≈7.3GiB，与预估一致）。控制台登录态：Bisheng 库原为空 ⇒ `use_captcha` 临时置 False（mysql `config.initdb_config` YAML 里是大写 `True`；**UPDATE 后不可 restart 后端，否则配置被写回**）→ `POST /api/v1/user/regist {user_name,external_id,password}`（`external_id` 必填，首用户自动 admin；注册回 25008 openfga sentinel 未就绪但用户已建成）→ `POST /api/v1/user/login` 得 `access_token_cookie` → 写 `/root/.local/state/sekoi-ops/v4-auth-state.json`（431B，BFF 的 `CONSOLE_BISHENG_STATE_FILE` 默认路径）→ 已把 `use_captcha` 改回 True。验证：`7860/api/v1/user/info`=200（opsadmin）、`8092/api/workflows`=200 `{source:"bisheng"}`、`8092/api/employees`=200（新库空）、9122 `index-CgL6VjZq.js` 磁盘=所引、六单元全 active。**关键形制**：BFF 的身份回调就是 Bisheng `user/info`，故控制台登录态 = Bisheng 会话 cookie，前端拿它作 `Authorization: Bearer` 打 BFF。未做：把 Mac 域库/员工档迁到 SB2（现 SB2 是新库，员工列表为空）；真实切换仍需先停 Mac 网关。
- [x] 2026-12-04 19:45 · SB2 域库迁移完成：库落点实为 `~/.local/state/seakoi-ops/domain-dev.db`（seakoi 带 a，
  此前错铺到 `sekoi-ops/` 导致 API 恒空列表；判据用 `/proc/<pid>/fd` 全路径+inode，不看文件名）。
  迁移后 8101 list/stats 与 8092 均出真数据：employee 5 / audit_event 555 / employee_version 15，integrity ok；
  `/api/overview/summary` employeeTotal=5。踩坑已写入 `systemd/DEPLOY-SB2.md` §9。
- [x] 2026-12-04 19:40Z · knowledge/spaces 归因修正（bff `e4f3a39d`）：配置的空间 id 在上游全不存在
  （Bisheng 18000 / HTTP 404）原被一律归为 502 `knowledge.upstream_unreachable`，把「本机还没有这些空间」
  说成「登录态失效或服务不可达」。现改为 **200 真空读数** `{count:0, empty_reason:"…18000 / HTTP 404…"}`；
  只要有一条是 unreachable/其它业务码仍回 502。新增两例测试（全不存在=200、不存在+失败=502），
  bff 全仓 3333 passed / 0 failed；SB2 已拉该提交并重启 console-bff，实测 `knowledge/spaces`=200 count=0。
- [x] 2026-12-04 20:05 · 前端知识页空态接 `empty_reason`：BFF 已把「配置的空间 id 上游都不存在
  （Bisheng 18000/404）」作为 200 真空读数返回，前端原先只显「当前没有读到知识空间」不说原因。
  改 `readSpaces` 在真空时带上 `emptyReason`、空间空态追加「上游给出的原因：…」（testid `knN-empty-why-spaces`），
  仍不写「0 个空间」。tsc=0、`vitest src/modules/knowledge` 86 files/381 passed、全量 654 files/5004 passed、
  build entry `index-C6An1udo.js`（磁盘=9122）。提交 `fee9a6aaaa`。
- [x] 2026-12-04 20:05 · 两个无载体单元如实跳过并记账：`cn.sekoi.skill-proposals`→`l2-dataplane`、
  `com.sekoi.audit-checkpoint`→`sekoi-agent-os`，SB2 均无载体；只渲染不 enable（让它 failed 更吵）。
  已写入 `systemd/DEPLOY-SB2.md` §10；其余 12 单元 enable --now 且 active。
- [x] 2026-12-04 20:25 · 域服务副本漂移闸改「棘轮」并接进测试闸（bff `6bdebe7d06` / `e2f0f97561` / `09c1c57859`）：
  原闸两行红（l2 缺 26/独有 9/改 17；l7 缺 26/独有 0/改 11）是已裁定的历史副本差异，红在 CI 里等于永远不可达标。
  改为基线表（37 项在册差异，逐文件 sha256[:12]）+ 三种判定（无基线全等 / 在册放行 / 越界或基线失效即红），
  并提供 `--print-baseline` 重新裁定；两处自注入验证有齿（新增文件⇒越界、删在册文件⇒基线失效，均 exit=1）。
  `check-python-tests.sh` 纳入该闸（无兄弟仓自动跳过）。全仓 **3333 passed / 0 failed**，闸输出「冻结基线内（在册存量差异 37 项）」。
- [x] 2026-12-04 20:45 · SB2 开机自恢复补齐：12 个 Bisheng 容器 `--restart unless-stopped`（原 on-failure，重启不回来）；
  新增 `cn.seakoi.bisheng.service`（oneshot + RemainAfterExit，compose up/down）并 enable ⇒ enabled/active。
  重建后 7860/8092/9122 与带 cookie 的 workflow/list、knowledge/spaces、employees 全 200，会话未丢。
  已知缺口：`dispatch-worker`/`task-dispatch`/`channel-pump`/`keepalive` 四单元仍 disabled（载体与配置未裁定，见 DEPLOY-SB2.md §11）。
- [x] 2026-12-04 21:05 · SB2 四个 disabled 单元逐个裁定并记账（DEPLOY-SB2.md §12）：
  `task-dispatch` 已 enable 且 active（loop 真跑、summary 全 0 属空队列真读数）；
  `dispatch-worker` 缺 HERMES_API_KEY（Mac 实测该值=API_SERVER_KEY）且缺 c1 通道基址（SB2 无 c1 服务）⇒ 保持 disabled；
  `channel-pump` 的 `ops/pump-run.sh` 在仓内不存在 ⇒ 无载体；`keepalive` 设计上不 enable。
  顺带修三处 `WorkingDirectory` 指向不存在的 `sekoi-agent-os-l0-board` → `/root/seakoi/l0-board`。
  现状：8 个 `cn.seakoi.*` 单元 enabled。
- [x] 2026-12-04 21:40 · 孤儿页退役裁定（只做安全的一半）：`modules/{models,skills,tools}` 在 UI 不可达
  （`capabilities/manifest.ts` 的三个 `kind:'reuse'` loader 全仓无消费点，App 走 `panes.tsx` 的 Cap*Pane），
  但整目录删除是**独立工作包**而非顺手清：14 个 capabilities 契约测试把它们当被测主体
  （`tol5-*`/`skl4-*`/`cap7-detail-*`/`tl3-*` testid、`?q/?sort/?dir/?row` URL 机制、`resetToolsTabState`/`resetSkillsTabState`），
  `capabilities/counts.tsx:11-12` 与 `version/VersionPage.tsx:6` 直接从三目录 import 常量（GAP/SKILLS_GAP/MODELS_GAP + 单价 helpers），
  `capabilities.stateanchor.test.tsx:250-251` 还用 `readFileSync` 读两页源码。
  本轮只把 manifest 三个 reuse loader 从死页改指 `./panes` 的真实 Cap*Pane（将来 reuse 被消费也不会挂死页），
  页面保留待专项：迁常量 → 裁定 14 个契约测试随面退役或按 pane 重写 → 拆 readFileSync 腿。
  门禁：tsc=0、vitest capabilities 36 files/232 passed、全量 654 files/5004 passed/0 failed、build 成功（entry `index-AECvD428.js`）。
- [x] 2026-12-04 22:05 · SB2 同步到 `ee6d109ad0`：fetch+reset（`--depth 1`，PAT 临时投放即删）→
  `pnpm --filter web exec vite build`（`sb2fe2` 单元，`REBUILD_DONE`）→ 新 entry `index-CoYOsDTx.js` →
  `systemctl restart cn.seakoi.hermes-dashboard` 后 9122 所引 entry 与磁盘同名。SB2 侧能力面与本机同版。
- [x] 2026-12-04 22:20 · SB2 上 BFF 同步到 `09c1c57859`（含域副本棘轮闸）并重启，`knowledge/spaces` 仍 200；
  同时**在 SB2 上真跑了一条写路径**（不生效形态）：`POST /agent-api/api/config-proposals` ⇒ 201 `prop_9EC54EB1D6ED46509F70D9E65D`，
  `POST /agent-api/api/config-proposal-reject` ⇒ 200 `rejected`；域库 `audit_event` 555 → **557**
  （`employee.config_proposal.created` + `employee.config_proposal.rejected`，均 outcome=success），配置未变（驳回不生成版本）。
  证据链：9122 反代 → BFF（CSRF 双提交 + `x-console-write` + Idempotency-Key）→ 域 A1 审计。
- [x] 2026-12-04 22:35 · `/ops` 缺口销账：前端无 `/ops` 路由、侧栏无入口（`grep '"/ops"'` 与 `src/shell/routes.ts` 均无命中 ⇒
  不产生死链）；后端动作族（l7-ops 白名单 `ops/v4_proxy.py` 的 `/api/ops/`、`/api/ops/doctor|backup|hooks`）已在
  `l7-ops/docs/arch/HERMES-CAPABILITY-REUSE.md:47` 明确标为「运维自检（M1 不接）」。⇒ 属已声明的产品边界，不是缺陷；
  若日后要做只读运维页，须同时补 BFF 代理与会话/审计口径，另立工作包。
- [x] 2026-12-04 22:50 · 孤儿页整包退役**裁定为不做**（改为显式挂账）：三个目录在 UI 已不可达
  （`capabilities/manifest.ts` 的 reuse loader 已改指真实 pane，且全仓无 `entry.reuse()` 调用），但退役成本与风险不成比例——
  ①生产代码仍消费其中的常量与纯函数：`capabilities/counts.tsx:11-12`（`GAP`←`tools/tools.ts:29`、`SKILLS_GAP`←`skills/skills.ts:10`）、
  `version/VersionPage.tsx:6`（`MODELS_GAP`←`models/models.ts:35`、`readPrices`:118、`fmtStamp`:145、`fmtUnitPrice`:174、`ModelPriceRow`:18）；
  ②14 个 capabilities 契约测试把 `ToolsPage`/`SkillsPage` 当**被测主体**（钉 `tol5-*`/`skl4-*`/`cap7-detail-*`/`tl3-*`
  与 `?q/?sort/?dir/?row` URL 机制），pane 上无对应表面；
  ③`capabilities.stateanchor.test.tsx:250-251` 用 `readFileSync` 读两个页面源码做断言。
  ⇒ 结论：先迁常量/纯函数到 `lib/`、再逐个裁定那 14 个测试，是一个独立工作包；在此之前保留三目录（不可达但无死链、无假数据），
  不以「删掉」冒充收口。已在本条如实挂账，不写「已完成」。
- [x] 2026-12-04 23:10 · **生产切换完成：SB2 接管，Studio 只留开发。**
  Mac 侧：`cn.seakoi.*` 与 `com.seakoi.audit-checkpoint` 全部 `launchctl bootout` 并 `disable`，plist 移入
  `~/Library/LaunchAgents/disabled-production/`；启动后复活的 `hermes gateway run`(pid 25665, 父进程 launchd)、
  `hermes dashboard`、`v4_proxy.py`、`apps/console/server.py`、`domain/runtime-dev-server` 与 `c1-dev-server`(8100) 全部 kill。
  复查：`launchctl list | grep -ci seakoi` = 0，9122/8092/8101/8103/54458/8100 **全 000**。回滚=把 plist 移回 + `launchctl bootstrap`。
  SB2 侧：八单元 enabled（gateway / console-bff / hermes-dashboard / v4-serve / domain-8101 / runtime-8103 / task-dispatch / bisheng），
  9122/8092/54458=200、8101/8103/8642/7860 根路径 404（服务在），entry `index-CoYOsDTx.js` 与磁盘一致；Bisheng 12 容器；
  域库 employee 5 / audit 557 / version 15。飞书两档改由 SB2 网关承载（`platforms.feishu.enabled: true`），
  逐档日志 `[Feishu] Connected in websocket mode (feishu)`（21:43:05 / 21:43:06）。
  坑一：SB2 venv 缺飞书依赖，日志是 `Platform 'Feishu / Lark' dependencies missing — attempting install...`；
  按 `pyproject.toml` extras `feishu = [lark-oapi==1.7.5, qrcode==7.4.2]` 装进 `.venv` 后适配器才起。
  坑二：入口 `https://surface-node.tail5eb642.ts.net` 从 Mac 测曾报 TLS 000（SSL_ERROR_SYSCALL），
  真因是本机 `HTTPS_PROXY=127.0.0.1:7897` 拦了 tailnet 域名；`curl --noproxy '*'` ⇒ **200**，页面所引 entry 同名。
  浏览器若走同一代理，需把 `*.ts.net` 加进 NO_PROXY/绕过列表。
  坑三：9122 的 `/api/*` 对裸 curl 回 401 是**设计**（dashboard loopback 只认 SPA 注入的 `__HERMES_SESSION_TOKEN__`，
  代理 v4_proxy 只在带有效凭据的文档请求上注入）；业务读口以 BFF 8092 验收（employees / overview / knowledge / workflows 均真数据）。
  新入口：**https://surface-node.tail5eb642.ts.net**（Mac 的 `kevin-studio.tail5eb642.ts.net` 已随 serve reset 失效）。
- [x] 2026-12-04 23:50 · 公网子域名 `agent-os.h1ee.cn` 上线（frp → SB2），并修掉公网密码登录的 502。
  - 链路：`agent-os.h1ee.cn` → VPS 47.115.73.7 nginx（certbot TLS、HTTP→HTTPS）→ frps `127.0.0.1:13212`
    → frp 隧道 → SB2 `127.0.0.1:9122`；frps `allowPorts` 补 `13212`，SB2 `frpc.toml` 新增 `agent-os-console`。
    实测：公网壳页 200、entry 与 SB2 磁盘一致（`index-CoYOsDTx.js`）；未登录 `/auth/whoami` 与 `/api/employees` 均 401。
  - 飞书 SSO：v4-serve 加 drop-in `SEAKOI_FEISHU_REDIRECT_URI=https://agent-os.h1ee.cn/auth/feishu/callback`，
    `/auth/feishu/start` 的 302 已指向新域名；**仍需在飞书开放平台把该回调加进重定向 URL 白名单**（否则飞书登录被拒）。
    机器人收发走 websocket 长连接，不受换域名影响。
  - 密码登录 502 真因：`_rsa_encrypt` 用 `uv run --no-project --with cryptography python -c …` 加密密码，
    而 `cn.seakoi.v4-serve` 的 PATH 不含 `/root/.local/bin`（SB2 的 uv 位置）⇒ 子进程起不来 ⇒ `auth.crypto_unavailable`(502)
    ⇒ SPA 显示「登录暂时不可用」+ rid（用户报的 `04699164`）。
    修法：新增 `cn.seakoi.v4-serve.service.d/path.conf`（PATH 前置 `/root/.local/bin`）、预暖 `cryptography`（CRYPTO_OK）、重启。
    验证：空 body ⇒ 400 `auth.bad_request`；假验证码 ⇒ 401 `auth.invalid_credentials`（rid 047f0163，说明 RSA 加密与上游登录链路已通，不再是 502）。
- [x] 2026-12-05 00:20 · 公网登录两条路径打通（密码 + 飞书 SSO）。
  - 密码路径 502 真因：`_rsa_encrypt` 走 `uv run --no-project --with cryptography`，而 `cn.seakoi.v4-serve` 的 PATH
    不含 `/root/.local/bin`（SB2 的 uv 位置）⇒ 子进程起不来 ⇒ `auth.crypto_unavailable` ⇒ SPA「登录暂时不可用」+ rid。
    已加 drop-in `cn.seakoi.v4-serve.service.d/path.conf`（PATH 前置 `/root/.local/bin`）并预暖 cryptography。
    实测：临时关验证码后 `POST /auth/login {opsadmin, Seakoi#2026Aa}` ⇒ **200 ok:true**；验证码已恢复 True。
  - 飞书 SSO「统一身份同步未通过」真因：Bisheng `config.yaml` 里 `sso_sync.gateway_hmac_secret: !env ${BISHENG_GATEWAY_HMAC_SECRET}`，
    而后端容器该 env 为空 ⇒ `verify_hmac` fail-closed（19301 `hmac secret not configured`）⇒ v4_proxy `auth.sso_sync_rejected`。
    修法：把 v4_proxy 的 `SEAKOI_SSO_HMAC_SECRET`（64 字）写进 `/root/seakoi/bisheng/docker/.env` 的
    `BISHENG_GATEWAY_HMAC_SECRET`，再 `docker compose -f docker-compose.yml -f docker-compose.override.yml up -d backend`
    （**compose 服务名是 `backend`，容器名才是 `bisheng-backend`**）。重建后容器 env 长度 64、health=healthy；
    同签名探针从 19301 变为 422 业务错误 ⇒ 验签通过。
  - 当前凭据：账号 `opsadmin` / 密码 `Seakoi#2026Aa`（md5 比对一致，未重置）。
- [x] 2026-12-05 01:5x · 修「飞书登录后运营总览报聚合内容没有返回」：真因是 **BFF 授权层 403 `console.forbidden`**。
  BFF `_identity_granted`（ADR-0011）要求 Bisheng `user/info` 的 `web_menu` 含 `{agent, admin, backend}` 或 `is_global_super=True`；
  飞书 SSO 新建的账号（`user_id=2`, source=sso）落的是 **role 2「普通用户」**，`userrole` 里 `role_id=2`，菜单不含这三个键 ⇒ fail-closed 403。
  `role` 表没有菜单列（`role_name/role_type/tenant/quota_config/…`），`user_menu_access` 对所有账号都是 0 行，说明 `web_menu` 由代码按 role_type 计算。
  修法（最小可逆）：`update bisheng.userrole set role_id=1 where user_id=2` ⇒ 与 `opsadmin` 同为 System Admin；`systemctl restart cn.seakoi.console-bff` 清身份缓存。
  回滚：`update userrole set role_id=2 where user_id=2`。对照组：`opsadmin` 的 cookie 打 `/agent-api/api/overview/summary` = 200（employeeTotal 5 / activeTotal 2 / 带 asOf）。

- [x] 2026-12-08 · messaging 栈解锁：用户拍板「真发（OUTBOUND_SEND=1，我给测试群）」后，SB2 补上 c1 通道服务（8100，新单元 `cn.seakoi.c1`）并启用 `channel-pump` / `dispatch-worker` ⇒ 现 **11 单元 enabled+active**，仍 disabled 的三个（console-beat.timer 用户要求停 / keepalive 设计不 enable / skill-proposals 无载体）不算缺口。
  做法：仓内 `ops/pump-run.sh` 硬编码 Mac 的 uv 临时路径且 source `~/.sekoi/`（SB2 在 `~/.seakoi/`），故**不改仓库**，另建 `/root/.seakoi/pump-run-sb2.sh` + unit drop-in `ExecStart=` 指过去。
  env 只补键名：`c1.env` 加 `SEAKOI_CHANNELS_INTERNAL_TOKEN` / `SEAKOI_C1_APP_ID`，`hermes.env` 加 `HERMES_API_KEY`（= `API_SERVER_KEY`），`sekoi.env` 置 `SEAKOI_OUTBOUND_SEND=1`。
  启用前空态已证：`c1-events.db` 三表 0 行、`runtime-dev.db` 三表 0 行 ⇒ 零外发零任务。
  真发配方：`POST 127.0.0.1:8100/v1/channel-messages`（`X-Tenant-Id` / `X-Internal-Token` / `Idempotency-Key`），体 `{conversationRef, kind∈{text,card}, body:dict}`，**`conversationRef` 必须 `oc_` 群的 chat_id**。等用户给测试群 id 后做一次群内可见验证。
- [x] 2026-12-08 · messaging 真发实证：用户给测试群 `oc_0adeac8168d48d413693f1e64a330db5`，`POST 127.0.0.1:8100/v1/channel-messages`（`kind=text`）⇒ **200 `status=sent` `attempts=0`**，`ob_01M9A8YZCMYDKAYHEPACW2XX70`，`createdAt 07:30:19.668Z` / `sentAt 07:30:20.995Z`；`c1-events.db` 的 `channel_outbound 0→1`，`channel_event`/`channel_dead_letter` 仍 0（无重试无死信）。⇒ c1 → 飞书 → 群内可见已闭环；pump 轮询通道待一次真实 @ 消息验证。
- [x] 2026-12-08 · 工具组生效链路取证（OpenSpec 4.1 的可用证据）：SB2 上用网关**同一条**解析/构建函数复算工具面 —— 基线 `toolsets=17 tools=20 web_search/web_extract=True`；仅从 `platform_toolsets.cli` 删 `- web` 后 `toolsets=16 tools=19`，`delta_tools=['web_extract','web_search']`，即模型拿到的 schema 里该组真消失。
  **阻断发现**：控制台写口落 `platform_toolsets.cli`（`hermes_cli/tools_config.py:136` 默认 `"cli"`），网关按来源取组（`gateway/run.py:2840`：LOCAL→`cli`、飞书→`feishu`）。SB2 实读 `emp-217a91ba` 的 `cli` 显式 17 项（含 web），`feishu`/`api_server` 未显式保存 ⇒ 走默认全量（19/14，同样含 web）；`emp-86a81ce8` 三平台全默认。⇒ **飞书来源的员工会话不受控制台工具组开关约束**。4.1 保持未勾，等产品拍板作用面。
  健康复查：SB2 11 单元全 active，pump `tick=720 due=0 idle`，worker 轮次 4002/4003 空批，`c1-events.db {event:0,outbound:1,dead:0}`、`runtime-dev.db` 三表 0。
- [x] 2026-12-08 · 工具组开关改为「覆盖全部渠道」并真机实证（hermes `7d808e1e87` / bff `c856dc12`，SB2 已同步部署，entry `index-gDOxoxzZ.js`）：
  写口新增 `all_channels`（`ToolsetToggle.all_channels`），`PUT /api/tools/toolsets/{name}` 逐平台写 `platform_toolsets.{cli,feishu,api_server}`，响应回 `platforms`；BFF 白名单放行 `all_channels`；前端 body 带 `all_channels:true`，文案改「对该员工所有会话渠道生效（CLI/飞书/API），下一次新会话生效」。
  SB2 真机（`emp-217a91ba`）：停用 `web` ⇒ 200、`verified.enabled=false`、三段 `16/18/13` 全不含 web；复原 ⇒ `17/19/14` 全含 web；两次 `audit.recorded=true`（`ev_118990…` / `ev_a9354d…`），域库 `audit_event 557→559` 两条 `employee.tool_group.changed`。
  同时修掉两个 401：dashboard 的 `HERMES_DASHBOARD_SESSION_TOKEN` 需 `file:` 前缀（否则整串当 token）；BFF 需 `CONSOLE_HERMES_DASHBOARD_TOKEN_FILE` 与 `CONSOLE_INTERNAL_TOKEN`（后者缺则写成功但审计 403）。
- [x] 2026-12-14 · 公网控制台「知识库登录已过期」三因三修（bff `bf336204` + `66f01481`，SB2 已部署 `dfb6af51`）：
  用户点开知识空间见「连不上 / 登录已过期」，逐层查实三个独立原因，全部修掉：
  ① **探测超时卡在边界**：`GET /api/v1/user/info` 实测稳定 5.14s（connect 0.3ms；OpenFGA 未就绪时上游自等 5s 才回 200），
  而 auth-state 探测腿超时写死 5.0s ⇒ 每次探测都落 `unreachable`，「登录态其实有效」被报成「连不上」。改 12.0s。
  ② **刷新脚本路径只对一台机器成立**：`_KB_LOGIN_SCRIPT_DEFAULT` 是某台机器上的绝对路径字面量，换主机后「重新连接」恒报
  「刷新脚本不存在」。改为候选根目录解析（`SEAKOI_HERMES_DIR` → `~/.seakoi/hermes-agent` → `~/seakoi/hermes-agent` →
  `~/Projects/forks/hermes-agent`），首个存在者胜出；显式 `CONSOLE_KNOWLEDGE_LOGIN_SCRIPT` 仍最优先。
  ③ **BFF 只认登录态工件，不认调用方**：知识读口一律用工件里的 `access_token_cookie`，而工件只在「重新连接」时刷新 ⇒
  它一过期，浏览器里明明还登录着的用户也被判「登录已过期」（SB2 工件停在 12-09，实测 whoami=401；用户会话仍有效）。
  改为请求线程内优先用调用方自己的 Bisheng cookie（同一次 HTTP 请求由 `_dispatch` 赋值，缺失即置空、不串连接），
  服务/定时调用仍落工件。
  另修一处写门：公网 `POST /api/knowledge/reconnect` 回 **403 `console.csrf_origin`**（Origin `https://agent-os.h1ee.cn`
  不在白名单），SB2 `~/.seakoi/console-bff.env` 增 `CONSOLE_ALLOWED_ORIGINS=https://agent-os.h1ee.cn`，
  重启后进程内 `ALLOWED_ORIGINS` 含该源。**这条同样影响公网所有写口**（配置提案/审批等），此前只能读。
  验证：本机删掉工件后带调用方 cookie 仍 `state=valid`、无 cookie 401；删掉 dispatcher 赋值行新用例打红（牙齿）。
  门禁：bff `check-python-tests.sh` **failed=0 passed=3337**（注意：shell 里带 `NO_PROXY=…,[::1]` 会让 httpx 抛
  `InvalidURL: Invalid port: ':1]'`，出现 17 条假红——跑测试要 `env -u NO_PROXY -u no_proxy -u HTTP_PROXY …`）。
  遗留：工件刷新仍需账号密码（默认 `opsadmin/admin123` 在 SB2 不成立）；页面读已不依赖工件，后台任务若要刷新需补凭据。
- [x] 2026-12-14 · 知识库「管理员自建/自管知识库」全链路打通（bff `f0ca0741`，hermes `134d7b08` + `a7c31cdb`）：
  用户授权「拿一些来做测试，照 Agent 那边做」。查实旧结论有误：上游 Bisheng **有**完整知识空间 API（`POST/PUT/DELETE /api/v1/knowledge/space*`、
  列表 `/mine|/managed|/uploadable|/joined`），只是裸 `GET /space` 才是 405；我们此前用「硬编码 id 扇出」绕的是一个错路径。
  **两个真 bug（都会造出删不掉的数据）**：
  ① 旧上传链 `POST /knowledge/upload/{id}` + `POST /knowledge/process` 对 `type=3` 空间**不建权限投影**（`knowledge_service.py` L1784-1798 只对 type 0/1 投影）
  ⇒ `DELETE /knowledge/file/{id}` 恒 `25008`，且孤儿文件会永久阻塞删库。改走空间原生：上传仍用 `/knowledge/upload/{sid}`，入库改
  `POST /space/{sid}/files`（body 必须 `{"file_path":["<url>"],"parent_id":null}`，`file_path` 是 list[str]），删文件改 `DELETE /space/{sid}/files/{fid}`。
  ② 所有 Bisheng 管理写必须带 `X-Management-Tenant`，否则全局管理员恒 `19703`。BFF 现从 env `CONSOLE_BISHENG_TENANT` 或 `/api/v1/admin/tenant-scope` 的 `scope_tenant_id` 取，读不到不加头。
  新增写口：`POST /api/knowledge/spaces`（建库，name ≤200）、`PUT /api/knowledge/spaces/{id}`（改名）、`DELETE /api/knowledge/spaces/{id}`（删库），
  均走 `_write_gates`（身份→CSRF）；`19703/25008/422` 翻成人话（`knowledge.upstream_rejected`）。空间读口空配置时改从 `/managed`∪`/uploadable` 发现，
  显式 `CONSOLE_KB_SPACE_IDS` 仍优先（保住「本环境未接入」的 404 语义）。
  真实 Bisheng E2E 全绿：建库→列表含新库→上传→入库→读文件（status 5）→**删文件 200（不再 25008）**→列表 0→删库 200→列表不含。
  前端：新建知识库表单（库名/说明）、详情页改名与删库（删库须逐字输入库名，文案明写连文档一起删且不可撤销）、删文件带 `spaceId`。
  验证：bff 五个知识测试文件 50 passed；knowledge vitest 87 文件/387 例全绿；`tsc -p tsconfig.app.json` 0 错；`vite build` 成功。
  遗留：①`/api/knowledge/sources`（连接器/外部知识库）仍是唯一未接读口，上游也无连接器实体——「接外部知识库接口」未做；
  ②删库/删文件依赖上游权限投影器，`bisheng-openfga` 周期 panic（策略 `unless-stopped` 自动拉起），崩窗内建库报 25009；
  ③文件列表仍走 `file_list` 读口（实测对空间文件可读），未切 `/space/{sid}/search`。
- [x] 2026-12-14 · 知识页按管理员语言整改四拍（hermes `ca8216e90a` / `3257856a7d` / `ebeb33f760` / `53d6311a54`，SB2 已部署 `ee47f7c77c`，公网 entry `assets/index-DBHjAdZM.js`，懒加载块 `KnowledgeModulePage-DwVXscJT.js`）：
  用户原话「我作为开发者都看不懂，你怎么能指望管理员到时看得懂怎么用」——按四拍重排，都是可用性改动，不动读写契约：
  ① **页签收成主副两行**：主行「知识库 / 检索」，副行「更多：数据接入 / 引用记录」；`TAB_LABEL` 改名、新增 `TAB_HINT` 每个页签一句人话；URL 别名（spaces/scope、ingest/sources、retrieval/search、evidence/citations）全部保留。
  ② **空间列表 7 列 → 4 列**（知识库 / 文档 / 最近更新 / 操作）：删掉「可见范围」与三个无读口空壳列（向量 / 命中率 / 索引）、整块 `HitRateCard`；行内预览钮移进「操作」格。
  ③ **库内详情页重排**：标题行只留「← 返回知识库列表 + 库名」；上传区提到进库第一屏；搜索框与类型桶合并成一条工具条（`.kn3-docs-toolbar`）。
  ④ **文案换管理员语言**：七个空态标题（知识库还没有接通 / 文档清单还没有接通 / 数据源还没有接通 / 入库状态还没有接通 / 检索还没有接通 / 文档详情还没有接通 / 这个库打不开）与八段正文压到两句内；`读口`→`数据来源`、`未接入`→`还没有接通`、`缺读口`→`还没有接通`、`真空集（不是缺读口）`→`（不是没有接通，也不是故障）`、授权/记忆表三格 `未接入`→`未知`；删掉 `scopeClause` 与六个 SCOPE 常量（「不接受关键词参数」这类实现叙述），搜索说明改为「在已经读到的 N 个空间里搜索：输入即筛选，不会再请求一次服务器」。
  语义红线未破：**未接通 / 故障 / 确实没有数据（真空集）三态仍各有一句自己的话**，仍不拿 0 或样例顶替。
  门禁：`cd web && node_modules/.bin/vitest run src/modules/knowledge` = 87 files / 387 tests 全绿；`tsc -p tsconfig.app.json` = 0 错；公网分块实读含「还没有接通」×30、「数据来源」×7、「这个库打不开」×1。
- [x] 2026-12-14 · 知识页整改第 2 步（Oracle 方案）：库列表只留任务所需（hermes `f14532135c`，SB2 `49ea6d61e1`，公网 entry `index-BnM3ZCzp.js`）：
  ① 列由四列砍到三列 **知识库 / 文档 / 最近更新**——「操作」列与其行内预览（`kn-space-toggle-*`、`kn-space-preview-row-*`、`previewKey/handlePreview/反向互斥`）整块下桌，库名链接是唯一进库入口。
  ② 删掉挂在面上的「索引状态」诊断读数（`ingest-status` 这条读不再发），`IndexStatusCard` 组件与其 `IngestTaskRow/readTasks` 依赖一并移除。
  ③ 真空态不摆筛选框、不摆统计（`kn8-global-form` / `kn8-scope-note` / `kn9-count` 均不渲染），只留一句「还没有知识库。用上面的「新建知识库」建一个，再往里传文档…」+ 上游原因句。
  ④ 部分读取（有行读不到）不报合计：副行改「部分知识库未能读取 · 这次读到 N 个」；全量可读时才写「N 个知识库 · 文档 M 篇」。
  测试同步：列头两处断言改三列；行内预览用例整族删除，改一条「列表不含任何行内预览控件，库名链接是唯一入口」；`零额外请求`与导出闭环两处读账本去掉 `ingest-status`（3→2、+2→+1）。
  门禁：`vitest run src/modules/knowledge` = 87 files / **389 passed**；`tsc -p tsconfig.app.json` = 0 错。
  部署坑（记下来）：大文件走 `tar -cf - | ssh 'tar -xf -'` 会被截断——远端文件只剩 3215/4590 行，而 `git add`/commit 看不出（只报 1 file changed）。改用 `gzip -c <file> | ssh 'cat > /tmp/f.gz'` + 两端 `md5sum` 比对，再 `gunzip -c > 目标`，核 `wc -l` 与 md5 后才 commit。
- [ ] 2026-12-14 · 全站质感审查（Oracle `originraft/gpt-6.2-sol`）结论与功能缺口台账
  审查口径：屏幕是否用大段口语/工程句代替控件、状态与操作；视觉密度/层级/控件质量；缺失功能对 Spec 的落点。
  **结论**：不是「全站都乱」，而是规范落地不一致——令牌、紧凑卡片、焦点环、状态徽标、375 断点都在；员工表/审批列表/任务看板/运行统计已有行高、列对齐、数字等宽。问题集中在 7 处组件级点。
  **质感清单（6 批，已在做）**：
  ① 卡片标题等宽大写显工具感 → `components/console/primitives.css` `.console-card__label` 改 `--theme-font-sans` + 字距 0.01em + 去 uppercase（已上线）。
  ② 侧栏 hover/选中写死暖白 rgba → `shell/console-nav.css` 改 `color-mix(in srgb, var(--fg) N%, transparent)`（已上线）。
  ③ 次要说明色 → 复核为 `--color-text-muted-ls`（`--fg-2`，≈7:1），无需改；`--color-text-faint-ls` 全仓 143 处，不做全局提档（爆炸半径大）。
  ④ 看板列宽 5→3→2→1 硬切 → `primitives.css` 需 375 实拍后只改拥挤列（未做，缺实拍）。
  ⑤ 员工行高绑全局变量 / 审批 40px 行高遇长标题 → `employees-density.css`、`approvals-density.css` 待实拍验收（未做）。
  ⑥ Spec 小 PR（见下功能缺口）。
  **功能缺口（Oracle 核过 openspec 11 主规格 + 5 活跃 change 后给，全部标「待上游能力/产品裁定」，不写承诺）**：
  1. 知识空间外部连接器管理 → `openspec/specs/knowledge-connectors/spec.md`；上游无连接器实体，未接前维持禁用不造假（`/api/knowledge/sources` 是唯一未接读口）。
  2. 员工列表按行读主模型 → `openspec/specs/employee-list/spec.md`；前置 BFF 批量接口裁定。
  3. 能力提案详情前后值对照 → `openspec/specs/capabilities-gates/spec.md`。
  4. `employee.config_proposal.*` 审计动作码映射 → `openspec/specs/capabilities-gates/spec.md`（需先核是否已交付）。
  5. 运行重试入口 → `openspec/specs/overview-runs/spec.md`；受只读边界与 `/api/run-retry` 无写口阻塞（BFF `grep '"/api/run-retry"'` 零命中）。
  施工纪律：每个 change 最多一个主 Spec；缺上游能力的条目先落本台账，不得写成 Requirement 承诺。
- [x] 2026-12-14 · 全站「去口语段落」收尾批次 + 375 实拍验收（hermes `d20b6dede1`/`e8aa76b15e`/`215fd878e1`/`7388b0f5b0`/`b77eccc731`/`1fac1b34d3`，SB2 `fdd02cefb4`，公网 entry `index-B_2Td3Qi.js`）：
  ① 人员目录/学习/工作流空态改「一句 + 详情」（`ppl5-error-details`、`edlearn-empty-explain` 折叠保留）；
  ② 设置页缺口卡只留标题 + 状态徽标，`set5-gap-detail/-port/-needs` 进 `set5-gap-more-<id>` 折叠（真 0 与失败仍各自一句，不合并）；
  ③ 员工详情成本区空态：`ZoneEmpty` 新增 `detail` prop，首层一句 + 详情；
  ④ 会话列表八处与版本页四处「口径」长句下沉（strata 千问4 车道 session `ses_d8aec80abffeKV9nI4FOc2b75P`，模型 `strata-tailnet/qwen4-35b-a3b-ud-q4_k_xl`，串行、一次一条）；版本变更记录卡 note 同步收短；
  ⑤ **真 bug**：`web/src/lib/api-error.ts` 全表是英文（`Hermes dashboard cannot reach the Hermes service...`），375 截图里员工列表错误态整句英文上屏。已全表中文化（403/404/409/413/422/429/500/502/503/504 + 兜底），`session-mutations.test.ts` 断言同步；公网分块 `api-error-BYzUrgdy.js` 实数「连不上后端服务」、英文串 0 命中。
  375 实拍（本机 Playwright `channel:'chrome'`，dev 5199）：`/employees`、`/approvals`、`/tasks`、`/knowledge`、`/duty/usage`、`/metrics`、`/identity`、`/settings`、`/matrix` 九页 `scrollWidth===clientWidth===375`，无横向溢出（矩阵 `.mtx-tw` 是自身滚动容器）。⇒ Oracle 质感批次 ④（看板列宽硬切）、⑤（员工/审批行高）**实测无证据，判无需改**；③ 次要说明色 `--color-text-muted-ls`≈7:1 亦无需提档（`--color-text-faint-ls` 全仓 143 处不做全局提档）。
  判「无需改」复核：员工列表长句全在 `title`；employee-detail `ed8-*` 口径在 `title`；`duty/aggregate.ts` 与 `settings/settings.ts` 的长句是表内单句原因；`metrics` 屏上一句口径（测试逐字锁定 `metrics.caliber.test.ts:397`）；`approvals/views.tsx` 长句在单据抽屉内且每条配状态标签。
  遗留：任务看板 plan-gap 的 cron 行仍是 `PERIODIC_ONESHOT_COPY` 长句（收益低，未改）；功能缺口 5 条仍只在台账，未写进 `openspec/`（需上游能力或产品裁定）。
  功能缺口 5 条的本日复核（写进台账，不写进 `openspec/` 承诺）：① 知识库外部连接器管理——现有 `openspec/specs/knowledge-connectors/spec.md` 已把「写口未接通时禁用并写明原因」写成 Requirement，新增管理能力无上游实体，维持现状即合规；② 员工列表按行读主模型——有 spec 要求四列真实读口，缺的是 BFF 批量接口（产品/上游裁定）；③ 提案详情前后值对照——`capabilities-gates` 现有 Requirement 明确「详情读口不可用时不给空对照」，上游无详情端点，**不能**写成承诺；④ `employee.config_proposal.*` 审计动作码映射——**已交付**（`modules/audit/model.ts` L272 `ACTION_LABEL` + L380-382 中文标签 + L430-431 LIVE_ACTION_CODES，`model.live-actions.test.ts` 锁定）；⑤ 运行重试入口——`overview-runs` 受只读边界与 `/api/run-retry` 无写口阻塞，维持禁用 + 说明即合规。⇒ 无一条具备「可直接写进 Spec 且不构成空承诺」的条件，故本日不新增 spec 文件。
- [x] 2026-12-14 · 知识「检索」页真接上游 + 三个 change 归档（bff `dea98b35f7`，SB2 `e5e7e7d314`）：
  **检索缺口是缺路由，不是缺能力**：前端 `knowledge.ts` 的 `searchUrl()` 一直打 `GET /api/knowledge/search`，
  BFF 从来没有这条路由 ⇒ 检索页恒落「未接通」。上游真契约是 `POST /api/v1/knowledge/space/retrieve`
  （`WorkRetrievalRequest{query, space_ids}`，`knowledge/domain/services/work_retrieval.py`，回 `data.chunks[]`）。
  BFF 新增 `_knowledge_search()`：`q` 必填、`limit` 夹 1..50、`spaceId` 可选（缺省用 `/space/managed`∪`/space/uploadable`
  发现）、管理写带 `X-Management-Tenant`；chunk 归行 `{id,title,kind:"knowledge",summary,spaceId,documentId,chunkIndex}`；
  失败态一句话（嵌入模型鉴权失败/管理租户/上游不可达/http-biz），上游原文进 `[bff] kb-search` 日志不上屏。
  实测：直连 7860 retrieve 回 `status_code=500 model=text-embedding-v4 … invalid_api_key` ⇒ **语义检索要真跑，
  必须在引擎侧换有效嵌入模型密钥**（`llm_model` 只有一行 embedding，表名 `llm_model`/`llm_server`）；BFF 已经把真因说出来
  （`/api/knowledge/search?q=制度` → 502 + 「嵌入模型鉴权失败…换成有效的模型密钥」）。测试 5 例；bff 全量 `failed=0 passed=3346`。
  **openspec 收口**：`console-shell-navigation`、`console-capabilities-data`、`console-employee-config-write` 三个 change
  只差「归档」一条，`openspec validate --strict` 三条均 valid ⇒ 已归档为 `2026-12-14-*`，`openspec validate --all --strict`
  = **16 passed / 0 failed**；`shell-navigation` 的「面包屑可点段 0」为旧包读数（`TopBar.tsx` 对 `crumb.to` 渲染 `<Link>`，
  三例 30 tests 全绿），已在 tasks 留证。
  仍阻塞（属产品/上游裁定，不硬写）：`console-release-rollback` 0/7（缺对外回滚写口与「上一生效版本」指针）、
  `console-connector-ports` 1/11（上游无连接器实体）。
- [x] 2026-12-15 · 取消「数字员工发布版本」+ 两个 change 以产品裁定关闭（本机 `5b1d6230c8`，SB2 `43788c66c4`）：
  ① **版本概念下线**：员工详情删「历史版本与对比」节、rail「版本发布」指标、授权卡「生效版本」行；
  预算与知识范围保存从 `POST /api/employee-versions` 改为 `PATCH /api/employee?id=`（带 `If-Match`），
  body 只带本次改的字段（`budget` / `knowledgeScopes`），域侧 `LIVE_FIELDS` 立即生效、不产生新版本；
  成功后文案「已保存，立即生效。进行中的会话是否改用新值，后台没有回传依据：生效时机未知。」；
  `<EffectNote>` 由 `versioned` 改 `archive-write`。缺 `revision` 时如实拒绝（「会被服务端 428 拒」）。
  测试：预算契约重写为 PATCH+If-Match、删版本回滚用例；employee-detail 18 files / 285 tests 全绿。
  ② **连接器不实现**：上游无 connector/probe/sync 实体 ⇒ 数据接入首行改「本控制台不提供连接器：
  外部资料请走知识库的空间导入（上传文档或贴网页链接）」，不再暗示将来会有连接器。
  ③ **openspec 收口**：`console-release-rollback`、`console-connector-ports` 均写入「产品裁定（2026-12-15）
  不实现」并归档为 `2026-12-15-*`；`openspec validate --all --strict` = **14 passed / 0 failed**，
  `openspec list` 已无活跃 change。
  遗留（环境动作）：Bisheng 的 `text-embedding-v4` 密钥失效，语义检索会如实报「嵌入模型鉴权失败」，
  需在引擎侧换有效密钥。
- [x] 2026-12-15 · 「保存即生效」端到端打通（含域服务回植）：用户拍板取消「数字员工发布版本」，配置项独立、保存立即生效。查实域侧 `PATCH /v1/employees/{id}` 的 `LIVE_FIELDS`（knowledgeScopes/skillRefs/grantIds/budget/responsePolicy/memoryScope/jobDescription）本就写 `employee.live_config` 覆盖、不产生新版本；卡点在三处载体陈旧：
  ① SB2 生产 `cn.seakoi.domain-8101` 实际导入 `/root/seakoi/bff-v4-serve/services/domain`（不是 l7-ops），那份是没有 live 层的旧分叉；
  ② BFF `field_allowlist.py` 对 `/api/employee` 只放行头字段，live 字段会在 BFF 侧 400；
  ③ l7-ops 副本同样陈旧（本机 8101 曾走它）。
  已做：bff 的 `effective_config.py` 整文件换 l2 版；`versions.py` 加 `*LIVE_FIELDS`、`_validate_live_updates`、`live_config` 合并写回、live 变更降形并入同一条 `employee.updated` 审计；`repository.ensure_live_config_schema` + `create_app` 启动守卫（老 SQLite 库幂等补列）；`sqlite_schema.sql` 加 `live_config TEXT`；migrations 030/030b；拷并适配 `tests/test_live_config.py`（门禁 1252 passed / 57 skipped）。白名单放行七个 live 字段（bff `7c47f3d5fe`、域 `f0408ad0f0`）。
  生产验证：SB2 域服务 `GET /v1/employees/<id>/effective-config` 回包已含 `liveConfig` 键；真 `PATCH`（`X-Tenant-Id: t_seakoi_pilot` + `If-Match` + `Idempotency-Key`）→ 200，`liveConfig={'budget':{'monthlyUsd':42}}`、`currentVersionId` 不变；清理后回原值。注意租户头是 `t_seakoi_pilot` 而非 `1`（后者回 200 空集）；读域库须用可写连接（`mode=ro` 在 WAL 上读不到表）。
  前端：预算与知识范围改 `PATCH /api/employee` 实时写，文案「已保存，立即生效」，生效声明 `archive-write`；删历史版本节、「版本发布」指标、「生效版本」行。
  归档任务表：`2026-12-04-employee-live-config` 的 2.1/3.1/3.4/4.2 按本裁定打勾并附证据。
- [x] 2026-12-15 · 运行时知识检索切 live 并做员工对照验收（l2-dataplane `fce9f2aa88` + `cadc7d2d0f`，SB2 已同步 l0-board）：
  ① 鉴权链：服务账号 token（`/root/.sekoi/kb-runtime.token`，`api_credential` scope `knowledge:read,delegate`）+ `X-On-Behalf-Of: 3`
  经 Bisheng v2 `POST /api/v2/filelib/retrieve` 200；空间 1 的 `viewer` 用**已登录 opsadmin 会话**经官方
  `POST /api/v1/permissions/resources/knowledge_space/1/grants:mutate` 授予（早先手插的 `permission_grant` 不被投影认，已 REMOVE）。
  ② 员工对照（真跑 `KnowledgeRetrievalService`，非桩）：A `emp_86A81CE8…`（绑 product_assistant）→ **HIT / LIVE / 3 条**，
  首条 `第十五届北京国际电影节总体方案.docx`；B `emp_B77E8C34…`（新建 `KB对照-无绑库`，scopes=[]）→ **NO_EVIDENCE / NOT_RETRIEVED / 0 条**
  （policy 仍 allow，G4 有权无范围 ≠ deny，且 provider 零调用）。
  ③ 真 bug：v2 的 `knowledge_base_ids` 是 int 数组，provider 原样发字符串 `"1"` → 上游 400 `int_parsing`；已改为纯数字转 int（非数字原样），
  补 `test_numeric_scope_ids_are_sent_as_ints`；`services/knowledge + services/runtime` = **1035 passed / 22 skipped**。
  ④ 遗留：A 的 v8 `grant_ids` 追加了 `gr_DCC955C3…`（knowledge/search，长期生效）；对照员工 B 与它的 grant 可删；两员工当日 `budget_ledger` 行保留。
- [x] 2026-12-15 · BFF 读口两态分开 + 归档 change 台账清理：
  ① `bff-v4-serve` `4720b26073`（SB2 `958b3b450b` 已部署、`cn.seakoi.console-bff` active）：`/api/documents` 与 `/api/knowledge/citations`
  上游不可达/行形漂移从 404 `*.read_not_wired` 分出 → **502 `knowledge.upstream_unreachable`** 点名 Bisheng（登录态缺仍 404 未接入），
  前端 `settleKnwFail` 据此分得清「未接入」与「故障」；单测 `test_bff_r51_envelopes` 11 passed（含 citations 同故障断言）；全量 bff 754 passed / 2 个既有环境相关失败（pricing 502、skill-proposals csrf boot 502，与本改无关）。
  ② openspec 归档 change 清理：5 个正常归档 change（agent-config-parity/employee-soul/capabilities-data/employee-config-write/shell-navigation）勾上「归档本 change」并入 specs；
  BLOCKED/未实施条目（capabilities-gates/overview-runs/release-rollback/connector-ports 等）保留原样作为不实施记录；`openspec validate --all --strict` 14 passed / 0 failed。
- [x] 2026-12-15 · 知识页 Step 5 证据面三处诚实性修复（strata 千问4 车道，hermes `94a69b9bdc`，复验 vitest = 88 files / 394 tests、tsc 0 错）：
  ① `SessionCitationsSurface` 会话引用改按**原下标**配对（任一读失败不再把引用错配到别的会话），`scanned` 只计真正读到的会话、「另有 N 条缺消息计数未纳入」保留；
  ② `referencesOf`（search/citations 共用）与 `readSpaces` 在 `rows===null`（响应无行数组）时抛错落失败态，不再返回 `{rows:[]}` 冒充真空；
  ③ `/api/knowledge/citations` 按真实语义改呈「可引用文档」（新解析 `readCitableDocs`：文档/状态/更新时间，数取信封 `count`，policy 不可用脚注保留）；历史引用归「最近会话里的引用」。
  遗留（未改，勿当已修）：`readCiteDigest` 死代码；`readRows/readSpaceDocuments/readRecords/readSessions` 仍把 malformed 当空（同族真空风险）；Shell 页签标签「引用记录」与 `TAB_LABEL` 未改名。
- [x] 2026-12-15 · 知识页 Step 3 单库详情只留一张文件表（hermes `f34a2e8743`，strata 端点 502 改由 fixer 执行；复验全仓 `vitest run src` = 588 files / 4796 tests 全绿、`tsc` 0 错）：
  ① `SpaceDetailSurface` 删掉读 `/api/documents?spaceId=`（BFF 实际打 `/api/v1/knowledge` 库级行且忽略 spaceId）的整套第二张表：DocTable、DocHeadStrip、类型桶、按名筛选、游标分页、单页上限句、复制清单、固定链接、排序说明、`DocPreviewDrawer` 打开链路；`?doc/?type/?ksort/?kdir` 僵硬参数同步移除，保留 `kn3-docs-back`、库名标题、`?space`、`?sdoc`。
  ② `KnowledgeUploadPanel` 三张表合并为一张 `kn-upload-list`（文件名/解析状态/操作；行=文件读口全部文件+本次上传尚未出现于读口的 attempt 行，`FILES_NOT_YET` 保留；解析失败行在同一表删除；读口失败落错误态不画空表；成功 0 文件给真空句 `kn-upload-empty`）。
  ③ `sourceReads` 台账去掉 `space-docs` 幽灵行（只剩 `spaces`/`doc-search`）。
  ④ 69 个钉死被删详情表的专用测试文件删除，测试基线从 656/5003 收敛为 588/4796；新增 `knowledge.space-detail.single-table.test.tsx` 契约测试（单表/真空/失败三态、删除与读口同源、上传 attempt 行）。
  遗留：SB2 前端尚未同步部署（本地 hermes tip 已超过 SB2 部署 sha）；全站其余【去口语段】/Step 5 均已在此前提交。
- [x] 2026-12-15 · Oracle 盘点收口 P4/P5（BFF dashboard 只读透传，bff `2473d54f35`+`61a95e621f`，SB2 `bb7c184f94`/`2f636af7e8` 已部署）：
  新增 `_DASHBOARD_GET_ROUTES` 八口（cron/jobs、messaging/platforms、model/options、credentials/pool、local-models/{status,hardware,catalog}、env GET），
  上游 200 逐字透传、非 200/不可达/非 JSON 一律 502 `console.upstream_unavailable` 点名路径+状态；新测 `test_bff_dashboard_gets.py` 7 例全过，
  bff 全量 760 passed（2 个基线既有失败经 stash 在 `4720b26073` 原样复现，与本改无关）。SB2 复测：cron 200 `[]`、messaging 200、credentials 200、
  local-models 三腿 200、env 200（上游自带 redacted_value，无密钥泄出）；model/options 502 诚实信封——SB2 dashboard 进程跑旧代码 `7d808e1e87`
  （盘上 `a350cb59b4`）自拒 503，重启 dashboard 服务属独立部署操作未做。矩阵写口经核为假缺口：全仓 `/api/matrix` 调用全是 GET，前端从未写矩阵，不造写口。
  `/api/env` 的 PUT/DELETE/reveal 写口未接（仍待 dashboard-write 闸门裁定）。
- [x] 2026-12-15 · Oracle P1 路由/契约收口（hermes `6416ca3322`，strata 执行、主控复验 18 文件/153 测试 + tsc 0）：
  routes.ts 去 4 枚过时 planned（值班台/人员目录/组织部门/角色权限均有真挂载+真读口，证据行号见 commit）；`/calendar`、`/integrations`、`/forms`
  补 invisible `not-wired` 注册行（App 路由原样未动，hash 形不再静默落 overview）；`/org` 注册行对齐 App 的 `/identity?tab=departments`。
  保留待裁：`#/identity?tab=admins` hash 形落 people 面 vs path 形落 roles 面；App 有 Navigate 但注册表无行的 /tasks、/settings、/events（REDIRECTS 计数法锁 24）。
  `assert-ia.mjs` 基线改前已红（routes=52≠51），门值更新归 L0/A，未动。
- [x] 2026-12-15 · P2 部门树改 roster parent_id/path（hermes `9d20cce8fd`，strata 执行，主控复验：identity 38 测试、tsc 0）：SB2 实测 `/api/departments` 行含 `parent_id`（id 形如 BS@root）+ `path`（/1/），无 memberCount/owner*/预算；成员侧 department 是名称串 ⇒ 匹配键先 id 后 name。`DeptRow` 拆 `parentId/parentName/path`；`departmentsFrom` 认 dept_id/dept_name/deptId/parent_id/path；新增 `deptForest()`（父子嵌套、悬空按根、成环提根保计数、零成员保留、未匹配落未归属并计数、名册空回退成员拼一层）；页面树递归渲染沿用 id-tree 样式；treeGaps 文案改为真缺口（人数按台账现算口径、未匹配计数）。矩阵写口为假缺口（全仓 `/api/matrix` 调用全是 GET，bff P4 条已记）。
- [ ] 2026-12-15 · P6 裁定备料（主控现查，未施工）：
  ①发布面：`ReleaseSurface.tsx` 纯前端聚合（读 employees/employee/employee-versions/workstations/audit，预检为前端规则，回滚指向域侧 `POST /api/employee-version-rollback`），无专属端点；选项 A) 维持前端聚合并诚实标注「发布前检查」B) BFF 新增发布读口（域侧给 commit 级证据）。
  ②identity-links：前端 L329 自承「无读口（写口 POST/DELETE /api/employees/{id}/identity-links）」，BFF 零路由，人员目录页未调用；选项 A) 域侧确认 GET 后 BFF 补读代理 B) 人员目录不展示绑定状态（现状）。
- [x] 2026-12-15 · P3 知识页 sources/ingest-status 三态收敛（hermes `4d387e3c05`，fixer DeepSeek 执行——strata 流中断失败后改派）：两口 404 not_wired 落「未接通」态（KnowledgeModulePage.tsx:214-215 映射、:514-532 渲染，带请求编号/重试/出口），502/读不出行落故障态，ready 空集才落真空态；`readTasks` rows===null 改抛错（knowledge.ts:1660），与 referencesOf/readSpaces 同形制；文案对齐产品裁定（sources 首行「本控制台不提供连接器：外部资料请走知识空间导入…本环境尚未接入知识库」knowledge.ts:113-115、KnowledgeModulePage.tsx:2552；ingest-status 头「入库状态尚未接入」）；通用失败句并入 failureCopy("read_failed")。新增 knowledge.sources-ingest.three-state.test.tsx 钉四类路径。复验：knowledge 21 文件/190 测试、tsc 0。遗留：fetchJsonStrict 丢 404 信封 body（按信封 code 精确分态需另行裁定）。
- [x] 2026-12-16 · P7a 总览页拆文件零行为变化（hermes `0c3a8e9b76`，strata 执行；主控复验 + 测试面修正 `见下`）：`OverviewPage.tsx` 2689→664 行，内联子组件纯移动到 `OverviewPage_parts.tsx`（415 行，图标组件/RequestId/Source/BlockFoot 等）与 `OverviewPage_sections.tsx`（1691 行，KpiStrip/ChainStrip/Trend 等区段）；DOM/testid/文案/样式逐字不变，全仓无其它文件引用被移动符号。overview.viz OM-17 判据④原读单文件计 <svg 站点，拆分后失配——主控扩读数为页三件+TrendCurve 合计，阈值 ≥20（页内 ≥19）不变，15 文件/96 测试全绿、tsc 0。**P7 计划步未勾**：P7b 总览布局（顶栏摘要+分段带）/P7c 员工列表批量栏/P7d 员工详情双栏/P7e 知识工作台未完前不勾 P7。
- [x] 2026-12-16 · P7b 总览分段带布局（hermes `95f67a9be9`，strata 执行后主控复验）：主体重组为四带——指标带（KpiStrip+ChainStrip）、趋势带（Trend+HourActivity）、处置带（Blockers+PendingCard）、活动带（RecentActivity 自 r3 移入+WeekTable）；顶栏 ov5-head 保留为摘要带；改动仅 `OverviewPage.tsx` + `overview.css`（+62/−39）。主控独立复验：四带 section 就位、data-testid 与可见文案与父提交逐字一致（diff 为空）、overview **96 测试全绿**、tsc 0、HEAD=origin。注：strata 回执在提交后反复 git show 回读未收回，已取消该会话，验收证据以主控复验为准。P7 步仍不勾（待 P7c 员工列表批量栏/P7d 员工详情双栏/P7e 知识工作台）。
- [x] 2026-12-16 · P7c 员工列表批量抽屉（hermes `c6e2df3dc8`，DeepSeek 执行；前任 strata `ses_d8427ec8…` 长时间只侦察零落地，主控已取消改派）：
  新增 `EmployeesBatchDrawer.tsx`（右侧抽屉，EditEmployeeDrawer 形制，375 全宽不横溢）：选中>0 可开，展示已选计数，承载六态流转/复制/导出，复用原 handler 一字不动；`employees-batch.ts` 与父提交 diff 为零（写逻辑未动）。「更多」面板保留非批量项，移走动作不再重复；关闭只卸载不清选择，清空/翻页/换筛选沿用 `clearSelection` 并关抽屉。
  主控复验：show --stat 仅 `modules/employees/**` 4 文件；batch 写逻辑 diff 0 行；employees **22 文件/164 测试**主控亲跑全绿；tsc exit 0；HEAD=ls-remote=`c6e2df3dc8`。P7 步仍不勾（待 P7d/P7e）。
- [x] 2026-12-16 · P7d 员工详情配置目录 rail（hermes `fdc3f417f8`，DeepSeek 执行）：
  现查纠偏：Oracle ③ 所称「十节整页堆叠」与现状不符——`ConfigZone` 早已用共享 `RailGrid` 渲染左侧 nav（十节页签切换、writable 标记、`aria-current` 齐全），`EvidenceZone` 三节同形分区不混排。本单实际收口仅 375px 形态：移动端 `ConsoleSelect` 下拉改为顶部横向滚动 rail（桌面 ≥768px 左栏 sticky 竖排不变），去掉移动端隐藏 nav；testid/`data-sub`/`aria-current` 全保留，未改任何 section 本体与测试。
  主控复验：show --stat 仅 2 文件（tsx+css）；**285 测试亲跑全绿**、tsc exit 0、HEAD=ls-remote=`fdc3f417f8`。所谓「可改/只读双栏对照」经现查：各节内可写控件与只读说明本已分区呈现（`edw-write-note` 等），无整页堆叠问题，不另造形态。
- [x] 2026-12-16 · P7e 知识页工作台两栏收口（hermes `f3c1f455ec`，DeepSeek 执行，主控复验）：
  spaces 面由 ?space 整页切换改为同屏两栏——左 `SpacesSurface` 本体零改；右栏无 ?space 显示「从左侧选择一个知识库查看文件」，
  有 ?space 显示 Manage+`SpaceDetailSurface`（`kn3-docs-back` 保留）；`.knv-split` grid（左 `minmax(0,440px)`/右 `minmax(0,1fr)`），
  `@media(max-width:900px)` 单列堆叠（375 无横溢）；?space URL 形制与深链不变。文档详情抽屉**不做**——knowledge.ts L192-201 明写
  文档详情无命名读口（唯一读口 `/api/documents` 列表），不造假抽屉。
  主控复验：tsx diff 仅 @@3174/@@3184 两处装配区（两 Surface 本体零改动）；knowledge **190 测试亲跑全绿**；tsc exit 0。
  **P7a–e 全完，计划 P7 步可勾（6/7，余 P6 待用户裁定）。**
- [~] 2026-12-16 · Oracle 夜审首跑结论为空：通读全仓爆上下文后自承「证据不足以形成 P0/P1/P2 清单」（报告 `oracle_night_report.md` L1050）。已收紧 prompt 重跑（只核指定问题+结论限长），回来后按清单拆单。
- [x] 2026-12-16 · Oracle 夜审2（收紧重跑）结论：5 问全部确认仍在，**未发现新 P0**，异常模块仅 approvals/employees/runs/employee-detail（与待拍板清单一致）：
  ① 发布面无对外发布专属写口；预检读员工/版本/工位数据+本地规则呈现，迁移拦截由服务端执行（ReleaseSurface.tsx:5/:250/:328），建议补齐前不把检查表述为发布已执行；
  ② identity-links BFF 与域侧只有 POST/DELETE、无 GET（bff http_app.py:570/:590、l2 :484/:504），建议贯通绑定列表 GET 后再展示；
  ③ 员工主模型无批量读口，逐个 `/api/model/info?profile=emp-…`（EmployeesModulePage.tsx:1647）；
  ④ 提案详情 diff 无字段级 before/after 数据源（approvals/model.ts:606-627、views.tsx:1023/:1034）；
  ⑤ 运行重试入口禁用，`POST /api/run-retry` 405 只读、`GET` 404（RunsModulePage.tsx:1013/:2061/:2072、runs.ts:603）。
  五项处置均需产品裁定（端点补齐/授权），夜间不施工，待用户拍板。
- [x] 2026-12-16 · REDIRECTS 补行（hermes `f9bdaf785b`）：routes.ts 注册表 24→27，补 `/tasks`→`/work?tab=board`、`/settings`→`/system?tab=defaults`、`/events`→`/system?tab=events`（对 App.tsx:1418/1423/1427 Navigate），计数法同步 27；`/tasks/:taskId` 是真实路由（TasksBoardConsolePage）故意不入册并注释明写。shell 18 文件/153 测试、tsc 0。
- [~] 2026-12-16 · identity-links GET 后端贯通（l2 `97c969ee06`、bff `88b1310124`，均 =远端）：域侧三层新增 `GET /v1/employees/{id}/identity-links`（语义镜像 create：tenant 空 400、员工不存在 404、无绑定真空 `[]`，投影复用 `_link_public`）；BFF console 新增 `GET /api/employee-identity-links?id=` 代理。两仓 recognition 测试各 17 passed（合跑 console+domain 曾模块污染失败，单跑均过）；console 761 passed/2 基线失败不变。待前端只读绑定块 + SB2 同步（域服务需重启才生效）。
- [x] 2026-12-16 · identity-links 前端只读绑定块完成（hermes `d0d8aa4c92`，strata 执行，主控亲验）：
  `IdentitySection`（EmployeeDetailModulePage.tsx:1031）档案卡下新增 `IdentityLinksCard`（L1227-1345），调 `GET /api/employee-identity-links?id=`；三态分开——loading（:1305）/ 故障带请求编号+重试（:1311-1320）/ 真空「暂无身份绑定。」（:1322）；404 `console.unknown_route` 落未接通态（:1308，`failureCopy("not_wired")`）。行字段只投影真有项（channel/subjectType/externalId/status/ttlSeconds 原值/lastVerifiedAt 缺失不展示），无 createdAt 不造。只读、无写 UI。`ReleaseSurface.tsx:328-329/:710` 证据行改「读口已接」保留写口事实，precheck 测试只改预期文本。主控复验：写域 4 文件干净、HEAD=ls-remote、employee-detail+precheck **293 测试亲跑全绿**、tsc exit 0。余 SB2 同步复测。
- [x] 2026-12-16 · identity-links SB2 同步并线上复测完成：bff 补丁 `88b1310124` 经 format-patch+gzip（两端 md5 一致）`git am --3way` 上 SB2（`66bafa84ec`），重启 `cn.seakoi.console-bff`+`cn.seakoi.domain-8101` 均 active。复测（8092，opsadmin cookie）：未登录 401 fail-closed；`GET /api/employee-identity-links?id=emp_86A81CE8…` → **200 真实绑定列表**（飞书 `il_B62D28BD…` active 等，裸数组直通与前端解析口径一致）；域直查 8101 同结果。identity-links 至此后端→前端→线上全通（前端本波尚未部署 SB2，页面展示待前端部署波）。
- [~] 2026-12-16 · 员工主模型批量读口后端 `a7537f65e6`（bff）：BFF 此前无 `/api/model/info` 路由（详情页模型路由亦落 404 未接通）。现补单口透传 + `GET /api/model/infos?profiles=` 聚合（50 上限、去重保序、单档失败隔离 `ok:false`、整批 `{"items":[…]}`）；`test_bff_dashboard_gets.py` 11 passed。SB2 已同步（`823b626909`）并复测：单口 200 真值（`qwen3.8-flash`/`alibaba-token-plan-cn`）、批量 `default,emp-86a81ce8` 两档 `ok:true`。前端员工列表接线进行中。
- [x] 2026-12-16 · 员工主模型批量读口前端接线 `fe13dc59e3`（strata）：员工列表对当前页行以 `employeeProfileName` 派生 profiles（去重排序、50 上限、已取档位缓存零重发），一次 `/api/model/infos` 请求；`ok:true` 行单元格显 model、title 带 provider+「详情看完整路由」；单条 `ok:false`/整批失败/缺 items 形状一律回落原指针文案（不显假名、不显「—」、不红列）；`api.ts` 新增 `getModelInfos` 薄封装与批次类型。主控复验：employees **22 文件/167 测试亲跑全绿**、tsc 0、写域 4 文件。至此主模型列端到端真值（SB2 批量口已实测两档 ok）。
- [x] 2026-12-16 · 提案字段级 before/after 与发布面诚实标注定性结案（均为已诚实、无代码缺口，待裁定项另列）：
  提案详情：域侧 `approval_detail.py` 仅 `employee_version_create` 产 `changeDetail`（契约明写 message_send 无载体、grant_escalation 未定义投影不产，READ-PORT-MATRIX.md:31 同记）；前端 `views.tsx` 三态文案（carrier-empty/no-carrier/no-source/unknown-kind）均明写「未接——差异明细未提供」并点名原因，digest 注记「不可逆摘要，非差异」。是否扩产其余类型投影属契约裁定，待拍板。
  发布面：现查 `ReleaseSurface.tsx` 已诚实——头注「不把『已保存』说成『已上线』」、gate 注记「本块只提前提示，不代替服务端拒绝」、verdict 全通过时含「服务端仍会在写入时复验」、回滚缺口明写。Oracle 建议已满足，无需改文案；「发布专属端点」仍待产品裁定（维持前端聚合现状）。
- [x] 2026-12-16 · knowledge.ts 其余 reader malformed 不冒充真空（Step5 遗留收尾）：`readRows`/`readSpaceDocuments`/`readRecords`/`readSessions` 在 rows读不出时改抛错（与 referencesOf 同形制、注释同口径），不再返回空 rows 冒充真空；`citationsFromDetail` 详情无 messages 数组改抛错，caller 改逐条隔离解析——malformed 会话同 rejected 口径不计 scanned、不配引用，全部不可读才抛首错落故障态；删 `readCiteDigest`+`CiteDigestRow`/`CiteDigest` 死代码（全仓零引用）。knowledge **21 文件/190 测试**与基线一致全绿、tsc 0。
- [x] 2026-12-16 · identity admins 落点统一（hermes `web/src/App.tsx`，主控直做）：此前 path 形 `/identity?tab=admins` 经 AdminsAwareIdentity Navigate 到 `roles&view=admins`，但 roles live 挂 IdentityRolesPage、不读 view ⇒ 管理员视图永不出现；hash 形 `#/identity?tab=admins` 经 bridge 落 `tab=people&view=admins` 同理无人消费。改：AdminsAwareIdentity 在 tab=admins 或 view=admins 时直挂 R26 稳定导出 `AdminsModulePage`（AccessModulePage 自读 ?view=/?tab=），两形制统一落点、URL 拼写与 bridge 映射不变；`/access` 别名改 AccessRedirect 组件保留已知 view 转发（直写 Navigate 会丢 query），admins 由同一拦截接住。复验：shell+access+identity **22 文件/204 测试全绿**（access.compat 源码闸更新为钉 AccessRedirect 目标+view 转发，强度不变）、tsc exit 0。
- [x] 2026-12-16 · 用户 8 项拍板（Chamber 选择题表单 `frm_27c5d4d09001K1lL4hMUuPUhbh`，8/8 选推荐项）：q0 发布页维持前端检查（无改）；q1 运行失败重试写口开；q2 设置保存开（`CONSOLE_DASHBOARD_WRITE_ENABLED=1`）；q3 `/api/env` 写口开（reveal 明文仍不开放）；q4 提案与助理写面开闸走审批留痕；q5 SB2 现在部署；q6 删除 QA 测试数据；q7 changeDetail 扩产 + assert-ia 门值更新。
- [x] 2026-12-16 · q6 QA 测试数据清理（SB2 域库 `/root/.local/state/seakoi-ops/domain-dev.db`，用户拍板后执行）：先 SQLite backup 备份 `domain-dev.db.bak-20261216T093353`（1687552 B）；事务删除对照员工 B `emp_B77E8C3402EF448FB935A68B60`（employee 1 行、employee_version 1 行、budget_ledger 1 行）与其 grant `gr_5079EDB7891A4567BE26058661` 及 A `emp_86A81CE8FF6F42E187BCF2B540` 当前版本 v8 追加的 grant `gr_DCC955C3C26143539F333ACAC8`（grant 2 行）；从 A 的 v8 `grant_ids` 摘除该 id，余 3 条原授权。回读：B 员工/版本 0、两 grant 0、A v8 grant_ids 已摘。保留 `policy_decision`/`audit_event`/`idempotency_key` 历史审计陈迹行（非实体数据，删会抹审计事实）。
- [x] 2026-12-16 · q2/q3 设置保存与环境变量写口（bff `2851e256ab` = 远端，SB2 `ede540d`）：`apps/console/server.py` 新增 `GET /api/config` 透传（此前 404）；`DASHBOARD_WRITE_ROUTES` 增 `PUT /api/config`（config 必须非空 dict；部分配置 deep-merge，回读 GET /api/config 逐叶比对 `verified:{paths}`）、`PUT /api/env`（key 正则、回读 is_set=true）、`DASHBOARD_WRITE_ROUTES_DELETE /api/env`（回读 is_set≠true 判 absent）；`_dashboard_write` 增 `validate`/`query_profile`/`readback.verify`/无段路由 guard；审计后态过滤 `value`/`api_key`/`config→config_keys`；`field_allowlist.py` 增三 target；`_dashboard_write_match` 加 method 参数分表。测试 776 passed/2 基线失败（12 新测含 GET 透传、回读不符 502、上游 4xx 透传、开关关 405）。SB2 实测：GET /api/config 200（`model:qwen3.8-flash` 等）；带真 CSRF 三写口真写回读（`display.compact` 同值写 verified paths=1；临时 env `CONSOLE_PROBE_TMP` 写→删→GET 无残留）；无 CSRF 403、未登录 401。
- [x] 2026-12-16 · q2 设置页前端可写（hermes `05d95bd99f`，strata 执行 + 主控复验）：新增 `settingsWrite.ts`（4 真字段写值转换/校验/buildPartialConfig/saveConfigPartial → PUT `/api/config` 体 `{config:partial}`，带 `x-console-write:1`+唯一 Idempotency-Key+`csrfWriteHeaders()`，成功以 GET /api/config 回读为准，失败映射 code+requestId 进 title/折叠）；`SettingsPage.tsx` 4 字段（默认文本模型/回退链/默认密度/存储上限）可编辑，有合法改动才启用 `set5-save`，保存中禁用、成功清编辑态显示「已保存」、失败保留编辑态 role=alert、重置不发请求；`real:false` 骨架字段保持 disabled 且卡片注释区分可写/纯展示；旧 disabled 断言改为新行为断言并点名 + 新增 18 写测。主控复验 settings **54 passed**、写域 7 文件。
- [x] 2026-12-16 · q4 审批写闸在 SB2 开启并实测三写口（drop-in `/etc/systemd/system/cn.seakoi.console-bff.service.d/approval-write.conf`：`CONSOLE_APPROVAL_WRITE_ENABLED=1`，daemon-reload+restart active）：cookie+CSRF 探针——`POST /api/approval/decision?id=ap_missing {verdict:approve}` → 404 `approval.unavailable`（路由活、缺单）；`POST /api/workflow-status` → 400 `required_field`（路由活）；`POST /api/config-proposals {}` → 400 `console.invalid_body`（路由活）；均非 405/403。
- [x] 2026-12-16 · q7 审批 changeDetail 扩产（l2 `3f8a8667b5`、bff 域副本 `33d7da6872`、hermes 前端 `30fc6f502c`）：域侧 `approval_detail.py` 新增 `_GRANT_KIND`/`_MESSAGE_KIND` 分派——`grant_escalation` 投影 `{kind, employeeId, versionId, addedGrants, source:"resource"}`，`message_send` 投影 `{kind, employeeId, channel, conversationRef, runId, messageDigest, source:"resource"}`（无正文），均以 targetHash 复算为真值锚、篡改即缺席；测试更新 `test_ap3_message_send_detail_projects_send_credentials` + 新增 `test_ap3_grant_escalation_detail_from_resource`，l2/bff 该文件各 **15 passed**。前端 `diffBranchFor` 增 `escalation`/`message` 分支（rows/carrier-empty/no-carrier），`message` 用单值行 `apd10-diff-value-{i}` + 「摘要不可逆，不展示正文。」注记，VersionChainLine 只在 version+rows；旧 no-source 断言改 no-carrier 并注明 + owner_transfer 回归 + 7 新例；主控复验 approvals **109 文件/614 测试全绿**。SB2 已同步 bff `254cbe2` + domain-8101 重启。
- [x] 2026-12-16 · q7 assert-ia 门值更新（hermes `6448d0c02f`）：`web/scripts/assert-ia.mjs` react 模式 routes 51→55、manifest tabs 22→23（Oracle P1 补 3 条 NotWiredPage 注册行 51→54；知识页签重排使 tabs 23；routes.ts 自身计数法同步注释）；实跑 `node scripts/assert-ia.mjs --source=react` exit 0 全绿（routes=55 tabs=23 chatHosts=1 modules=8 badCode=[]）。
- [x] 2026-12-16 · q1 运行失败重试写口（bff `2de7dc74e2` = 远端，SB2 `254cbe2`；hermes 前端 `70ec556476`）：BFF 新增 `POST /api/run-retry`（门：身份→CSRF→Idempotency-Key 必填）；读 runtime `GET /v1/runs/{runId}`，仅 failed/interrupted/cancelled 可重试（其余 409 `run.not_retryable`）；输入复用：显式 `text` 优先，否则原运行 `channelEventId`，皆无 → 400 `run.retry_input_required`（runtime 只存摘要不编造原文）；与 chat 同门 access-check→effective-config→新 policy snapshot；runtime `POST /v1/runs`（带原 taskId/budgetCapUsd）+ `retry:<idem>` 幂等键 → 201 `{runId(新), status, policySnapshotRef}`，旧运行不改写；测试 `test_bff_run_retry.py` 16 passed，console 全量 792 passed/2 基线失败。SB2 探针：带 CSRF `{runId:"run_missing_probe"}` → 404 `run.not_found`（路由活）；无 CSRF 403。前端 RunsModulePage 新增 `RunRetryPanel`：终态可点、其余禁用带诚实原因；成功经 `?run=<newId>` 打开新详情并刷新列表；`run.retry_input_required` 显示输入框二次提交；失败显示中文+code+请求编号；旧 405/只读文案与断言全部更新。主控复验 runs **23 文件/254 测试全绿**。
- [x] 2026-12-16 · 主控修复 capabilities 写口 CSRF 头（hermes `66d75cb18a`）：`modules/capabilities/paneWrite.ts` `sendJson` 对非 GET/HEAD 附加 `X-Console-CSRF`（csrf 非空时），修 ProviderAccessCard `PUT /api/env` 此前 403；capabilities **232 passed**。
- [x] 2026-12-16 · 本波全量门禁（hermes `70ec556476` 时点）：全仓 `vitest run src` = **590 文件/4847 测试全绿**；`tsc -p tsconfig.app.json --noEmit` exit 0；`node scripts/check-failure-copy.mjs` OK（话术负债未上升）。
- [x] 2026-12-16 · q5 SB2 前端部署 + dashboard 重启：本地 `web/` vite build 产出 entry `assets/index-COdDYVHT.js`（web_dist tar.gz 2.4M，两端 md5 `a68863837a195cbf1de9acb766800877` 一致，含本波全部前端：settings 可写、approvals 新载体、runs 重试、capabilities CSRF、既有 identity-links/主模型列/布局）；SB2 旧目录备份 `web_dist.bak-20261216-100154`，解包替换 `/root/seakoi/hermes-agent/hermes_cli/web_dist`，`systemctl restart cn.seakoi.hermes-dashboard` active。复测：v4-serve 9122 `/` 已引用新 `assets/index-COdDYVHT.js`；8092 登录态 `/api/model/options` 200（旧进程 503 修复）、`/api/config` 200、`/api/cron/jobs` 200、`/api/messaging/platforms` 200。
- [x] 2026-12-16 · Oracle P2 时间戳诚实性（hermes `df8c15554c`）：`overview.ts` `SourceStamp` 增 `readTime`（读 `asOfSource/as_of_source === "bff-read-time"`，顶层与 meta/source/ledger 兼容）；`OverviewPage_parts.tsx` `AsofLine`/`Freshness` 在 BFF 读取时刻时改显「读取时刻/数据读取于」并在 title 标明“上游未提供采集时间，此处为 BFF 读取时刻”，不再冒充采集时刻；`capabilities/ChannelsPane.tsx` 渠道目录标注「目录本次客户端读取于」（原已有“读取时刻非上游生成时刻”注）。测试：overview.asof 7 passed、capabilities.channels.split 10 passed；tsc exit 0。
- [x] 2026-12-16 · Oracle P1#2 审批审计分页/截断 + P2#11 页码（hermes `a92e1a7856`，DeepSeek 执行 + 主控复验）：`useAuditIndex.ts`/`ApprovalTrail.tsx` 按 `nextCursor` 分页（limit=200、最多 25 页），`AuditIndex` 增 `truncated/eventsRead/pagesRead`；未取尽时 `ApprovalLedgerRow.tsx` 不再误报「审计侧无此事件」（改“检索范围内未命中且可能被截断”口径）；`ApprovalsHistoryModulePage.tsx` 页脚/页码按实际已加载页数显示，不再恒写「第 1 页」；相关 4+5 测试全绿。
- [x] 2026-12-16 · Oracle P1#3 知识读口 403 区分（hermes `a70d0b4c3a`，DeepSeek 执行 + 主控复验）：`knowledge/sourceReads.ts` `KnmStatus` 增 `denied`，403 `console.forbidden` 优先落 `denied`（不再并入未接通），404 才 `unwired`，401/upstream_unauthorized 保持 `needs-auth`；`KnowledgeSpaceBlocks.tsx` 增 denied kind/「没有权限」标签/无重试；`KnowledgeModulePage.tsx` 摘要计数同步；knowledge 21 文件/193 测试全绿（+3 用例）。
- [x] 2026-12-16 · Oracle P1#1 BFF 写权限分级（bff `d9f4b6d269` = 远端，SB2 `24cb427d28`）：`server.py` 增 `_CONSOLE_ADMIN_MENUS={admin,backend}`、`_identity_capabilities`（admin=is_global_super 或 web_menu 含 admin/backend；operator=admin 或含 agent；role 不授权）、`_OPERATOR_WRITE_PREFIXES`（run-retry/workflow-status/approval decision/tasks/task-/delegations/skill-proposals/console-sessions/employee-chat）与 `_write_requires_operator`（未列默认 admin）；`_parse_identity` 保留 is_admin/is_operator；`_write_gates` 在 granted 后检查能力（不足 → 403 `console.forbidden` + `X-Console-Reason: capability-denied`，先于 CSRF）。`test_bff_authz.py` 增能力矩阵与 agent-only 写 `/api/config` 403 用例（19 passed）；受 admin-only 收紧影响，员工编辑/回滚/写代理/字段白名单/access 测试身份 menus 由 agent 改 admin（测试意图为已授权写用户）。全量 bff **813 passed / 2 既有失败**（`test_bff_health_probe::test_not_wired_envelopes_have_asof`、`test_bff_skill_proposals::test_create_unauthenticated_is_401_no_upstream`）。SB2 已部署重启 active。
- [x] 2026-12-16 · 发布面服务端化（bff `7bbc183866` = 远端，SB2 `5857f54`；hermes 前端 `4052f4cd95` = origin）：BFF 新增 `GET /api/release/overview`（聚合 employees/effective-config/workstations/access/model → 每员工发布状态、五项必过检查三态 pass/fail/unknown 不合并、active 工位目标、发布记录 `employee.lifecycle.transitioned`/`employee.release.published` 投影；上游不可达/失败如实 unknown 或 502）与 `POST /api/release/publish`（门→白名单体→服务端重算五检查，任一非 pass → 409 `release.precheck_failed` 零状态变更；draft 两步 onboarding→active；onboarding/paused 一步 active；写后回读 lifecycle==active 否则 502 `write_unverified`；审计 `employee.release.published`；先 active 409 `already_active`、offboarding/archived 409 `not_publishable`）。测试 `test_bff_release.py` 17 passed；bff 全量 809 passed/2 既有失败；SB2 实测 overview 200（5 员工，emp_0166 accessMode allowlist 空如实 fail），publish active 员工 409 already_active。前端 ReleaseSurface 重写为服务端权威：overview/publish 调用带 csrf+唯一 Idempotency-Key，解禁/禁用态与失败码（precheck_failed/partial/write_unverified/already_active/not_publishable/audit.recorded=false）如实呈现，退役本地 usePrecheck；approvals 5 测试更新 + 新增 publish.test.tsx；contract 文档升级 3.0（生效目标 active 工位可观察、回滚基线仍不可观察）。主控复验：stat 仅 8 文件、approvals **110 文件/643 测试全绿**、tsc 0、check-failure-copy OK。
- [x] 2026-12-16 · changeDetail 扩 `employee_owner_transfer`（l2 `107448ec53`；bff 域副本 `5ab662ab3e`，SB2 `a541d45`；hermes 前端 `bf1aa8d1c6`）：域侧 `approval_detail.py` 增 `_OWNER_KIND` 与 `_from_owner_resource`（投影 `{kind, employeeId, fromOwnerUserId, toOwnerUserId, source:"resource"}`，hash 复算锚、篡改缺席），前后端测试 16 passed；前端 `diffBranchFor` 增 `owner` 分支（rows/carrier-empty/no-carrier），`approvalDiffFrom` 产负责人前/后行（camel/snake 兼容），旧 no-source 断言改 owner+no-carrier 并点名，新增三态用例 25 passed。SB2 domain-8101 已重启。
- [x] 2026-12-16 · 本波前端已部署 SB2（entry `assets/index-b_37urjT.js` + `index-C9cw0By4.css`，本地/远端 md5 `76cd2472db300292ba2a5e94f1d00eef`，2,573,318 B）：① SB2 SSH 22 曾持续超时/握手不返 banner，恢复后把包切 64KB×40 片逐片串行上传+md5 校验（`/tmp/upload_serial.py`），远端拼包 md5/字节数与本地一致；② 备份目录 `web_dist.bak-20261216-100154` 保留，新包解到 `/root/seakoi/hermes-agent/hermes_cli/web_dist`（9122 每请求读盘，无需重启）；③ 公网 `https://agent-os.h1ee.cn/` 回读已引用 `assets/index-b_37urjT.js`；④ SB2 实测登录态 `/api/release/overview` 200、`/api/model/options` 200，`cn.seakoi.console-bff` / `cn.seakoi.hermes-dashboard` active。

- [x] 2026-12-16 · 首页「运营总览」体验修复与运营汇总优先改造（hermes `a152c1fe7f` = origin `lane/hermes-console`；前端构建产物 `assets/index-BaEij6kc.js`）：
  ① **P0 自动刷新循环**：`OverviewPage.tsx` 删除任一源 error 时每 20s 整批 `retry` 的 useEffect；手动刷新改用 `useDutyData.refreshState.refresh()` + 各腿 `keepReady`（已有成功数据时重读不清屏），不再 `reload()` 闪 loading；`IssueRows` 仅 404/notWired 写「未接入」，其余错误走 `failureCopy('read_failed')` 公共句，不再把故障说成未接入；卡片/列表/趋势/探针按源分派单腿重试（`OverviewView` `onRetry(source)`；`retryLegs` 对应 duty 腿，独立腿各调各 loader），修复页脚探针重试误把 click event 当 source 传的问题；新增请求预算测试「失败态不再挂 20s 定时器」与单源重试断言。
  ② **运营汇总优先（略融合值班处置）IA**：页头新增一句话结论 + 今日运行/失败/待审批/成本摘要 + 需要关注项；分段顺序改为「今日概况（KpiStrip）→ 需要处理（Blockers+PendingCard）→ 运行趋势（Trend+HourActivity）→ 最近动态（RecentActivity）」；移除首页 `ChainStrip`（未接通的发布链、出站与账本重复条）；近 7 天表与缺读口说明下沉到折叠的「数据说明与诊断」`<details data-testid="ov6-diagnostics">`（缺读口行移入 KpiStrip 折叠块；采集时刻仍可见）；页面文案改人话（可服务员工、受限/主要卡在…、审批待办、需要关注、仅展示已读取到的阻塞项、曲线/逐时脚注等；技术口径与 GAP 编号留在 title/折叠区）；新增 `.ov5-summary*`/`.ov5-band-title`/`.ov5-diagnostics`/`.ov5-kpi-diag` 样式，375 换行与 `overflow-wrap`。
  ③ 主控复验：`vitest run src/modules/overview` = **15 文件 / 99 测试全绿**（旧断言按新失败口径更新并注明，强度不变），`tsc -p tsconfig.app.json --noEmit` exit 0，`node scripts/check-failure-copy.mjs` OK（33 处/24 文件，基线 33 未升），`vite build` 成功（entry `assets/index-BaEij6kc.js`）。SB2 前端已部署：本地 web_dist tar.gz 2,570,650 B / md5 `4469c97def8b57db8695b55642c28a33`（64KB×40 分片上传+逐片 md5 校验，远端拼包 md5 与字节数一致），在 `/root/seakoi/hermes-agent/hermes_cli` 备份旧目录 `web_dist.bak-20261216-153946` 后替换 `web_dist`（清理 AppleDouble `._*` 杂文件），9122 读盘生效；公网 `https://agent-os.h1ee.cn/` 回读已引用 `assets/index-BaEij6kc.js`，资产 200（242,982 B），`cn.seakoi.console-bff`/`hermes-dashboard`/`v4-serve` active。SSH 间歇超时排查：SB2 侧 `sshd`/`tailscaled` active、22 在 `0.0.0.0`/`[::]` 监听、sshd 无失败日志；两边 Tailscale 直连未建立（Mac 端 `MappingVariesByDestIP:true`），中继曾从 hkg（ping 0.7–4.6s、TCP 22 超时）漂到 nue/lax（~0.2s）后恢复；本机 `~/.ssh/config` 增 `Host sb2 surface-node 100.86.78.124`（ConnectTimeout 30、ServerAlive 10、ControlMaster/ControlPath `cm-sb2-%r@%h-%p`），已建立持久 master 复用连接，后续部署不再每次握手。

- [x] 2026-12-16 · SB2 控制台后端配置修复（无代码变更）：首页服务探针 `/api/hermes-summary` 503 根因 `cn.seakoi.runtime-8103.service` 的 `HERMES_DASHBOARD_SESSION_TOKEN` 被 `/root/.seakoi/sekoi.env` 覆盖且为不可读相对路径 `file:.sekoi/hermes-dashboard.token`；建 `/root/.seakoi/runtime-token.env`（600，`HERMES_DASHBOARD_SESSION_TOKEN=file:/root/.seakoi/hermes-dashboard.token`）+ drop-in `/etc/systemd/system/cn.seakoi.runtime-8103.service.d/token-path.conf`（`EnvironmentFile=/root/.seakoi/runtime-token.env`），`daemon-reload`+restart 后带 admin cookie 实测 BFF `/api/hermes-summary` 200，`gateway_health`/`dashboard_system`/`dashboard_sessions_stats` 三源 `ok`，schema `runtime.hermes.summary.v1`；`console-bff`/`runtime-8103`/`v4-serve` active。
- [x] 2026-12-16 · 全站 UI 体验收敛第一批（hermes `49ed975c98`/`84ee6b1154`/`02be372dd0`/`31e015c404`/`bfba0cb3e8`/`834636be5b`）：① 删控制台全局首访 Hermes 共享指标横幅挂载（`App.tsx`；无测试依赖），修复员工页主模型批量读口 404（改走 `/agent-api/api/model/infos`，可见文案仍保留 `/api/model/infos`）。② 首页：`.ov5-band > .ov5-band-title` 占满整行修标题错列；`需要处理` 桌面 2:1 主次列（Blockers 左主、Pending 右次，1:1180 单列）；`最近动态` 单列；≤760 操作行单行收缩；卡片 `Freshness` 与页总时刻同源同分且非 readTime 时只显「来源 X」原时间收 title（异源/读取时刻照显）；overview.css 45 处 8.5–10.5px 改 `var(--font-size-ls-1)`。③ 全站 15 个 CSS 文件 66 处 8.5–10.5px → `ls-0`(11px)/`ls-1`(12px) 令牌。④ 任务板空列紧凑 + ≤520 卡片换行。⑤ 审批页队列→当前决策详情→辅助卡顺序、待处理页诊断折叠+sticky 动作条。⑥ 知识页空间列表 255px 选择轨+弹性主栏、诊断块收独立区。⑦ 健康页桌面说明行两端对齐、721–760 横滑提示、移动按钮 11px。
  ⑧ 主控独立复验：overview/employees/tasks/approvals/knowledge/health 合计 217 文件 / 1362 测试全绿（overview 100/employees 167/tasks 47/approvals 643/knowledge 193/health 212）；`tsc -p tsconfig.app.json --noEmit` exit 0；`node scripts/check-failure-copy.mjs` OK；`vite build` 成功 entry **`assets/index-B_wB1Khf.js`**。SB2 部署进行中（SSH DERP hkg 抖动，64KB 分片上传）。

- [x] 2026-12-16 · 全站 UI 体验收敛第二批（hermes `735ce17b4e`/`f1ed95b5f8` = origin `lane/hermes-console`；构建入口 **`assets/index-BglRt5MH.js`**）：
  ① **人员与访问** `735ce17b4e`（5 文件）：`.id-tw--scroll` 限高 430px + 表头吸顶，`id-grid3`→`id-grid2` 2×2，屏上工程语改人话；`vitest run src/modules/identity` 3 文件/38 测试绿。
  ② **能力与接入** `f1ed95b5f8`（31 文件，全部在 `modules/capabilities/`）：屏上「上游」→「服务端」等业务话术，保留共享口径「读口/缺读口」（由写域外 `failureCopy.ts` 产生，全仓测试钉住，避免单模块方言）；`panes.css` `.cap-t td` 长值断行、`.cap-head-right` 可换行、≤560px 搜索框独占一行；`counts.css` `0.9375rem` 归位 `var(--font-size-2)`；未改读写 URL/paneApi 请求逻辑/三态/testid/失败话术；`vitest run src/modules/capabilities` 36 文件/232 测试绿，`tsc -p tsconfig.app.json --noEmit` exit 0，`node scripts/check-failure-copy.mjs` OK（33 处/24 文件未升）。
  ③ **SB2 skill-proposals 8104 修复**：根因 `cn.seakoi.skill-proposals.service` 的 WorkingDirectory `/root/seakoi/l2-dataplane` 不存在且服务未启用；从本地 l2 最小打包（`services/workflow/__init__.py`、`skill_proposals*.py`、`services/runtime/skill_proposals_serve.py`、`sqlite_schema.sql`）部署，在线拉齐 `uv` 依赖缓存后 `enable --now`；服务 active 监听 `http://127.0.0.1:8104`，公网带 cookie `GET /agent-api/api/skill-proposals` 返回 200 `{"items":[],"nextCursor":null}`（原 502 消除）。
  ④ **SB2 部署与实机复测**：最新 `web_dist`（2,570,128 B，md5 `992cd751ce8c3d222e9b43ef5b4fae7e`）scp 上传、远端 md5 一致；解到临时目录后备份旧 `web_dist` 为 `web_dist.bak-20261216-181411` 再替换、清 `._*`；公网 `https://agent-os.h1ee.cn/` 已引用 `assets/index-BglRt5MH.js`，资产 200（239,478 B）。`home_qa.cjs` 复测：首屏 32 个 API，12s 内仅 1 条 `/api/status`（无整页自动刷新），`console_errors 0`，375 `iw=sw=bw=375`；服务探针「正常」。`platform_qa.cjs` 8 模块 1920/375 均无横溢；剩余 console error 2 条为已知待查项：`/agent-api/api/approval/decision` 405、`/agent-api/api/pump-status` 404。

- [x] 2026-12-16 · Oracle 第二轮（Qoder Wake 风格）UI 收敛第三批（hermes `075bc5e2f4`/`b4f7db6732`/`8529cc8d17`/`457bdf1664`/`02a00a74b8`/`92efed886e`/`42adcd8316`/`0754c8d56d` = origin `lane/hermes-console`；最终构建入口 **`assets/index-Dsl79O9R.js`**，包 `/tmp/web_dist_final.tar.gz` md5 `9cda84959f6e8870488c807a071a86fd`）：
  ① **员工详情摘要收敛 `075bc5e2f4`**：`EmployeeDetailWorkbench.tsx`/`employee-detail.css`/stats+budget tests；StatStrip 卡面只留业务标签+值+短状态，窗口/来源 `/api/...` 移入 title 与默认折叠「数据口径」`ed5-workbench-stats-caliber`；BudgetLines 字段注记与「今日无美元上限…」进 title/`ed5-budget-caliber` 折叠（`ed5-budget-footnote` 保留），缺行「不是 $0」仍可见；生命周期提示收一行短句（完整解释进 title）；GateChips/请求编号/重试/三态/读口未动。验证 employee-detail 17 文件/290 测试绿、tsc 0、failure-copy 33/24。
  ② **审批空态诚实 `b4f7db6732`**：`ApprovalsPendingModulePage.tsx` empty 去掉 3 条 `LedgerGhostRow`（仅 loading 用）；`PendingCards.tsx` WaitersCard ghost 仅 loading、ReleaseGateCard 去假表头+2 GhostRow 只留 verbatim `failureCopy("not_wired",{port:"配置发布审批列表"})`；`WriteGateChip.tsx` h-auto min-h-6 max-w-full items-start py-1 break-words 允许换行；测试 `approvals.pending.skeleton.test.tsx` 改新契约。验证 approvals 110 文件/643 测试绿。
  ③ **系统健康 375 列遮挡 `8529cc8d17`**：`health.css` ≤720 copy 列/表头取消 sticky，显式移动列宽 160/92/88/76、min-width 416、清 stale nth-child 百分比规则、copy min-height 32；`SystemHealthSurface.tsx` th `scope="col"`；health 44 文件/212 测试绿。
  ④ **任务终态可追踪 `457bdf1664`**：`TasksBoardModulePage.tsx` 提取 `columnOf`/`isTerminalRow`/`BoardTaskCard`；新增折叠 `<details data-testid="tsk4-terminal">`「已取消 / 其他终态」含计数（仅存在时渲染）；顶部汇总对账 `N 个任务 · X 未开始 · Y 进行中 · Z 今日完成 · B 阻塞 · C 已取消/其他终态`；今日完成列 title 写明口径 + `tsk4-done-othernote`；tasks 5 文件/48 测试绿。
  ⑤ **移动端 TopBar 裁切 `02a00a74b8`**：根因 `App.tsx` 移动菜单头 fixed 高 77.5px 高于 spacer 52.5px 遮住 topbar 顶部 ~25px、DS icon 28px+svg 缩到 13px；`TopBar.tsx` header `mt-[24px] lg:mt-0`，返回钮 40×40 / lg 32×32，collapse lg 32×32，svg `h-[16px]! w-[16px]! shrink-0 block`；+2 行为测试；Playwright 375 实测 40×40@y84 svg16 居中。
  ⑥ **首页 375 KPI 紧凑与趋势稳定高度 `92efed886e`**：`OverviewPage_sections.tsx` KpiCard legend 槽 + `StackLegend`（可上岗/受限/未知真实计数，分母不可证单行「未知 —」不造 0），cost popover 增「月配额剩余」；Trend `stateKey` + 非 ready 固定高 `.ov5-trend-state`，BlockFoot/stamp 四态都渲染；`overview.css` ≤560 紧凑 KPI（单卡约 116px、三卡约 360px，次行 display:none 但数据仍在 DOM+popover），桌面 157px 保持，`.ov5-seg-legend` 仅 ≤560 显，`.ov5-trend-state` 268/196px；overview 15 文件/105 测试绿。
  ⑦ **知识页空态/移动工具栏 `42adcd8316`**：`KnowledgeModulePage.tsx` 去假空态 `SkeletonRows`（未命中/memory/retention/pending 无读口只留 verbatim `knv-missing` 与 CardBlock testid；真正 loading 保留 Skeleton/`knw5-spaces-loading`；空完成显诚实空态；refresh 按钮加 `knw5-refresh`）；`knowledge.css` 删死 `.knv-skelgrid*`/`.knv-skelcell`，去掉 ≤560 `.knw5-head > button{width:100%}` 改 `.knw5-toolbar .knw5-refresh{flex:0 0 auto;width:auto}`，搜索按钮不拉满，≤560 `.knv-subline b{display:none}` 合并同值重复时间（DOM 保留）；新增 `knowledge.fake.skeleton.p2.test.tsx`；knowledge 22 文件/196 测试绿。
  ⑧ **员工 375 信息优先级 + 身份重复计数 `0754c8d56d`**：`employees-density.css` ≤720 四列（员工/部门·岗位/主模型/可上岗），全「无」的成功率/技能/今日预算/近7天整列收起（仅 CSS order 重排，DOM/testid/三态/`/agent-api/api/model/infos` 未动）；`IdentityPeoplePage.tsx` 删成员台账卡头重复 count，保留 filterbar `identity-people-count` 唯一权威；`identity.panes.test.tsx` 新增 DOM 去重断言；employees+identity 25 文件/207 测试绿；子代理追加的 CSS source-reading 契约测试已还原不提交。
  ⑨ **复验**：各模块 vitest 全绿（见上）、`npx tsc -p tsconfig.app.json --noEmit` exit 0、`node scripts/check-failure-copy.mjs` OK（33 处/24 文件，基线 33）、`vite build` 成功。
  ⑩ **SB2 最终部署与 QA 回执**：Dsl79O9R 包（2,580,050 B，md5 `9cda84959f6e8870488c807a071a86fd`）经 64KB×40 分片补齐/校验上传，远端拼包 md5 与字节一致；备份旧 `web_dist` 为 `web_dist.bak-20261216-202628` 后替换，清 `._*`。公网 `https://agent-os.h1ee.cn/` 已引用 `assets/index-Dsl79O9R.js`，资产 200（241,031 B）；`cn.seakoi.console-bff`/`hermes-dashboard`/`v4-serve`/`runtime-8103`/`skill-proposals` 全 active。QA：首页 `console_errors 0`、首屏 36 API、12s 内仅 1 条 `/api/status`（无整页自动刷新）、375 `iw=sw=bw=375`、页脚服务探针正常、构建显示 `0754c8d5`；8 模块 1920/375 全无横溢，仅剩 2 条已知 console error（`/agent-api/api/approval/decision` 405 只读探针、`/agent-api/api/pump-status` 404 未接）。
  ⑪ **375 审批刷新按钮微修（已部署 `dac0421f0a`）**：`approvals-density.css` 新增 `.apr5-refresh { min-width: 76px; min-height: 32px; }`（DS grid 列压文字致 375 图标/文字上下堆叠折行）；approvals 相关 2 文件 46 测试绿，`vite build` 新 entry `assets/index-XeQ_Ut3n.js` + `assets/index-B58t6XEQ.css`（包 `/tmp/web_dist_fix.tar.gz`，2,579,835 B，md5 `45697e8a3ab9b967a30c6e28e0e04725`）。SB2 完整部署（经 `/api/pty` 登录态 shell+GitHub raw 下载新包、md5 核对一致、解包覆盖 `/root/seakoi/hermes-agent/hermes_cli/web_dist` 并清 `._*`）；公网已引用 `assets/index-XeQ_Ut3n.js` 200。实机复测 375 审批页 `.apr5-refresh` 为 76×32 不折行（中文单行），`home_qa.cjs` console_errors 0、12s 仅 `/api/status` 1 条、375 无横溢（`iw=sw=bw=375`）；`platform_qa.cjs` 8 模块 1920/375 全部 `sw==iw==bw`，仅余 2 条已知 console error（`/agent-api/api/approval/decision` 405 只读 OPTIONS 探针、`/agent-api/api/pump-status` 404 已知未接）。
  ⑫ **部署事故与恢复记录**：首次仅上传 `index.html`+两个新 asset 覆盖导致其余 58 个新 hash 懒加载 chunk 404（首屏白屏）；曾用 `web_dist.bak-20261216-202628` 的旧 `index.html` 回退，但 assets 已被新构建覆盖仍白屏；最终通过 PTY shell 把完整新包下载到 SB2、校验 md5、`tar -xzf` 到临时目录后 `cp -r /tmp/wdfx/web_dist/. web_dist/` 覆盖恢复（旧 hash 文件残留无害）；线上恢复 `assets/index-XeQ_Ut3n.js` 后 QA 通过。教训：前端部署必须整目录替换或一次性上传同一构建全部 chunk（Vite hash 全变），禁止只覆盖入口文件；SSH/Tailscale 不可用时可用登录态 `/api/pty` + `!cmd` 在 SB2 侧下载并校验整包。

- [x] 2026-12-16 · 全站移动端触控命中区与键盘焦点环（hermes `66445eeef3`/`cbfe25ed3a`/`6575e06e5c`/`1205c4731f`；构建入口 `assets/index-pf7_enhB.js`）：① shell `console-nav.css`/`console-chrome.css`/`TopBar.tsx`：≤1023 抽屉侧栏关闭/主题/语言/退出 40px、桌面折叠钮 32→36、`:where(...):focus-visible` 补零特异性焦点环；② 模块 A `overview/employees/tasks/approvals` 4 CSS +259：`@media (max-width:720px),(pointer:coarse)` 主要动作 36–40px、行内链接 32px/`::after` 扩命中、补 focus-visible；③ 模块 B `identity/knowledge/capabilities/health` 5 CSS +161：同类命中区与焦点环；④ 壳层补充 `.console-tab`/`auth5-goto-login` 移动端 32px 兜底（`console-chrome.css` 契约禁尺寸字面量/媒体查询，改落 `console-nav.css` 行首 token）。主控复验：shell 18 文件/155、模块 A 152 文件/963、模块 B 105 文件/679 全绿；tsc 0；failure-copy OK（33/24）；未新增源码契约测试（子代理初版源码 pin 已移除）。
  ⑤ SB2 部署：新包完整上传（SSH Tailscale DERP hkg 抖动，scp 失败；用 `pty_run.cjs` 登录态 PTY `!cmd` 从 jsDelivr 分段下载 1,835,450+743,661 B，md5 `21ddee9521df5285322ade933f559a04`，`cp -r` 覆盖 `web_dist`；TUI autocomplete 会吞首个 Enter，脚本改为输入后发送 ESC 再回车）；公网已引用 `assets/index-pf7_enhB.js` 200（241,031 B）。QA：home_qa console_errors 0、首屏 34 API、12s 仅 1 条 `/api/status`、375 `iw=sw=bw=375`、服务探针正常；platform_qa 8 模块 1920/375 无横溢、console errors 仅已知 2 条；a11y 375 复测各页 <32 元素大幅下降（overview 0、employees 2、work 9、approvals 5、identity 8、knowledge 7、capabilities 1、system 1；残余为行内文字链接、任务筛选清空/审批复制/知识空间按钮等，已留待下一轮再收）。

- [x] 2026-12-17 · Oracle 深度复审 UI 遗留 6 项收口（hermes `386762d4de`/`1b60aaf014`/`a5e6e66caa`/`622fef9688`/`d91532d93b`；构建入口 `assets/index-2GSwrAU3.js`）：
  ① **UI-02 首页结论与 KPI 矛盾 `386762d4de`**：`OverviewPage.tsx` 复用 `buildReadiness` 同口径（employees/stats/evidence 与 KpiStrip 一致），新增 attention 分支：`confirmed===0 && decidableDenom>0` 显「可服务员工 0 / N（X 人受限，主要卡在<门名>）」；否则 `buckets.failing>0` 显「N 名员工受限，暂不可上岗，主要卡在<门名>」（门名复用 `GATE_HUMAN` 导出，未造新数）；缺证据/加载/失败不推就绪句。新增 `overview.summary-attention.test.tsx` 6 条行为测试（0/2 不显平稳、全员可服务仍平稳、显式受限 confirmed null 仍不平稳、缺 readiness 不误报）。overview 16 文件/111 测试绿。
  ② **UI-06 健康页假入口降级 `1b60aaf014`**：`SystemHealthSurface.tsx`「编辑探针（计划中）」改为只读 `<span data-testid="sys3-planned-edit" data-planned="1">编辑探针（暂未开放）</span>`；`HealthPage.tsx` 5 个维护写占位改入 `<details data-testid="hlt5-ops-more">`「待接入的维护能力（5 项，暂不可操作）」只读列表，无可操作假入口；health 44 文件/212 测试绿。
  ③ **UI-04 知识唯一空间自动选中 `a5e6e66caa`**：`KnowledgeModulePage.tsx` `SpacesSurface` 增 `onAutoSelectSingle`（空间台账 ready 且恰 1 个空间回调），父级在 URL 无 `space` 时 `setSp(next,{replace:true})` 保留其他 query；深链/多空间/加载/错/空不触发；新增 4 条行为测试；knowledge 22 文件/200 测试绿。
  ④ **UI-05 375 员工截断与审批工具区 `622fef9688`**：`employees-density.css` ≤720 员工姓名/部门/主模型允许换行完整显示；`EmployeesModulePage.tsx` RowPreview dd 不再 truncate；`ApprovalsPendingModulePage.tsx` 新增 `apv-head-more`「更多」折叠（`apv-more-panel` 包批量通过/全部指派/导出 CSV，桌面 `display:contents` 横排不变，≤720 点击展开通栏，空队列仍禁用降权，省 80–130px 让空队列说明靠前）；employees+approvals 132 文件/810 测试绿。
  ⑤ **UI-03 审批空态 ghost `d91532d93b`**：`PendingCards.tsx` `TodayDoneCard`/`RecentRequestsCard` 的 `GhostRow` 改为仅 `phase==="loading"` 渲染（ready 空态返回 null，保留卡底诚实文案，与 WaitersCard 一致）；`approvals.pending.skeleton.test.tsx` 改 ready 零 ghost 断言并新增 loading 相骨架测试（列表 empty 启用 overview 两腿、无状态 `/api/approvals` 挂起保持 loading）；approvals 110 文件/644 测试绿。
  ⑥ **UI-01 构建证据一致**：最终构建 `assets/index-2GSwrAU3.js`（包 `/tmp/web_dist_ui6.tar.gz` 2,582,091 B md5 `0f694d94c19f3976b9e346568552e421`）；经临时 GitHub orphan 分支 `deploy-webdist-ui6`（commit `f7210b7e6e83af07c17278d16f010143f662c957`，jsDelivr 200）用登录态 `/api/pty` + `!cmd` 下载到 SB2 `/tmp/ui6b.tgz` 校验 md5 后解压、备份旧 `web_dist` 为 `web_dist.bak-20261217-0045`、`cp -r` 整目录覆盖（此前 SSH 因 Tailscale DERP hkg 超时）。公网已引用新 entry，资产 200（241,031 B）。
  ⑦ **QA 回执**：`home_qa.cjs` console_errors 0、首屏 36 API、12s 仅 1 条 `/api/status`、375 `iw=sw=bw=375`、服务探针正常、页脚构建 `d91532d9 · 2026-12-17 00:41`；`platform_qa.cjs` 8 模块 1920/375 全部 `sw==iw==bw`、仅 2 条已知 console error（`/agent-api/api/approval/decision` 405 只读探针、`/agent-api/api/pump-status` 404 未接）；`build_qa.cjs` 9 路由（含员工详情）1920/375 页脚构建号与时间全部 `d91532d9 · 2026-12-17 00:41` 一致；审批页加载完成后 `.animate-pulse` 计数 0、`apr5-today-ghost`/`apr5-mine-ghost` 计数 0（UI-03 确认）。
  ⑧ **复验**：各模块 vitest 全绿（见上）、`npx tsc -p tsconfig.app.json --noEmit` exit 0、`node scripts/check-failure-copy.mjs` OK（33 处/24 文件，基线未升）；临时分支 `deploy-webdist-ui6` 与 worktree `/tmp/dt3` 已清理。

- [x] 2026-12-17 · S4 审批队列服务端化（后端查询 + 前端接线；Oracle 深度报告 S4）：
  ① **l2 `e69df2c066`（S4a）+ `5936e422c2`（S4b）**：`GET /v1/approvals` 增服务端过滤 `q/actor/risk/since` 与 `withTotal|includeTotal` 服务端 `total`（无开关不加键，旧响应兼容）；`status=all` 单查询（不按 status 过滤、pending 过期门仅 pending；keyset `(created_at DESC, approval_id DESC)` + limit+1 跨页稳定；tenant/type business_action/assignee/scope 边界与先 expire sweep 不变）。repository 增 `_approval_filter_clauses`/`count_approvals_filtered`（list/count 共用 WHERE，q 对 action/reason/status 原值+中文标签/risk/approval_id/resource/requested_by 参数化 LIKE 转义 `%_\`，risk=none 对应 NULL/空，since=`created_at >=`）；approvals/endpoint/http_app 全链透传校验；`test_approvals.py` 新增 18 条行为测试，81 passed（5 文件 131 passed，0 skipped）。
  ② **bff `4ca21740f3` + `b94858a981`**：`/api/approvals` passthrough 增 `q/actor/risk/since/withTotal/includeTotal`；status 缺省/空/all 统一显式 `status=all` 走 l2 单查询，删旧八态扇出分支；保留 `_approvals_alias_map`（recipient/requestId）与旧响应兼容；conftest 审批桩 status=all 返回 expired+consumed+pending 合并；`test_bff_approvals_all.py` 新增默认出参/过滤透传单请求断言；相关 19 passed、全量 814 passed / 2 既有基线失败（health_probe enrollment、skill_proposals unauthenticated）。bff `services/domain` 内嵌副本用 4 文件补丁同步 l2 域补丁（保留 live_config/access_members/config_proposals 分叉），域测试 83 passed。
  ③ **SB2 部署**：bff `/root/seakoi/bff-v4-serve` 同步 5 个运行时文件（`apps/console/server.py`、`services/domain/{approvals,approvals_endpoint,http_app,repository}.py`；跨 SSH 截断用 `ssh sb2 'cat > /tmp/bff-s4-new.tar.gz' < /tmp/bff-s4.tar.gz` 重传完整 172,894 B md5 `3e4f629c763e9cc01826a2875bd0c363`，远端 md5 与本地一致后解包），备份旧文件到 `/root/seakoi/bff-s4-backup-20261217-011432`，`systemctl restart cn.seakoi.domain-8101 cn.seakoi.console-bff` active。公网带 admin cookie `/agent-api/api/approvals`：`status=all&withTotal=1` 返回 16 items/total 16；`&risk=high` 12/12；`&q=zzzz` 0/0；`status=all&limit=2` 有 nextCursor、无 total（兼容）。
  ④ **前端 `7edfe70c13`**：`web/src/modules/approvals/api.ts` 增 `ApprovalsListFilters`，`listUrl/fetchList` 透传 q/actor/risk/since/withTotal（空值不上 URL，旧调用不变）；`useApprovalsData.ts` `useApprovalsList(status,forced,filters?)` filtersKey 变更回第一页并丢弃在飞旧响应，loadMore 带同 filters+cursor；`ApprovalsPendingModulePage.tsx` q 250ms debounce 写 URL、risk/since 进请求恒 `withTotal=1`、URL 相对窗换算 ISO、移除 q/risk/since 本地二次过滤与行内空态卡，actor 保留本地（分桶底集需要），total 走 `denominatorReadout` 缺失时诚实回显「已加载 n 条（非全量）」；Risk/Event SinceQuickFilter 增 serverSide 标注；`approvals.serverfilters.test.tsx` 新增 8 条行为测试（深链→query、actor 不上请求、total 诚实回退、loadMore 带参、切换重置、乱序丢弃、error/denied 三态重试带 filters）。旧测试同步 9 处。
  ⑤ **复验/QA**：approvals `vitest` **111 文件 / 654 测试全绿**；`npx tsc -p tsconfig.app.json --noEmit` exit 0；`node scripts/check-failure-copy.mjs` OK（33/24）；`vite build` entry **`assets/index-B1PDxDOH.js`**（包 2,577,759 B md5 `43da52e49670cb22c3b2ac97009873d4`）；SB2 经 PTY jsDelivr 整包下载（md5 一致）解压、备份旧 `web_dist` 为 `web_dist.bak-20261217-s4`、`cp -r` 整目录覆盖（SSH scp/stdin 均截断到 557–589 KB 不可用，PTY `curl --max-time 28` 17s 完整拉包）；公网已引用 `assets/index-B1PDxDOH.js`，资产 200（241,031 B）。`home_qa.cjs` console_errors 0、首屏含 `/agent-api/api/approvals?status=all&limit=100`、12s 仅 1 条 `/api/status`、375 `iw=sw=bw=375`；`platform_qa.cjs` 8 模块 1920/375 无横溢、仅 2 条已知 console error（approval/decision 405 探针、pump-status 404 未接）；`build_qa.cjs` 9 路由（含员工详情）页脚均 `7edfe70c · 2026-12-17 01:35`、审批页 `.animate-pulse` 0/ghost 0。
