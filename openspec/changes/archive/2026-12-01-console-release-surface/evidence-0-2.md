# 0.2 决策记录同步（A 定案）与 IA 台账交接口径

日期：2026-12-01 ｜ 任务：`0.2 把决策记录（A + 2026-11-30 + 用户）同步到 docs/_artifacts/parity/PARITY-20261130.md §六 第 1 项与 IA 台账（S）`

## 一、要同步的决策（原文，来自本 change tasks 0.1）

> A（2026-11-30，用户）——肯定要做成真正对外上线的动作；配置项存在即代表可用，配置之后必须真正生效

含义拆成三条可执行约束：

1. 「配置发布面」保留在导航里，但语义改为**对外上线动作**（不是草稿→发布流）。
2. 配置项**存在即代表可用**：页面不得出现「配置了但不会生效」的假开关。
3. 配置之后**必须真正生效**：生效目标、生效时刻、操作者、回滚基线都要可观察（落到 2.1 契约）。

## 二、PARITY-20261130.md §六 第 1 项（已同步）

- 文件：`docs/_artifacts/parity/PARITY-20261130.md`（tracked，本拍前工作区干净）。
- 原行：`| 1 | 配置发布面 | 改成「对外上线动作」保留 / 从导航拿掉 |`
- 现行为：
  > `| 1 | 配置发布面 | **已拍板（2026-11-30，用户）：A —— 改成「对外上线动作」保留**，配置项存在即代表可用、配置后必须真正生效；施工登记于 openspec/changes/console-release-surface（深链 ?view=release 与上线/回滚面按该 change 推进）；「从导航拿掉」不作备选 |`
- 只改该一行，未动 §六 其余五项与全文其它节。

## 三、IA 台账：本仓不存在该文件（不编造同步）

现查（2026-12-01）：

- `grep -rn "IA 台账\|IA台账" . --include="*.md" --exclude-dir=node_modules` → 仅命中本 change 的 `tasks.md` 自身，**没有任何 IA 台账文件**。
- 候选旁证文件检查：`docs/product/design/UI-FOUNDATION-CONTRACT.md` 的唯一「台账」是第五节「现算台账（动手前复核）」，**不是**信息架构台账；`docs/_artifacts/parity/` 下 9 个文件均为 AUDIT/PARITY/DATA-HYGIENE 类，无 IA 台账。

结论与处置（诚实登记，不伪造已完成）：

- 控制台 IA 台账不在本仓（seakoi-agent-os 的 `docs/` 属 L0 写域，本拍**禁改**）。
- 因此本拍只能同步 PARITY §六；IA 台账一侧以**交接文本**形式留档，由 L0 侧照此镜像，本仓不代写、不声明已同步。
- 交接文本（逐字）：

  > 配置发布面：拍板 A（2026-11-30，用户）——保留导航项但语义改为「对外上线动作」，配置项存在即代表可用、配置后必须真正生效；生效目标/生效时刻/操作者/回滚基线为必备可观察字段；施工在 hermes-agent 的 console-release-surface（深链 ?view=release 先与全量待处理队列区分）。

## 四、自验

- 本拍只改 `PARITY-20261130.md` 一行（`git diff --stat` 应显示 1 insertion / 1 deletion）与新增本文件；零源码改，未重建 dist。
- `npx tsc --noEmit -p tsconfig.app.json` → 预期 exit 0（未动 `web/src`）。
- `openspec validate --strict console-release-surface` → 预期 valid（仅改 tasks 勾选与文档）。
