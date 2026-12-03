# P0 飞书 app secret 轮换操作单（2026-12-04 夜，取证版）

> 目的：把 P0 唯一未勾项（①）从「一句话建议」变成可照着做的单向操作单。
> 本单所有读数都由本机现查得出，命令附在每节末尾，可复核。agent 无凭据，**不代办**。

## 0. 一句话

在飞书开放平台重置 app secret → 只改 `~/.sekoi/feishu.env` 的一行 → 重启 **两个**消费者
（gateway 与 v4-serve）→ 以「活日志里 invalid 计数停止增长 + 出现新的 connected 行」为判据。
**单向操作：旧 secret 重置后立即失效，先备份。**

## 1. 现状读数（2026-12-04 08:5x）

| 读数 | 值 | 命令 |
|---|---|---|
| invalid 累计（活日志） | **29226**，12 秒内 +6（≈30/min） | `grep -c 'app_id or app_secret is invalid' ~/.hermes/logs/gateway.log.1` |
| 最后一条失败 | `2026-12-04 07:57:41,007 ERROR Lark: connect failed, err: 1000040345: app_id or app_secret is invalid` | `tail -2 ~/.hermes/logs/gateway.log.1` |
| 重试节奏 | `[Feishu] WebSocket client thread exited unexpectedly; restarting in 5s` | 同上 |
| 凭据文件 | `~/.sekoi/feishu.env`（0600，mtime 11-22 23:11，自 11-22 未变） | `ls -la ~/.sekoi/feishu.env` |

⇒ ① 的「23 次/分」不是历史噪声，仍在增长（现已 29k），**飞书入站仍全停**。

## 2. 坑一：`gateway.log` 是假空白，别用它验收

```
-rw-r--r--  1092  Dec  4 06:43  ~/.hermes/logs/gateway.log      ← 停在 06:43，grep 命中 0
-rw-r--r--  5.9MB Dec  4 07:57  ~/.hermes/logs/gateway.log.1    ← 仍在增长，全部错误在这里
lsof ~/.hermes/logs/gateway.log.1 → pid 85022（gateway 进程持有旧 inode）
```

06:43 的轮转把文件改名了，但**运行中的 gateway 还在写旧 inode**，于是「当前日志」是一份 1KB 的
诱饵。任何「grep gateway.log 为 0 ⇒ 已恢复」的结论都是假的。

**务实判据**：取「最近 60 秒 size 在增长的那个文件」：

```bash
f=$(ls -t ~/.hermes/logs/gateway.log* | head -1); s1=$(stat -f %z "$f"); sleep 20; s2=$(stat -f %z "$f")
echo "$f  $s1 -> $s2"
```

## 3. 坑二：同一个 app secret 有两个消费者，要一起重启

| 消费者 | 环境变量 | 取值链 | 代码 |
|---|---|---|---|
| Hermes gateway（飞书 WebSocket 入站） | `FEISHU_APP_ID` / `FEISHU_APP_SECRET` | `~/.sekoi/feishu.env` | `plugins/platforms/feishu/adapter.py:1397`、`hermes_cli/messaging_verify.py:140` |
| l7 v4-serve（控制台飞书 OAuth 登录） | `SEAKOI_FEISHU_APP_ID` / `SEAKOI_FEISHU_APP_SECRET` | plist 从 `$FEISHU_APP_ID/$FEISHU_APP_SECRET` 映射（`cn.seakoi.v4-serve.plist` ProgramArguments 里那条 `export`） | `l7-ops/ops/v4_proxy.py:270`（读 env）、`:864`（缺则 `auth.feishu_not_enabled` 503）、`:871`（`client_secret` 换 token） |

⇒ **只重启 gateway**：飞书入站恢复，但控制台「飞书登录」仍拿旧 secret 换 token ⇒ SSO 失败。
⇒ **只重启 v4-serve**：登录恢复，入站仍 1000040345。
⇒ 两处都读完 `feishu.env`，所以**改文件 + 重启两个**才算完成。

