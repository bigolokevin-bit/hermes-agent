# S12 追加腿：共享身份 carrier :8092 重部署到 S2b 代次（2026-12-17）

## 背景与授权
- 触发：s12-judgment-2.md 发现① —— 共享 8092 由 pid 3152（2026-12-15 11:56 起）从
  `Projects/seakoi-agent-os`（分支 lane/L5-kb-http @ `ba438d234c101191b742e76d658e261915e2f682`，
  该检出**不含** b2ed74c8fc）启动，属 pre-S2b 代次：`/api/auth/me`、`/api/auth/whoami`、`/api/tenants`
  一律 404 `console.unknown_route`。
- 授权：总控拍板「按现场实况把共享身份面重部署到 b2ed74c8 代次」，附约束：whoami==200 前置、
  /api/tenants 现域实况记录（上游 8101 缺路由归 BFF 车道修，不改 bff 码）、不动他人容器、无公网暴露、
  若落点在 SB2 须整替 web_dist 禁只换 index.html、entry hash 回读。

## 做了什么（可回退）
1. 先落重启前基线读数 → `redeploy-before-probes.txt`（8 条路径逐码，见下对照）。
2. 从 launchd 模板取正典启动形制：`~/Library/LaunchAgents/cn.seakoi.console-bff.plist.bak-191133`
   （当前该服务无 active plist，进程为手工起）。模板要点：
   `set -a; . ~/.seakoi/sekoi.env; set +a; export CONSOLE_PORT=8092 CONSOLE_AUTH_ENABLED=true
   CONSOLE_BISHENG_BASE=http://127.0.0.1:7860 CONSOLE_DOMAIN_BASE=http://127.0.0.1:8101
   CONSOLE_RUNTIME_BASE=http://127.0.0.1:8103 CONSOLE_TENANT_ID=t_seakoi_pilot
   CONSOLE_CHAT_WRITE_ENABLED=1 CONSOLE_INTERNAL_TOKEN="$SEAKOI_DOMAIN_INTERNAL_TOKEN";
   cd Projects/bff-v4-serve; exec python3 apps/console/server.py`
   —— 载体目录即 b2ed74c8fc 检出；token 不落副本，运行时 source sekoi.env（600 权限）。
3. `kill 3152`（TERM，优雅）→ 端口释放 → 按模板形制起新进程：
   pid **32599**（Dec 17 13:40:55 本地），cwd `/Users/kevin_studio/Projects/bff-v4-serve`
   @ `b2ed74c8fc339422251ec1b41bfa4b1a418c062a`，/opt/homebrew/bin/python3.15，
   仅两处与模板差异：显式 `env -u` 清代理（本机 tcproxy 已死，防 urllib 走死代理）、
   `NO_PROXY=127.0.0.1,localhost`。监听 127.0.0.1:8092，无公网暴露。
4. 启动横幅（`s12-bff-8092.log` 首行，原样）：
   `[bff] console BFF on http://127.0.0.1:8092 (domain=http://127.0.0.1:8101 runtime=http://127.0.0.1:8103 proposals=http://127.0.0.1:8104 auth=True ttl=5.0 write_routes=1)`
   —— `write_routes=1`：已核对 sekoi.env **不含** APPROVAL_WRITE 类变量（grep 计数 0），该 1 枚即
   `CONSOLE_CHAT_WRITE_ENABLED=1` 门下的 chat 写口（employee-chat），审批批写口仍灰（未注册），
   与模板逐项一致，非本腿新增；旧进程横幅已不可得，无法对照旧代次 write_routes 数，如实记。
5. 回退配方（如需）：kill 32599 → `cd /Users/kevin_studio/Projects/seakoi-agent-os`（ba438d234c 检出仍在）按同一 env 形制重启即回到 pre-S2b 面。

## 重启前后对照（原始逐码，全文见两份 *-probes.txt）
| 路径（cookie=opsadmin） | 重启前(3152, pre-S2b) | 重启后(32599, b2ed74c8) |
|---|---|---|
| /api/auth/me | 404 console.unknown_route | **200** {user_id:"1", display_name:opsadmin, org_id:t_seakoi_pilot, provider:bisheng, expires_at:0} |
| /api/auth/me（匿名） | —（路由不存在） | **401** console.unauthenticated |
| /api/auth/me（spoof x-tenant-id:t_probe_foreign） | — | 200，org_id **仍为** t_seakoi_pilot（头被丢弃，防伪成立） |
| /api/employees | 200 | 200（含 emp_2952D7334F8E4368949E640C8D，读数连续） |
| /api/console-sessions | 200 | 200（cs_01M80F82TJCHKCKQWPBSE8K54R tenantId=t_seakoi_pilot） |
| /api/tenants | 404 console.unknown_route | 404 {"detail":"Not Found"}（carrier 透传域 8101，**域侧缺路由**，归 BFF 车道修） |
| /api/roles | 404 console.unknown_route | 404 {"detail":"Not Found"} |
| /api/knowledge | 404 console.unknown_route | 404 console.unknown_route（该精确路径无路由；矩阵行对应子路径/参数形态，如实记） |
| /api/config-proposal | 404 console.unknown_route | **400** console.missing_param employeeId is required（路由已活，参数校验生效） |
| /api/approval-batches | 404 console.unknown_route | 404 console.unknown_route（同 knowledge，精确路径未挂） |
| 9122 镜像 /agent-api/api/auth/me | 404 | **200**（与直连同体） |
| 9122 静态 entry | assets/index-BB0QV6LI.js | assets/index-BB0QV6LI.js **未变**（本腿不动 web_dist，无需整替；entry 回读按要求执行） |

## 判读
- 身份门（whoami 前置 / auth-me / 匿名 401 / spoof 丢弃）在**共享面**上全数成立 ⇒ release-gate 的 auth/tenant 腿
  今后可直接跑 8092/9122，不再依赖影子实例。
- 既有活读口 employees / console-sessions 无回归（同码同体）；l7-ops v4_proxy(pid 3986) 与 SB2 链按 127.0.0.1:8092
  反代，端口不变透明续用。
- 遗留（不属本腿修复范围，逐条报总控）：
  ① 域 8101 缺 `/v1/tenants` ⇒ 控制台 /api/tenants 活读 404（BFF/域车道）；
  ② /api/roles 404 FastAPI 形制、/api/knowledge、/api/approval-batches 精确路径 unknown_route ⇒ 与矩阵行的
  path 形态差异，门矩阵腿按 BFF 源码 AST 对齐不受影响，面侧供数待车道核；
  ③ write_routes=1 由正典 env 集决定，若灰度口径应为 0 需总控裁定（本腿忠实照模板，未增删门变量）。
- 过程纪律：未动任何容器；未改 bff 代码（cwd 即 b2ed74c8 检出原样起服）；未落任何 token 明文；
  docs/plans/** 未触碰。
