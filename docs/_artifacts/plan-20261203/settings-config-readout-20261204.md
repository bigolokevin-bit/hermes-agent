# 设置页九卡「配置值当前不可读」纠偏（2026-12-04 08:5x）

## 缺陷
九张设置卡（调度 / 检索 / 模型 / 通知 / 网络 / 存储 / 审批 / 规则 / 钩子）卡底一律声明
「配置值当前不可读」，而同页 `ProviderKeyTable`、`CheckpointTable`、`ConfigGaps` 已直读
`/api/config`（9122 → 200，写口 405）。同一页对同一读口给出两种结论。

## 为什么不能直接填值
骨架字段与配置键不是一一对应，按名字填就是换名假接：

| 骨架字段 | 候选键 | 实读 |
|---|---|---|
| 最大并发运行 | `max_live_sessions` / `max_concurrent_sessions` | 16 / null（键在、未设置） |
| 单次运行超时 | `agent.gateway_timeout` / `cron.script_timeout_seconds` | 1800 / 3600 |
| 失败重试 | `agent.api_max_retries` / `auxiliary.transient_retries` | 3 / 2 |
| 时间格式 | `display.timestamps`（是否显示时间戳） | false，不是 12/24 小时制 |
| 出站模式 | `proxy.enabled` + `security.website_blocklist.enabled` | 两个开关，不是三选一 |

## 处置（`2ae0a6d7fc`）
- 新增 `configReadout.ts`：九卡逐键读数，四态 = provided / nullish（键在值为空）/
  absent（回包无此键）/ failed（读取失败）；`readPath` 区分「没有键」与「键在值为 null」。
- 新增 `ConfigReadoutCard.tsx`：卡内「上游配置读数」，可展开逐键明细（值 + 路径），
  路径上屏可审计；失败走 `failureCopy("label")`，不新造第九种说法。
- `FIELD_FILLS` 只放开四处语义一一对应：`model`、`fallback_providers`、
  `display.compact`、`checkpoints.max_total_size_mb`。
- 真 0 与缺读口分开：配置层 `hooks` 为空写「0 个键（空）」；`fallback_providers` 为空写
  「未配置（0 条）」；检索默认值在 Hermes 配置里确实没有这一段，写「没有这一段」。

## 读数
- 真机 9122 + 登录态：`model-text=qwen3.8-flash`、`model-fallback=未配置（0 条）`、
  `notify-density=舒适`、`st-limit=500 MB`、`sched-concurrency=未读到`、
  `set5-cfg-tag-models=已读到 · 3/5`、`hooks` 行「0 个键（空）」、
  检索「没有这一段」；页面 `配置值当前不可读` 出现次数 0。
- tsc 0；settings 6 文件 36 例全过；全量 vitest 1 failed（既有 font-scale 棘轮，待决策⑧）/
  4965 passed；375 腿 `#/system?tab=defaults` fail=0 notMeasured=0；
  failure-copy 33 处（未升）；build entry `index-gTWy86oU.js` = 9122 所引。

## 未动
- `ConfigGaps` 仍独立请求一次 `/api/config`（同一路由、同一事实源，不是双源）；可在下拍
  与 `SettingsPage` 的 probe 合并成一次请求。
- 逐动作权限、模型价目、实时存储占用、快照清单、运行时钩子列表仍无读口（非本格范围）。
