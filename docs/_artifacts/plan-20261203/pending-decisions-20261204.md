# 待决策清单（控制台收口 · 2026-12-04 04:0x 现查）

口径：每条给「现查证据」与「建议默认」，便于一次拍板。未拍板前，被阻塞的原子步骤保持未勾，
其余已可推进的格子照做（见 `docs/plans/console-plan-20261203.md`）。
本文件是计划里「待决策⑤」等指代名的唯一定义处——此前该编号在仓库内**查无定义**（`grep -rn 待决策 docs/` 只命中引用）。

---

## ① 飞书 app secret（P0，阻塞线上入站）

**现状（现查）**：`~/.hermes/logs/gateway.log` 中 `app_id or app_secret is invalid` 累计 **23754** 次
（01:02 读数 19762 ⇒ 约 2h55m 涨 3992 次，≈ 23 次/分），WS 每 5s 重连一轮，日志每轮两行
（`Lark: connect failed` + `[Feishu] WebSocket client thread exited unexpectedly; restarting in 5s`）。
探针与三态已在 P0 落地；缺的只是有效凭据本身。

**建议**：在飞书开放平台重置 app secret → 写入 `~/.sekoi/feishu.env`（`FEISHU_APP_ID` / `FEISHU_APP_SECRET`）
→ 重启 gateway。验收判据是**上面那串停止增长**（换前 `grep -c` 与换后 10 分钟 `grep -c` 对比），不是 `/test` 回 Connected。

**影响**：飞书入站自 2026-11-22 起停；P0 唯一未勾项。agent 无法代办（无凭据）。

---

## ② 域服务双源：线上跑哪一份、迁移编号归谁

**现状（现查）**：8101 的域服务进程 cwd = `Projects/bff-v4-serve`，导入的是该仓 `services/domain/` 副本；
`l2-dataplane` 的实时配置层（`effective_config.py`、`023/024_live_config.sql`）**未在线上生效**。
两仓迁移编号 023/024 语义不同（l2=`access_mode`/`live_config`，bff=`task_planned_at`/`pragmas`）。
详见 `domain-dual-source-20261204.md`。

**建议**：认 `bff-v4-serve` 为线上唯一事实源，先把 l2 的实时配置层按新编号移植过去（或明确废弃 l2 副本），
再在 CI 加「两仓 `services/domain` 哈希不一致即红」的闸。迁移编号重排属一次性手术，须在移植同一批完成。

**影响**：P5 里 `employee-live-config` 的「真实实现在 l2-dataplane」这一证据口需要按本裁定改写；
在此之前任何「实时配置已交付」的说法只能限定在源码层。

---

## ③ 八个孤儿模块的处置（删除 / 接线 / 保留待用）

**现状（现查，2026-12-04 修正）**：`web/scripts/check-orphan-modules.mjs` 真值表 **33 表面 / 8 孤儿**：
`access`、`channels`、`models`、`org`、`people`、`skills`、`tenant`、`tools`（屏幕真身分别是
`Navigate /identity`、`pages/ChannelsPage.tsx`、`Navigate /capabilities?tab=models`、
`Navigate /identity`、`modules/employees`、`Navigate /capabilities?tab=skills`、无路由、
`Navigate /capabilities?tab=tools`）。闸门已能拦「新增孤儿」与「陈旧豁免」。
详见 `orphan-surfaces-20261204.md`。

> **口径更正（`6aeac79225`）**：原报「5 孤儿」是判据洞——「模块内任意文件被外部引用即在屏」让三张死页面被 `.ts` 支撑件洗白：
> `skills/SkillsPage.tsx` 与 `tools/ToolsPage.tsx` 被 `capabilities/counts.tsx:11-12` 引的 `SKILLS_GAP`/`TOOLS_GAP` 洗白，
> `models/ModelsModulePage.tsx` 被 `fetchJson.ts` 洗白。判据已收紧为「引到组件面（.tsx）才算接线」，
> 探针验证只翻转这三个、其余 30 表面零翻转，self-test 6 → 8 项。上文的「5」与按 5 条下的建议均以此为准重读。

