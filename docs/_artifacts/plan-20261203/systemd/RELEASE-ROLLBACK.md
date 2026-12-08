# SB2 发布与回退 runbook（发版演练，2026-12-08）

本文件与 `release-sb2.sh` 配套：脚本在 SB2 上 `/root/release-sb2.sh`，仓内副本在
`docs/_artifacts/plan-20261203/systemd/release-sb2.sh`。目的是把「手工 fetch/reset/build/restart」
变成可复述、可回退、失败不伤线上的流程。

## 1. 固定版本（2026-12-08 现查）

| 组件 | 仓目录 | 分支 | SHA |
|---|---|---|---|
| hermes-agent | `/root/seakoi/hermes-agent` | lane/hermes-console | `ee6d109ad0` |
| bff-v4-serve | `/root/seakoi/bff-v4-serve` | lane/console-task-actions | `09c1c57859` |
| l7-ops | `/root/seakoi/l7-ops` | lane/L7-t15 | `49452c2931` |
| l0-board | `/root/seakoi/l0-board` | main | `9b94861f09` |

- 线上 entry：`index-CoYOsDTx.js`（磁盘与 9122 所引一致）。
- 8 单元 active：bisheng / console-bff / domain-8101 / gateway / hermes-dashboard / runtime-8103 / task-dispatch / v4-serve。
- 源码等价性：本仓 `HEAD:web/src` == `ee6d109ad0:web/src`（`31bd9afbbc65`），`ee6d109ad0..HEAD` 与
  `09c1c57859..HEAD` 的非 docs/openspec 文件数为 0 ⇒ **SB2 源码与 HEAD 等价，前端无需重建**。
  只有 `web/` 或 `hermes_cli/` 真变化时才需要 `deploy`。

## 2. live-only 资产（不在 git，重部署必须保留）

这些是本机手工落的，git reset 不会带来，重装/迁移必须逐项重建：

| 类别 | 路径 |
|---|---|
| v4-serve drop-in | `/etc/systemd/system/cn.seakoi.v4-serve.service.d/{path.conf,redirect.conf,token.conf}` |
| 手写单元 | `/etc/systemd/system/cn.seakoi.gateway.service`(565B)、`cn.seakoi.bisheng.service`(571B) |
| env | `/root/.sekoi/domain.env`(144B)、`/root/.sekoi/feishu.env`(262B)、`/root/.seakoi/sekoi.env`(1213B)、`/root/.seakoi/hermes.env`(233B)、`/root/.seakoi/c1.env`(271B) |
| 会话 token | `/root/.seakoi/hermes-dashboard.token`(55B) |
| 启动器 | `/root/.sekoi/dashboard-run.sh`(232B) |
| 隧道 | `/etc/frp/frpc.toml`(330B) |
| Bisheng | `/root/seakoi/bisheng/docker/.env`（含 `BISHENG_GATEWAY_HMAC_SECRET`） |

`release-sb2.sh snapshot` 会把以上存在性打进 manifest，重装后对照即可发现缺项。

## 3. 发布流程

```bash
# 0. 记录当前清单（只读）
bash /root/release-sb2.sh snapshot

# 1.（可选）把某仓切到指定 SHA —— 只对 hermes-agent 生效
#    bff/l7/l0 的同步各自按分支 fetch+reset，见 §5
bash /root/release-sb2.sh deploy --sha <sha>     # 不带 --sha 即用当前 HEAD

# 2. 无参数 deploy：构建候选 → 原子换入 → 重启 → 探针，探针不过自动回退
bash /root/release-sb2.sh deploy
```

关键设计：**线上 `hermes_cli/web_dist` 永不直接重建**。脚本先 `vite build --outDir /root/release/candidate`
（构建会因 build stamp 注入时间而产出新 entry hash，这是正常的），成功后才
`mv web_dist web_dist.prev && mv candidate web_dist`，再重启 dashboard 并探针。
`vite` 的 `emptyOutDir` 会在构建一开始清空目标目录 —— 直接重建等于拿线上做赌注，本脚本就是为避免这一点。

