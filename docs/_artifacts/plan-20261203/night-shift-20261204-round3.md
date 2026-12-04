# 夜班续跑 round 3（2026-12-04 09:00 起）——交接

主题不变：优先修「页面说没有读口，其实上游有数据」的假缺口/假状态，其次配置提案、
Bisheng workflow 接入、部署准备。每拍一格，独立提交、独立门禁，写口回读才算成功。

## 本拍已交付（hermes `2ae0a6d7fc` + 记账 `293e57c8a6`，均已推回读）
设置页九卡不再自称「配置值当前不可读」：同一页 ProviderKeyTable / CheckpointTable /
ConfigGaps 早已直读 `/api/config`（9122 GET 200，写口 405）。
- `configReadout.ts`：九卡逐键读数，四态 = provided / nullish（键在值为空）/ absent（回包无此键）/ failed；
  `readPath` 区分「没有键」与「键在值为 null」。
- `ConfigReadoutCard.tsx`：卡内可展开逐键明细（值 + `/api/config · 路径`）。
- `FIELD_FILLS` 只放开四处语义一一对应：`model`、`fallback_providers`、`display.compact`、
  `checkpoints.max_total_size_mb`。其余（最大并发运行、单次运行超时、时间格式、出站模式等）
  保留「未读到」并在行下点名候选键——双候选字段按名字填就是换名假接。
- 真 0 与缺读口分开：配置层 `hooks` 为空写「0 个键（空）」；`fallback_providers` 为空写
  「未配置（0 条）；检索默认值在 Hermes 配置里确实没有这一段，写「没有这一段」。

## 门禁读数（本拍实测）
| 项 | 读数 |
|---|---|
| `npx tsc --noEmit -p tsconfig.app.json` | 0 |
| `npx vitest run src` | **1 failed / 4965 passed**（唯一红仍是既有 `font-scale.test.ts` BASELINE_LITERAL=292 vs 现算 382，待决策⑧，另一车道在收） |
| settings 目录 | 6 文件 36 例全过（含新增 `configReadout.test.ts` 10 例） |
| `node_modules/.bin/vite build` | 0；entry `assets/index-gTWy86oU.js` = 9122 所引；产物在 `hermes_cli/web_dist/`（outDir 不是 web/dist） |
| 375 `assert-375 --only-routes='#/system?tab=defaults'` | fail=0 notMeasured=0（登录态 whoami 前置 200） |
| `check-failure-copy.mjs` | 33 处 / 基线 33（未升；新增失败态已走 `failureCopy("label")`） |
| 真机页面读数 | 文本模型 qwen3.8-flash、回退链未配置（0 条）、密度舒适、存储上限 500 MB、最大并发运行仍「未读到」、`set5-cfg-tag-models=已读到 · 3/5`、页面「配置值当前不可读」出现 0 次 |

注：全量用例数由上一轮的 5013 降到 4966，非本拍造成（同树另有车道在改 deploy docs 与测试），
下拍若要报环比先核对是谁动了用例。

## 三仓 tip（09:00 现查）
- hermes-agent `lane/hermes-console`：`293e57c8a6` == `ls-remote` 回读；工作区只剩他人的 `docs/_artifacts/**` 未跟踪件。
- bff-v4-serve `lane/console-task-actions`：`bea58059` == 远端；工作区有他人未提交 `docs/governance/lanes.yaml`。
- l7-ops `lane/L7-t15`：`49452c29`；工作区有他人未提交 `lanes.yaml`、`lane-receipt.sh`、`v4_proxy.py.bak.2339`。

## 下一格候选（按优先级与证据强度）
1. **身份页「最近管理员操作」卡**：`/api/audit` 200 有数据，但接哪几列属产品取舍（时间 / 操作者 /
   动作 / 目标 / 结果），按纪律应先写「待决策｜」note 再动，或只上「最近 N 条审计事件」不带结论。
2. **知识模块 39 处「无读口」文案复核**：`/api/knowledge/spaces` 在登录态下可读（侧栏文案已按此改），
   但 sources/ingest/search/document-detail 确为诚实 404（`knowledge.not_wired`）。需逐条对读口，
   只改与实测矛盾的那些，别把真缺口洗白。
3. **配置提案用户侧入口**：域与 BFF 已闭（P2），但前端提案列表/审批页是否有真入口未验。
4. **P6 systemd 迁移**：env 单源+缺失即 fatal、venv 锁定、12 个 launchd 单元转 unit。
   注意另一车道正在改 `docs/_artifacts/plan-20261203/systemd/`，动前先看其最新提交，别并发改同一文件。
5. 内部小债：设置页 `ConfigGaps` 仍独立再取一次 `/api/config`（同一路由、非双源），
   可与 `SettingsPage` 的 probe 合并成一次请求，属可做可不做的清理。

## 待拍板（唯一编号处 `docs/_artifacts/plan-20261203/pending-decisions-20261204.md`，未动）
① 飞书 app secret 轮换（等用户；验收是 grep -c 错误停止增长，不是 /test Connected）
② 域服务双源（8101 跑 bff 的 services/domain 副本；建议认 bff 为唯一事实源）
③ 八孤儿模块处置 ④ 余 7 条 Scenario 裁定 ⑤ soul 受管标记冲突 ⑥ keepalive vs systemd 重启归属
⑦ 员工列表主模型按行扇出（已落盘）⑧ font-scale 棘轮（现算 382 / 基线 292）⑨-⑪ 见文件
⑫ 概览采集时刻结构性为空三选一（A 需重启 8103）

## 环境坑（沿用，勿再踩）
- 构建产物在 `hermes_cli/web_dist/`，不在 `web/dist/`；判 entry 用 9122 首页 `assets/index-*.js` 对照。
- 9122 的 curl 不带 cookie 必 401；读数一律用 Playwright `channel:"chrome"` +
  `~/.local/state/sekoi-ops/ui-qa-auth-state.json`，先断言 `/agent-api/api/employees` 200。
- `tokenade` 会把大输出折叠/落 stash；`knowledge.list` 单次回 200 条 note，全量约 25 万字符，
  别整段读——用 `jq` 查 stash 文件。**项目 note 已达 200 条上限**，新进展只能覆盖旧 id
  （本轮覆盖 `0314004e-4463-4777-ab3b-6c2c729370ea`）。
