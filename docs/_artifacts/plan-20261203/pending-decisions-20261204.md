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
