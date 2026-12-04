# 决策处置记录 2026-12-04

编号唯一定义处仍是 `pending-decisions-20261204.md`；本文件只记「已拍板并落地」的结果，按编号追加。

## ④ 余 7 条 Scenario 证据裁定 —— 已落地（2026-12-04 06:0x）

- `employee-live-config` **整包归档** → `openspec/changes/archive/2026-12-04-employee-live-config/`，
  附 `archive-note.md` 逐条裁定三条 SHALL（「单字段即时生效」撤回、「版本退为快照」方向相反撤回、
  「live 审计」撤回）。未勾 2.1/3.1/3.4/4.2 全部撤回不实施。
  归档前过「无未实现 SHALL」闸：三条 SHALL 全部有明确裁定，无悬空实现。
- 基线 `scripts/scenario-evidence.baseline.json` 删除该 change 的 3 条冻结（只准减）。
- 现读数：`node scripts/check-scenario-evidence.mjs` → **46 条 Scenario，1 条冻结（console-employee-soul 的
  「管理员删除受管标记」，待决策⑤），0 条无证据，0 条基线已过期**，exit 0。
- 剩余未做：`console-employee-config-write` 三条补真实用例后打勾（不属归档动作，下一格候选）。

## ② 域服务双源 —— 已裁定（2026-12-04 07:0x）
- **裁定**：`bff-v4-serve/services/domain/` 是唯一真身。证据：8101 进程 cwd=`Projects/bff-v4-serve`、
  导入本仓 `services/domain/`；部署件 `cn.sekoi.domain-8101.service` 指本仓 `ops/domain-dev-server.py`；
  控制台读口经 BFF `PROXY_ROUTES`（22 条打 DOMAIN）一对一映射到 `8101/v1/*`，无前缀转发。
- **另两份副本冻结为参考物**（l2-dataplane 156 文件：缺 26/独有 9/改动 17；l7-ops 147：缺 26/独有 0/改动 11）。
  l2 独有的 9 个文件全是「员工实时配置层」（access_mode + live_config + 三个 test），**按 P1「配置即版本」
  与 ④ 归档不移植**：没有 live 写口就不需要 live 覆盖层，生效配置 = 生效版本。
- **迁移号撞车**：bff 023=`task_planned_at`/024=`pragmas`，l2 023=`access_mode`/024=`live_config`；
  规则本仓新迁移从 `030` 起编，任何来自 l2/l7 的迁移必须重编号。
- **落纸**：`bff-v4-serve/apps/console/DOMAIN-SINGLE-SOURCE.md`（裁定+证据+撞车表+地址默认值表）。
- **可执行闸**：`bff-v4-serve/scripts/check-domain-copies.py`（只读无网，exit 1=漂移）。冻结副本只允许
  「比真身旧」，独有或改动即红——那意味着有人在旧副本上继续开发。当前两行皆红，属已知历史差异，
  删副本须各自仓主动手（l2 无主，l7 属 `lane/L7-t15`）。
- bff 提交 `34ae1b53`，已推 `lane/console-task-actions`（远端 67ebbfa6..34ae1b53，ls-remote 回读一致）。
- **尾款**（2026-12-04 07:2x 已做，bff `472bea18`）：`CONSOLE_DOMAIN_BASE` 默认 `:8000`→`:8101`、
  `CONSOLE_RUNTIME_BASE` 默认 `:8001`→`:8103`（两处都是无人监听的空端口，env 缺失时域读口打空转、
  runs 面静默变「读不到」）；`ops/seakoi.env.example:68-69` 同步（模板原样带错值）；
  `_effective_config_live_map` 与路由 `response_map` 一并删除，回包原样透传——024 live 层已退役，
  BFF 再补 `liveConfig:null`/`overrides:[]` 就是编数据（读者会读成「实时层存在但为空」）。
  新 `apps/console/tests/test_bff_effective_config_passthrough.py` 钉三条：路由无 response_map、
  helper 不存在、上游无 live 键则回包也没有。bff 门禁 `bash scripts/check-python-tests.sh` →
  failed=0 passed=3309（基线 0）。**改动需重启 8092 才生效，本轮不重启（另一车道在用）。**