**别把 `SEAKOI_*` 写进 `feishu.env`**：v4-serve 的 plist 会用 `$FEISHU_*` 覆盖
`SEAKOI_*`，写进去不会生效，只会让下一次排障的人误判。

## 4. 操作步骤（用户执行）

```bash
# 1) 备份（0600 保权限；重置不可逆，旧 secret 会立即失效）
cp -a ~/.sekoi/feishu.env ~/.sekoi/feishu.env.bak-$(date +%H%M)

# 2) 在飞书开放平台 → 凭证与基础信息 → 重置 App Secret
#    只改这一行，其余行原样：
$EDITOR ~/.sekoi/feishu.env          # FEISHU_APP_SECRET=<新值>

# 3) 重启两个消费者（launchd 标签现网已加载：hermes-dashboard=54458，v4-serve=9122）
launchctl kickstart -k gui/$(id -u)/cn.seakoi.hermes-dashboard
launchctl kickstart -k gui/$(id -u)/cn.seakoi.v4-serve

# 4) 验证（见 §5）
```

> gateway 进程（监听 8642、跑飞书适配器）当前 pid 由 `dashboard-run.sh` 之外的入口拉起
> （见 §6），若 `hermes-dashboard` 重启后 gateway 未跟着换新值，用 sanctioned 路径再来一次：
> `SEAKOI_ENV_FILE=~/.sekoi/hermes.env SEAKOI_EXTRA_ENV_FILES="~/.sekoi/feishu.env ~/.sekoi/c1.env" bash ~/Projects/l7-ops/ops/hermes.sh stop && … start`

## 5. 验收判据（三条全中才算完成）

```bash
# a) 活日志 invalid 计数停止增长（间隔 30s 两次读数相等）
f=$(ls -t ~/.hermes/logs/gateway.log* | head -1)
grep -c 'app_id or app_secret is invalid' "$f"; sleep 30; grep -c 'app_id or app_secret is invalid' "$f"

# b) 出现新的成功建连行（时间戳晚于重启时刻）
grep -n 'connected to wss://msg-frontier.feishu.cn' ~/.hermes/logs/gateway.log*

# c) 控制台登录链路未被轮换打断（9122 活、飞书登录端点不再 503）
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9122/
```

**不要**用平台侧「测试连接 / Connected」当判据——decision-brief ① 已写明那一步会骗人。

## 6. 监督者现状（顺带查实，供 ⑥ 号决策参考，本单不改）

| 服务 | 现状 | 依据 |
|---|---|---|
| gateway（飞书入站，8642） | pid 85022，**PPID 1**、起于 12-03 08:49，非 launchd 单元 | `ps -o ppid,lstart -p 85022`；`grep -l gateway ~/Library/LaunchAgents/*.plist` 无命中 |
| keepalive 监督环 | label `cn.seakoi.keepalive` 已加载、`runs=2`、pid 45200，实际执行 `l7-ops/ops/keepalive.sh`（经 `seakoi-agent-os-l0-board/ops/keepalive.sh` shim `exec` 规范化，CR-042） | `launchctl print gui/501/cn.seakoi.keepalive`；`ps -o command -p 45200` |
| keepalive plist 的路径 | plist 内写 `Projects/sekoi-agent-os-l0-board/ops/keepalive.sh` 与同名 WorkingDirectory，**该目录在磁盘上不存在**（正确拼写是 `seakoi-…`，多一个 a） | `ls -d ~/Projects/sekoi*` → 无；`cat ~/Library/LaunchAgents/cn.seakoi.keepalive.plist` |
| 54458 dashboard | label `cn.seakoi.hermes-dashboard` pid 27679 | `launchctl list \| grep seakoi` |

⚠️ 未解的不一致：plist 里那条路径不存在，而该单元确实在跑（pid 45200 的 argv 已是 canonical 路径）。
说明加载态与磁盘文本至少有一处不对（要么 plist 被改过未重载，要么加载的是旧副本）。
**在据此认为「keepalive 已被 launchd 接管」之前，先做一次 bootout/bootstrap 并回读 `launchctl print`**；
否则重启机器后该单元可能直接空转。修复动作属服务重启类，需拍板（归 ⑥）。
