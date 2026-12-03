# 部署准备：本机 launchd 十单元 → systemd 迁移清单（2026-12-04 现查）

口径：本文件只记**从磁盘读到的事实**，不写目标机读数（`lscpu`/`free`/`df` 未取到，见文末"缺口"）。
读法：`ls ~/Library/LaunchAgents | grep -i seakoi` + 每个 plist 的 `PlistBuddy -c "Print :ProgramArguments"` / `:WorkingDirectory` / `:StartInterval` / `:StartCalendarInterval`。

## 1. 在册单元（12 个，含 2 个已 disabled）

| # | Label | 跑什么 | 工作目录（plist 读数） | 触发 | 保持 |
|---|---|---|---|---|---|
| 1 | `cn.seakoi.v4-serve` | `/usr/bin/python3 Projects/l7-ops/ops/v4_proxy.py`，先 `. .sekoi/feishu.env` 并导出 `SEAKOI_FEISHU_APP_ID/APP_SECRET`、`SEAKOI_SSO_HMAC_SECRET` | 未设（相对 CWD，需绝对化） | RunAtLoad | KeepAlive=true |
| 2 | `cn.seakoi.console-bff` | `. .sekoi/sekoi.env` + 8 条 `CONSOLE_*` 导出后 `exec /usr/bin/python3 apps/console/server.py`（8092） | `Projects/bff-v4-serve` | RunAtLoad | true |
| 3 | `cn.seakoi.domain-8101` | `. $HOME/.sekoi/domain.env` 后 `uv run --with fastapi --with uvicorn python Projects/bff-v4-serve/ops/domain-dev-server.py`（8101） | `Projects/bff-v4-serve` | RunAtLoad | true |
| 4 | `cn.seakoi.runtime-8103` | `. $HOME/.sekoi/sekoi.env; . $HOME/.sekoi/domain.env` 后 `uv run --offline --no-project … ops/runtime-dev-server.py`（8103） | `Projects/seakoi-agent-os-l0-board` | RunAtLoad | true |
| 5 | `cn.seakoi.skill-proposals` | `uv run --offline --python 3.14 --with uvicorn==0.54.0 --with fastapi==0.165.0 python Projects/l2-dataplane/services/runtime/skill_proposals_serve.py`（8104） | `Projects/l2-dataplane` | RunAtLoad | true |
| 6 | `cn.seakoi.dispatch-worker` | `. sekoi.env/.hermes.env/.c1.env` + 6 条导出后 `uvx --offline --with httpx --with pydantic python -m services.runtime.scheduler`（日志重定向到 `~/.local/state/sekoi-ops/dispatch-worker.err.log`） | `Projects/seakoi-agent-os-l0-board` | RunAtLoad | true |
| 7 | `cn.seakoi.task-dispatch` | `. sekoi.env; . domain.env` + `TASK_DISPATCH_*`/`DOMAIN_BASE_URL`/`RUNTIME_BASE_URL` 后 `uv run … ops/task-dispatch.py --loop --interval 30 --state $HOME/.local/state/sekoi-ops/task-dispatch-state.json` | `Projects/bff-v4-serve` | RunAtLoad | true |
| 8 | `cn.seakoi.hermes-dashboard` | `/bin/bash .sekoi/dashboard-run.sh`（54458；改 `hermes_cli/**` 后需 kickstart） | 未设 | RunAtLoad | true |
| 9 | `cn.seakoi.channel-pump` | `/bin/sh Projects/seakoi-agent-os-l0-board/ops/pump-run.sh` | `Projects/seakoi-agent-os-l0-board` | RunAtLoad | true |
| 10 | `cn.seakoi.keepalive` | `/bin/sh Projects/seakoi-agent-os-l0-board/ops/keepalive.sh` | 同上 | RunAtLoad | true |
| 11 | `cn.seakoi.console-beat` | `/bin/sh .seakoi/console-beat.sh` | 未设 | RunAtLoad=false | 未设（一次性/由 keepalive 拉起，待复核） |
| 12 | `com.seakoi.audit-checkpoint` | `/bin/bash Projects/seakoi-agent-os/ops/audit-checkpoint.sh run` | `Projects/seakoi-agent-os` | `StartCalendarInterval` 每小时 `Minute=0` | 未设 |