- **另一条腿待裁**：`ops/runtime-dev-server.py:85` 用 `SEAKOI_DOMAIN_BASE_URL` **直连 8101**，绕过 BFF。
  唯一事实源收敛的只是基址，不是调用拓扑；若产品要求「域读口全经 BFF」，这条必须先拍。
  同族客户端兜底：`ops/budget-ledger-rollover.py:14`、`ops/create-pilot-employee.sh:10` 默认 8101。

## ⑤ 受管标记语义 —— 已落地（2026-12-04 06:5x）
- `ChatModulePage` 原判定 `!content.includes(SOUL_MARKER) && !managedByConsole` 才跳过 ⇒ 控制台建档但
  用户删标记后仍被改写，违反「管理员删除受管标记」Scenario；而既有用例「克隆默认档留下的他人身份」
  要求继续校正。新增 `soulIsOurs(managedByConsole, content)`：正文含 `SOUL_MARKER`
  (`sekoi:employee-profile`) 归控制台；否则非控制台建档不归；控制台建档但无标记时读
  `GET /api/profiles/default/soul`，**逐字等于默认档原文**才归（识别克隆遗留），读不到 fail-closed。
- 新用例「管理员删除受管标记并改写内容」断言无任何 PUT；`console-employee-soul/tasks.md` §6 补记录；
  基线删该条冻结，`items` 现为 `[]`。提交 `8706d44996`，已推送。

## ⑥ 重启权归属（keepalive vs launchd vs systemd） —— 已落地（2026-12-04 06:1x，l7-ops `f27e6ce7c3`）
- **决定性实证：launchd 一个 sekoi 作业都没加载。** `launchctl list | grep -c sekoi` = 0；
  `launchctl print gui/501/cn.sekoi.v4-serve` → `Could not find service … in domain for user gui: 501`；
  `launchctl print gui/501` 头是 `service count = 510, active service count = 199, creator = loginwindow[426]`；
  `launchctl managername` = Aqua（同一域查的）；`/Library/LaunchDaemons`、`print-disabled` 均零 sekoi。
  而 `~/Library/LaunchAgents` 里 11 个 `cn.sekoi.*.plist` 全部 `KeepAlive=true + RunAtLoad=true`。
  ⇒ **plist 存在 ≠ launchd 在管**；只看 plist 会把「有 plist 没 bootstrap」的服务判给一个空监督者。
  进程侧同向：8100 ppid2003、8101 ppid67242、8103 ppid59219（shell 起的），8092/9122/54458/8642 ppid=1
  （nohup 后父退出），不是 launchd job 的形态。
- **双入口同时跑**（脚本头注释早写着「二选一」）：launchd 侧 pid 1453 = `/bin/sh
  Projects/sekoi-agent-os-l0-board/ops/keepalive.sh`（interval 45s，ppid 1，子 sleep 证明在循环）；
  cron 侧 `*/2 * * * * cd …l0-board && sh ops/keepalive.sh --once >> …/keepalive-cron.log`。
  且 launchd 那份的 `ProgramArguments`/`StandardOutPath` 都是**相对路径**，日志文件目录项已不存在
  （fd 指向 unlink inode，size=0）⇒ **七天输出全丢**；cron 那份 2.97MB 正常在写。
- **两副本已分叉**：部署副本 `sekoi-agent-os-l0-board/ops/keepalive.sh`（11-20 14:48，17024B，
  有 CR-038/039 加固 BOOT_GRACE/DOWN_THRESHOLD/probe_confirm/down-count，**无 v4-serve**）vs canonical
  `l7-ops/ops/keepalive.sh`（本轮并入加固 + v4-serve + supervisor）。加固来历：11-20 一次
  `http=000` 就 `stop`+`kill -9`，当天换人 9 次 ⇒ 只能把部署入口指到 canonical，不能反向覆盖。
- **日志佐证归属判断**：`keepalive-cron.log` probe 45941 行 / restart 66 行，`restart allow` 3 +
  `restart failed` 3 **全是 gateway**（12-02 16:56–17:12，可见 boot-grace/backoff 600s）；
  domain/runtime/v4-serve 零重启。真正需要拉起的是无 plist 的 gateway，有 plist 的三个今晚没出事。
