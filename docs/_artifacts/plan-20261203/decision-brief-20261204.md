# 一页决策单（2026-12-04 晨检）· 控制台收口夜班

定义处：编号细节与逐条证据在 `pending-decisions-20261204.md`（唯一定义处）。本页只做「一句话问题 + 建议 + 谁做 + 不拍板的代价」。
当前门禁：`vitest` 5008 passed / 唯一红＝font-scale 乙条 `382 > 292`；`tsc` exit 0；9122 已上屏本轮全部产出。

| # | 一句话 | 建议默认 | 谁做 | 不拍板的代价 |
|---|---|---|---|---|
| ① | 飞书 app secret 仍是旧的（网关累计 23754 次 invalid，≈23 次/分） | 开放平台重置 → 写 `~/.sekoi/feishu.env` → 重启 gateway；判据是那串计数停止增长，不是 `/test` 回 Connected | 你（凭据） | 飞书入站自 11-22 起全停，P0 唯一未勾项 |
| ② | 域服务线上跑的是 bff-v4-serve 的 `services/domain` 副本，l2-dataplane 的实时配置层没生效 | 认 bff 为唯一事实源；l2 实时配置层按新编号移植过来，再在 CI 加「两仓哈希不一致即红」 | 我（车道内可做，约一格） | 任何「实时配置已交付」只能限定源码层；P5 一条证据口要改写 |
| ③ | 8 个孤儿模块（access/channels/models/org/people/skills/tenant/tools）留着还是删 | 删 `channels`、`models`、`skills`、`tools` 四个（屏幕已被 identity/capabilities 承担）；`access`/`org` 等 identity 签字；`people`/`tenant` 待归属 | 我（删动作单独一格） | 三张死页面 + 三个永不加载的 chunk 继续占位，闸门只拦新增不清理存量 |
| ④ | 余 7 条 Scenario 证据怎么裁 | `employee-live-config` 整包归档（被 P1 取代）；`console-employee-config-write` 三条补真实用例后打勾 | 我（归档前过「无未实现 SHALL」闸） | `check-scenario-evidence` 零缺口验收过不了 |
| ⑤ | 受管标记被删后，控制台还该不该改写人格（两条 Scenario 数据同形） | 加一条不可混淆的落盘信号（正文被人工编辑时写 `<!-- sekoi:human-edited -->`，或描述里写受管世代号） | 我（先补用例再改行为） | soul 那条 Scenario 永远只能实现一种解释，靠启发式必误伤 |
| ⑥ | P6：`keepalive.sh` 自己 stop/start，与 systemd `Restart=always` 打架 | systemd 管重启；keepalive 退成 `--once` 探针（timer 每 2 分钟）；解释器统一 `uv run` | 我（真 unit/env 单源排在其后） | 本机现状不变，但 P6 的 unit 与 env 单源无法开工 |
| ⑦ | 员工列表「主模型」整列写「未接入」 | 已按选项 A 交付（`52e3d4d43f`：文案指向详情「模型路由」）；C（BFF 批量读口）可另立格 | 已决 | — |
| ⑧8.1 | 字阶棘轮乙条 `382 > 292`，11px 类占 228 处（59.7%），六档最小 12px | **A：加一档 `--font-size-0: 11px`（ls 族同加 0 档）**，228 处换令牌 → 非令牌 154（≤292✓）、离阶 154（≤160✓），门可一次全绿；代价＝阶梯六档变七档，`tokens.css` 与 `UI-RUBRIC.md` 契约文字同步改 | 你拍板 → 我做（约半格） | CI 会一直红在乙条；这是当前唯一稳定红 |
| ⑨ | `/webhooks`、`/pairing`、`/ops` 路由可达但 BFF 无写路由（诚实失败，功能永不可用） | 先摘 `/pairing`、`/ops`（控制台内有替代面）；`/webhooks` 要保留则单独立格接线 | 我（摘路由半格） | 三张「按钮能点但永远失败」的页面继续挂着 |
| ⑩ | 建单不能「建成即暂停」，也没有删除路由 | `paused` 进 create 白名单（低风险）；删除单独立格（回读必须「消失」） | bff 写域（他道） | 控制台建的脏任务只能手改 `~/.hermes/cron/jobs.json` |
| ⑪ | ~~runtime 聚合器的 `HERMES_METRICS_BASE` 仍指退役的 9119~~ **已闭环（12-04 现查）**：8103 pid 40148 启于 06:28:55 已带 `HERMES_METRICS_BASE=http://127.0.0.1:54458`，9119 无监听；带 cookie 打 `/api/hermes-summary` 0.28–0.43s、三段 source 全 ok；已落 systemd 模板 `cn.seakoi.runtime-8103.service:32`（`verify-units.py` h) 逐键对账） | 冷启三跑实测 DOM 35–64ms / KPI 落定 302–482ms（原 5.7s 读数作废） | 已闭环 | 遗留新缺口：`ov6-asof`「采集时刻」在本部署恒「—」（summary 及四来源无任何时间戳键），修法=runtime 顶层加 `generated_at` + 重启 8103，需你拍板 |

## 只在夜里能确认的两条口径（免你重查）

1. **BFF 的「未接读口」用 404 + JSON body 回答**（`knowledge.read_not_wired` 等）。页面照实说「缺读口」是对的，
   但浏览器必记一条 `Failed to load resource: 404`。若哪个闸把 console error 计数当真，这类**诚实 404** 会假红。
2. **`metrics.window.test.tsx` 在全量并发下会假红**（`keeps window switching identical at 1440,1280 and 375`），
   单跑 11/11 全过 ⇒ 判定前先单跑该文件。同类的还有 `#/sessions` 在 375 的 `mainTextLen=9`：1.5 秒后就有 189 字真内容，
   是探针采样过早，不是产品空白。

## 本轮已交付（都推了、都回读了 sha、都上屏了）

- 工作流上下线写口 + 行内 UI（BFF `a6e5557d`，前端 9 例，线上 offline/online 均 verified 且已恢复在线）
- 字阶令牌化 151 站（`4296179964`），非令牌 533→382，值等价零视觉变化
- 内联样式棘轮真修到基线（`b508341197`）：全形制 54→24、字面量 48→18，基线未上调
- 丁条 top-4 台账按实测重刷（`64512c69a3`）
- 9122 上屏（`ebd536d4`）：清洁 worktree 按 HEAD 构建，entry 三方对齐；375 全表 50/51 pass，唯一 NM 是既有 sessions 采样工件
- 知识行列状态认 Bisheng 数字码（`32012c43c7`）：`解析失败`不再显示「待核实」，`not_applicable` 译「不适用」，8 例新测，模块 380 全过
| ⑫ | 概览「采集时刻」在本部署恒「—」（summary 与四来源无任何时间戳键），不是编造时间但也不可用 | A（推荐）：runtime `v1/runtime/hermes/summary` 顶层加 `generated_at`（前端 `STAMP_KEYS` 已认，零前端改动）；B：BFF 转发时补（双源风险）；C：只改文案（零重启） | 你拍板 → 我做（A 需重启 8103 + 改 l0-board 仓） | 「采集时刻」与每张卡底的「数据截至」永远是「—」，值班时每次都要口头解释 |