## 4. 回退流程

```bash
bash /root/release-sb2.sh rollback
```

只认 `/root/release/state.env` 里上一次 deploy 前的 `PREV_SHA/PREV_ENTRY/PREV_DIST`：
还原 `web_dist.prev` → reset 回 `PREV_SHA` → 重启 dashboard → 探针。
`status` 可随时看线上 SHA / entry / 探针 / 上次 deploy 的 prev。

## 5. 四仓同步（非前端变更时）

hermes-agent 以外三个仓（bff / l7 / l0）没有前端产物，同步只需 fetch+reset+重启对应单元：

```bash
T=$(cat /root/.ghtok)   # 40 位 PAT，用完立即 rm -f /root/.ghtok
git -C /root/seakoi/bff-v4-serve fetch --depth 1 \
  "https://x-access-token:$T@github.com/bigolokevin-bit/seakoi-agent-os.git" lane/console-task-actions
git -C /root/seakoi/bff-v4-serve reset --hard FETCH_HEAD
git -C /root/seakoi/bff-v4-serve remote set-url origin https://github.com/bigolokevin-bit/sekoi-agent-os.git
rm -f /root/.ghtok
systemctl restart cn.seakoi.console-bff
```
（`seakoi` 带 a；SSH `git@github.com:...` 报 Repository not found，必须用 HTTPS + token。）

## 6. 演练证据（2026-12-08 实跑，同源码 SHA）

| # | 路径 | 命令 | 结果 |
|---|---|---|---|
| 1 | 快照 | `release-sb2.sh snapshot` | manifest 写出；probe `http=200 served_entry=index-CoYOsDTx.js`；live-only 13 项全在 |
| 2 | 发布 | `release-sb2.sh deploy` | build ok `index-CyomgIui.js` → swap → probe 200 同 entry → `DEPLOY OK prev=ee6d109ad0(index-CoYOsDTx.js)`；**real 0m32.239s** |
| 3 | 回退 | `release-sb2.sh rollback` | 还原 `web_dist.prev` → SHA=ee6d109ad0 → probe 200 `served_entry=index-CoYOsDTx.js` → `ROLLBACK DONE` |
| 4 | 构建失败不伤线上 | 在 `web/src/main.tsx` 引入坏文件 `__release_drill_broken.ts`（`export const broken = ((( ;`）后 `release-sb2.sh build` | **`BUILD_RC=1`**，日志 `BUILD FAILED（线上 web_dist 未动）`，BEFORE/AFTER entry 均 `index-CoYOsDTx.js`，probe 200；`git checkout` + `rm` 还原后 `git status` 干净 |

第 4 条首次演练曾误判：坏文件未被任何入口 import 时 rolldown 不解析它，构建照样成功；
必须从真实入口（`main.tsx`）引入才会触发解析错误。这一条已固化进本 runbook。

## 7. 未覆盖 / 待办

- **数据库恢复**：域库 SQLite 迁移（`sqlite3 .backup` 不用 `cp`，WAL 里的新表会丢）与 PG 迁移演练单列，不在本脚本内。
- **Bisheng**：容器由 `cn.seakoi.bisheng.service`（oneshot + `docker compose up -d`）+ 12 容器 `restart=unless-stopped` 承担开机自恢复；Bisheng 自身升级未纳入本流程。
- **bff/l7/l0 的 SHA 回退**：脚本只回退 hermes 前端；另三仓回退需手工 `reset --hard <旧sha>` + 重启对应单元。
- **构建时间戳**：每次 deploy 产物 entry hash 都不同（`web/vite.config.ts` 的 `buildStamp()` 把时间写进 identity），
  因此「entry 一致」只能在同一份产物内判，跨构建不可用 entry hash 比对版本。