- **改动**（l7-ops）：`launchd_loaded <label>`（`launchctl print gui/$(id -u)/<label>` 成功才算，
  必须 `|| return 1` 再 `return 0`，否则 113 被当函数 rc）；`supervisor_of` 改为 env 覆盖
  `SEAKOI_KA_SUPERVISOR_{C1,DOMAIN,RUNTIME,GATEWAY,V4_SERVE}` 优先、否则运行时实查 → launchd/self；
  `run_pass` down 分支顺序：probe-only → 阈值 held → **非 self ⇒ `restart deferred
  reason=supervisor=launchd label=…`（只告警不碰进程）** → boot-grace → 限流 → 重启。新参数
  `--probe-only`、`--supervisors`（6 列 svc/port/supervisor/launchd_loaded/label/pidfile）。
  self-check **37/37**；本机 `--supervisors` 读数**五项全 self / launchd_loaded=no**。
- 测试 `ops/tests/test_keepalive_supervisor.py` 7 例（PATH 前置假 launchctl + 死端口，不碰真服务）：
  表全 self/全 launchd 两态、probe-only 零动作、launchd owner 5 条 deferred 零重启、
  threshold=2 5 条 held、env 覆盖。门禁 `uv run --no-project --with pytest python -m pytest ops/tests -q`
  → **78 passed**（含他道 v4_proxy 两例）。
- 文档 `ops/KEEPALIVE-SUPERVISOR.md`：实证读数、双入口表、分叉表、新参数用法、
  以及**机器级收敛命令（不代做）** —— 推荐 A：`launchctl bootout` + plist 移入 `disabled/` +
  `kill 1453` + `crontab -l | sed 's#…l0-board#…l7-ops#' | crontab -`；B：留 launchd、删 cron 行、
  把 plist 两个相对路径改绝对再 `bootstrap`。想让 launchd 真托管服务就
  `launchctl bootstrap gui/$(id -u) …/cn.sekoi.<svc>.plist`，之后 `--supervisors` 自动变
  `launchd/yes`，keepalive 退成只读，**不需要改代码**。
- **仍未覆盖（下一拍）**：8092 console-bff、54458 hermes-dashboard 不在 SERVICES 也没 launchd 在管
  ⇒ 死了没人知道（8092 今晚 33 分钟前刚被手工重启）。纳入需各自探针口径（bff 需鉴权读口），单独一拍。
- 推送：`7e9aad5de0..f27e6ce7c3`，ls-remote 回读 `f27e6ce7c36258dd3cd74899a2f8c60c164c60be` 一致。
  未碰他道三个未提交文件（`docs/governance/lanes.yaml`、`scripts/lane-receipt.sh`、`ops/v4_proxy.py.bak.2339`）。

## ⑨ `/pairing` `/webhooks` `/ops`：前提过期——不是「无写路由」，是「匿名可写」（2026-12-04 06:1x）

**待决策 ⑨ 原文的前提错了**：它说这三族「路由可达但 BFF 无写路由」，建议摘页。实测不是摘页问题。

### 事实
- `l7-ops/ops/v4_proxy.py` 的 `HERMES_API_EXACT` 含 `/api/pairing`、`/api/webhooks`，
  `HERMES_API_PREFIXES` 含 `/api/pairing/`、`/api/ops/`、`/api/webhooks/`
  （注释写明 2026-12-03 扩容）⇒ **这三族直通 54458 仪表盘并注入部署令牌，不经 BFF 写门**。
- 8082/8092 BFF 同路径 → `401 console.unauthenticated`；9122 同路径 → `200`
  （`GET /api/pairing` = `{"pending":[],"approved":[]}`，`GET /api/webhooks` = 200）。
- 匿名写实测：`POST /api/pairing/clear-pending` → **200 `{"ok":true,"cleared":0}`**；
  `POST /api/ops/doctor` → **200 `{"ok":true,"pid":80458,"name":"doctor"}`——真起了一个进程，副作用已发生**。
- 54458 `/openapi.json` 的 ops 面含 `import`/`import-upload`/`dump`/`config-migrate`/`debug-share`/
  `backup`/`checkpoints`/`hooks`/`doctor`/`prompt-size`/`security-audit`（多为 POST），
  `POST /api/pairing/approve` = 「批准即放行一个平台用户」⇒ 后果不止「页面没写口」。
- 9122 监听 `*:9122`，但 `_auth_guard()` 只放行回环 ⇒ 实际暴露面 = 本机任意进程/本机浏览器。

