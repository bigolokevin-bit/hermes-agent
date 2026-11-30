# evidence-1-3：异常分类字段缺失的整体声明（块级结论，跟着回包走）

任务原文：`1.3 「异常分类」字段缺失的整体声明：说明分类为何不可用，不把缺字段说成 0（S）`

上游现状（勘查证据见本 change 的 `evidence-survey.md`）：`GET /api/audit` 的事件里没有 category / severity 之类的分类字段，只有 `eventId / occurredAt / actor / action / resource / outcome / decision / error.code / correlationId …`；BFF 的 `/api/audit` 也只 passthrough 过滤参数，不补分类。

## 一、三条口径逐条对位

| 总控口径 | 落点 | 读数 |
|---|---|---|
| 1) 块级结论 + 三行证据 | `AnomalyView.tsx` 新增 `<section data-testid="cg1-classification" data-classification="missing">`：标题 `cg1-declaration` = **「本环境没有异常分类能力」**；下面三行 `<li>`：`cg1-evidence-fields`（列出本次回包的实际字段名，并写「其中没有 category / severity 这类分类字段」）／`cg1-evidence-derivation`（「只按 outcome 派生（denied + failure），不推断分类」）／`cg1-evidence-unavailable`（「分类维度的过滤与统计整块不提供——这不是「即将上线」」） | 实机两档：`declaration = 本环境没有异常分类能力`、`data-classification = missing`、证据行含 `outcome` 与「没有 category / severity」 |
| 2) 「上游没这个字段」与「有字段但这次为空」必须分开说 | 字段存在性**按顶层键是否出现判定**（键在即算，哪怕取值为 `null` / 空串）；缺字段时写死上面那句，并额外一行 `cg1-classification-diff`：「这句只断言「上游没有这个字段」；若字段存在而本窗口没有取值，那是真空集，按真 0 处理，不会写成这句。」 | 单测：`severity: null`、`severity: ""` 两种都切到 provided 分支，不再出 missing 块 |
| 3) 用例证明声明跟着事实走 | `anomaly.ts` 新增 `CLASSIFICATION_FIELDS`（category / severity / anomalyCategory / anomaly_category / riskLevel / risk_level）与 `AnomalyParsed.classificationFields`（键存在即记）；视图按它二选一渲染 | 见第二节变异与用例 |

只撤错误声明，**不实现任何分类 UI**：provided 分支只写「上游已提供分类字段：…；请另开 change 接入分类视图；在此之前本视图仍只按 outcome 派生」，不新增过滤、不新增统计。

## 二、用例与变异（能红）

新增/改写 `web/src/modules/audit/audit.anomaly.view.test.tsx`（现 **9 passed**）：

1. 没有分类字段：块级结论逐字 + 三行证据（含实际字段名 `outcome`/`decision`/`action`、「整块不提供」、「不是「即将上线」」）+ diff 行同时含「上游没有这个字段」「真空集」「真 0」，且 provided 块不存在。
2. `severity: null`：missing 块消失、provided 块出现、声明含「severity」、`cg1-classification-next` 含「另开 change 接入」与「仍只按 outcome 派生」、diff 含「不是「上游没有这个字段」」。
3. `severity: ""`：同样走 provided（键存在即算），不写成「没有这个字段」。
4. `category: "policy"`：category 也认，不只认 severity。

变异验红（模拟旧代码：让字段存在性检查恒不成立）：`anomaly.ts` 的 `if ((CLASSIFICATION_FIELDS…).includes(key) …)` 临时改成 `if (false && …)` → **3 failed / 6 passed**，红的正是用例 2/3/4；反向替换还原 → 9 passed。说明这组用例守的是「声明跟着事实走」，不是实现细节。

## 三、实机读数（`readout-1-1-anomaly.json` 重跑，`ok:true / fails:[]`）

探针 `docs/_artifacts/capabilities-gates/_probe-1-1-anomaly.mjs` 的判据同步改为块级结论口径（`data-classification=missing` + 声明逐字 + 证据行含 `outcome` 与「没有 category / severity」+「整块不提供」）：

| 视口 | 声明 | data-classification | 分母 | 异常 | 未计入 | docWidth |
|---|---|---|---|---|---|---|
| 1440×900 | 本环境没有异常分类能力 | missing | 36 条 | 8（denied 8 / failure 0） | 0 | 1440 = innerWidth |
| 375×812 | 本环境没有异常分类能力 | missing | 36 条 | 8 | 0 | 375 = innerWidth |

同会话独立重算 36 / 36 / 8 逐项与屏上相等（1.1 起沿用）。

## 四、诚实登记

- 分类字段清单是本次回包的实际顶层键，不是写死的样例；回包为空（本 change 的 `events: []` 场景）时证据行如实写「本次回包没有事件，字段名无从核对」，不编字段名。
- `CLASSIFICATION_FIELDS` 是一张**可能承载分类的字段名单**，不是上游契约：出现其中任一键即撤掉声明，避免上游补了字段而页面还在谎称没有。
- 本次没有实现分类过滤/统计，也没有为分类字段新增任何读口或请求。
- provided 分支在现网无真实样本（上游确实没有该字段），由单测覆盖；实机两档均为 missing 分支。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/audit/audit.anomaly.view.test.tsx` → **9 passed**；`vitest run src/modules/audit` → **98 files / 772 passed**。
- `npm run build` → entry **`assets/index-BER4eFSa.js`**；9122 `/` 200 且引同一 entry、entry 200。
- 探针 `readout-1-1-anomaly.json` → `ok:true / fails:[]`（两档 8 张判据全过）。