已 disabled（不进迁移）：`cn.seakoi.beats.plist.disabled`、`com.seakoi.monitor.plist.disabled`。
备份件（不读、不迁）：`console-bff.plist.bak-101040`、`.bak-191133`、`domain-8101.plist.bak-161440`、`v4-serve.plist.bak.0805`、`.bak.1844`、`.bak.2313`。

## 2. 字段映射（launchd → systemd）

| launchd | systemd | 备注 |
|---|---|---|
| `Label` | 文件名 `cn.seakoi.<x>.service` | 保持同名前缀，便于 `systemctl status cn.seakoi.*` |
| `ProgramArguments`（`/bin/sh -c "set -a; . env; exec …"`） | `ExecStart=/bin/sh -c '…'` **或** 拆成 `EnvironmentFile=` + `ExecStart=` | 推荐 `EnvironmentFile=`：unit 里不再藏 token（本机 4 处 `*_TOKEN` 字面量需下沉到 env 文件） |
| `WorkingDirectory`（相对形态） | `WorkingDirectory=/opt/seakoi/<repo>` | **必须绝对化**，systemd 不接受相对路径 |
| `KeepAlive=true` | `Restart=always` + `RestartSec=5` | keepalive 类脚本可作为 `Restart` 的补充，但不能替代 |
| `RunAtLoad=true` | `WantedBy=multi-user.target` | |
| `RunAtLoad=false`（console-beat） | `Type=oneshot`（不 enable） | 先定它到底由谁拉起，再决定是否建 unit |
| `StartCalendarInterval Minute=0` | `OnCalendar=*-*-* *:00:00` + `Persistent=true` | audit-checkpoint 是 `Type=oneshot` + `timer` |
| stdout/stderr 重定向 | `StandardOutput=journal` / `StandardError=journal` | dispatch-worker 的 `>> …err.log` 改 `journalctl -u` |
| `launchctl kickstart -k gui/$UID/...` | `systemctl restart cn.seakoi.hermes-dashboard` | 文档口径同步改 |

## 3. 必须改写的位置（mac 专有）

1. `/opt/homebrew/bin/uv`、`/opt/homebrew/bin/uvx` → 目标机 `uv` 的实际路径（`command -v uv`），或 `/usr/bin/env uv`。
2. `Projects/...` 相对工作目录 → 目标机绝对路径（建议统一 `/opt/seakoi/<repo>`），全部 12 个单元都要过一遍。
3. `$HOME/.sekoi` / `$HOME/.seakoi` / `$HOME/.hermes` / `$HOME/.local/state/sekoi-ops` → 目标机服务账号的同一组路径，或在 unit 里用 `Environment=HOME=…` 固定。
4. `--python 3.14`（skill-proposals）与固定版本 `uvicorn==0.54.0`/`fastapi==0.165.0` → 目标机 python 版本必须匹配或改 pin（**未核实目标机版本**）。
5. ~~`launchd` 的 GUI 会话依赖~~（2026-12-04 夜已读，结论：**无 GUI/Keychain 依赖**）：
   - `~/.sekoi/dashboard-run.sh`（12 行）：只 `set -a` source `hermes.env`/`feishu.env`（两份**都可缺**，`[ -f ] &&` 静默跳过），
     然后 `cd Projects/forks/hermes-agent`（相对路径）+ `exec .venv/bin/hermes dashboard --port 54458 --host 127.0.0.1 --no-open --skip-build`。
     `--no-open` ⇒ 不碰浏览器/桌面会话；`HERMES_DASHBOARD_SESSION_TOKEN` 缺省 `file:$HOME/.hermes/dashboard.token`（纯文件，无 Keychain）。
     迁移只需：绝对化 `cd`、保证 `.venv` 存在且 `hermes` 可执行。
   - `ops/pump-run.sh`（9 行）：**两个硬编码**——`ROOT=<本机绝对路径>`；解释器 `.cache/uv/builds-v0/.tmpaa5kNy/bin/python`
     （uv 临时构建目录，目标机必然不存在）。迁移必须改成 `uv run --no-project … ops/channel-pump.py` 或用仓库内 venv；
     单实例由 `channel-pump.py` 自己 `fcntl` 锁 `$STATE_DIR/channel-pump.lock`，与 systemd 无冲突。
   - `ops/keepalive.sh`（401 行）：零 `launchctl`/`osascript`/`security`/`open -a`；重启只走
     `ops/local-services.sh stop|start`（`nohup uv run … &`）与 `ops/hermes.sh stop|start`（SIGTERM/进程级）。
     两者也不含 `launchctl` ⇒ systemd 下可跑，但**与 `Restart=always` 会互相打架**：二选一——
     要么 systemd 管重启、keepalive 只用 `--once` 做 cron 探针；要么 keepalive 循环模式 + unit 不设 `Restart`。
   - env 缺失形态确认：`dashboard-run.sh`/`pump-run.sh` 的 env 文件全是"有则 source"，**缺键不 fatal**，
     systemd 下只会表现为进程反复重启（与 §4 结论一致，env-check 包装仍必要）。

