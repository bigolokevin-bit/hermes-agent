# evidence · 4.1 用量三项：degraded / 缺项 / 有值 分开说

2026-12-01。判据来自总控五条口径；只读，无写探测。

## 一、口径对位

| 口径 | 落点 | 判据 |
|---|---|---|
| ① degraded(timeout) ⇒ 三值「未接入：用量上报超时」，绝不写 0；并写「上游报了 degraded，不是没跑过」 | `UsagePage.tsx` 的 `TokenValue`（读 `read.dashboard`）+ `usg4-token-degraded` 说明行 | 单测②；实机 live 腿（本环境就是 degraded/timeout） |
| ② 日桶成本真值照实显示，与 tokens 未接入**并存** | 成本卡独立于 tokens 解析（`read.cost`），未随 tokens 置空 | 单测②断言 `$1,284.42` 与三格「未接入」同屏；实机 live 腿 `$1.27` |
| ③ 月底预估不推算，写「上游没有推算读口，本卡不做预估」+ 指向实际花费 | 成本卡 `usg4-no-forecast` | 四条实机腿均含该句；探针判据 |
| ④ 三项各自独立判定 | 每格独立 `TokenValue`，无一处「一项缺则全缺」 | 单测③（只有 tokens 段缺失，三格各自写未接入） |
| ⑤ 三态互斥：有值撤未接入 / degraded 三值未接入 / 500 读取失败 | `TokenValue` 三分支 + `usg4-token-missing` 与页级 `usg4-error` | 单测①②③④ |

三种沉默的定义（页面上必须分得开）：
- **degraded**：上游自己说数据不全（`sources.dashboard_usage.state = "degraded"`），不是没跑过；
- **missing**：回包里没有 `tokens` 或没有这一项；
- **failed**：请求本身失败（主读口 500 等），走既有 `usg4-error` 面板。

## 二、改动

1. `web/src/modules/duty/usage.ts`：`UsageRead` 增 `dashboard: { state: string | null; reason: string | null } | null`（从 `sources.dashboard_usage` 解析），其余不变。
2. `web/src/modules/duty/UsagePage.tsx`：
   - 新增 `TokenValue({ read, field })`：有值 → 数字；`degraded` → 「未接入：用量上报超时」（reason 含 timeout）或「未接入：用量上报不全」；否则 → 「未接入」，title 写明「这次回答没有带这一项：不写 0」。
   - 三格改用 `TokenValue`；卡内新增 `usg4-token-degraded`（「上游报了 degraded（用量上报超时），不是没跑过：三格按未接入显示，不写 0。」）或 `usg4-token-missing`（「回包里没有这几项：…。按未接入显示，不写 0。」）。
   - 成本卡新增常显句 `usg4-no-forecast`：「月底预估：上游没有推算读口，本卡不做预估，也不拿日花费 × 天数外推；本窗口实际实扣见本卡第一格。」

## 三、单测（`web/src/modules/duty/usage.tokens.na.test.tsx`，4 例）

1. tokens 有值 → 三格 1,234,567 / 45,678 / 90,000，无「未接入：用量上报」，`usg4-token-degraded` 为 null。
2. degraded + 三值 null → 三格均「未接入：用量上报超时」且不含「0」，`usg4-token-degraded` 含「不是没跑过」「不写 0」，成本 `$1,284.42` 同屏，全页不匹配 `0\s*个?\s*token`。
3. 回包缺 `tokens` 段且无 `sources` → 三格「未接入」但**不含**「超时」，`usg4-token-missing` 含「不写 0」，degraded 行不存在（不冒充 degraded）。
4. 主读口 500 → `usg4-error` 在、`usg4-token-degraded` 为 null、全页无「未接入：用量上报超时」。

**变异验红**：`const degraded = dashboard?.state === "degraded";` 改为 `&& false` ⇒ 用例②红（1 failed / 3 passed）；`cp /tmp/up41-bak.tsx` 还原 ⇒ 4 passed。

## 四、实机（`readout-4-1-tokens.json`，ok:true / fails:[]）

探针 `docs/_artifacts/overview-runs/_probe-4-1-tokens.mjs`：两档（1440×900 / 375×812）× 两腿（live 真读口 / synthetic 用 route 回真形制 ok 回包）。

| 腿 | 三格 | degraded 说明 | 成本 | 预估句 | 0 token 形制 | 宽 |
|---|---|---|---|---|---|---|
| 1440 live | 未接入：用量上报超时 ×3 | 在 | $1.27 | 在 | 无 | 1440/1440 |
| 1440 ok(合成) | Input 1,234,567 / Output 45,678 / Cache 90,000 | 无 | $1,284.42 | 在 | 无 | 1440/1440 |
| 375 live | 同 1440 live | 在 | $1.27 | 在 | 无 | 375/375 |
| 375 ok(合成) | 同 1440 ok | 无 | $1,284.42 | 在 | 无 | 375/375 |

图：`or-tokens-{1440x900,375x812}-{live,ok}.png`。本环境 `sources.dashboard_usage = degraded(timeout)`、`tokens` 三值 null，是 degraded 的真样本；「有值」腿用 route 合成（判据要求 mock，且本环境拿不到真值）。

## 五、诚实登记

- 「有值」腿只有合成回包：本环境上游就是 degraded，没有真值可拍。
- 单测 4 的 500 腿用全部腿拒绝的 handler；页面对副腿另有既有降级路径，不在本条判据内。
- 「日桶成本」本拍未新增渲染，属 3.x 已交付的 `run-stats buckets.costUsd`；本拍只确认成本卡与 tokens 并存不被牵连。

## 六、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` → 0。
- `vitest run src/modules/duty` → **19 files / 261 passed**。
- `npm run build` → entry **`assets/index-C7K8nMOx.js`**；9122 `/` 200 且引同一 entry、entry 200。
