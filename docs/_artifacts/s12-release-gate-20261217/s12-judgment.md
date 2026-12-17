# S12 身份/租户验收与发布门 — 执行判读 (2026-12-17)

基线 HEAD：`ece46d37f2617ead3419aa9f0c7593ee7fa67c44`（lane/hermes-console，与远端定向 ref 一致）。
门脚本：`web/scripts/release-gate.mjs`；基线矩阵：`web/scripts/console-permission-matrix.baseline.json`（read=24 / write=17，同步于 9e305313441b57025a3f2a8b287f0fe40ba31891）。

## 逐腿结果（计数本体）

| 腿 | 结果 | 证据 | 计数 |
|---|---|---|---|
| ① self-test | PASS | `self-test-raw.txt` | 6/6 PASS（valid=0 blockers, cross-build=1, unauth-200=1, tenant-forgery=1, matrix-drift=2, settle-short=1），exit 0 |
| ② permission matrix | PASS | `matrix.json` | 现网 BFF 载体 `bff-v4-serve` HEAD=`b2ed74c8fc339422251ec1b41bfa4b1a418c062a`（恰为 S2b 提交），AST 提取 read=24 write=17；与 baseline 集合相等：missing=[] extra=[]（双向） |
| ③ build / bundle 身份 | PASS（静态取证） | `raw-env-state.txt` | 9122 现服 entry=`assets/index-BB0QV6LI.js`；chunk 级特征标记 3/3 命中（approval-batches→approvals-density-BHuHoAPq.js；config-proposal→EmployeeDetailModulePage-0w4QLFx3.js；audit-export→AuditEventsModulePage-BSV6lIjL.js）；`git diff e72457be90..ece46d37f2 -- web/src web/index.html web/vite.config.ts` 为空 ⇒ 现服 bundle 与 HEAD 构建内容等价（89 js / 6.1M） |
| ④ auth（whoami 登录态） | ⛔ 环境阻塞，未采集 | `raw-env-state.txt` | 7860 bisheng-backend 不可达：带 Dec-10 storageState cookie 的 `/agent-api/api/auth/me` → **502** `console.upstream_unavailable`（rid 7a3efb0e）。匿名 7 路探针全 **401**（auth 门本身在位，但登录态腿无法在假身份下采集——按纪律不伪造） |
| ⑤ tenant 双租户探针 | ⛔ 环境阻塞，未采集 | 同上 | 依赖登录态（④），同一阻塞 |
| ⑥ screenshots + settle（22 路由 × 1440/375 = 44 张） | ⛔ 环境阻塞，未采集 | 同上 | 登录态脸不可用；匿名壳截图=假读数，禁采。探针腿件已备：`web/scripts/s12-evidence.mjs`（syntax-ok） |

## 归属判读

- 今日我方改动面：`git diff e72457be90..ece46d37f2 -- web/` 仅含 `web/scripts/release-gate.mjs`、`web/scripts/console-permission-matrix.baseline.json`、`web/package.json`（scripts 行）——**不触及运行时/src**，④⑤⑥ 的红与今日改动无关。
- ④⑤⑥ 根因：**colima VM 数据盘满**（本会话开始前即如此，属既有环境红）：
  - `/dev/vdb1` 40G **100% 满**（0 avail）；`/mnt/lima-colima/containerd` 37G（overlayfs snapshots 33G + content 4.2G），`/mnt/lima-colima/docker` 8.6G。
  - `docker system df`：Images 39.61GB（reclaimable 13.59MB）、Containers 23.04GB（reclaimable 154.3MB）、Volumes 0B、Build Cache 0B ⇒ 在盘内容几乎全部活跃，无垃圾。
  - 直接故障：`docker start bisheng-mysql bisheng-redis ...` → `failed to set up container networking: ... no space left on device`。
  - 宿主机（macOS 卷）161Gi 空闲——瓶颈是 VM 虚拟盘尺寸，不是宿主容量。
- 全量门（②③④⑤⑥ 合并 evidence）**未跑**：缺 ④⑤⑥ 真实读数，跑了只会记录环境红，无验收意义。腿件 `web/scripts/s12-evidence.mjs` 已就位，环境恢复后一条命令补齐 evidence.json 并可即刻跑全量门。

## 可回收量级清单（只读诊断产物，处置需拍板）

| 项 | 量级 | 风险 |
|---|---|---|
| 截断容器 json.log（milvus-standalone 1.42GB、backend 0.88GB、其余 ~0.03GB） | **~2.3GB** | 低——仅丢调试日志历史；但 backend 以 DEBUG 崩溃循环回写，若不先止血（降日志级/停循环）会再涨 |
| 删除 Exited(0) 且 3 周静止的 helper 容器（backend-worker、frontend、openfga-migrate） | ~0.15GB | 低——按需可重建 |
| unused image layers | 0.013GB | 可忽略 |
| **结构性方案：扩容 colima 数据盘**（宿主 161Gi 空闲，`colima start --disk 80` 类操作或 qcow2 resize + 分区扩展） | 根治 | 需重启 VM ⇒ 全部容器短暂下线；影响本机其它会话共享面，**须负责人拍板** |

建议最小路径：截断两枚大 log（+2.3GB 即可解 mysql/redis 启动死锁）→ 起 mysql+redis → `login-refresh.mjs` 刷 cookie（前置 docker 7860 就绪，取码日志腿可用）→ `s12-evidence.mjs` 全量采集 → 跑全量门 → 补 commit。预计恢复后 ≤15 分钟完成剩余腿。

## 本目录文件

- `self-test-raw.txt` — 门脚本 self-test 原始输出（exit 0）
- `matrix.json` — AST 提取的现网 BFF 权限矩阵 + 与 baseline 的集合差（空）
- `raw-env-state.txt` — 端口面/whoami/匿名探针/静态 bundle 身份原始读数
- `s12-judgment.md` — 本文件
- 截图 PNG 与 evidence.json：待环境恢复后补入（届时以 sha256 manifest 记账，PNG 不入 git）
