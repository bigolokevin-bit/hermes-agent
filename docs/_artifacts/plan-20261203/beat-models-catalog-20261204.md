# 模型目录「未接入」真因：Hermes 进程新鲜度闸（2026-12-04 夜班拍）

## 结论（一句话）

页面本来就有真读口（`/api/model/options`），「模型目录未接入」不是缺接，是
**hermes-dashboard 进程跑的代码落后于磁盘检出**，接口如实回 `503 Restart required`；
重启进程后同一页面读出 **139 个可用模型 · 70 条单价**。

## 走过的弯路（已自证伪，勿复用）

先假设「BFF 没有 /api/models 路由」并在 bff-v4-serve 落地了
`6bc4b029 feat(console): 模型目录真接 GET /api/models`（server.py +137 行、6 个测试，已推送）。

实测证明**假设不成立**：

- `http://127.0.0.1:9122/models` 的 DOM 是 `cap-models` 卡组（titles：接入模型供应商 /
  正在服务的凭据 / 可用模型 / 调用分布 / 健康 / 未接入 / 当前单价 / 用量与账本），
  网络请求为 `200 /models`、`200 /api/model/info`、`503 /api/model/options`×2、
  `200 /api/credentials/pool` —— **从未请求 `/api/models`**。
- `web/scripts/orphan-modules.baseline.json` L13-15 早已判定 `models` 模块为死代码：
  `/models` 直接 `Navigate /capabilities?tab=models`，`ModelsModulePage.tsx` 0 引用
  （证据 commit `225a538580`）。真页面是 `web/src/modules/capabilities/ModelsPane.tsx`，
  L177-186 读 `/api/model/options` + `/api/credentials/pool` + `/api/env`，
  且注释里已经写着「`/api/models` 在 54458 上 404」。

⇒ 新路由没有消费者，属**双源读口 / 台账虚增**，违反禁双源。已
`git revert 6bc4b029` → `f9e5f6d9`，推送后 `git ls-remote` 回读一致
（`f9e5f6d93b16e4de8c57d8d65463b032931c4b38`）；重启 BFF 后登录态
`GET 8092 /api/models` 回 `404 console.unknown_route`，路由确认不在。门禁
`uvx pytest apps/console -q` = **7 failed / 708 passed**，7 条为既有基线，零新红。

## 真因与证据

- 503 响应体原文：
  `{"detail":"Restart required: This process is running code from 32049f5238 but the checkout on disk is now b4f03c02ce. The model picker would risk a stale-module crash — restart this Hermes process to …"}`
- 链路：9122（`l7-ops/ops/v4_proxy.py`，launchd `cn.seakoi.v4-serve`）把 `/api/*`
  除 dashboard 路由外转给 BFF；`/api/model/options` 属 dashboard 路由 →
  `127.0.0.1:54458`（launchd `cn.seakoi.hermes-dashboard`，cwd `forks/hermes-agent`）。
- 处置：`launchctl kickstart -k gui/$(id -u)/cn.seakoi.hermes-dashboard`。
- 重启后（同一页面、同一视口 1440×1800）：
  - `/api/model/options` → `200`（11741 bytes，providers[] 带 nous/anthropic 等目录），
    `/api/credentials/pool` → `200`，503 消失；
  - `cap-model-row` 140 个；副行读数 **「139 个可用模型 · 70 条单价」**；
  - 页文本长度 2727 → 11693；「未接入 / 有密钥未启用」卡改为
    「两个读口都对上了：供应商目录里配了密钥的是 1 个供应商，模型目录里都有模型登记，差集为空。」
  - 单价列仍是「—」：上游没有价目端点（`GET /api/models/pricing` 保持诚实 404
    `models.pricing_not_wired`），不补 0。
  - parity-probe `ONLY=/models`：**2 PASS / 0 FAIL**（1440 与 375，ox=0，fixture=0，errors=[]）。

## 复发防护（口径，不是新代码）

凡改动 hermes-agent 检出，**必须重启 dashboard 进程**
（`launchctl kickstart -k gui/$(id -u)/cn.seakoi.hermes-dashboard`），
否则新鲜度闸会把所有 dashboard 读口打成 503。页面侧已对此如实上屏、不伪装成
「未接线 / 空集」：`web/src/modules/capabilities/panes.test.tsx` L287 有专例
（503 restart-required 时计数位为「—」、出现「缺读口」、不写「0 个可用模型」），
`models.idle.test.tsx` L154 同口径。故本拍**不需要改前端**。

## 产物

`docs/_artifacts/models-catalog-beat/`：
- `after-restart/probe.json`、`after-restart/models-1440.png`、`after-restart/models-375.png`（重启后真读数）
- `models-dom-1440.json`（DOM 文本，含「139 个可用模型 · 70 条单价」）
- `probe.json`、`models-1440.png`、`models-375.png`（**重启前**，保留作对照：显示未接入）
- `dump-models-dom.mjs`（取 DOM + 网络请求的脚本）