### 处置（两笔，分属两个车道，必须分清）
- **cookie 门**：并行车道在 `e31645e5aa`（消息是 OPTIONS 探针那条，门是搭车落的）已加
  `CONSOLE_SESSION_WRITE_EXACT`/`write_needs_console_session`/`_console_session_ok`/
  `_require_console_session` 与 `do_POST` 分支。**这笔不是我的交付**。
- **我方增量 `0001fae47d`**：①Origin 同站收口——带了 `Origin` 必须等于 `Host`，否则
  `403 console.csrf_origin`（cookie 门之后「跨站借浏览器 cookie 发 POST」是新面，本代理拿不到
  BFF 双提交令牌，只能弱一档收口；不带 Origin 的 curl/脚本仍要过身份门）；
  ②新 `ops/tests/test_v4_proxy_write_gate.py` 11 例（无 cookie 401 且仪表盘零命中 / 带 cookie 200 /
  跨站 Origin 403 零命中 / 同源 200 / 判定表不误伤 `/api/sessions`、`/api/tools/toolsets`、
  `/api/mcp/servers`、`/api/cron/jobs`、`/api/pairingx`）。
- 门禁 `uv run --no-project --with pytest python -m pytest ops/tests -q` → **102 passed**。
- **生效需重启 9122**：本轮不重启（并行车道在用）⇒ 线上仍是旧代码，别当已生效报。

### 读侧残留（记一笔，未动）
`GET /api/ops/checkpoints|hooks` 匿名 200（当前都为空：`{"sessions":[],"total_bytes":0}` /
`{"hooks":[],…}`，配了 hook 就会露命令行）；`GET /api/ops/backup/download` 缺 `archive` 参数回 422、
`GET /api/ops/backup` 404 ⇒ 不构成「匿名拖走整库」。这三族读侧是否也该要会话，属口径问题，
写待决策，不在本拍扩面。

## ⑥b 补充：bff 已纳入 keepalive（`2c4f5178f9`）

8092 由 `SERVICES` 第六项覆盖：探针 `GET /api/health`，`000`=down，**`200/401/403`=ok
（401 是 fail-closed 的正常证据）**，其余=warn（不重启）；`restart_svc` 走既有
`ops/console.sh bff stop|start`（不新造启停）；self-check 41/41；实测线上
`bff probe OK port=8092 http=401`。**但机器上实际在跑的是 l0-board 旧分叉副本**，
canonical 生效要等用户把 launchd/cron 指向 `l7-ops/ops/keepalive.sh` ⇒ 本机「bff 已被看护」
暂不成立。54458 dashboard 仍无 sanctioned 启停脚本，只记待决策。

## ⑨附 · 写口门在临港实例上验证，并纠正两处读数（2026-12-04 06:3x）

在 **9123** 起一份 HEAD 代码的临港实例（`V4_SERVE_PORT=9123 SEAKOI_V4_DIST=…/hermes_cli/web_dist python3 l7-ops/ops/v4_proxy.py`，cwd `/`，验证完即 kill），
用匿名 curl 打同一批路径，把 e31645e5aa + 0001fae47d 的说法从「代码里有」变成「跑起来是」：

| 请求（无 cookie） | 9123 = HEAD | 9122 = 线上 |
|---|---|---|
| `POST /api/pairing/clear-pending` | **401** `console.unauthenticated` | 401 同 |
| `POST /api/ops/doctor` | **401**（未起进程） | 401 同 |
| `POST` 带 `Origin: http://evil.example` | **403** `console.csrf_origin` | **401**（无 Origin 门） |
| `GET /api/pairing` | 200 `{"pending":[],"approved":[]}` | 200 同 |
| `OPTIONS /agent-api/api/employees` | **401** `identity-check-failed` | 401 同 |

### 纠正一：`X-Console-Reason: identity-check-failed` 不是反代自造的
首见时它不在 `ops/v4_proxy.py`（worktree 与任何提交都 0 命中），一度怀疑线上跑着废弃代码。
全树 grep 定位：该串在 **BFF 的 `apps/console/server.py`**（l2-dataplane / tasks/AP-05 各副本同有）。
反代只是把上游头透传出来 ⇒ **OPTIONS 的答案来自 BFF，不是 v4_proxy 自己的判定**，线上与 HEAD 一致，不存在「不可复现构建」。

