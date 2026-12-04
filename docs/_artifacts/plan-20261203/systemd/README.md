# systemd 单元模板 + 校验闸（plan-20261203）

来源：本机 12 个在册 launchd 单元逐字翻译（`plutil -p` 现查 2026-12-04），字段映射以
`../deploy-inventory.md` 为准、以 plist 实读为最终依据。**这里只是模板与闸，未部署、未 enable，
不含任何"已运行"声称。** 每个文件头注释逐行记录了来源 plist 的 ProgramArguments 原文与每处改写理由。

## 0. 单元数算式

期望 12 单元 = 在册 14 个 plist − 2 个 disabled（`cn.seakoi.beats.plist.disabled`、`com.seakoi.monitor.plist.disabled`）；
`*.bak*` 5 份不在 glob 命中面（`*.plist` 匹配不到，已核对）。
产出 14 个文件 = 12 个 `.service` + 2 个 `.timer`（`com.seakoi.audit-checkpoint` 来自 `StartCalendarInterval`；`cn.seakoi.console-beat` 来自 `StartInterval=1200`，2026-12-04 补建）。

label 全名单：`cn.seakoi.v4-serve`、`cn.seakoi.console-bff`、`cn.seakoi.domain-8101`、
`cn.seakoi.runtime-8103`、`cn.seakoi.skill-proposals`、`cn.seakoi.dispatch-worker`、
`cn.seakoi.task-dispatch`、`cn.seakoi.hermes-dashboard`、`cn.seakoi.channel-pump`、
`cn.seakoi.keepalive`、`cn.seakoi.console-beat`、`com.seakoi.audit-checkpoint`。

## 0b. 模板与现网的 env 漂移（2026-12-04 04:4x 补）

- 本机 `cn.seakoi.console-bff.plist` 于 2026-12-04 凌晨新增 `CONSOLE_DASHBOARD_WRITE_ENABLED=1`
  （BFF 写门开关：不注这一行，`/agent-api/api/{skills,toolsets,messaging,profiles}` 的写口不会注册，
  控制台写面会退回「前端裸写 dashboard、绕掉 CSRF/审计/字段白名单」的旧态）。
- `cn.seakoi.console-bff.service` 已同步补上该行；**上机时若漏掉，写门会静默关闭**，
  因此 `verify-units.py` 之外，部署后必须跑 `ps eww`（或 `systemctl show -p Environment`）确认这一行在进程环境里。
- 同类「模板 vs 现网」风险：凡后续改 plist 的环境变量，都要同步本目录模板，否则迁移=回退。

## 1. 占位符清单与上机取值命令

| 占位符 | 含义 | 上机取值命令（在目标机跑，勿抄本机值） |
|---|---|---|
| `__HOME__` | 服务账号 home 根 | `echo ~<svc-user>` |
| `__APP_DIR__` | **该 unit 主脚本所在仓的根**（各 unit 不同，见 §5 表末列） | `ls -d /opt/seakoi/<repo>` 或部署后的检出路径 |
| `__UV_BIN__` | uv 可执行绝对路径（原 `/opt/homebrew/bin/uv`，换机必断） | `command -v uv` |
| `__UVX_BIN__` | uvx 绝对路径（与 uv 同次安装；dispatch-worker 用） | `command -v uvx` |
| `__PYTHON_BIN__` | 系统 python3 绝对路径（v4-serve/console-bff 原用 `/usr/bin/python3`，本机实为 CLT 3.9；目标机版本未核实） | `command -v python3 && python3 -V` |
| `__WEB_DIST_DIR__` | hermes-agent 的 `hermes_cli/web_dist` 目录（v4-serve 的 `SEAKOI_V4_DIST`，属另一仓故单列） | `ls -d <hermes-agent>/hermes_cli/web_dist` |

替换示例：`sed -i "s|__HOME__|/home/seakoi|g; s|__UV_BIN__|/usr/local/bin/uv|g" cn.seakoi.*.service`，
替换后**必须重跑 `python3 verify-units.py`**（占位符被替换成绝对路径后闸的 d) 仍过，但若塞回 mac 路径 a) 会拦）。

## 2. launchd → systemd 字段映射（抄自 deploy-inventory.md §2，未重编）

