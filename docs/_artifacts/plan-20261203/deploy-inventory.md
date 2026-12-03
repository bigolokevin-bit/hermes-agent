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
5. `launchd` 的 GUI 会话依赖（`dashboard-run.sh` 可能假设有桌面会话/Keychain）→ 需读该脚本确认是否能在 system-level 无会话跑（**未读，列为缺口**）。

## 4. env 注入链（plist 实际 source 的文件集合）

`.sekoi/domain.env`、`.sekoi/sekoi.env`、`.sekoi/hermes.env`、`.sekoi/c1.env`、`.seakoi/sekoi.env`、`.seakoi/feishu.env`、`.sekoi/dashboard-run.sh`（脚本内可能再 source）、每 profile `.env`。
计划文档要求"四份 env 有注入链与缺失即 fatal"：现查实际是 **6 份文件 + 1 个脚本**，且没有统一的"缺失即退出"包装——迁移时应先做一层 `env-check`（缺键 fatal）再 `ExecStart`，否则 systemd 下缺键只会表现为进程反复重启。

## 5. 缺口（本轮未取到，禁编）

- 目标机 SB2（Ubuntu 16G）的 `lscpu` / `free -h` / `df -h` / `command -v uv` / python 版本：**未取**。
- `~/.sekoi/dashboard-run.sh`、`ops/pump-run.sh`、`ops/keepalive.sh` 是否含 GUI/Keychain 依赖：**未读**。
- Dify 是否在目标机共存（端口冲突）：**未确认**。
- 目标机上 8101/8103/8104/8092/54458/9122/7860 端口占用：**未测**。

以上四项是 P6 开工的前置；补齐后才可写 `cn.seakoi.*.service` 并声称"十单元 running"。
