# evidence-3.3：发送门 / 熔断 / 最近拦截三块的声明式处理

任务原文：`3.3 发送门 / 熔断 / 最近拦截三块在无读口时整块声明未接入，移除任何 0 拦截与静态全绿（M，依赖：无）`

## 一、四条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 无读口就整块出声明：块标题 + 「本环境无法读取 X」 + 点名缺的读口与字段形状 + 「不是『暂无拦截』」 | `ChannelGates.tsx` 的 `GateGapNote`（`data-state` + `-detail` / `-tag` / `-port` / `-needs`），三块各自一份 | 三块 `detail` 均以「未接入：本环境无法读取这一块。」起句；`-port` 点名 `/api/messaging/gate`、`/api/gateway`（发送门）、`/api/messaging/status`、`/api/gateway/status`（熔断）、`/api/messaging/events`、`/api/messaging/queue`（拦截台账）；`-needs` 逐字段列形状（放行/拦截/超时回退/管理员覆盖；状态/打开时刻/冷却/触发记录；时刻/员工/动作/目标/原因/结果） |
| 2) 移除 0 拦截与静态全绿 | 原发送门卡的 `<p className="cap-dash">—</p>`、熔断卡同型占位、最近拦截表内静态空行，全部替换为声明；文案刻意避开「拦截 0 次」「熔断未触发」字面 | 单测断言 `document.body` 文本**不匹配** `拦截\s*0\s*次`；探针 live 两档 `zeroCountShown=false`；声明句写「既不能读成「没有拦截」，也不能读成一个恒为 0 的数字」 |
| 3) 三块各自独立可推翻 | `sendGateGap` / `breakerGap` / `recentBlocksGap` 三个纯函数各判各的段（`send_gate` / `circuit_breaker` / `recent_blocks`），互不引用 | 单测：只给 `send_gate` ⇒ 发送门 `provided`（有真值行）而熔断、拦截台账仍 `missing`；只给 `circuit_breaker` ⇒ 反之；`recent_blocks: []` ⇒ 该块 `zero`（tag「无（真 0）」）另两块仍 `missing`；探针 synthetic 只注入 `send_gate` ⇒ `sendGateRows=3`、另两块 `missing` |
| 4) 禁承诺词 | 声明只写事实与缺什么 | 单测断言屏上没有「即将支持」「后续版本」；探针 `promiseWords=0` |

## 二、落地

新增 `web/src/modules/capabilities/ChannelGates.tsx`：

- 四态 `GateGapState = missing | zero | provided | failed`，`GateGap { id, title, state, detail, port, needs, rows }`。
- 候选字段名单（**可能承载的名单，不是上游契约**，注释与证据都写明）：
  - `SEND_GATE_KEYS = [send_gate, sendGate, outbound_gate, outboundGate]`，字段 `passed / blocked / timeout / override` 各带若干别名；
  - `BREAKER_KEYS = [circuit_breaker, circuitBreaker, breaker]`，字段 `state / openedAt / cooldown / triggers`；
  - `BLOCKS_KEYS = [recent_blocks, recentBlocks, blocks, intercepts]`。
- 三块 state 语义：段缺失 → `missing`（点名读口与字段）；段在且为空数组/空对象 → `zero`（真 0，写「无（真 0）」）；段在且有值 → `provided`（声明让位、出真值表）；网关摘要请求失败 → 三块 `failed`（写原因 + 「不把缺数补成 0」）。
- 组件 `GateGapNote` / `GateRows` 供 pane 复用。

改 `web/src/modules/capabilities/ChannelsPane.tsx`：

- `Gateway` 增 `raw`（gateway 段原文），`parseGateway` 两处返回都带；
- `const gates = gateGaps(data?.raw ?? null, gatewayFailure)`；
- 发送门卡 `cap-send-gate`、熔断卡 `cap-breaker` 用声明块；
- 最近拦截表 `cap-blocks-table[data-state]`：`provided` 逐行 `cap-block-row-<i>`（六列，缺值「未给出」），否则一行 `colSpan=6` 内放 `cap-recent-blocks` 声明。

