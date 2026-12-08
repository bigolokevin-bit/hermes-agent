# SB2 部署 Runbook（2026-12-04 实测口径）

目标机：`root@100.86.78.124`（Tailscale SSH，hostname `surface-node`）。
硬件实测：Intel i7-8650U 4C8T / 15 GiB / `/` 202 G 可用 / Ubuntu 内核 `7.3.4-2-surface` / x86_64。
软件实测：系统 Python **3.14.4**（无 3.12）、`uv` 在 `/root/.local/bin/{uv,uvx}`（不在非登录 shell 的 PATH）、`uv python install 3.12` 已装成 **3.12.16**、Node **v22.23.5** + npm 10.9.9、Docker 29.1.3 零容器。
端口实测：8101/8103/8104/8092/54458/9122/7860 **全空**；Dify 不在这台。

## 0. 链路铁律（先读，避免又花一小时）

- 本机（Mac Studio）是对称 NAT（`tailscale netcheck` → `MappingVariesByDestIP: true`），到 SB2 **只能走 DERP 中继**，实测吞吐 **1–2 KB/s**，且 `ssh:22` 会周期性 `not responding`。
- ⇒ **禁止从 Mac 往 SB2 推任何大文件**（tar/scp/rsync 全试过：128K 截断包、2.5M 包 600 秒只到 133KB）。
- ⇒ 一切大块内容走 SB2 自己的公网（GitHub / npm / nodejs.org / pypi），速度正常。

## 1. 源码上机（已完成的形制）

四份工作树都在 `/root/seakoi/`，SB2 直接 `git clone --depth 1 --single-branch`：

| 目录 | 远端 | 分支 |
|---|---|---|
| `hermes-agent` | `github.com/bigolokevin-bit/hermes-agent`（公开） | `lane/hermes-console` |
| `bff-v4-serve` | `github.com/bigolokevin-bit/seakoi-agent-os`（私有） | `lane/console-task-actions` |
| `l7-ops` | 同上 | `lane/L7-t15` |
| `l0-board` | 同上 | `main` |

坑：仓名是 **`seakoi-agent-os`（seakoi 带 a）**，写成 `sekoi-agent-os` 会得到 `Repository not found`（GitHub 对「无权限」与「不存在」都回 404）。`l7-ops.git`、`sekoi-agent-os-l0-board.git` 这两个独立仓**不存在**，它们是同一 monorepo 的分支。
私有仓用一次性 PAT：`https://<token>@github.com/...` 克隆 → `git remote set-url origin <无 token URL>` → `rm -f /root/.ghtok`。

## 2. 前端构建（不传 web_dist）

仓根 `package.json` 声明 `"engines": {"node": ">=26"}`，SB2 只有 22.23.5：

```
# 首选：绕过 engine 门跑装依赖（不改仓内文件）
cd /root/seakoi/hermes-agent
pnpm install --frozen-lockfile --config.engine-strict=false
pnpm --filter web exec vite build        # 产出 hermes_cli/web_dist

# 退路：装 Node 26 到 /opt/node26，再前置 PATH
curl -fsSL https://nodejs.org/dist/index.json | head -c 400   # 取当前 v26.x
curl -fsSL https://nodejs.org/dist/v26.x.y/node-v26.x.y-linux-x64.tar.xz -o /tmp/node26.txz
mkdir -p /opt/node26 && tar xJf /tmp/node26.txz -C /opt/node26 --strip-components=1
export PATH=/opt/node26/bin:$PATH
```

pnpm 由 corepack 提供（`corepack enable --install-directory /root/.local/bin` → 12.26.0）。
`web/` 下没有 lockfile，唯一 lockfile 在仓根（`pnpm-lock.yaml` + `pnpm-workspace.yaml`），所以**必须在仓根装**，不能在 `web/` 里 `npm ci`。

## 3. Python 侧（不需要 `uv sync`）

四仓都没有 `pyproject.toml` / `requirements.txt`，服务靠临时环境跑：