**建议**：`channels` 直接删（三笔文案已确认零屏幕效果，真身在 `pages/ChannelsPage.tsx`）；
`models`/`skills`/`tools` 直接删——`225a538580` 已实测其屏幕由 `capabilities/panes.tsx` 承担，
删掉即消三张死页面 + 三个永不加载的 chunk；`access`/`org` 保留到 `identity` 页签字后再删；
`people`/`tenant` 保留待产品定归属。删除动作单独一格，不与其它改动同批。

**影响**：产品与所有权决定，闸门不替人删；删早了会丢掉可参考的交互实现。

---

## ④ 余 7 条 Scenario 证据的裁定（P5）

**现状**：`console-employee-config-write` 3 条（底稿）、`console-employee-soul` 1 条（见 ⑤）、
`employee-live-config` 3 条（该 change 的 3.1 已被 P1「配置即版本」推翻 ⇒ 归档候选）。

**建议**：`employee-live-config` 整个 change 归 `openspec/changes/archive/`（附「被 P1 取代」说明）；
`console-employee-config-write` 三条补真实用例后打勾；soul 那条等 ⑤。

**影响**：`check-scenario-evidence.mjs` 零缺口验收；归档前须过「无未实现 SHALL」闸。

---

## ⑤ 受管标记被删后，控制台是否还改写人格（两条 Scenario 数据同形）

**现状（现查）**：`ChatModulePage.tsx:259` 用 `managedByConsole`（看 profile **描述**）判是否改写，
不看正文标记 ⇒ Scenario「人删标记 ⇒ 不再改写」在该路径不成立；而「老克隆档待校正」恰好也是
「有控制台描述 + 正文无标记」，两种意图在数据上完全同形。详见 `pending-soul-marker-takeover-20261204.md`。

**建议**：给「人删过标记」加一条不可混淆的落盘信号（例：正文被人工编辑时写
`<!-- sekoi:human-edited -->`，或建档时在 profile 描述里写受管世代号并只在该世代改写），
然后先补用例再改行为。纯靠启发式判定会误伤其中一条。

**影响**：`console-employee-soul` 的最后 1 条 Scenario；不裁则两条规则只能实现一条。

---

## ⑥ P6：进程级自愈与 systemd 谁管重启

**现状（现查）**：`ops/keepalive.sh` 自己 stop/start 进程（限速 3 次/10 分钟），与 systemd
`Restart=always` 会互相打架；`pump-run.sh` 还硬编码 `ROOT` 与 uv 临时解释器路径。
详见 `deploy-inventory.md` §3 第 5 条。

**建议**：systemd 管重启 + keepalive 退成 `--once` 探针（cron/timer 每 2 分钟）；解释器统一 `uv run`。

**影响**：P6 真实 unit 文件与 env 单源都排在这条之后；不影响本机现状。

**补充读数（2026-12-04 08:5x，详见 `p0-feishu-secret-rotation-runbook.md` §6）**：
- 本机 gateway（飞书入站，8642）pid 85022 **PPID=1**、起于 12-03 08:49，`grep -l gateway ~/Library/LaunchAgents/*.plist` **零命中** ⇒ 它不归任何 launchd 单元，挂了只能靠 keepalive 环。
- label `cn.seakoi.keepalive` 已加载（runs=2、pid 45200，实际执行 `l7-ops/ops/keepalive.sh`，经 CR-042 shim `exec` 规范化）——但**磁盘上的 plist 写的路径与目录拼写都不存在**（`Projects/sekoi-agent-os-l0-board`，正确为 `seakoi-…`），加载态与磁盘文本不一致。
- ⇒ 在按「launchd 已接管重启」做 systemd 迁移之前，先 bootout/bootstrap 一次并回读 `launchctl print`；否则同一份「看起来有监督者」的假状态会带上 Linux。此动作属服务重启，需拍板。

---

