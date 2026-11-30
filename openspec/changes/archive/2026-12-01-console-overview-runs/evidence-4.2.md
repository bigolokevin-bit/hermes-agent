# 4.2 合计与推算排除未接入项

## 一、四条口径对位

| 口径 | 落点 | 取证 |
|---|---|---|
| ① 合计只在参与项全部有真值时给；否则写「不可合计：<哪一格未接入>」，禁止部分和冠「合计」名 | `UsagePage.tsx` 卡一新增 `usg4-token-total` | `usage.tokens.total.test.tsx` 用例 2/3；实机 live 腿 |
| ② 衍生指标以「分母/乘数是真值」为前置，分母含未接入项则整块不显示 | 本页无 token 衍生指标（详见第三节的负向核查），运行侧「日均 N 次」的分母是「有读数的天数」且为真值 | 本节第三节 |
| ③ 三条判据互斥（全值 / 缺一项 / degraded） | 用例 1/2/3 | `readout-4-2-total.json` 两档两腿 |
| ④ 上游自带合计照实显示但标注来源；含未接入项要写明 | `usage.ts` 新增 `upstreamTotal`（`tokens.total` / `total_tokens` / `totalTokens`）；`usg4-token-upstream-total` | 用例 4 |

## 二、实现

- `usage.ts`：`UsageRead` 增 `upstreamTotal: number | null`；解析 `tokens.total ?? total_tokens ?? totalTokens`。注释写明「它不是本页相加的结果」。
- `UsagePage.tsx`：三格下方新增合计行 `usg4-token-total` ——
  - 三格全有真值：`合计 <精确和> tokens（本页相加：输入 + 输出 + 缓存读取）`；
  - 任一格 `null`：`不可合计：<缺的格名>未接入。三格没有全部拿到真值，本页就不给合计，也不把可用项加总后叫它合计。`，**不给任何数字**；
  - 上游自带合计存在时另起一行 `usg4-token-upstream-total`：`上游给的合计 <N> tokens（上游给的合计，不是本页相加…）`；本页合计位状态不受它影响（全值时补一句「两者不一致时以各自来源为准」，有缺项时写「它还包含本页未接入的项，故不能与上方三格对账」）。

## 三、衍生指标负向核查（口径 ②）

`grep -nE "每 ?token|per_token|perToken|日均.*token|token.*日均" web/src/modules/duty/*.tsx web/src/modules/duty/*.ts` → **0 命中**。本页唯一的「日均」是运行次数/有读数天数（分母是真实读数天数，不含未接入项），不是 token 衍生指标。因此口径 ② 在本页无适用对象，属**不适用而非已覆盖**，如实登记，不为凑条款新造指标。

## 四、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` → 0。
- `usage.tokens.total.test.tsx` → 4 passed。变异（把 `missing.length === 0` 改成 `-1`，即永不合计）⇒ **1 failed | 3 passed**；`cp /tmp/up42-bak.tsx` 还原 ⇒ 4 passed。
- `vitest run src/modules/duty` → **20 files / 265 passed**。
- `npm run build` → entry **`assets/index-BSqk2al1.js`**；9122 root=200、entry=200。

## 五、实机读数（`readout-4-2-total.json`，ok:true / fails:[]）

| 档 | 腿 | 合计行 | 页面有合计数字 | 0 token 形制 | 宽 |
|---|---|---|---|---|---|
| 1440×900 | live（真 degraded） | 不可合计：输入 Token、输出 Token、缓存读取未接入 | false | false | 1440/1440 |
| 1440×900 | 合成全真值 | 合计 1,370,245 tokens（本页相加…） | true（=1,370,245） | false | 1440/1440 |
| 375×812 | live | 同 1440 live | false | false | 375/375 |
| 375×812 | 合成全真值 | 合计 1,370,245 tokens | true | false | 375/375 |

图：`or-total-{1440x900,375x812}-{live,ok}.png`。

## 六、诚实登记

- 现网 `sources.dashboard_usage=degraded(timeout)` + tokens 三值 null 是**真样本**（「不可合计」腿）；「三格全真值」与「上游自带合计」两腿只能合成，未见上游真回包。
- 上游是否会给 `tokens.total` 未验证（本次只在解析层兼容三种键名），故该行在现网不出现，只由单测覆盖。
- 口径 ② 在本页无适用对象（第三节已给负向核查），不代表已实现该条款。
