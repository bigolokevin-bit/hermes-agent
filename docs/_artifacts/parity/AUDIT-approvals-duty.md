# AUDIT — 审批与发布门 + 值班台（实现 9122 × 骨架 9121）

日期 2026-11-30 · 只读视觉审计 · 基线骨架 `docs/console-v4-skeleton.html`（approvals L3318–3581，overview/duty L1840–2035）
截图目录 `docs/_artifacts/parity/shots-c/`（每页 `impl-<页>-1440/375.png` + `skel-<页>-1440.png`；settled 为加长等待后重拍，full 为整页）。
测量口径：`domcontentloaded` + 6–8s settle；375 横溢 = `documentElement.scrollWidth` vs `innerWidth`，全部 5 页 **scrollW=375/375，零横溢**，console 错误 0。

## 六列矩阵

| ① 页名+路由 | ② 骨架有而我们缺的块 | ③ 多余/重复块 | ④ 分级 | ⑤ 根因 | ⑥ 需求是否要改 |
|---|---|---|---|---|---|
| **值班台** `/overview`（tab=duty） | 逐门四行明细（群@/ReBAC/引用/审批 通过 n/18·未达 n）骨架常驻卡内，实现收进 hover 浮层（触屏不可达风险）；「补 1 人可到 13」式改善提示无；今日运行卡的在跑/失败 hlist 挪至下段明细；账本链（骨架→#/models?tab=ledger）不可点 | 「近 7 天运行/成本」逐日表 + 缺读口点名行（日上限·浪费·今日运行人数·V3 引用策略）+ 时间范围/刷新/更多动作条——均为增量且诚实，不算重复 | **P1** 引用门无读口（骨架 V3 有读数，实现「未接入·不进分母」）；**P2** 逐门明细仅 hover、账本链不可点、热力斜线=无读口 与骨架虚线=未来时段 的口径需在文档统一 | 引用门是数据读口缺位（非 UI 漏做），UI 已如实标注；明细收拢是 served 构建的交互选型（hover 浮层实测存在，见 gatehover 截图） | 要：需求 §1 值班台需补「引用门读口接入」条目，并写明逐门明细的呈现形制（常驻 vs 浮层，触屏可达） |
| **待处理·全部** `/approvals?tab=pending` | 关系 chips 行（全部待办 6 / 我发起的 6 / 配置发布 4 + 「按关系与类型筛，不再各占一个 Tab」句）——整行缺失，两个视图无 UI 入口；审批负载卡缺「中位等待」「通过率」两项读数 | 写开关状态条（写开关·服务端·前端旗舰·采集时刻）、排序条、复制/预览/详情行工具条、返回控制台/联系管理员、各卡「范围」脚注——超出骨架但属真写口与诚实口径，保留 | **P1** chips 关系筛选行缺失（模块承诺的筛选入口没了）；**P2** 审批负载少两项读数 | 实现走真数据队列（status=pending 读口），关系维（我发起/配置发布）需要 actor/发起者服务端筛选，读口未接则 chips 无处可去；served 构建早于含 chips 的源码 | 不要：需求「待处理（含两个筛选）」维持原文，缺的是实现 |
| **待处理·我发起的** `?view=mine`（骨架 fview=mine） | 「我发起的申请」表（事项/类型/提交于/当前节点/状态）+ 绑定失效脚注（requested_action_hash）+ 口径 nummeta（范围/更新/对象/口径）——**URL 带 view=mine 落回全量队列，视图零实现** | 无（页面即 pending 全量，截图与 pending 一致） | **P1** | 路由表已登记 kind:'view'（routes.ts L235），模块未渲染承接视图；参数被静默忽略（不报错也不降级提示） | 不要：保持需求；实现补视图或补「视图未开放」提示 |
| **待处理·配置发布** `?view=release`（骨架 fview=release） | 「配置发布审批」表（员工/版本/校验/审批人/发起/状态）+「发布链」卡（draft→validating→approved→publishing→active 状态机、必备字段、失败回退）+「校验项」卡（5 项发布前必过）——**发布门整面零实现**，view=release 同样落回全量队列 | 无 | **P0** 模块名为「审批与发布门」，发布门半边无任何承接面；值班台 chainstrip「发布」链也只能跳回 /approvals 全量 | 配置发布审批读口（config_version 审批队列）未接，前端无处渲染；骨架该 pane 标 BISHENG·APPROVAL，上游能力未适配租户/版本 | 要：需求 §4 应把「配置发布」拆为可验收子项（读口契约 + 发布链/校验项两卡），或明示 v 期延后并改模块名口径 |
| **历史决策** `/approvals?tab=history` | 编号（event_id）→审计反查链接（骨架每行 evt_xxx 链到 #/audit?event=，页脚句「审批记录与审计事件同源，可按 event_id 反查」）——实现编号列为纯文本，audit 方向链接实测为 0；分页「第 1 / 7 页」页码条 | 结果列用真八态（已过期/已执行…）替骨架三态（通过/驳回/超时）；分母诚实句（「已加载 16 条非全量，不报总数」）；行末「复制这一行」工具列（SKELETON-BLOCKS H4 已认可） | **P1** event_id 反查链缺失（跨面闭环断链，audit→approvals 方向已有 correlationReturn，反向没有）；**P2** 分页形制差异 | 编号列渲染时未挂链接（数据里有 8 位短码，缺 audit 深链拼装）；分页被游标式「非全量」口径有意替代 | 要（半改）：分页条款改口径为「已加载/非全量 + 游标续读」；event_id 反查保留为硬需求 |

## 375 记录

| 页面 | scrollW/innerW | 横溢 | 备注 |
|---|---|---|---|
| duty | 375/375 | 无 | 卡片单列堆叠，控制带折行正常 |
| pending | 375/375 | 无 | 队列表在窄屏收敛列（类型/发起列隐入详情），空态形制完整 |
| mine / release | 375/375 | 无 | 落点即 pending，同形制 |
| history | 375/375 | 无 | 表格横向由容器内滚，文档级零溢出 |

## 证据索引

- 实现：`impl-duty-1440-settled.png`（全块出数）、`impl-duty-1440-gatehover.png`（逐门明细浮层）、`impl-duty-375-settled.png`、`impl-pending-1440-settled.png`、`impl-pending-375.png`、`impl-mine-1440-settled.png` / `impl-release-1440-settled.png`（与 pending 同屏=视图未实现）、`impl-history-1440-settled.png`、各 `-375` 与 `*.json`（DOM 读数）
- 骨架：`skel-duty-1440-full.png`、`skel-pending-1440-full.png`、`skel-mine-1440-full.png`（chips 切 mine 成功）、`skel-release-1440-full.png`（发布链/校验项两卡）、`skel-history-1440.png`（event_id 链接列）
- 全部 15 个页面态可达，无 NM；console 错误 0。

## 一句话优先级

P0 ×1（发布门整面缺）；P1 ×4（关系 chips 入口、我发起的视图、event_id 反查链、引用门读口）；P2 ×5（逐门明细 hover、账本链不可点、审批负载少两读数、热力口径、分页口径文档化）。