## 已决（不再列入待决策，留证）

- **写门常开**：`~/Library/LaunchAgents/cn.seakoi.console-bff.plist:31` 有
  `export CONSOLE_DASHBOARD_WRITE_ENABLED=1`（备份 `…plist.bak-dashboard-write` 仍在）。
- **渠道写口档案落点**：正文 `profile` 已补（hermes `3749c31c5a`），读回读同 profile。
- **`/api/gateway-connections`**：BFF 与 dashboard 面都没有该路由（只在 Webapp 面挂载），属结构性缺席，
  不是白名单问题；`web/src/modules/channels/channels.ts` 的注释已按此改写（原「待改」项已实改）。

---

## 附：本轮现查订正（写在共享未跟踪产物上的，未随本文件提交）

`gap-hermes-native.md` 全目录 `docs/_artifacts/plan-20261203/**` 目前是**未跟踪**状态（他道产物），
所以下面两处行级订正只落在磁盘，谁的提交带上它，订正就随之生效：

1. **MCP（员工详情）** 由「BFF `server.py` 无此路由 ⇒ 半接（假接）」改为
   「读走直通 `/api/mcp/servers`（`EmployeeDetailModulePage.tsx:2440`，`/api/mcp` 在档案作用域前缀内自动带 `?profile=`）；
   BFF 已有 GET 真读探针与 POST/DELETE `dashboard.mcp-server-*` 写门（**不放行** body profile）；
   右轨 `/agent-api/api/mcp/servers` 仅作可用性探测 ⇒ 已接（读），员工级写未接」。
2. **渠道连接** 由「BFF 无此路由」改为「`/api/gateway-connections` 只在 Webapp 面挂载，dashboard 面 404 ⇒
   结构性缺席，不是白名单缺口；真身 `pages/ChannelsPage.tsx`，`modules/channels/**` 是孤儿模块」。

两条都不改变控制台行为，只防止后续车道重复接线劳动。

---

## 七、员工列表「主模型」列：现在整列写「未接入」，但按档读口是有的

现查（2026-12-04 04:3x）：

- `web/src/modules/employees/EmployeesModulePage.tsx:1743-1745` 与 `:2115` 把整列标「未接入」，理由写
  「员工域读口（/api/employees、/api/matrix、/api/employee-versions）都不回传主模型字段，
  档案级 /api/profiles 只按 Hermes 档案给模型，不按员工区分。当前路由以员工详情「模型路由」为准」。
- 但同一仓的 `modules/employee-detail/modelRoute.ts` 走的是 `employeeProfileName(employeeId)` → `GET /api/model/info?profile=emp-xxxx`，
  真值包括 model / provider / effective_context_length，**已经上屏**（员工详情侧栏「模型路由」卡，P3 已验）。
  ⇒「没有读口」不成立，缺的是「按员工扇出 N 条请求」这个决定。

待定：

- 选项 A：员工列表保持「未接入」，文案改成「不在此列展示，见员工详情『模型路由』」（不改一个字也不撒谎，只把指针写明）。
- 选项 B：列表按行扇出 `/api/model/info?profile=`（5 人可接受；生产 200 人 = 200 条请求，需并发上限与失败逐行降级）。
- 选项 C：等 BFF 出一条 `GET /api/employees/models`（一次回全员 model/provider），列表才接。

建议：先 A（零风险、立刻把「没有读口」这句话改准），C 作为后续独立格，B 不采用。

## ⑧ 两件 CSS 棘轮红（计划正文两处引用「待决策⑧」，此前无定义）

现查 2026-12-04 05:03–05:07，`web@lane/hermes-console`（`e03276f62a` + 本拍 151 站令牌化）实跑。

### 8.1 字阶棘轮（`components/ui/font-scale.test.ts`）
- 乙条：非令牌字号站点 **533 → 382**（本拍把 22 个文件里 151 处「值恰好等于六档之一」的字面量
  换成 `var(--font-size-N)`，值等价、零视觉变化；全量套件前后同为 2 failed files / 4 failed）。
  基线 `BASELINE_LITERAL = 292` ⇒ 仍差 90。