## 4. env 注入链（plist 实际 source 的文件集合）

`.sekoi/domain.env`、`.sekoi/sekoi.env`、`.sekoi/hermes.env`、`.sekoi/c1.env`、`.seakoi/sekoi.env`、`.seakoi/feishu.env`、`.sekoi/dashboard-run.sh`（脚本内可能再 source）、每 profile `.env`。
计划文档要求"四份 env 有注入链与缺失即 fatal"：现查实际是 **6 份文件 + 1 个脚本**，且没有统一的"缺失即退出"包装——迁移时应先做一层 `env-check`（缺键 fatal）再 `ExecStart`，否则 systemd 下缺键只会表现为进程反复重启。

## 5. 缺口（本轮未取到，禁编）

- 目标机 SB2（Ubuntu 16G）的 `lscpu` / `free -h` / `df -h` / `command -v uv` / python 版本：**未取**。
- ~~`~/.sekoi/dashboard-run.sh`、`ops/pump-run.sh`、`ops/keepalive.sh` 是否含 GUI/Keychain 依赖~~：**2026-12-04 夜已读，三者均无**；
  已把结论与两处硬编码（pump-run 的 `ROOT` 与 uv 临时解释器路径）、keepalive 与 `Restart=always` 的归属冲突写进 §3.5。
- Dify 是否在目标机共存（端口冲突）：**未确认**。
- 目标机上 8101/8103/8104/8092/54458/9122/7860 端口占用：**未测**。

以上四项是 P6 开工的前置；补齐后才可写 `cn.seakoi.*.service` 并声称"十单元 running"。

---

## 6. 补充实测（2026-12-04 00:3x，进程/容器读数；补第 5 节缺口）

- **uv 临时环境（81xx 系服务的隐雷）**：8101/8103/8104 的实际监听进程 cmdline 是 `~/.cache/uv/builds-v0/.tmpXXXX/bin/python …`，即 `uv run --with …` **每次启动现构建一个新的临时环境**。systemd 下必须改锁 venv（`uv sync --frozen` / `uv venv` + 固定路径），否则每次 restart 都换 env 目录、`--offline` 一旦本机 cache 缺包就起不来。
- **Python 运行时三分**：8092（BFF）与 9122（v4_proxy）跑系统 `/usr/bin/python3`（本机 3.9，CommandLineTools 框架）；54458（dashboard）跑 `forks/hermes-agent/.venv`；8104 钉 `--python 3.14`。目标机需同时具备 3.9 与 3.14，或改 pin。
- **端口绑定面**：9122 绑 `*`（唯一对外）；127.0.0.1 上有 8092 / 8101 / 8103 / 8104 / 54458 / 7860，另有 gateway 8642（`gateway-run.sh` 设 `API_SERVER_PORT=8642`）。
- **Bisheng 容器 RSS（`docker stats --no-stream`）**：backend 2.20 GiB、es 2.07、redis 1.46、milvus-standalone 0.73、mysql 0.61、minio 0.24、etcd 0.13、openfga 0.09、code-runner×2 各 0.06 ⇒ **合计 ≈7.5 GiB**。参考机：36 GiB RAM / 18 核 / 根分区 460 GiB（用 13 GiB）。⇒ 16G 单机 console + Bisheng 同放余量不足 8G（能跑无冗余），与计划 §四.3「16G 不叠 Bisheng」一致。

