# evidence-1.1：异常视图骨架 + outcome 派生计数

任务原文：`1.1 审计事件页增加「异常」筛选 chip 与视图骨架：异常计数、异常事件清单、最近拦截三块（M，依赖：无；先交付骨架，数据可后接）`

上游没有「异常分类（策略拒绝 / 告警）」字段（勘查见 `evidence-survey.md`：审计事件只有
`outcome ∈ {success, denied, failure}` 与 `decision`），所以本拍只做 outcome 派生，不造分类。

## 一、派生公式与分母口径（总控四条口径逐条对位）

| 口径 | 落地 |
|---|---|
| 分母 = 本次窗口内有 outcome 的调用数 | `anomaly.ts` 的 `anomalyParsedOf`：`outcome` 归一（trim + 小写）后属于 `{success, denied, failure}` 的行才进 `rows`；`anomalyStatsOf` 的 `inDenominator = rows.length` |
| 分子 = outcome ∈ {denied, failure} | `anomalies = denied + failure`，界面分别单列 `denied N` / `failure N` |
| `unknown` / 缺字段不进分母，界面注明 | `emptyOutcome`（outcome 为空）与 `otherOutcome`（有值但不在三者之内，含 `unknown`）单独计数，块内写「另有 K 条未计入：缺 outcome X 条；outcome 为其它取值 Y 条（取值原样列出）。这些既不当作成功，也不当作异常。」 |
| 禁把缺字段算成成功或失败 | 单测第 1 例：4 条事件（success/denied/failure/缺 outcome）→ 分母 3、分子 2、`skipped 1`，缺 outcome 那条不出现在异常清单里 |
| 无读口的列不画 | 「能力」列不画（审计事件没有能力/工具标识，`action` 是域动作码），块内明写；员工与能力两个**过滤维度**没有读口，筛选排只画时间窗并在旁边说明 |
| 1.2 保持 BLOCKED 但要在同一视图里显式写一句 | 视图固定一句「上游没有异常分类字段，本视图只按 outcome 派生（denied + failure），不做分类。」（`cg1-declaration`） |

派生是纯函数（`web/src/modules/audit/anomaly.ts`），界面只消费它，不另算一份。

## 二、视图骨架（三块 + 入口 chip）

新增 `web/src/modules/audit/AnomalyView.tsx`，挂在 `/audit?anomaly=1`（与 `?tab=retention` 同一路由下的另一张面，**不新增路由、不动附录 A 计数法**）。

| 块 | testid | 内容 |
|---|---|---|
| 头 | `cg1-title` / `cg1-declaration` / `cg1-back` | 「异常」+ 不做分类的声明 + 回审计事件 |
| 筛选排 | `cg1-windows` / `cg1-window-<24h\|7d\|30d>` / `cg1-filters-missing` | 三档时间窗（`aria-current` 标当前档，点即换 `?window=`）+ 「员工与能力两个过滤维度没有读口，这排不画筛选控件」 |
| 计数条 | `cg1-counts` / `-count-denominator` / `-count-anomalies` / `-count-denied` / `-count-failure` / `-count-rate` / `-count-skipped` / `-count-scope` | 分母、异常、denied、failure、占比（分母 0 写「—」）、未计入条数与取值、读取条数与上限 |
| 清单 | `cg1-list` / `cg1-list-note` / `cg1-table` / `cg1-row-<i>` + `-at-/-employee-/-action-/-outcome-/-reason-<i>` / `cg1-empty` | 五列表（时间用 `auditTimeView` 的北京秒级口径；员工只认 `resource.type==="employee"`，否则写「未标注（非员工资源）」；原因取 `error.code` → `decision` → 「记录里没有给出原因」）；容器内横向滚动（`cg1-table-scroll`，`min-w-[520px]`） |
| 最近拦截 | `cg1-recent-blocks` / `cg1-recent-missing` | 缺读口声明：发送门/熔断/队列无可读端点，**不写 0 拦截、不拿「全部放行」冒充绿灯** |
| 失败态 | `cg1-fail` / `cg1-retry` / `cg1-denied` | 读失败给原因 + 重试，并明写「这不是『零条异常』」；403/404 走未开放声明，不写 0 |