- 剩余 382 处**全部离阶**（六档 = 12/13/14/16/20/24）：`11px×203`、`10px×54`、`9px×26`、
  `0.6875rem(=11px)×25`、`9.5px×14`、`10.5px×12`、`11.5px×10`、`26px×5`、`8.5px×5`、`12.5px×4`、
  `15px×2 0.9375rem×2 22px×2 18px×2 0.76rem×2 0.78rem×2`，再加 9 个单点（0.6em/0.7em/0.7rem/
  0.66rem/0.68rem/0.72rem/1.05rem/1.0625rem/`var(--theme-base-size)`/17px/19px/21px）。
  基线 `BASELINE_OFF_LADDER = 160` ⇒ 382 远超。**11px 一类（11px + 0.6875rem）就占 228 处 = 59.7%**，
  但 11px 不在六档里 ⇒ 不加档就只能把这 228 处真的放大到 12px（可见的密度变化）。
- 丁条：台账冻结的 top-4 是 access/counts/health/metrics，现算 top-4 已变成
  `overview 75`、`approvals-density 58`、`health 36`、`employee-detail 24`（其后 identity 23、
  metrics 22、employees-density 20、primitives 17）。overview 与 approvals-density 是后续波次新面、
  从未走令牌。台账照旧写四个已不在榜的文件＝不可信读数，必须按实测刷新。

### 8.2 内联 style 棘轮（`components/ui/inline-style-ratchet.test.ts`）
- 初查全形制 **54**（冻结基线 24）；字面量口径 48（参考 18）。→ 已收口，见下。
- **单文件占 27 处：`src/modules/duty/UsagePage.tsx`**（其后 App.tsx 4、ThemeSwitcher 3、
  overview/AnalyticsPage/ChatPage/StatePlaceholder 各 2，其余各 1）。即：增长几乎全部来自
  duty 面新页的内联样式，不是既有面回潮 ⇒ **这一件不需要任何裁定就能真修**（内联改类，
  与 151 站字号同性质：形制迁移、值恒等），清完 UsagePage 即 54→27，再收拾零散几处可到 ≤24。

**8.2 已完成（2026-12-04 05:2x，`b508341197` 已推回读）**：UsagePage 27 处 → `duty.css` 的
`usg4-*` 具名类；余 3 处静态站点一并清掉（knowledge 源问题面板 `knv-pane--tight`、
`ConsoleSelect` 的 display/align → Tailwind `inline-flex`、侧栏 nav 的 `clipPath` →
`styles/nav-tab.css` 的 `.app-nav-tab`）。现算**全形制 24 / 字面量 18，两条基线首次真达标**，
基线未上调。余 24 处全是运行时值（pct/ratio/indent/主题色/悬浮框坐标）或 StatePlaceholder
刻意内联的两处常量（`color-mix` 带 % 与 pulse 动画，见该文件头注释），不可令牌化。
丁条台账同时刷新（`64512c69a3`）：top-4 = overview 75 / approvals-density 58 / health 36 /
employee-detail 24，注释写明换血原因（令牌化后只剩离阶站点参与排名）。
**字阶 乙条仍红 382 > 292，只等 8.1 裁定。**

### 选项（8.1 才需要拍板；8.2 无争议，照 8.2 直接做）
- A（推荐）：加**一档微字号** `--font-size-0: 11px`（ls 族同名加 `--font-size-ls-0`），`TOKEN_OK`
  放行 0 档，把 228 处 11px 类站点换令牌。视觉恒等，读数真降：非令牌 382→154（≤292 ✓）、
  离阶 154（≤160 ✓）⇒ 门可绿。代价＝类型阶梯由「6 fixed steps」变七档，等于正式承认
  11px 微字是设计系统一档（`styles/tokens.css` 与 `docs/design/UI-RUBRIC.md` 的契约文字要同步改）。
