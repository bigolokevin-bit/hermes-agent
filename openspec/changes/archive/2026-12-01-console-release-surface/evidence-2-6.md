# 2.6 反例验收：被服务端拒绝、失败不谎称成功

日期：2026-12-01 ｜ 任务原文：`2.6 反例验收（按 2.4 拆分同步收窄）：①未过检查执行上线 → 被阻止且对客状态不变；②配置回滚失败 → 不显示「已回滚」`

## 一、两条反例都是真跑，带 before/after 与读数

探针：`docs/_artifacts/release-surface/_probe-2-6-counterexamples.mjs`
读数：`readout-2-6.json`（`ok:true`，`fails:[]`）
截图：`release-2-6-a-before.png`、`release-2-6-a-after.png`、`release-2-6-b-rollback-failed.png`
入口：`assets/index-KMz5vUWA.js`（9122 root / entry 均 200）

### 反例 A：前置未过仍执行上线 → 服务端 409，对客状态不变

员工 `emp_217A91BA995044DFBB3E2E940B`（草稿、无工位）。

| 项 | 读数 |
|---|---|
| 上线前检查结论 | 「有可取证的前置项未通过：按当前条件执行上线会被服务端拒绝，先把未通过项补齐。」 |
| 检查项 | lifecycle pass(1) / version pass(1) / **workstation fail(1)** / identity hint(0) / approval hint(0) |
| 被拒调用 | `POST /agent-api/api/employee-transitions {to:"onboarding"}`（页内真 CSRF + Idempotency + Write 头） |
| HTTP | **409** |
| 拒绝码 | **`employee.transition_guard_failed`** |
| 原文 | 「onboarding requires version and workstation」 |
| 状态 before → after | **`draft` → `draft`**（未变） |
| 审计 `employee.lifecycle.transitioned` | **0 条**（被拒不落审计） |
| 刷新后检查项 | 与 before 逐项一致（未被偷偷推进） |

**不是前端置灰**：页面上没有任何「执行上线」按钮被我们知道地拦下——这条调用是页内直接打真写口，服务端自己拒绝。

### 反例 B：配置回滚失败 → 不显示「已回滚」，明确当前生效值未变

员工 `emp_86A81CE8FF6F42E187BCF2B540`（在岗，v6 现值 `["product_assistant","nist-ai-rmf-100-1"]`，v4 历史值 `["product_assistant"]`）。用 `page.route` 把实时配置写口拦成 409 `employee.precondition_failed`「版本前置条件不满足」，再点历史值的「回退到此值」。

| 项 | 读数 |
|---|---|
| 点击的按钮 | `apr5-release-rb-apply-knowledgeScopes-4`（**首个「与当前相同」的禁用键不会被点**） |
| 结果行 `apr5-release-rb-result` | **不存在**（没有「写前 → 写后」的假成功行） |
| 失败行 `apr5-release-rb-fail` | 「回退没有成功：版本前置条件不满足。当前生效值未变，不要当作已回退。」 |
| 页面是否出现「已回滚」 | **否** |
| 失败态类名 | `mt-2 text-xs`（无 success/green 类） |
| 页面宽度 | 1440 = 1440（无横向溢出） |
| 意外非 2xx | 无（故意的 transitions 409 与 PATCH 409 单列，不计） |

## 二、两条反例与单测的分工

单测（`approvals.release.precheck.test.tsx` 3 例、`approvals.release.rollback.test.tsx` 4 例）钉住的是**分支形态**：fail 项参与判定、hint 项不参与、读不到落 unknown 不冒充通过、失败不出结果行。本拍的实机两腿钉住的是**真实链路**：服务端真返回 409 且状态真的没变、失败真的不渲染成功态。两者不可互相替代。

## 三、诚实登记

- 上线回滚那条反例（回滚失败 → 不显示「已回滚」）随 2.4a BLOCKED 一并挂起：对外上线没有回滚写口，不存在可失败的调用。
- 反例 B 的失败是**人工拦截写口**制造的（本环境没有天然的回滚失败样本）；拦截只作用于 PATCH，读口照常走真服务。
- 反例 A 的拒绝是上游真实守卫，非合成。
- 每条反例的「状态不变」都以**拒绝后再读一次**为证，不靠调用返回码推断。

## 四、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/approvals/approvals.release src/modules/duty` → **24 files / 278 passed**。
- `npm run build` → entry **`assets/index-KMz5vUWA.js`**；9122 `/` = 200、entry = 200。