| launchd | systemd | 备注 |
|---|---|---|
| `Label` | 文件名 `<label>.service` | 保持 `cn.seakoi.*`/`com.seakoi.*` 前缀 |
| `ProgramArguments`（`sh -c "set -a; . env; exec …"`） | `EnvironmentFile=` + `ExecStart=`（派生变量保留一层 `sh -c`） | unit 内不留 token 字面量 |
| `WorkingDirectory`（相对形态） | `WorkingDirectory=__APP_DIR__` | **必须绝对化**；plist 里的相对值 launchd 本就不受理（实际按 $HOME cwd 生效），模板改为仓根+仓内相对脚本路径 |
| `KeepAlive=true` | `Restart=always` + `RestartSec=`（有 `ThrottleInterval` 的取其值 5/10/20，否则默认 5） | |
| `RunAtLoad=true` | `WantedBy=multi-user.target` | |
| `RunAtLoad=false`（console-beat） | `Type=oneshot`（不 enable） | 触发源见 §4 差异行 |
| `StartCalendarInterval Minute=0` | `.timer` `OnCalendar=*-*-* *:00:00` + `Persistent=true`，service `Type=oneshot` | 仅 audit-checkpoint |
| stdout/stderr 重定向 | `StandardOutput=journal` / `StandardError=journal` | `journalctl -u <unit>` 查 |
| `launchctl kickstart -k …` | `systemctl restart <unit>` | |

## 3. 双重拉起冲突（迁移必答题）

`keepalive.sh`（盘上已读）循环看护 **c1:8100 / domain:8101 / runtime:8103 / gateway:8642**，
不健康即走 `ops/local-services.sh` / `ops/hermes.sh` 重启；而本目录 `cn.seakoi.domain-8101.service`、
`cn.seakoi.runtime-8103.service` 均按 plist `KeepAlive=true` 译成了 `Restart=always`。
两套看护同跑 = 互相抢重启、烧限流配额（脚本自述「循环模式与 cron `--once` 二选一，别同时跑」，
systemd `Restart` 等价于第三种看护）。**结论：迁移时 keepalive 单元必须停用（不 enable），
以 systemd `Restart=` 为单一看护来源；或反向——保留 keepalive 为唯一看护、把 domain/runtime
单元的 `Restart=` 摘掉。二者只能取一，不允许双开。** c1 与 gateway（8642）没有独立 unit（本机由
`ops/local-services.sh`/`ops/hermes.sh` 手工或 keepalive 带起），选哪种都要先给它们定归属。

## 4. 清单 vs plist 差异（以 plist 为准，各记一行）

1. 清单 §1#2 写 console-bff source `.sekoi/sekoi.env`；plist 实读为 **`.seakoi/sekoi.env`**（e 少个 k 的另一目录）。
2. 清单 §1#6 写 dispatch-worker source `sekoi.env/.hermes.env/.c1.env`；plist 实读三条全在 **`.seakoi/`** 下。
3. 清单 §4 说 env 共 6 份；plist+脚本实测并集为 **9 份 env 文件 + 1 个 token 文件**（多出 `.seakoi/hermes.env`、
   `.seakoi/c1.env`、`.seakoi/feishu.env`、`.sekoi/c1.env` 引用面），且 `.sekoi/sekoi.env` 在盘上存在但**没有任何
   单元 source 它**——unknown，保留在 manifest 里待上机核对。
4. 清单 §1#11 说 console-beat「由 keepalive 拉起（待复核）」；已复核否定：keepalive.sh L53
   `SERVICES="c1 domain runtime gateway"`，不含 console-beat；其 plist 自带 `StartInterval=1200`，触发源就是 launchd。
   **已定稿（2026-12-04）**：补 `cn.seakoi.console-beat.timer`（`OnCalendar=*:0/20`、`Persistent=false`）——
   若只搬 `.service` 不建 timer，systemd 侧就只在安装时跑一次，夜班节拍会**静默停摆**；`Persistent=false`
   是因为错过一拍无害，而开机补跑会连发多拍、各拉一个会话。

## 5. 每单元一行用途