- B：不加档，把 11px 类整体提到 12px（最小档）。清债彻底，但 228 处肉眼可见变大，
  属设计决定 ⇒ 需逐面截图比对与签字，不便宜。
- C：拆棘轮（冻结面「逐文件只减不增」+ 新文件零字面量，总闸降级为告警）。CI 能绿，
  但全局读数不再单调、新面漏检更宽 ⇒ 与「禁假 0/禁部分和」冲突，不建议。

建议：**A + 8.2 直做**。A 落地后 丁 台账按实测重写（同时把 inline-style 的豁免面从 24 基线
向下重钉）；C 否决，B 单列视觉优化格。

## ⑨ `pages/` 遗留页（`/webhooks`、`/pairing`、`/ops`）—— **2026-12-04 复核：原判三项全错，降级为产品取舍（无 bug）**

原判（「写调用在 BFF 无对应项、9122 没放行 ⇒ 按钮永远失败」）不成立。实测证据：

1. **`/ops` 根本不是路由**：`web/src/App.tsx` ROUTES 表只有 `/pairing`（L361→`PairingPage`, L239）与
   `/webhooks`（L363→`WebhooksPage`, L241）；`/ops` 不在 App.tsx、也不在 `shell/routes.ts` 的 51 行表。
   playwright 实测 `GET /ops` → SPA 兜底跳 `/overview`，h1「运营总览」。**没有该页，也就没有按钮。**
2. **写口不走 BFF，走反代直通 Hermes**：`l7-ops/ops/v4_proxy.py` 的
   `CONSOLE_SESSION_WRITE_EXACT = {"/api/pairing","/api/webhooks","/api/ops"}` + `write_needs_console_session()`；
   `do_POST` 顺序 `_is_auth` → MCP 写门 → cron 写门 → `_is_hermes and write_needs_console_session`
   （先 `_origin_same_host()` 否则 403 `console.csrf_origin`，再 `_console_session_ok()` 否则 401
   `console.unauthenticated`，都过则直通 54458）→ 普通直通。**已在线上**（night-readout 说「9122 未重启、
   `0001fae47d` 没上线」已过时）。
3. **9122 实测**：匿名 `POST /api/pairing/clear-pending` → 401 `console.unauthenticated`；
   带 `docs/_artifacts/parity-own/storageState.json` 的 `access_token_cookie` + 同源 `Origin` →
   **200 `{"ok":true,"cleared":0}`**；`GET /api/pairing` → 200 `{"pending":[],"approved":[]}`。
4. **上屏**（`docs/_artifacts/plan-20261203/probe-parked-surfaces.mjs`）：`/pairing` h1「Pairing」、
   正文「No pending pairing requests / Approved users (0)」、consoleErrors 0；`/webhooks` h1「Webhooks」、
   正文「Webhook receiver disabled … Enable them here to accept incoming HTTP events」、errors 0。
   两页均无「缺少/读取失败/未接入」字样，**不是假接**。

⇒ 真正剩下的只有一件，且是**产品取舍**：这两张上游英文页（Pairing / Webhooks）要不要留在中文控制台侧栏
（`App.tsx:629-638` 已进侧栏）。留＝接受上游原样式与英文；摘＝从 ROUTES+侧栏两处删，页面成孤儿可并入③。
**无阻塞、不修 bug；不自作主张摘页。**

## ⑩ 控制台建单的两个产品取舍：能不能「建成即暂停」、要不要「删除」

P4 的 SHALL 只要求「列表/建/停」，所以下面两条不算违约，但真机 e2e（06:0x）暴露出来：
- **建单没有 `paused` 字段**：create 的字段白名单只有 `{name,schedule,prompt,deliver,repeat}`，
  上游 `CronJobCreate.paused` 默认 `False` ⇒ 控制台建的任何任务**建完立即进入调度**。夜班探针
  只能靠年度表达式（`0 4 1 1 *`）规避即刻触发。要「先建后停」得建完再点一次停用（两次写门）。