| 单元 | 形制 |
|---|---|
| `domain-8101` | `uv run --with fastapi --with uvicorn python ops/domain-dev-server.py` |
| `runtime-8103` | `uv run --offline --no-project --with fastapi --with uvicorn --with httpx python ops/runtime-dev-server.py` |
| `dispatch-worker` | `uvx --offline --with httpx --with pydantic python -m services.runtime.scheduler` |
| `task-dispatch` | `uv run --offline --no-project --with fastapi --with httpx python ops/task-dispatch.py --loop --interval 30` |
| `console-bff` | `python3 apps/console/server.py`（纯 stdlib；本机用系统 3.9，SB2 是 3.14，需烟测） |
| `v4-serve` | `python3 ops/v4_proxy.py`（纯 stdlib） |

首次**去掉 `--offline`** 让 uv 拉 wheel，之后 cache 预热了再加回。

## 4. env 文件（只能逐个写，不打印内容）

需要的五份，落在两处（注意 `sekoi` / `seakoi` 是两个不同目录）：

- `~/.seakoi/{sekoi.env,hermes.env,c1.env}`
- `~/.sekoi/{domain.env,feishu.env}`

写法：`cat <本地文件> | ssh root@… 'umask 077; cat > <远端路径>'`（小文件 KB 级，链路能过）；投完 `wc -c` 对字节数。**禁止**在终端打印内容。

## 5. systemd 14 单元

```
python3 render-units.py --home /root --root /root/seakoi \
    --python /usr/bin/python3 --uv /root/.local/bin/uv \
    --uvx /root/.local/bin/uvx --web-dist /root/seakoi/hermes-agent/hermes_cli/web_dist \
    --out /tmp/units
```

预期 `rendered=14 problems=0`，warnings 数条为 `EnvironmentFile 缺失`（env 文件还没落位时属正常）。
两个单元**无载体**，需裁定跳过或补仓：`skill-proposals`（脚本在 `Projects/l2-dataplane`）、`audit-checkpoint`（脚本在 `Projects/sekoi-agent-os`）。
`console-beat` 的 `.timer` 是 `OnCalendar=*:0/20`、`Persistent=false`；`audit-checkpoint.timer` 每小时整点。

## 6. 四口烟测

```
8101  curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8101/health
8103  curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8103/health
8092  curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8092/api/health   # 401 = 活着且要鉴权
9122  curl -s http://127.0.0.1:9122/ | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1
```

判据：**401 算活着**（要鉴权），**连不上才是红**。9122 的 entry 必须与磁盘 `hermes_cli/web_dist/assets/index-*.js` 同名。

## 7. 数据迁移（与 README §6b 同口径）

- SQLite 用 `sqlite3 <db> ".backup '<dst>'"`，**不要 `cp`**（WAL 里的新表会丢）。
- 域库真路径：`~/.local/state/sekoi-ops/domain-dev.db`（sekoi，无 a）。
- PG 迁移从 `030_` 起（bff 与 l2 的 023/024 撞车）。
- `.venv` 不可拷，按第 3 节重装。

## 8. 当前进度（2026-12-04 16:2x）

- ✅ 四仓已 clone 到 `/root/seakoi/`（136M / 135M / 147M / 770M）
- ❌ `pnpm install` 被 `node>=26` 拦住；Node 26 安装命令未投递（链路断）
- ❌ env 文件未落位、systemd 单元未渲染上机、四口烟测未做

## 9. 域库落点（seakoi-ops，带 a）——2026-12-04 实测

- 域服务的默认库路径是 `~/.local/state/**seakoi**-ops/domain-dev.db`（`seakoi` 带 a，
  与 `~/.sekoi/` 那一族不同）。源码在 `ops/domain-dev-server.py` 的
  `Path.home() / ".local" / "state" / "seakoi-ops" / "domain-dev.db"`，可用
  `SEAKOI_DOMAIN_DB` 覆盖。