### 纠正二：`OPTIONS` 匿名不是 405，是 401
`e31645e5aa` 的消息与台账 §20 都写「BFF 直连同路径诚实答 **405 console.read_only**」。
实测匿名打是 **401 `console.unauthenticated` + `X-Console-Reason: identity-check-failed`**——
BFF 的身份检查在方法判定之前，405 只在**已登录**时才是诚实答复。
影响：控制台能力探针（`PROBE_METHOD=OPTIONS`）若在未登录态采样，读到的是「未登录」而不是
「这条方法只读」；芯片文案若把 401 归到 `closed` 是**碰巧对**，归因链却是错的。属读数口径问题，
不是功能红；已登录态仍应得 405（未在临港实例上验，因需真 cookie，记为残余）。

### 线上与 HEAD 的实际差
9122 进程 `pid 88872`，`lstart 06:17:28`（文件先落、06:18:09 才提交 e31645e5aa ⇒ **线上 = e31645e5aa 的内容**），
故线上有 cookie 门 + do_OPTIONS，**只缺 0001fae47d 的 Origin 收口**（所以跨源写仍是 401 而不是 403）。
不收口也拦得住（无 cookie 先死），但「跨站借已有 cookie 写」这条面要等 9122 重启才关。

## ⑨丙 · 提案面板两处可信度修复已上屏（`5559ed6d9f`，构建 06:4x）

审计他道面板（`02518ddd0d` 交付）后修两处，均属「读数不可信」而非重构：

1. **空态主语跟筛选走**：`filter=pending` 且为空时原文写「该员工暂无配置变更提案。」——把
   「这一档为空」说成「该员工没有提案」，员工可能只有 approved/rejected。现 `all` 与筛选态
   分开措辞（后者明写「只代表这一档为空」）。
2. **批准后重读与生成版本比对**：`rereadEffective(id, expectedVersionId)` 比对回包
   `version.id` 与 approve 回的 `versionId`，三态上屏：即本次生成 / 不是本次生成 / 无法确认。
   修前读者看到「当前 v3」无法判定它是不是刚批准出来的那个。

审计中确认属真（不改）：409 `employee.proposal_conflict_base_version` 按 code 点名冲突字段、
status 服务端直出、写口带 `Idempotency-Key`+`X-Console-CSRF` 且非 2xx 必抛、错误态不冒充空态。
残留未修：刷新回第一页致「已加载 N 条」缩水；成功 notice 不随重读复核（可二次批准）。

**上屏证据**：`node_modules/.bin/vite build` → `hermes_cli/web_dist/index.html` 06:4x 重建，
entry `index-BEHkeKqw.js` → **`index-Dm0s7C8D.js`**；新文案在懒加载块
`assets/EmployeeDetailModulePage-BWO52-KS.js`（`grep -l` 命中「即本次生成的版本」「只代表这一档为空」）；
9122 `/` 与 `/assets/index-Dm0s7C8D.js` 均 200（size 241325），`curl / | grep` 取到的 entry 与新构建一致。
未做浏览器级渲染复核：现有员工没有「pending 为空但有其它状态」的数据可造，资产级证据为本拍口径。

## ⑨丁 · 提案面板「成功条与待审钮共存」已修，并纠正一处误判（8df2340844）

### 修的是什么
`ConfigProposalSection.tsx` 的 `submitDecision`：批准/驳回成功先写行内成功条，再 `void refreshList()`。
若重读回来该行**仍是 `pending`**（服务端慢、或本次操作其实没成立），页面会同时显示
「已创建新版本…」和可点的「批准」钮 ⇒ 读者会重复提交。

处置：新增 `reconcileNotices(rows)`，在 `refreshList` 成功分支 `setList(...)` 之后调用；
对已有 `kind==="ok"` 的行内 notice，若同 id 在新列表里仍为 `pending`，降级为错误条
「列表重读后这条仍显示为「待审批」：本次操作结果未在列表里成立，请点「重新读取」核对后再决定，不要重复提交。」；
行已变 approved/rejected 或消失则保留成功条。**不本地改写 status**（列表仍以服务端为准）。

新用例 ⑬ 钉这条路径（`listSecond` 回 pending + approve 200 → notice `data-kind=error`、
状态仍显示「待审批」、不含「已创建新版本」）；既有用例 ⑤（重读已批准）仍期望成功条，
用来钉「只在冲突时降级」。