入口 chip 在审计事件页筛选区下方（`aud01-anomaly-row` / `aud01-anomaly-chip`），只换面不改筛选：
`/audit?anomaly=1&window=<当前档，自定义时回退 7d>`。

## 三、真窗口读数（`readout-1-1-anomaly.json`，ok:true / fails:[]）

探针 `docs/_artifacts/capabilities-gates/_probe-1-1-anomaly.mjs`：打开 `/audit?anomaly=1&window=7d`，读屏上读数，再在**同一浏览器会话**直取同窗口审计回包，**独立重算**后逐项对照。

| 项 | 1440×900 | 375×812 |
|---|---|---|
| 分母 | 本次读取到 36 条有 outcome 的调用 | 同 |
| 异常 / denied / failure | 8 / 8 / 0 | 同 |
| 异常占比 | 22.2% | 同 |
| 未计入 | 0 条（缺 outcome 0；其它取值 0） | 同 |
| 清单行数 | 8 | 8 |
| 独立重算 | read 36 / inDenominator 36 / denied 8 / failure 0 / anomalies 8 / skipped 0 | 同 |
| 文档宽 = 视口宽 | 1440 = 1440 | 375 = 375 |
| 表容器 | 1152 / 1152（不需滚） | 328 / 754，`overflow-x:auto`（容器内滚） |

对账结论：**屏上分母、分子、清单行数、未计入条数四项与同会话重算逐项相等**（`ok:true, fails:[]`）。图 `cg-anomaly-1440x900.png` / `cg-anomaly-375x812.png`。

真实异常样本（1440 前 5 行）：`employee.lifecycle.denied`（原因 `employee.transition_guard_failed`）、`grant.create.denied`（`grant.wildcard_forbidden`）、`employee.illegal_transition` —— 原因直接来自事件的 `error.code`，不是页面猜的。

## 三之二、视觉复核后的窄屏修复（列不折行）

首轮视觉复核在 375 档指出两件事：时间列折成三行（`2026-` / `12-01` / `02:32:53`，一屏只看 5 行）、
以及怀疑表格顶到屏幕右缘。机器读数先证伪了第二条——`document.scrollWidth = 375 = innerWidth`、
表容器 `clientWidth 328 / scrollWidth 754 / overflow-x:auto`（页面不溢出，内容在容器里滚）；
第一条是真问题，修法是**列不折行 + 表最小宽 720**（`whitespace-nowrap` 加在时间/员工/动作/outcome 四列，
`min-w-[720px]`），窄屏只靠容器横向滚动，不缩字号、不折行。

修后读数（同一探针重跑，`ok:true / fails:[]`）：375 容器 328 / 754；1440 容器 1152 / 1152（不需滚）；
两档 `docWidth == innerWidth`（1440 / 375）；分母/分子/行数不变（36 / 8 / 8），首行时间仍是单行
`2026-12-01 02:32:53`。

## 四、诚实登记

- 本环境 7 天窗口内 `failure = 0`（全部异常是 denied）：failure 分支由单测覆盖（第 1 例含一条 `failure` 并断言 `failure 1`），实机没有真样本。
- `unknown` / 缺 outcome 在本窗口也是 0：该分支同样由单测覆盖（第 2 例 `outcome=unknown` → 不进分母、点名取值）。
- 「最近拦截」整块没有读口，本拍只声明；接入是 3.4（BLOCKED）的事。
- 1.2（按异常分类取数）仍 BLOCKED：上游没有分类字段；本视图的分类句只是声明，不冒充已分类。
- 本次未对真实环境做任何写探测（总控 2026-12-01 令）。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `node_modules/.bin/vitest run src/modules/audit` → **98 files / 768 passed**（含新增 5 例；折行修复后重跑同值）。
- `npm run build` → entry **`assets/index-rTyG_cpP.js`**；9122 `/` 200 且引同一 entry，entry 200。
- 探针 `readout-1-1-anomaly.json` → `ok:true / fails:[]`。

## 六、补记（2026-12-01，视觉复核提出的小时位出入）

375 复核图第 5 行时间被读成 `01:11:58`，1440 图读成 `02:11:58`。已与上游原始事件核对：`occurredAt = 2026-11-30T18:11:58.508Z`，北京时间 +8h = **2026-12-01 02:11:58** ⇒ 屏上 `02:11:58` 正确，`01` 是抄录误读，非版面或数据缺陷。