- 踩坑：把库铺到 `~/.local/state/sekoi-ops/`（无 a）时，`sqlite3`/python 直读能看到全部行，
  但服务 API 恒 `{"items":[]}`、`/v1/employees/stats` 恒 0、单条查询 `employee.not_found`
  ——**空库被服务在另一个目录自建了**。
- 判据（唯一可靠）：`readlink /proc/<child-pid>/fd/3` 取全路径并 `stat -Lc %i` 比 inode；
  `ls | grep domain-dev.db` 只显示文件名，看不出目录差一个字母。
- 迁移后实测（SB2）：`employee` 5 行、`audit_event` 555、`employee_version` 15，`integrity_check=ok`；
  8101 `GET /v1/employees?limit=3` 返回 5 人分页、`/v1/employees/stats` total=5；
  8092 同一数据（Bearer 用 Bisheng `access_token_cookie`）；`/api/overview/summary` employeeTotal=5。

## 10. 两个无载体单元（如实跳过，2026-12-04）

| 单元 | 原机载体 | SB2 现状 | 处置 |
|---|---|---|---|
| `cn.sekoi.skill-proposals`（实为 `cn.seakoi.*`） | `Projects/l2-dataplane`（`services/runtime/skill_proposals_serve.py`） | SB2 **无此仓**（四仓只有 hermes-agent / bff-v4-serve / l7-ops / l0-board） | 不启动、不伪装 active；渲染出的 unit 留在 `/tmp/units` 但不 `enable` |
| `com.sekoi.audit-checkpoint`（`*.service` + `*.timer`，每小时） | `Projects/sekoi-agent-os`（`ops/audit-checkpoint.sh run`） | SB2 **无此目录**（monorepo 已按三个分支拆到 bff/l7/l0 三个目录，没有这个名字） | 同上 |

- 两个单元的共同点：`ExecStart` 指向的脚本在 SB2 不存在，装了也会 `status=EXEC` 失败 —— 让它 failed
  比不装更吵，所以只渲染、不 enable。
- 若要补齐：`skill-proposals` 需再克隆 l2-dataplane 仓；`audit-checkpoint` 需把该脚本挪进现有三仓之一
  （属仓结构决定，不是部署参数）。
- 其余 12 个单元均已 `enable --now` 且 active（含 `cn.seakoi.console-beat.timer` 与 `gateway`）。

## 11. 开机自恢复（Bisheng 容器 + 单元 enable 面）

- 交付面：Bisheng 12 个容器原为 `restart=on-failure`，且没有 systemd 单元，
  **整机重启后不会自己回来**；本栈 6 个 `cn.seakoi.*` 服务只管自己的进程。
- 做法一：`docker update --restart unless-stopped $(docker ps -q)` ⇒ 12/12 容器
  `HostConfig.RestartPolicy.Name = unless-stopped`（docker 元数据持久，不靠 compose 文件）。
- 做法二：新增 `/etc/systemd/system/cn.seakoi.bisheng.service`
  （`Type=oneshot` + `RemainAfterExit=yes`，`WorkingDirectory=/root/seakoi/bisheng/docker`，
  `ExecStart=/usr/bin/docker compose -f docker-compose.yml -f docker-compose.override.yml up -d`，
  `ExecStop=… down`，`After=docker.service network-online.target`，`Requires=docker.service`，
  `TimeoutStartSec=600`），`systemctl enable --now` ⇒ `enabled/active`。
- 验证：compose up 触发 backend/frontend 重建（39s `health: starting`）后，
  `docker ps` 仍 12 个、`7860` 在听、带 Bisheng cookie 的
  `workflow/list`=200、`/api/knowledge/spaces`=200、`/api/employees`=200、`9122`=200
  ⇒ 会话未丢（redis 卷持久）。
- 现状核对：`/etc/systemd/system` 共 13 个 `cn.seakoi.*` 单元，**enabled 7 个**
  （domain-8101 / runtime-8103 / console-bff / v4-serve / hermes-dashboard / gateway / bisheng）；
  disabled 的 6 个：`skill-proposals`（无载体，见 §10）、`console-beat.timer`（节拍器已停用）、
  `dispatch-worker` / `task-dispatch` / `channel-pump` / `keepalive`
  —— 后四个**是否有载体与配置尚未裁定**，属已知缺口，不要当成「已部署」。