- **没有删除路由**：BFF 表里只有 create/pause/resume，控制台建错的单删不掉，只能手改
  `~/.hermes/cron/jobs.json` 或用 dashboard 令牌直连 54458 的 `DELETE /api/cron/jobs/{id}`。
建议：`paused` 放进白名单（一个布尔，风险低，收益是「建单不惊吓」）；删除单独立格（要
`new_only` 的反向语义：删后回读必须**消失**，与 `absent` 同构，测试成本不小）。影响：不决定则
控制台建的脏任务只能手工清。

## ⑪ ~~runtime 聚合器的 dashboard 源仍指退役的 9119~~ → **已闭环（2026-12-04 现查，本车道复核）**

**原判（保留供追溯）**：`/api/hermes-summary` 由 BFF 转给 runtime（`CONSOLE_RUNTIME_BASE=http://127.0.0.1:8103`），
runtime 用 `HERMES_METRICS_BASE`（默认 `http://127.0.0.1:9119`）取 dashboard 指标；9119 已退役、
live 进程无该变量 ⇒ 每次 summary 等 3s 超时、`sources.dashboard_system=degraded`、`system.memory` 全 null。

**现值查（六条读数，全部本机实跑，2026-12-04）**：
1. **8103 环境已有该变量**：pid `40148`，启动于 `Fri Dec 4 06:28:55 2026`，`ps eww` 明见
   `HERMES_METRICS_BASE=http://127.0.0.1:54458`（同批还有 `HERMES_DASHBOARD_SESSION_TOKEN`，值不入档）。
2. **9119 真死**：`lsof -nP -iTCP:9119` 无监听，curl 返回 `000`；54458 有监听（pid 27679）。
3. **summary 已不再等 3s**：带会话 cookie 打 `GET http://127.0.0.1:9122/api/hermes-summary` 两次，
   **t=0.429s / 0.279s，code=200**，`sources` 三段全 `"state":"ok"`（gateway_health / dashboard_system /
   dashboard_sessions_stats）⇒ 超时与「内存恒空」同时消失。
4. **已持久化，不只是进程内存**：`systemd/cn.seakoi.runtime-8103.service:32` 有
   `Environment=HERMES_METRICS_BASE=http://127.0.0.1:54458`；`systemd/verify-units.py` 的 h) 条款把
   「plist EnvironmentVariables ↔ 模板」逐键对账（注释 L157 明写这是 3s 首屏修复踩过的坑），
   `systemd/README.md:125` 同记。
5. **冷启动实测（本轮新增，脚本 `docs/_artifacts/plan-20261203/probe-overview-cold.mjs`）**：三次全新
   browser context（无 cache、无 SW）打 `http://127.0.0.1:9122/overview`：
   DOM `64/37/35ms`，KPI 条落定（`ov6-kpi-strip` 无 `data-busy`）`482/302/375ms`，
   `ov6-asof` 出现 `485/305/378ms` ⇒ **原「24h 冷启 ~5.7s」是过时读数，现况 <0.5s**。
6. **顺带发现（新缺口，未修）**：同三次里 `ov6-asof` 文案恒为「采集时刻 —（北京时间）」，
   `gap-map.md` 第 5 行据此新增一行点名——`/api/hermes-summary` 与它聚合的四个来源
   （`/api/system/stats`、`/api/sessions/stats`、审批统计、成本日账）**顶层都不带任何时间戳键**
   （前两者已直接抽查顶层键；四来源全无是「上屏恒为 —」按 `AsofLine` 代码路径反推的结论），
   前端 `overview.ts:22` 的 12 个 `STAMP_KEYS` 一个都命不中，于是「采集时刻」这一栏在本部署里
   结构性地永远为「—」。这是**诚实空口径**（不是编造时间），但也不是可用读数；修它要给
   runtime `v1/runtime/hermes/summary` 顶层加 `generated_at`（前端 STAMP_KEYS 已含该键，零前端改动），
   代价是重启 8103 ⇒ 归 `待决策`。

