# 2.2 运行步数降级形制（只报已执行步数，不画进度条）

## 一、四条口径对位

| 总控口径 | 落地 |
|---|---|
| N 必须可追溯，并标注「上游不提供总步骤数，故不画进度条」 | `run6-steps-executed` 文案「已执行 N 步（上游不提供总步骤数，故不画进度条）。」，`data-steps-source="lastEventSeq"` |
| 事件流为空或 `lastEventSeq` 缺失写「上游未提供执行步数」，不写 0 步 | `run6-steps-unknown`「上游未提供执行步数。」 |
| 空白样例要能证明：N=7 显示已执行 7 步；缺号显示未提供且页面无 progressbar | 单测 `runs.steps.test.tsx` 两例，含 `document.querySelector('[role="progressbar"]') === null` 与「不出现『已完成 x%』」 |
| delta：N/M 支转出、降级支写进 spec | `specs/overview-runs/spec.md` 的 Requirement 改为「进行中运行只报已执行步数，不画进度条」（2 Scenario）；N/M 支移入 `proposal.md`「未纳入本次变更（转出）」并写 2.1 BLOCKED 与解阻条件 |

## 二、落地

`web/src/modules/runs/RunsModulePage.tsx`：新增 `StepsLine({ lastEventSeq })`，挂在事件时间线标题下，
早于事件流渲染（事件流为空也照常显示 N 或缺号声明）。`Timeline` 传入 `outcome.run.lastEventSeq`
（`RunDetail` 字段，来源 `normalizeDetail`）。无任何 `<progress>` / `role="progressbar"` / 百分比环。

数据来源链：`GET /agent-api/api/run-detail?id=<runId>` → `lastEventSeq`（运行读口真实字段）；
总步骤数 M 在整个运行读口不存在（`evidence-survey.md` 第一节 2.1 行）。

## 三、单测与变异

- `web/src/modules/runs/runs.steps.test.tsx`（2 例，`// @vitest-environment jsdom`）：
  1. `lastEventSeq: 7` → 文本含「已执行 7 步」「上游不提供总步骤数」「不画进度条」，`data-steps-source=lastEventSeq`，无 unknown 行，无 progressbar，全页不匹配 `已完成\s*\d+\s*%`；
  2. 无 `lastEventSeq` → 「上游未提供执行步数」，无 executed 行，全页不匹配 `已执行\s*0\s*步`，无 progressbar。
- 变异验红：把 `StepsLine` 的有值分支短路成 `&& false` ⇒ **1 failed / 1 passed**；`cp /tmp/rp22-bak.tsx` 还原 ⇒ **2 passed**。

## 四、实机读数（`readout-2-2-steps.json`，`ok:true / fails:[]`）

探针 `_probe-2-2-steps.mjs`（playwright + chrome + storageState；先在页面会话里取一条真运行，再进 `/runs?run=<id>`）：

| 视口 | 运行 | 步数行 | 来源 | progressbar | 「已完成 x%」 | 宽 |
|---|---|---|---|---|---|---|
| 1440×900 | `rn_01M7822XN781D2S9JASH5TX1XZ` | 已执行 5 步（上游不提供总步骤数，故不画进度条）。 | lastEventSeq | 0 | 0 | 1440/1440 |
| 375×812 | 同上 | 同上 | lastEventSeq | 0 | 0 | 375/375 |

图：`or-steps-1440x900.png`、`or-steps-375x812.png`。

## 五、诚实登记

- 缺号分支（「上游未提供执行步数」）在本环境没有真样本：本租户的 run 详情都带 `lastEventSeq`，
  该分支只由单测覆盖（含变异验红）。不拿合成回包冒充实机读数。
- 文案里的「已执行 5 步」取的是 `lastEventSeq`，不是加载到的事件条数；两者本环境一致是巧合，不互为证据。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/runs` → **19 files / 227 passed**。
- `npm run build` → entry **`assets/index-DsV4N7gN.js`**；9122 `/` 200、entry 200。
- `openspec validate --strict console-overview-runs` → valid。