## 12. 四个 disabled 单元的逐个裁定（2026-12-04）

| 单元 | 裁定 | 依据 |
|---|---|---|
| `cn.seakoi.task-dispatch` | **已部署**（`enabled` + `active`） | 日志 `task_dispatch loop start tenant=t_seakoi_pilot interval=30.0s dryRun=False enabled=True`；`summary` 里 reconciled/dispatched/blocked/completed/planned/errors 全 0 是空队列的真读数，不是假 0 |
| `cn.seakoi.dispatch-worker` | **缺配置条件，保持 disabled** | 启动即 `配置非法：缺少 HERMES_API_KEY`（`status=2/INVALIDARGUMENT`）。Mac 实测该进程 env 里 `HERMES_API_KEY` 与 `API_SERVER_KEY` 同值，但 Mac 还有 `SEAKOI_CHANNELS_BASE_URL=http://127.0.0.1:8100`（c1 通道服务），SB2 未部署 c1 ⇒ 只补 key 仍会半套起 |
| `cn.seakoi.channel-pump` | **无载体，保持 disabled** | `ExecStart=/bin/sh /root/seakoi/l0-board/ops/pump-run.sh`，该脚本在仓内不存在（`ops/` 只有 `channel-pump.py`） |
| `cn.seakoi.keepalive` | **设计不启用** | unit 注释自述「与 systemd Restart 二选一，默认不 enable」 |

- 另外把三个 unit 里写错的 `WorkingDirectory=/root/seakoi/sekoi-agent-os-l0-board` 改成
  `/root/seakoi/l0-board`（dispatch-worker / channel-pump / keepalive），`daemon-reload` 后回读确认。
- 现状：`systemctl list-unit-files 'cn.seakoi.*'` 中 **enabled 8 个**
  （bisheng / console-bff / domain-8101 / gateway / hermes-dashboard / runtime-8103 / task-dispatch / v4-serve），
  其余（skill-proposals、console-beat.timer、dispatch-worker、channel-pump、keepalive）为已知缺口或设计不启用。
- 取证注意：查进程 env 时**不要**用 `sed`/`awk` 把 `KEY=` 的值打出来（本轮一次误打印，
  值属开发内部 token，已不在输出中复述）。只取键名，或只做 `grep -c`。

## 13. messaging 栈解锁（c1 + channel-pump + dispatch-worker，2026-12-08）

用户拍板「真发（`SEAKOI_OUTBOUND_SEND=1`，我给测试群）」后，把此前四个 disabled 单元里
可解锁的两个连同它们硬依赖的 c1 通道服务补上。

### 现状：11 个单元 enabled + active
`bisheng / c1 / channel-pump / console-bff / dispatch-worker / domain-8101 / gateway /
hermes-dashboard / runtime-8103 / task-dispatch / v4-serve`。
仍 disabled：`console-beat.timer`（用户要求停节拍器）、`keepalive`（unit 自述「与 systemd Restart 二选一」，
设计不 enable）、`skill-proposals`（载体是 l2-dataplane，SB2 无此仓）。

### c1 通道服务（8100）
- 新单元 `/etc/systemd/system/cn.seakoi.c1.service`：`WorkingDirectory=/root/seakoi/l0-board`，
  `EnvironmentFile=` 三份 `/root/.seakoi/sekoi.env`、`/root/.sekoi/feishu.env`、`/root/.seakoi/c1.env`，
  `Environment=UV_OFFLINE=1`、`SEAKOI_C1_PORT=8100`，
  `ExecStart=/root/.local/bin/uv run --no-project --offline --with fastapi --with uvicorn --with httpx python /root/seakoi/l0-board/ops/c1-dev-server.py`。
