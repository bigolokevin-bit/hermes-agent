# evidence-4.1 · 引用门（V3）不进分母的回归保护

任务：`4.1 值班台逐门明细中引用门保持「未接入·不进分母」标注，确认该门既不显示 0 也不计入通过数与分母（S；回归保护项，读口接入前不得删标注）`

## 一、为什么这条是回归闸而不是功能
V3 的「强制引用策略」读口在 BFF 从未接线（`web/src/modules/duty/readiness.ts:79` 的
`GATE_READ_PORTS.V3 = { decidable: false, reason: "上游无强制引用策略读口；不影响其它三门交集" }`）。
只要有人把它算进可上岗率——哪怕只是「顺手把 unknown 当 fail」——分母和百分比立刻失真。
所以本拍只加一条能红的闸，不改产品代码。

## 二、落地
新增 `web/src/modules/approvals/approvals.v3-denominator.test.ts`（3 例），打的是**真聚合**
`buildReadiness`（不是复刻一份公式）：

| 用例 | 断言 |
|---|---|
| ① V3 从「未接入」改成真「失败」（`wired:true, count:0`） | `decidableDenom` 仍 2、`confirmed` 与百分比不变、`decidableGateCount` 仍 3 |
| ② 三重读数（未接 / 失败 / 通过：`count:3, policy.wired:true`） | 分母恒 2、分子恒 2、百分比恒 100%；`excludedGates` 均为 `[V3]` 且 `reason` 含「读口」 |
| ③ V3 行在任何证据下 | `decidable === false`（屏上只能写「未接策略」，这是唯一开关）；现网未接线档 `pass/fail` 为 null、`state` 为 `unknown` |

提示语一致性（第三条硬口径）由既有 `EmployeeDetailWorkbench.gates.test.tsx` 的「V3 恒未接策略」
用例与 `useHeaderGates` 里写死的 `V3: { verdict: "policy", … }` 承接，本拍未改它们。

## 三、牙齿证明（比「测试通过」更重要）
```
# 临时把闸拆掉
readiness.ts:  V3: { decidable: false, … }  →  V3: { decidable: true, reason: null }
$ vitest run src/modules/approvals/approvals.v3-denominator.test.ts
→ Failed Tests 3
  AssertionError: expected null to be 2   （decidableDenom 变 null）
# 还原
$ cp /tmp/readiness.bak.ts src/modules/duty/readiness.ts
$ git diff --stat src/modules/duty/readiness.ts     → 空（无 diff）
$ vitest run … → Tests 3 passed (3)
```
即：谁把 V3 算进分母，这条用例立刻红；还原后立刻绿。`readiness.ts` 未进入任何提交。

## 四、自验
- `npx tsc --noEmit -p tsconfig.app.json` → **0**
- 本档 → **3 passed**
- `vitest run src/modules/approvals` → **591 passed / 3 failed（594）**，3 红为既存
  （`ApprovalParity.test.tsx` R78×2 / `approvals.caliber.test.tsx` R92），非本 change 引入
- `npm run build` → entry **`assets/index-DjP6ACw5.js`**；9122 root=200 / entry=200
- 本拍零产品源码改动（只加测试档）

## 五、4.2 的境界（本拍只登记，不硬做）
`4.2 引用门读口接入后改为真实分子/分母并附读取时刻` 保持未勾：上游没有引用门读口
（BFF `_KNOWLEDGE_NOT_WIRED_ROUTES` 兜底 `knowledge/citations` 404；`v3Verdict` 的 pass 分支
在 `policy.wired` 为真前不可达），**写不出取证方式 ⇒ 接线前不做**。依据见
`evidence-0-survey.md` 的「关系链落点 / 审计反查键」两节与 `docs/contracts/release-surface-observable-fields.md`
的「不可观察字段」写法：宁可标未接入，不编读数。