| unit | 用途 | __APP_DIR__ 指向 |
|---|---|---|
| `cn.seakoi.v4-serve.service` | v4 反向代理 9122（唯一对外绑定面），l7-ops `v4_proxy.py` | l7-ops 仓根 |
| `cn.seakoi.console-bff.service` | 控制台 BFF 8092（bff-v4-serve `apps/console/server.py`） | bff-v4-serve 仓根 |
| `cn.seakoi.domain-8101.service` | 领域服务 dev 8101（uv `--with` 临时环境，见 §6） | bff-v4-serve 仓根 |
| `cn.seakoi.runtime-8103.service` | runtime dev 8103（l0-board，uv `--offline --with` 临时环境） | seakoi-agent-os-l0-board 仓根 |
| `cn.seakoi.skill-proposals.service` | 技能提案服务 8104（钉 `--python 3.14` + pin 版本） | l2-dataplane 仓根 |
| `cn.seakoi.dispatch-worker.service` | 派单 worker（`uvx … services.runtime.scheduler`） | seakoi-agent-os-l0-board 仓根 |
| `cn.seakoi.task-dispatch.service` | 任务派单循环 `--loop --interval 30` | bff-v4-serve 仓根 |
| `cn.seakoi.hermes-dashboard.service` | Hermes dashboard 54458（`__HOME__/.sekoi/dashboard-run.sh`） | （无仓脚本，WorkingDirectory=`__HOME__`） |
| `cn.seakoi.channel-pump.service` | 渠道 pump（`ops/pump-run.sh`，flock 单实例；**脚本未修不可 enable**，见 §6） | seakoi-agent-os-l0-board 仓根 |
| `cn.seakoi.keepalive.service` | 自愈看护循环（**与 systemd Restart 二选一，默认不 enable**，见 §3） | seakoi-agent-os-l0-board 仓根 |
| `cn.seakoi.console-beat.service` + `.timer` | 控制台心跳一次性，由 timer 每 20 分钟触发（只 enable timer） | （WorkingDirectory=`__HOME__`） |
| `com.seakoi.audit-checkpoint.service`+`.timer` | 每小时整点审计快照（seakoi-agent-os `ops/audit-checkpoint.sh run`） | seakoi-agent-os 仓根 |

### uv 缓存临时目录高危点（清单 §6/§7 实测，翻译时逐 unit 点名）

- `ops/pump-run.sh` 的 exec 行是 `exec .cache/uv/builds-v0/.tmpaa5kNy/bin/python …` ——
  **原路径是 uv 缓存临时目录（`~/.cache/uv/builds-v0/.tmp*/python`），换机必断**；channel-pump 单元上机前
  必须先把脚本改成固定 venv 解释器。
- domain-8101 / runtime-8103 / skill-proposals / task-dispatch / dispatch-worker 用 `uv run --with …`
  每次启动现建临时环境，`--offline` 时 cache 缺包即起不来；上机建议锁 venv（`uv sync --frozen`/`uv venv`）。

## 6. 未取事实（禁猜，上机前补齐）

> 第 1/2/3 条与 env 存在性可一次收齐：在目标机跑 `./preflight.sh`（只读，不读 env 内容、不改配置），
> 把输出整段贴回即可。它覆盖 CPU/内存/磁盘、uv/uvx/python 版本、8 个端口占用、docker 容器数、
> 六份 env 与 dashboard.token 的存在性与字节数。

1. 目标机 SB2（Ubuntu 16G）：`lscpu`、`free -h`、`df -h`、`command -v uv`、`command -v uvx`、python3 版本 —— **未取**。
2. 目标机是否有 python **3.9**（v4-serve/console-bff 现用系统 3.9）与 **3.14**（skill-proposals 钉版）—— **未核实**。
3. 目标机 8101/8103/8104/8092/54458/9122/7860 端口占用与 Dify 共存 —— **未测**（清单 §5/§6 原样挂账）。
4. env 文件形制：`preflight.sh` 的 `== env syntax ==` 只数 `export=`/`cmdsubst=` 条数（不打印内容）。
   本机读数：五份 env 全为 **0/0** ⇒ 可直接当 `EnvironmentFile` 用；上机以目标机同一段输出为准。
5. plist 里 4 处 `*_TOKEN`/`*_API_KEY` 字面量（console-bff、dispatch-worker×2、task-dispatch）下沉到哪份 env 文件——
   键在现有 env 文件里是否已存在 **未核**（`plutil` 输出被工具 redact，未见明文，也无须见）。