## 7. 第 5 节缺口的补齐与剩余

- `~/.sekoi/dashboard-run.sh` **已读**：`set -a; . hermes.env; . feishu.env; set +a`；`HERMES_DASHBOARD_SESSION_TOKEN` 默认 `file:$HOME/.hermes/dashboard.token`；`cd Projects/forks/hermes-agent && exec .venv/bin/hermes dashboard`。**无 GUI/Keychain 依赖**，system-level 可跑；需绝对化的是 `Projects/...` 相对 cd 与 `$HOME` 路径。
- `ops/keepalive.sh` **已读**：只守 c1 8100 / domain 8101 / runtime 8103 / gateway 8642，**不含 8092、8104、9122**（三者靠 launchd KeepAlive）；脚本注释写明「循环模式与 cron `--once` 二选一」⇒ systemd 化后 `Restart=` 与 keepalive 会双重拉起，必须二选一。
- `ops/pump-run.sh` **已读**（2026-12-04 00:4x）：`ROOT="Projects/sekoi-agent-os-l0-board"`（相对 WorkingDirectory）；依次 source `~/.sekoi/{hermes,feishu,c1}.env`；补两个默认 `SEAKOI_C1_APP_ID=cli_aa7fa29bceb95c16`、`SEAKOI_OUTBOUND_SEND=1`；**无 GUI 依赖**。**但解释器是 uv 缓存里的临时构建**：`exec .cache/uv/builds-v0/.tmpaa5kNy/bin/python "$ROOT/ops/channel-pump.py"` —— 该路径随 uv cache 生命周期消失，换机 100% 起不来；迁移时必须改成固定 venv 的解释器（与第 6 节 81xx 同一类隐雷，且这里连 `uv run` 都不是，是硬编码 tmp 路径）。

## 8. 两处「看似不一致」的实测判读（迁前勿误修）

- **dashboard token 双份等价**：`~/.hermes/dashboard.token`(44 B) 与 `~/.seakoi/hermes-dashboard.token`(43 B) 去空白后**完全相同**（仅差尾换行）。54458 `/api/pty` 用任一得 404（鉴权已过、路由非该形），bogus 得 401 ⇒ 两个 token 都被接受，**非缺陷**。
- **`SEAKOI_DOMAIN_INTERNAL_TOKEN` 双值**：`.sekoi/domain.env` 与 `.seakoi/sekoi.env` 两处值不同（均 48 字符）；但 8101 对 `X-Internal-Token` 头**不校验**（bogus 亦 400 而非 401）⇒ **影响未判定**。真实风险是 source 顺序变化即换 token，迁移时应收敛单源。

## 9. 路径硬编码命中面（排除 node_modules/dist/tests/docs）

| 仓 | 命中文件数 | 典型位置 |
|---|---|---|
| bff-v4-serve | 7 | `apps/console/server.py:1643`（拼 login-refresh.mjs）、`ops/console.sh:31/47/54` |
| l7-ops | 8 | `ops/v4_proxy.py:28`（`web_dist`）、`:47`（`V4_HERMES_TOKEN_FILE` 默认值） |
| l2-dataplane | 6 | `services/runtime/skill_proposals_serve.py` 周边 |
| sekoi-agent-os-l0-board | 18 | `ops/pump-run.sh`、`ops/keepalive.sh`、`scripts/lane-*.sh` |
| forks/hermes-agent | 1058 | 引擎自带，与本栈迁移无关，不计入 |

判据：一律改 env 覆盖项（`SEAKOI_*_DIR`）+ 启动期存在性校验且**缺失即 fatal**。
