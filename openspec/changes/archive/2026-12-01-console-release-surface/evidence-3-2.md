# 3.2 规格校验与证据补齐

日期：2026-12-01 ｜ 任务原文：`3.2 openspec validate --strict console-release-surface 通过，evidence 补齐命令与读数（S）`

## 一、规格校验（原始输出行）

```
$ openspec validate --strict console-release-surface
Change 'console-release-surface' is valid
$ echo $?
0
```

## 二、evidence 与被勾任务逐条对照

补齐动作：本拍发现 **0.1（拍板）没有独立证据文件**——它此前只体现在 tasks.md 内联与 0.2 的 PARITY 同步里。已新增 `evidence-0-1.md`（拍板内容、三条可执行约束、约束→任务落点表、同步去向、未被拍板覆盖的事）。其余每一条已勾任务都有证据文件或证据段。

| 任务 | 结论 | 证据 |
|---|---|---|
| 0.1 拍板 A（2026-11-30，用户） | 勾 | `evidence-0-1.md`（本拍新增） |
| 0.2 决策记录同步 PARITY §六 第 1 项 + IA 台账 | 勾 | `evidence-0-2.md` |
| 1.1 `?view=release` 渲染真实发布面 | 勾 | `evidence-1-1.md` |
| 1.2 深链回归（hash + pathname 两形制） | 勾 | `evidence-1-2.md` |
| 2.1 可观察字段契约（落 `docs/contracts/`） | 勾 | `evidence-2-1.md` + `docs/contracts/release-surface-observable-fields.md` |
| 2.2 上线动作清单与详情（两列可观察 + 两列不可观察 + 空态） | 勾 | `evidence-2-2.md` |
| 2.3 上线前检查（服务端闸 409 端到端） | 勾 | `evidence-2-3.md` |
| 2.4a 对外上线回滚 | **未勾（BLOCKED）** | 理由内联于 tasks.md；契约依据 `docs/contracts/release-surface-observable-fields.md` 不可观察字段节 |
| 2.4b 配置回滚（真写 + 读回 + 留痕） | 勾 | `evidence-2-4.md` |
| 2.5 值班台发布链节带上下文 | 勾 | `evidence-2-5.md` |
| 2.6 两条反例（409 拦截 / 回滚失败不谎称） | 勾 | `evidence-2-6.md` |
| 3.1 1440/375 两档截图（含滚到底取证） | 勾 | `evidence-3-1.md` + `docs/_artifacts/release-surface/readout-3-1-shots.json` |

核对结果：**已勾任务 10 条，全部有证据文件**（0.1 本拍补齐）；唯一未勾任务 2.4a 有 BLOCKED 理由与契约依据，不在此列。

## 三、复现命令与读数

```bash
cd /Users/kevin_studio/Projects/forks/hermes-agent

# 类型信号（根 tsconfig 是 project references 空跑，真信号用 app 配置）
cd web && npx tsc --noEmit -p tsconfig.app.json && cd ..     # exit 0

# 本 change 的单测面
cd web && node_modules/.bin/vitest run \
  src/modules/approvals/approvals.release \
  src/modules/duty src/modules/overview && cd ..
# 实测：35 files / 356 passed（approvals.release 6 files/21 + duty 18/257 + overview 11/78）
# 注：src/modules/approvals 全目录另有 3 条既存红（ApprovalParity R78×2、caliber R92），非本 change 引入

# 构建与托管对账
cd web && npm run build && cd ..        # 写 hermes_cli/web_dist
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9122/   # 200
```

探针族（均在 `docs/_artifacts/release-surface/`，各带 readout json）：

| 探针 | 用途 | readout |
|---|---|---|
| `_probe-1-1-view-release.mjs` | 深链渲染上线面 | `readout-1-1.json` |
| `_probe-1-2-deeplinks.mjs` | hash/pathname 两形制 | `readout-1-2-deeplinks.json` |
| `_probe-2-2-actions.mjs` | 审计动作表 + 空态 | `readout-2-2.json` |
| `_probe-2-3-precheck.mjs` | 五项检查 + 409 端到端 | `readout-2-3-precheck.json` |
| `_probe-2-4-rollback.mjs` | 配置回滚真写 + 恢复 + 失败腿 | `readout-2-4-rollback.json` |
| `_probe-2-5-duty-link.mjs` | 值班台链节 → 发布面 | `readout-2-5.json` |
| `_probe-2-6-counterexamples.mjs` | 两条反例 | `readout-2-6.json` |
| `_probe-3-1-shots.mjs` | 两档截图 + 滚动取证 | `readout-3-1-shots.json` |

以上 8 份 readout 全部 `ok:true`、`fails:[]`（本轮现查：`grep -l '"ok": true' docs/_artifacts/release-surface/readout-*.json | wc -l` = 8）。

## 四、诚实登记

- 2.4a（对外上线回滚）保持未勾：没有写口就没有「回到上一生效版本」，页面只声明「当前不可回滚 + 原因」且不放按钮。
- 3.2 只做校验与证据补齐，零源码改动，未重建 dist（9122 仍引 `assets/index-ClRexotC.js`）。
- 归档需总控准予，本拍不执行 `openspec archive`。

## 补充（归档前修正，2026-12-01 总控裁定）

**发现问题**：`specs/release-surface/spec.md` 原含 A3「上线动作可回滚」，措辞为
`The system SHALL 允许回滚最近一次上线`；但 2.4a 为 BLOCKED（无回滚写口、无「上一生效版本」指针）。
若归档，这条从未实现的 SHALL 会并入主 specs。

**处置**：
1. `specs/release-surface/spec.md` 移除 A3 整条；Purpose 与条款说明同步去掉「可回滚」的宣称，
   并指向 `proposal.md` 的「未纳入本次变更（转出）」节。
2. `proposal.md` 新增「未纳入本次变更（转出）」：A3 转由 `console-release-rollback` 承接，
   依据为 `docs/contracts/release-surface-observable-fields.md` 的「不可观察字段」节。
3. 新建 `openspec/changes/console-release-rollback/`（proposal / tasks / `specs/release-surface/spec.md`），
   其 0.1 即 BLOCKED，解阻需二选一：新增对外回滚写口，或产品侧拍板改由员工域承接。

**校验读数**（原始输出）：

```
$ openspec validate --strict console-release-surface
Change 'console-release-surface' is valid
$ openspec validate --strict console-release-rollback
Change 'console-release-rollback' is valid
$ openspec validate --all
Totals: 17 passed, 0 failed (17 items)
```