- 启动日志：`c1-dev: tenant=t_seakoi_pilot db=/root/.local/state/seakoi-ops/c1-events.db sender=feishu(app_id=cli_aa…)`。
- 8100 在听；`/health` 回 404 属正常（c1 无该路由，不是失败）。

### env 补齐（只剩键名，值不入文档）
`/root/.seakoi/c1.env` 追加 `SEAKOI_CHANNELS_INTERNAL_TOKEN`（= c1 token）、`SEAKOI_C1_APP_ID`（= FEISHU_APP_ID）；
`/root/.seakoi/hermes.env` 追加 `HERMES_API_KEY`（与 `API_SERVER_KEY` 同值，Mac 上也是这个关系）；
`/root/.seakoi/sekoi.env` 置 `SEAKOI_OUTBOUND_SEND=1`。全部先 `.bak-c1-<TS>`，幂等写入。

### pump 包装脚本（不污染仓库）
仓内 `ops/pump-run.sh` 有两处只在 Mac 成立：硬编码 `.cache/uv/builds-v0/.tmpaa5kNy/bin/python`、
source `~/.sekoi/`（SB2 实际是 `~/.seakoi/`）。因此 **不改仓内文件**，另建
`/root/.seakoi/pump-run-sb2.sh`（source 三份 env 后 exec `uv run … python ops/channel-pump.py`），
并用 drop-in `/etc/systemd/system/cn.seakoi.channel-pump.service.d/exec.conf` 把 `ExecStart=` 指向它。

### 启用前空态（证明启用安全，零外发）
`c1-events.db`：`channel_event 0 / channel_outbound 0 / channel_dead_letter 0`；
`runtime-dev.db`：`agent_run 0 / run_event 0 / runtime_idempotency 0`。

### 启用后读数
- `channel-pump`：`pump: started tenant=t_seakoi_pilot sender=feishu(app_id=cli_aa…) interval=5.0s limit=50`。
- `dispatch-worker`：`scheduler dispatch 轮次 N 完成：（空批）`，并按 5s 打
  `GET http://127.0.0.1:8100/v1/channel-events/pending?limit=20&leaseSeconds=120 200`。

### 真发验证配方（等测试群 chat_id）
`POST http://127.0.0.1:8100/v1/channel-messages`，头 `X-Tenant-Id` / `X-Internal-Token` / `Idempotency-Key`，
体 `{conversationRef, kind, body}`：`kind ∈ {text, card}`，`body` 必须是 dict；
**`conversationRef` 必须是群 ID（`oc_` 前缀）**，否则上游回 `feishu.invalid_receive_id`。
`send_message` 在本 slice 同步尝试一次投递，因此该 POST 本身就是真发；
另一条路径是用户在群里 @ bot（gateway 收消息 → runtime → outbox → pump 5s 轮询发出）。
前置条件：该 bot 必须是目标群成员且有发消息权限。

### 真发实证（2026-12-08，测试群 `oc_0adeac8168d48d413693f1e64a330db5`）
`POST /v1/channel-messages` ⇒ **http=200**，回包
`{"outboundId":"ob_01M9A8YZCMYDKAYHEPACW2XX70","status":"sent","attempts":0,
  "createdAt":"…07:30:19.668Z","sentAt":"…07:30:20.995Z","appId":"cli_aa7fa29bceb95c16",
  "conversationRef":"oc_0adeac8168d48d413693f1e64a330db5","kind":"text"}`。
- `c1-events.db`：`channel_outbound 0 → 1`（`status=sent`、`attempts=0`、`last_error=None`），
  `channel_event` 与 `channel_dead_letter` 仍 0 ⇒ 没有走重试、没有死信。
- `attempts=0` 是因为 `send_message` 在本 slice 同步投递成功（首次即送达），未进 pump 队列；
  pump 日志同期为 `pump: tick=<N> due=0 idle`，与「无积压」一致。
- ⇒ **c1 → 飞书 → 群内可见** 这一段已闭环；pump 的轮询通道由后续真实 @ 消息触发验证。

## 14. 控制台写口的两个 401（2026-12-08，已修）