门禁：`tsc --noEmit -p tsconfig.app.json` exit 0；`vitest run src/modules/employee-detail` 18 files / 299 passed；
`vite build` 成功，entry `index-Dm0s7C8D.js` → `index-B3LTK3US.js`，9122 已服新 entry（200）。

### 纠正：本轮曾误判「refreshList 的 catch 是空操作」
读代码时 `sed` 输出被折叠成 `§ref` 摘要，`setNotices((prev) => ({ ...prev }))` 被读成整个 catch 体。
实际 catch 早已写 `notices.__refresh__ = {kind:"error", text:"列表已写入，但重读列表失败；请点「重新读取」核对。"}`，
`git show HEAD:web/src/modules/employee-detail/ConfigProposalSection.tsx | grep -c __refresh__` = 5。
⇒ **该缺陷不存在，无需修**；记在这里，避免下一拍重复劳动。教训：`sed` 输出经压缩器可能只留摘要行，
判「某行是否为空操作」必须用 `read` 指定 offset 或 `git show … | grep -n` 看原文。

## ⑨戊 · 提案列表刷新缩水已修（d7e0a1898b）

**缺陷**：批准/驳回后的静默重读 `refreshList` 恒 `cursor=null` + 默认 `limit=20`。读者翻到第 3 页
（已加载 60 条）再操作，列表静默缩回 20 条，「已加载 N 条」随之变小——看起来像提案消失了，
而不是「刷新只取了第一页」。属「不可信读数」。

**改法**（`ConfigProposalSection.tsx` + `configProposals.ts`）：
- `proposalListUrl` / `fetchProposalPage` 增可选 `limit`，默认仍是 `PROPOSALS_PAGE_LIMIT`(20)；
  新增 `PROPOSALS_MAX_LIMIT = 100`，与域侧 `_parse_proposal_limit` 上限一致（超过 400 `request.invalid_query`）。
- 新增 `loadedRef`（`list.k==="ready" ? items.length : 0`）。
- `refreshList` 按 `target = max(20, loadedRef)` 取回；每页 `min(100, target - 已取)`，
  按 `nextCursor` 续取，按 `proposalId` 去重；取不够时保留实际条数与真实 cursor（不伪造「已全部加载」）。

**证据**：新用例 ⑭（首屏 20 + `nextCursor` → 点「加载更多」得 40 → 批准 → 断言末次列表请求
`limit=40`、仍渲染 40 行、状态以重读为准）。门禁：`npx tsc --noEmit -p tsconfig.app.json` 0；
`npx vitest run src/modules/employee-detail` → **18 files / 300 tests passed**；
`npx vitest run .../ConfigProposalSection.test.tsx` → 17 passed；pre-commit lint web 0 error。

**上屏**：`cd web && node_modules/.bin/vite build` → entry `index-B3LTK3US.js` → **`index-biwlTvb5.js`**，
9122 `/` 的 entry 与新构建一致、`/assets/index-biwlTvb5.js` 200（241325B）。

**必须记账的一条**：本次构建时工作区另有他道未提交的 `web/src/modules/metrics/MetricsModulePage.tsx`
与 `metrics.provider.gap.test.tsx`（`git status` 可见），构建因而**把这两处半成品打进了产物**
（build 通过、语法完整，但内容不属我的交付）。教训：build 前不仅要核员工详情目录，要核
**整个 `web/src` 是否干净**；共享工作区里「构建即发布」，他道在飞时构建会把别人的中间态推上屏。

---

## ⑦ 主模型列：按 A 方案落地（2026-12-04 10:0x，hermes `d9a3ad869b`）

员工列表「主模型」列不再整列「未接入」，改为指针「看详情」（`emp-dim`），title 写明三条员工域读口
（/api/employees、/api/matrix、/api/employee-versions）都不回传主模型字段、档案级 /api/profiles 不按员工区分，
真读口在员工详情「模型路由」（/api/model/info?profile=emp-…，一档一请求）。因整行是 `<Link>`，格内不能再放 anchor/button，
故不改交互、只改文案；375 断点本就 display:none 掉该列。

门禁：tsc 0；`vitest run src/modules/employees` 159 例绿；全量 vitest 1 failed/653 passed（唯一红 font-scale=⑧）；
build entry `index-DwQTrfhT.js` 与 9122 一致；assert-375 `#/employees` fail=0。
证据：`docs/_artifacts/plan-20261203/employees-model-column-beat-20261204.md`。
