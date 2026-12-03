# 夜班交接补充（2026-12-04 06:30，本轮末尾）

本轮先修了三条「仪器假红」，再修了一处真实读数缺陷。之后所有剩余格子都撞到
「需用户拍板」或「需重启/需独立车道」的门槛，故在此落交接，不再自行推进。

## 本轮交付（均已推送 + ls-remote 回读）

| 仓库 | 提交 | 内容 |
|---|---|---|
| hermes-agent | `eaa5d8842f` | crawl-routes 三处伪读数：transport 腿带 storageState cookie；逐页 apiStatus 实测；渲染腿 `:employeeId` 真替换 |
| l7-ops | `e31645e5aa` | `do_OPTIONS` 转 BFF（/api/*、/agent-api/*），`is_bff_path` 单一判定；12 条用例 |
| hermes-agent | `8592dac221` | console error 归因新增 `expected-probe`（405 探针不是缺陷），`--self-check` 8 夹具 |

线上读数（9122，登录态）：crawl ok=true、51 页、contentEmpty 0、deadLinks 0、
`envAttribution={"expected-probe":2,"not-wired-404":8,"unclassified":1}`；
deniedEndpoints 12 = 8×诚实 404 + 1×`503 /api/model/options`。
审批页芯片：`data-probe-state=closed` + 采集时刻（修前 unknown / 采集时刻「—」）。

## 下一轮候选（按价值/可行性）

### A. 助手配置写口（Bisheng assistant update）— 上游契约已探明，但本夜无法真机验证
- 上游：`PUT /api/v1/assistant`，体 `AssistantUpdateReq`
  （`bisheng/api/v1/schemas.py:274`）。**字段语义是「空串=不更新」的谎言**：
  `AssistantService.update_assistant`（`api/services/assistant.py:518-546`）
  对 `desc/prompt/guide_word/guide_question/model_name/temperature/max_token`
  **无条件赋值**，只有 `name`、`logo`、`knowledge_auth` 判了空/None。
  故部分更新必须「先读 info → 合并 → 全量 PUT」，否则一次改描述会把 prompt、
  model_name、max_token 一起清空。
- 权限：`check_update_permission_async` → 非本人/无权限抛错；重名抛
  `AssistantNameRepeatError`。业务错误仍是 HTTP 200 + `status_code`，必须按 body 判。
- 阻塞原因（两条都可解，但都不归本夜）：
  1. `bff-v4-serve` 工作区有他道未提交的 `apps/console/server.py` 等改动，
     直接改同文件会把两份工作混进一笔提交；须另开 worktree/独立车道
     （从 `origin/lane/console-task-actions` 起）。
  2. 8092 进程当前是 stale-code（`Restart required: running 7d7144da51 vs disk
     e328950d1b`），新写口上线必须重启 BFF，而他道未提交改动会被一并推上验收脸。
- 建议顺序：他道提交/收口后 → 重启 8092 → 再开此格（先 BFF 写口 + 回读，再前端编辑面）。

### B. config-write 4.1 / 4.2（停用工具组、改身份正文后新会话验证）
需要真会话运行（runtime 8103），且 8103 的 `HERMES_METRICS_BASE` 仍指退役 9119
（待决策⑪，一行 env 但要重启生产进程）。这两条是「验证」而非「实现」，
在 9119 未收口前跑出的结论会被 3s 超时污染。

### C. `503 /api/model/options`（BFF stale-code 守卫）
不是缺陷，是新旧代码守卫的诚实应答（正文自带 running/disk 两个 sha）。
前端已按失败态渲染（`models.idle.test.tsx` 有 503 用例），不假 0。
解铃只在重启 8092，理由同上。

## 不做的事（需用户拍板）
字阶⑧（A 方案把非令牌降到 154，一次全绿）、⑪ 8103 env、③ 8 个孤儿模块删除、
⑨ 摘 `/pairing` `/ops`、⑥ keepalive 与 systemd 归属。均在
`decision-brief-20261204.md` 一页决策单里。

## 仪器现状（后来者直接用）
- `web/scripts/crawl-routes.mjs --base http://127.0.0.1:9122 \
  --auth-state ../docs/_artifacts/parity-own/storageState.json --out /tmp/x.json`
  - 显式传 `--auth-state` 但 cookie 不被接受时 **ok=false / exit 1**（不再假绿）；
  - `--self-check` 只跑归因夹具，8 条，含 `>=` 界的破坏性反证（多出的 error 必须回落 unclassified）。
- 眼球验证前记得 `launchctl kickstart -k gui/$(id -u)/cn.seakoi.v4-serve`（改 l7-ops 时），
  BFF 改动则需 `cn.seakoi.console-bff`，且会连带把他道未提交改动推上线。