工具组写口在 SB2 上最初回 `console.upstream_rejected / upstreamStatus 401`，是两个独立原因叠在一起。

### 14.1 dashboard 侧：`HERMES_DASHBOARD_SESSION_TOKEN` 的 `file:` 前缀语义
`hermes_cli/web_server_session_token.py:18-24` 只在值以 **`file:` 开头**时把其余部分当路径读
（`read_text().strip()`）；否则**整个字符串**就当 token 用。
早期 `/root/.sekoi/dashboard-run.sh` 把 55 字符的 token 值 export 在 `exec … hermes dashboard`
**之后**（永不生效）；随后我把裸路径写进去 ⇒ dashboard 拿「路径字符串」当 token ⇒ 任何带正确
token 的请求都 401。正确写法：

```
export HERMES_DASHBOARD_SESSION_TOKEN="file:/root/.seakoi/hermes-dashboard.token"
```

### 14.2 BFF 侧：它根本不发 token 头
`apps/console/server.py:2181 _dashboard_token()` 只认 `CONSOLE_HERMES_DASHBOARD_TOKEN`（值）或
`CONSOLE_HERMES_DASHBOARD_TOKEN_FILE`（路径，缺省 `~/.hermes/dashboard.token` —— SB2 上没有这个文件）。
缺配置 ⇒ 不设 `X-Hermes-Session-Token` ⇒ dashboard loopback 模式一律 401。
drop-in `/etc/systemd/system/cn.seakoi.console-bff.service.d/dash-token.conf`：

```
[Service]
Environment=CONSOLE_HERMES_DASHBOARD_TOKEN_FILE=/root/.seakoi/hermes-dashboard.token
Environment=CONSOLE_HERMES_DASHBOARD_BASE=http://127.0.0.1:54458
```

### 14.3 写口带审计：BFF 也要域内部令牌
写成功但 `audit.recorded=false, reason="domain rejected audit write (HTTP 403): request.unauthorized"`
⇒ BFF 进程没有 `CONSOLE_INTERNAL_TOKEN`，域 A1 拒收。补法（值不落 unit 文本）：
`/root/.seakoi/console-bff.env`（mode 600）写 `CONSOLE_INTERNAL_TOKEN=<域 SEAKOI_DOMAIN_INTERNAL_TOKEN>`，
drop-in `/etc/systemd/system/cn.seakoi.console-bff.service.d/internal-token.conf` 引该文件。

### 14.4 修后真机读数（员工 `emp-217a91ba`，`all_channels:true`）
`PUT /agent-api/api/tools/toolsets/web`：
- `enabled:false` ⇒ 200，`verified.enabled=false`，`audit.recorded=true`（`ev_11899044a0e94945bfbd9df73db2ca3e`）；
  配置三段 `{'cli': 16, 'feishu': 18, 'api_server': 13}`，**三段都不含 `web`**。
- `enabled:true` 复原 ⇒ 200，`audit.recorded=true`（`ev_a9354d93e20b4e16bb796d73627ce760`）；
  三段回到 `17 / 19 / 14`，均含 `web`，无重复项。
- 域库 `audit_event` **557 → 559**，两条 `employee.tool_group.changed`（success/allow）。
⇒ 停用/启用对 **CLI + 飞书 + API** 三个渠道同时生效，且每步都有审计。

### 14.5 新增的 live-only 资产（重部署必检）
| 路径 | 用途 |
|---|---|
| `/root/.seakoi/hermes-dashboard.token` (55B, 600) | dashboard / v4-serve / BFF 三处共用的会话 token 文件 |
| `/root/.seakoi/console-bff.env` (72B, 600) | BFF 的 `CONSOLE_INTERNAL_TOKEN`（域内部令牌） |
| `cn.seakoi.console-bff.service.d/{dash-token,internal-token}.conf` | 上两项的接线 |
| `/root/.sekoi/dashboard-run.sh` | 必须以 `HERMES_DASHBOARD_SESSION_TOKEN="file:<路径>"` 形式导出 |