6. `cn.seakoi.console-beat` → `__HOME__/.seakoi/console-beat.sh`（**seakoi 带 a**；`~/.sekoi/` 下没有这份脚本，
   2026-12-04 实测踩过一次）。`preflight.sh` 报存在性/字节数/shebang/`/Users/` 引用计数；本机 1200 字节、
   `#!/bin/sh`、`/Users/` 命中 1 处 ⇒ 上机须把该处改成 `__HOME__`/`__APP_DIR__`。
7. `SEAKOI_ALLOWED_ORIGINS` 里的 tailscale IP（100.117.184.117:8183/8182）在目标网络是否成立 **未确认**。
   `preflight.sh` 在 `~/.seakoi/sekoi.env`、`~/.sekoi/domain.env` 搜该 IP：本机 **0 命中** ⇒ 不在当前两份 env 里，
   上机时须到 `SEAKOI_ALLOWED_ORIGINS` 的真实来源或反代配置核。
8. plist 无本任务读不懂的字段（`Nice`/`ThrottleInterval`/`Standard*Path`/`StartInterval`/`StartCalendarInterval`
   均在 §2 映射表有归宿）；仅 disabled 单元 `com.seakoi.monitor` 的 `Nice=10` 随排除项一并弃置。

## 6b. 数据与库迁移（2026-12-04 夜补，含一次真实踩坑）
1. **现网库一律用 `.backup`，不许 `cp`**：
   `sqlite3 ~/.local/state/seakoi-ops/domain-dev.db ".backup ~/domain-dev.copy.db"`。
   理由：WAL 里尚未 checkpoint 的表不会随 `cp` 走。2026-12-04 用 `cp` 做副本起 8111，
   启动即 `sqlite3.OperationalError: no such table: employee_config_proposal`；改 `.backup` 后通过。
2. 库路径：域 `~/.local/state/seakoi-ops/domain-dev.db`（`seakoi` 带 a；`~/.local/state/sekoi-ops/`
   是 0 字节诱饵，别打错）。runtime `~/.local/state/sekoi-ops/runtime-dev.db`（自身已开 WAL，同样用 `.backup`）。
3. **没有迁移版本表**：只能按列/表存在性判定已应用到哪一步
   （`PRAGMA table_info(task)`、`sqlite_master` 查表名）。先查再跑，别靠台账印象。
4. 迁移文件双版：`0NN_*.sql` 是 PG 版，`0NNb_*_sqlite.sql` 才是 SQLite 版；
   SQLite 无 `ADD COLUMN IF NOT EXISTS`，重复执行报 duplicate column（幂等靠先查）。
5. 顺序：副本冷烟（`SEAKOI_DOMAIN_PORT=8111` + 副本库，同一 shell 内起停验读）→ 现网备份
   `domain-dev.db.bak-<ts>-pre<NNN>` → 应用迁移 → 重启单元 → 读口自检（`/v1/tasks` 带 `X-Tenant-Id`）。
6. 回退物：库 `.bak-<ts>-pre<NNN>`；launchd plist 与 systemd unit 均留 `.bak` 副本。

## 7. 校验闸

```
python3 verify-units.py                     # 全绿 → exit 0, problems=0
python3 verify-units.py --allow-no-workdir  # oneshot 缺 WorkingDirectory 显式放行并打印名单
# h) 条款（仅 macOS）：逐个 ~/Library/LaunchAgents 的 seakoi plist 校验模板存在、
# 且 plist 里除 HOME/PATH 外的环境键都进得了模板；无 plist 的机器打印「跳过」不判红。
# 由来：3s 首屏修复时 HERMES_METRICS_BASE 只加进了 plist，模板漏同步会在 Linux 静默退化。
# i) 条款：模板里每个 __PLACEHOLDER__ 都必须在本文档第 5 节占位符表里有取值说明；
# 反证：临时给 keepalive.service 塞 __FAKE_PLACEHOLDER__ ⇒ 闸打印该占位符未说明、problems=1。
```

条款 a–g 见脚本头注。口径说明：**a) 只扫生效行**（整行 `#` 注释与行内 `#` 尾巴不计），因为任务同时要求
文件头逐行记录 plist 原文——原文必含 `/opt/homebrew/bin/uv`、`HOME=/Users/kevin_studio` 这些 mac 路径；
硬编码判定落在会被 systemd 实际加载的指令行上。反证已通过：临时把某 unit 的 ExecStart 改回
`/opt/homebrew/bin/uv` 并删 `RestartSec=`，闸点名 a) 与 b) 两条并 exit 1（临时文件已删）。
