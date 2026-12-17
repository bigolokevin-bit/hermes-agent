# /approvals 骨架块清单（console-v4-skeleton.html L3318–3581）

基线：`docs/console-v4-skeleton.html` 第 3318–3581 行，`<section data-mod="approvals">`。
本页只有一个外层 tab 条（shell 拥有）；模块内无第二个 `role="tablist"`。

## A. pane `history`（本次交付主面，`?tab=history`）

| # | 块 | 骨架形制（逐项抄自源码） | 实现口径 |
|---|---|---|---|
| H1 | 页头 | `data-title="历史决策"`；`data-sub="近 7 天 · 74 项 · 通过 61 · 驳回 13"`；`data-acts="导出 CSV\|ghost;筛选\|"` | 标题归 shell tab 条；模块内左侧副行用真读数（项数 + 状态分布），右侧「导出 CSV / 筛选」动作 |
| H2 | 卡头 | 无（历史 pane 只有一张卡，卡头由 filterbar 充当） | 直接 filterbar |
| H3 | filterbar | 一行：搜索输入(`.inp`，占位「搜索事项、发起人、审批人」) + 结果 `select`（全部结果/通过/驳回/超时）+ 类型 `select`（全部类型/对外发送/预算/删除/安装）+ 弹性空隙 + 右侧 `xs muted mono` 读数「74 条 · 显示 11」 | 搜索（真 q）+ 结果 select（真 status）+ 类型 select（本地 changeKind）+ 右侧「N 条 · 显示 M」 |
| H4 | 表头 | 8 列：时间 · 事项 · 发起 · 审批人 · 结果 · 耗时(hide-sm) · event_id(hide-sm) · 备注(hide-sm)。th 高 32px，9px mono 大写字距 .11em，`--fg-3`，底边 1px line | 同一 8 列 + 行末工具列（骨架无，保留现有复制/详情能力） |
| H5 | 行 | 36px 高，12px，单行省略；hover 底色 3.2% 白；底边 `--line-3`；事项可 `wrap`（max 560px 省略） | 40px 档（含两行小字时），数字等宽，事项主行 + 副行 |
| H6 | pill 态 | `.pill` 10px mono / 16px 行高 / 圆点 4px；ok=通过，bad=驳回，warn=待批，mut=超时；事件编号 mono xxs 链接 | ok/warn/bad/info/mut 各归其义；圆点常驻 |
| H7 | 卡内小字 | 备注 `xs muted`；event_id `mono xxs` `--fg-3` 无下划线 | 备注 11px muted；编号短码 10px mono |
| H8 | 空态 | 保留表头 + 36px 行形制（不是居中小灰字） | 保留表头，一行 36–40px「没有符合条件的记录」，各列保持 — |
| H9 | 页脚 | `.bd.mid` 顶部 1px line：左「审批记录与审计事件同源，可在审计与安全中按 event_id 反查」(`xs muted`)，右「第 1 / 7 页」(`mono`) | 同源句 + 分母诚实句 + 右侧页码（无游标时「第 1 / 1 页」） |
| H10 | 详情 | 骨架无常驻右栏（整宽单表） | 选中行后在表卡下方展开整宽详情卡（保留 `apr5-detail` 读口与键盘通道） |

## B. pane `pending`（同页另一 pane，形制对齐用）

| # | 块 | 骨架形制 | 实现口径 |
|---|---|---|---|
| P1 | 页头 | `data-title="待处理"`；`data-sub="6 项 · 1 项超 2 小时 · 最早 09:41 起"`；`data-acts="批量通过\|ghost;全部指派给我\|pri"` | 真读数来自 approval-stats（pending/dueSoon/asOf）；缺口径即省略，不写 0 |
| P2 | 关系 chips | 3 枚 chip（全部待办 6 / 我发起的 6 / 配置发布 4）+ 右侧 `xs muted` 说明 | 关系维用文字 chip，不占 tab |
| P3 | 计数行 | 左「全部待处理 16 · 其中待我处理 6」，右「按等待时长排序」`mono` | 有真值才出 |
| P4 | 待办队列卡 | 6 列：事项(wrap，带 `· 副句`) / 类型(pill) / 发起(xs) / 等待(num, right) / 风险(pill, right) / 操作(right: 通过 + 驳回 ghost)；行 36px | 行内通过/驳回走真写口，禁用时 `data-planned` + aria-disabled |
| P5 | 批量操作卡 | 卡头「批量操作」+ meta「仅同类型可批量」；一行按钮 + 右侧不可批量说明 | 仅同类型可批量，保留门控 |
| P6 | 今日办结卡 | 5 列：时间(num) / 事项(wrap) / 审批人(xs) / 结果(pill) / 耗时(num, hide-sm) | 只列当日已决，真零形制 |
| P7 | 右栏 | 审批负载卡（大字 6 + 中位等待 pill + kv 四行）/ 谁在等卡 / notice「对外发送不可自动通过」 | 右栏 12px 间距，卡头 11px 微标签 |

## C. 硬规则对照

- 一屏一排 tab：模块内零 `role="tablist"`（`tablists=1`，归 shell）。
- 行高：主行 36–40px；数字等宽；pill 带圆点；卡头 11px + 右侧 11px 小链接；卡间 12px。
- 375 无横向溢出；不出现 `console.*` / `approval.*` / 长裸 id。
- 页头副行拿不到真值即省略，不写 0；空态保留行形制。