## 三、单测与变异

`web/src/modules/capabilities/capabilities.channels.gates.test.tsx`（5 例，`// @vitest-environment jsdom` 顶部必需；stub 的 URL 键是裸 `/api/hermes-summary` 与 `/api/messaging/platforms`）：

1. 三块 `missing`：声明点名读口与字段、无承诺词、无真值表、正文不匹配 `拦截\s*0\s*次`；
2. 只给 `send_gate` → 发送门 `provided` + `-row-0` 含 42、`cap-send-gate-port` 为 null，另两块仍 `missing`；
3. 只给 `circuit_breaker` → 熔断 `provided`（`-row-0` 含 `open`、`-row-3` 含「2 条」），另两块仍 `missing`；
4. `recent_blocks: []` → `zero`（tag「无（真 0）」）+ 另两块 `missing`；换 mock 后（unmount + 新 root）给非空数组 → `cap-blocks-table[data-state=provided]` + `cap-block-row-0` 含「王芳」「命中发送门」、`cap-recent-blocks-port` 为 null；
5. 网关摘要 502 → 三块 `failed`，detail 含「这次没读到网关摘要」与「不把缺数补成 0」。

变异验红：把 `sendGateGap` 里 `section(gateway, SEND_GATE_KEYS)` 的键改成 `["__never__"]`（模拟「没有实现」）⇒ **1 failed / 4 passed**；`cp /tmp/cg-bak.tsx` 还原 ⇒ **5 passed**。

## 四、实机读数（`readout-3-3-gates.json`，`ok:true / fails:[]`）

探针 `docs/_artifacts/capabilities-gates/_probe-3-3-gates.mjs`：live 两档（1440×900 / 375×812，真读口）+ synthetic 1440（route 只注入 `send_gate`）。

| 腿 | 发送门 | 熔断 | 拦截台账 | 其它 |
|---|---|---|---|---|
| live 1440 | `missing` | `missing` | `missing` | `sgRows 0`、`blkRows 0`、`zeroCountShown false`、承诺词 0、`docScrollWidth 1440 == innerWidth`、视口外元素 0 |
| live 375 | `missing` | `missing` | `missing` | 同上，`375/375` |
| synthetic 1440 | `provided`（`sendGateRows 3`，port/needs 两行消失） | `missing` | `missing` | 三块独立性在真页面上成立 |

live 声明原文示例（发送门）：「未接入：本环境无法读取这一块。网关摘要里没有 send_gate 这一段，所以拿不到放行与拦截计数：它既不能读成「没有拦截」，也不能读成一个恒为 0 的数字。」

图：`cg-gates-live-1440x900.png`、`cg-gates-live-375x812.png`、`cg-gates-synthetic.png`。

## 五、诚实登记

- 本环境三段数据（`send_gate` / `circuit_breaker` / `recent_blocks`）**都不存在**：`/api/messaging/{gate,status,queue,events}`、`/api/gateway{,/status}` 全 404，`hermes-summary` 只有 `gateway.metrics_today{requests,messages,tokens}` 与 `platforms`。因此三块现网一律 `missing`，「已接入」分支只由单测 mock 与 synthetic 探针覆盖，不伪造真机读数。
- 字段名单是**可能承载该语义的候选名**，不是上游契约；哪天上游换名（如 `gate_passed`），块会继续显示「未接入」而不是猜——这一点写在 `ChannelGates.tsx` 文件头与本文。
- 没有任何新增读口：三块都从页面已有的 `/api/hermes-summary` 一份回包里派生（同一请求，零新增往返）。
- 3.4（发送门账逐项）仍 BLOCKED，解阻条件不变（上游提供发送门账读口）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/capabilities` → **187 passed**（3.2 时 182 + 新 5）。
- `npm run build` → entry **`assets/index-BExonmtR.js`**；9122 `/` = 200 且引同一 entry（命中 1）、entry = 200。
- 探针 `readout-3-3-gates.json` → `ok:true / fails:[]`。
