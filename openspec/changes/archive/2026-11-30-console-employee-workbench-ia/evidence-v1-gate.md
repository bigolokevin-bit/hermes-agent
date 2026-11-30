# 取证：V1 门的实际执行点（task 1.1）

取证日期 2026-11-30。结论先行：**V1 上岗门的实际执行点是「群内 @」入站链路**，
统一门名取 **「V1 群@」**；「模拟器」不属于四道门的命名域，它是工程验收里的一条
dev-only dry-run 闸（编号恰好也叫 V1），保留原名但不得进入页面门名。

## 一、审计条目里的「V1 模拟器回归」不可复现

审计（`docs/_artifacts/parity/AUDIT-employees.md:14`）称实现侧轨内显示「V1 模拟器回归」。
现查三处都不成立：

| 查法 | 读数 |
|---|---|
| `grep -rn "模拟器" web/src` | 0 命中 |
| `git log --oneline -S "模拟器" -- web/src` | 空（该串从未进过源码史） |
| 9122 在跑的产物 `hermes_cli/web_dist/`（index.html mtime 2026-11-30 14:50，entry `assets/index-U4cIebyT.js`） | `grep -rl "模拟器" .` = 0；`EmployeeDetailModulePage-CzHYZB43.js` 内实际是 `群@可达` |

→ 结论：页面门名当前就是「群@」，「模拟器回归」是审计撰写时把两套编号混读，
不需要改实现名，只需要把口径固定进规格（task 2.5）。

## 二、「模拟器」的真实身份：另一套编号，dev-only 出站闸

- `seakoi-agent-os/services/channels/send_gate.py:12`：
  「这在发送层兜住『模拟器/演练用了真会话 id』——队列入站与 run 照常，唯独不出本机」。
- `seakoi-agent-os/services/channels/tests/test_outbound_send_gate.py:1`：
  「V1 模拟器 dry-run：出站发送闸 `SEAKOI_OUTBOUND_SEND=0`（dev-only，默认开）」。
- `seakoi-agent-os/services/channels/acceptance_report.py:274`：
  验收项 29「V1 模拟器 dry-run 出站闸（SEAKOI_OUTBOUND_SEND=0，dev-only）」。

即：这是工程验收清单里的第 29 项、编号 V1 的**出站安全闸**，衡量「本地演练不误发真群」，
不是「员工能不能被群 @ 到」的上岗门。两者只是编号撞名。

## 三、员工侧 V1 门的执行点＝群内 @ 入站链路

链路上游（真实执行面，`l2-dataplane/services/runtime/runtime_http.py`）：
入站事件 → **E9 recognition**（`employeeId` 由「会话 → 工位绑定」决定，未绑工位合法返回
`null`，`runtime_http.py:632-635` 注释与实测口径）→ E4 固化策略快照 → P1 判定
（`PolicyHttpGateway.check`）→ 派发 → 出站（受上面的 dev 出站闸约束）。

控制台侧判定（`web/src/modules/duty/readiness.ts:124-128`）：
`v1Verdict` = 工位存在 `bindingType === "group" && status === "active"`。
同一口径在 `web/src/modules/matrix/matrix.ts:809-811` 复述：单腿（群绑定 + active），
第二腿「最近一次群内成功应答」因 BFF 红线有意不代理渠道事件列表而不补。

→ 控制台读的这条，正是群内 @ 入站链路的第一跳（E9 认人靠同一张工位表）。
它判的是「群 @ 能否到达这个人」，与「模拟器回归」在语义、数据源、执行位置上都不同。

## 四、结论与落地

1. 全站门名统一为 **V1 群@ / V2 ReBAC（授权有效）/ V3 引用 / V6 审批**；
   页面不得出现「V1 模拟器」。（现网/源码已符合，故 2.5 只剩把口径钉进规格与统一称呼。）
2. 详情页 `群@可达`、矩阵/员工列表 `V1 群@` 属同一门的同义表述，无需改判据，
   只需在 2.5 统一指向一份命名表。
3. 工程侧 `V1 模拟器 dry-run 出站闸` 保持原编号原名，仅在验收清单/引擎文档出现，
   **不**作为员工上岗门上屏。
4. V1 判定仍是单腿口径（工位群绑定 + active）；第二腿需渠道事件读口，BFF 有意不代理，
   若将来补口再升级为双腿，届时改名/改判据要同步更新本文件。
