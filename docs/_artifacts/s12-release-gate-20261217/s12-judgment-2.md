# S12 判读 2 — 全量门补齐（2026-12-17，续 s12-judgment.md）

## 0. 结论一览
- `release-gate --self-test`：6/6 PASS，exit 0（self-test-raw.txt）。
- 权限矩阵：read=24 / write=17，与 baseline（9e305313）集合恒等；载体 = bff-v4-serve @ b2ed74c8fc339422251ec1b41bfa418c062a，AST 提取（matrix.json）。
- 全量门 run#1（单租户行）：**FAIL exit 1，1 blocker**，原文：
  `FAIL release-gate commit=d879d399c6dcf73fe5a8c2c9cad8feb0031d7341 blockers=1`
  `  - tenant: dual-tenant probes required (>=2 distinct requestTenant)`
  （gate-full-raw.txt，如实保留）。
- 全量门 run#2（双租户行，见 §3 定性）：**PASS exit 0**，原文：
  `PASS release-gate commit=d879d399c6dcf73fe5a8c2c9cad8feb0031d7341 checks=build,auth,tenant,matrix,settle`
  （gate-full-raw-2.txt）。
- run#2 计数本体（evidence.json 盘读）：whoami=200 userId=1 org=t_seakoi_pilot；
  匿名探针 7/7=401（auth/me, tenants, console-sessions, knowledge, roles, role-assignments, employees）；
  tenantRows=2 distinctRequestTenants=2 crossTenantLeak 双 false；
  shots=44（22 路由 × [1440,375]）buildId 全 = d879d399c6…（唯一值）；
  settle 记录 44 条，waitedMs 区间 2511–2542 ≥ minWaitMs=1500；
  permissionMatrix read=24/write=17。原始爬取日志 fullrun4-raw.log（RUN4-EXIT=0）。

## 1. 环境根因与恢复（L0 批准方案A 执行记录）
- 开工时 docker 守护进程已停（环境红先于本腿存在）；colima 起后 bisheng-backend 崩溃循环。
  根因：colima VM /dev/vdb1（/var/lib/docker）40G 用满 100%，`docker start` 报
  "no space left on device"。宿主盘余 161Gi，非宿主问题。
- 回收（只动两枚日志文件）：截断前先把 backend 与 milvus-standalone 的 json.log 尾部各 5MB
  存 log-tails/（sha256 已入 manifest），随后 `truncate -s 0` 仅这两文件；
  未删任何卷/镜像/其它容器数据。回收后 df：37G/40G。
- 起 mysql+redis+etcd+minio → healthy；`docker restart bisheng-backend` → healthy。
  openfga unhealthy（不阻 whoami），frontend/backend-worker 未动（仍 Exited）。
- 登录态：旧 cookie 对 9122 已 401；`login-refresh.mjs` 刷新 → whoami=200 user=opsadmin。

## 2. 验收脸代次发现（上报 L0，本腿未修）
1. **共享 8092 是 S2b 之前的代次**：pid 3152 自 seakoi-agent-os@ba438d234c 启动（该检出无
   b2ed74c8fc），`/api/auth/me`、`/api/tenants` 均 404 console.unknown_route
   ⇒ 现网身份验收脸未部署承运代码，生产门之前必须把 8092 重部署到 b2ed74c8 代次。
2. 9122 `/auth/whoami` 是 Hermes 侧路由（user_id=1, tenant_id:null），不是 BFF 身份门。
3. 部署环境未设 CONSOLE_APPROVAL_WRITE_ENABLED ⇒ write_routes=0（写面灰度态，代码有意为之）；
   CONSOLE_CHAT_WRITE_ENABLED=1 不注册审批写路由。
4. 承运 `/api/tenants` 透传 domain:8101 → {"detail":"Not Found"}：矩阵有行、现网读口未服务。

## 3. 租户腿定性与双承运做法（重要限定）
- 验收脸处**单租户试点态**：bisheng 目录侧 opsadmin.tenant_id=None，承运按
  CONSOLE_TENANT_ID 兜底解析（S2b 代码注：leaf_tenant_id 目录级映射未做）。
  目录级第二真身份不存在，本腿**不**在共享系统建租户/用户（L0 约束勿扩权）。
- 做法：同码（bff-v4-serve@b2ed74c8）起第二影子承运 :8094（CONSOLE_TENANT_ID=t_s12_second_pilot）
  + 镜像 :9133；影子 :8093+:9132 为租户 A 实例。全部为本腿增量进程，未触碰共享 8092/9122。
- 两行探针（run#2 evidence 原文）：
  - A: request=t_seakoi_pilot, spoofedHeader=t_probe_foreign → downstream=t_seakoi_pilot, leak=false
  - B: request=t_s12_second_pilot, spoofedHeader=t_seakoi_pilot → downstream=t_s12_second_pilot, leak=false
- **定性：部署配置级双租户验证**——证明租户绑定由服务端身份解析决定、客户端 X-Tenant-Id
  在两个方向均被丢弃；**不构成**目录级多租户（按用户分配 leaf tenant）已开通的证据。
  该项验收待 MULTI_TENANT_MODE/leaf 映射落地后按同门复跑。

## 4. build 腿链式证明（非口头主张）
- 部署 bundle 出自 e72457be90（S4b，plan L652-656 口径），入口 assets/index-BB0QV6LI.js；
  chunk 特征标 3/3 命中（approval-batches / config-proposal / audit-export 各自异步 chunk，
  见 raw-env-state.txt 与 raw-probes.json bundle 段）。
- `git diff e72457be90..d879d399c6 -- web/src web/index.html web/vite.config.ts` 为空
  ⇒ HEAD 构建产物内容与在服 bundle 恒等，buildId=commit 成立。
  今日 lane 上 web/ 改动仅 release-gate 脚本与 baseline JSON（门自身），不影响 bundle。

## 5. 归属判读（今日改动 vs 既有红）
- run#1 tenant 红 = 部署态/数据缺口（单租户试点），**非**今日 web/ 改动引入；
  今日门相关改动（release-gate.mjs、baseline、s12-evidence.mjs）经 self-test 与 run#2 全绿验证。
- 无既有基线红需要豁免；无我方引入红残留。

## 6. 工艺坑（已按门要求规避，留档）
- 本机 tcproxy(127.0.0.1:7897) 已死但环境变量仍在：node fetch 与 Chromium 都会中招。
  解法：脚本内删 6 个 proxy env；浏览器用 `channel:'chrome', args:['--no-proxy-server']`
  （playwright 1.64 缺 chromium_headless_shell-1248，内置 headless 不可用）。
- 取图纪律：domcontentloaded + 显式 ≥2500ms 墙钟 settle，禁 networkidle（该脸永不收敛）。
- PNG 44 张与 log-tails 原始件不入仓（体积），以 sha256 清单入 manifest-sha256.txt 钉盘上实物。