**结论**：⑪ 的「需拍板重启 8103」不再成立（已重启且已落模板），本车道只做读数纠偏，不改旧节。


## ⑫ 概览「采集时刻」在本部署结构性为空（新立，2026-12-04 08:4x）

**现状（三跑实测）**：`http://127.0.0.1:9122/overview` 的 `ov6-asof` 恒为「采集时刻 —（北京时间）」。
按 `OverviewPage.tsx:346-387` 的分支，这只可能是「五来源都无时间戳」：`/api/hermes-summary` 及其
四来源（`/api/system/stats`、`/api/sessions/stats`、审批统计、成本日账）顶层键逐一看过，没有任何
一个命中 `overview.ts:22-35` 的 12 个 `STAMP_KEYS`。
**这不是编造时间**（页面诚实说「—」，title 带原因），但「采集时刻」这一栏在本部署永远不可用，
等于一个恒空的口径；卡底「数据截至 — · 来源 X」同理。

**建议修法（三选一，都需重启一次服务）**
- A（推荐，改动最小、语义最正）：runtime `v1/runtime/hermes/summary` 顶层加 `generated_at`
  = 本次聚合**服务端**的采集时刻。前端 `STAMP_KEYS` 已含 `generatedAt/generated_at`，
  一行响应字段即可让 asof 与所有卡底脚注同时有真值，**零前端改动、零双源**。
  代价：改 `Projects/seakoi-agent-os-l0-board`（本车道三仓之外）+ 重启 8103。
- B：BFF 转发 `/api/hermes-summary` 时补同名顶字段。代价：读口形状在 BFF 侧与 runtime 两份定义，
  靠近「双源」红线；且重启 8092。
- C：维持「—」，只把 title/文案改得更明白（零重启）。信息量不增。

**排除**：前端用 fetch 时刻顶上屏——`overview.ts:61-64` 明文禁止（「A client fetch time is never
substituted here: that would make stale data look fresh」），这条不许破。

**影响**：只有读数质量，不阻塞任何业务；不改也不会错，只是每次都要解释为什么是「—」。

---

## ⑬ 技能账本以哪个源为唯一事实源（能力页 `/capabilities?tab=skills`）

**现状**（2026-12-04 round6 实测）：页面读 `/api/skills`，在 9122 落到 **Hermes 本机运行时技能库**
（44 条，字段 `name/description/category/locked/enabled/usage/provenance`）；域治理台账
`/agent-api/api/skills`（→ 域 `GET /v1/skills`）是**真空** `{items:[],asOf}`。
`#/skills` 实测重定向到 `#/capabilities`，所以本机 44 条目前只有这一处视图。

本拍已按「读数不说谎」收口：不再叫「44 个已发布」，改「44 个本机已装」；版本/共享范围/挂载
三处随源整列不画；「提案差异」不再称上游无详情端点（详情端点存在，只是本卡没接）。
证据 `capabilities-skills-readout-20261204.md`。

**要拍的三件**（互相关联，可一次定）：
1. **事实源**：A 认本机技能库为技能面事实源（当前行为，改文案/口径即可）；
   B 认域治理台账（页面会全空，直到域里登记技能）；
   C 两源并列（「已装 44 / 已登记 0」两列分开命名，`status-ledger §276` 的要求）。
2. **本机 44 条的可达页面**：`#/skills` 已重定向，是否需要恢复一个只读「本机技能」页。
3. **提案详情对照**：`GET /api/skill-proposals/<id>` 真实存在，是否接入「提案差异」两版对照
   （现卡如实写「还没接」）。

**建议**：C + 保留只读本机页 + 接详情对照。理由：两个数都是真的，合并不了；分开命名既守
`status-ledger §276`，也不丢本机视图；详情对照是现成读口，接入成本最低。
**排除**：把两源合成一个数（禁部分和）；把 44 条说成「已登记」（当前错误已修）。
**影响**：纯读数与页面信息量，不阻塞任何写口或业务。
