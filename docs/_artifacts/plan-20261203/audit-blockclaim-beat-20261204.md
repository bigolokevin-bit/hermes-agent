# 格：审计页「最近拦截」缺读口文案收窄（2026-12-04 08:2x–08:3x）

## 假声明原文
`web/src/modules/audit/AnomalyView.tsx:7`（文件注释）与 `:303`（上屏文案）：

> 缺读口：发送门 / 熔断 / 队列都没有可读端点（本环境探过 messaging 与 gateway 族，均不可达）。

## 现查证据
- `hermes_cli/web_routers/messaging.py`：只有 `/api/messaging/platforms`（GET 987、PUT 1046）、
  `/api/messaging/platforms/{id}/{test,verify,reconnect}`、两道 onboarding、`messaging_relay.py` 的
  `/api/messaging/relay*`。**不存在** `/api/messaging/gate`、`/queue`、`/events`。
- 9122 实测：`/api/messaging`、`/gate`、`/queue`、`/events` 全 404；`/api/messaging/platforms` **200**。
  ⇒ 「messaging 族均不可达」为假，能达的是平台配置那一支。
- `hermes_cli/web_routers/actions.py:169` `/api/gateway/migrate/plan` 与
  `gateway_connections.py:41` `/api/gateway-connections` 存在（后者按台账只在 webapp 面挂载），
  ⇒ 「gateway 族均不可达」也是笼统话。
- 拦截事件本身仍无结构化读口，但**原文可读**：`hermes_cli/web_routers/status.py:908`
  `GET /api/logs?file=gateway&lines=&level=&component=&search=`，`hermes_cli/logs.py:35-38`
  `LOG_FILES` 含 `gateway -> gateway.log`；`search` 为大小写不敏感子串后过滤，跨轮转段合并。
  当前 gateway.log 里 `app_id or app_secret is invalid` 累计 19762 次即这类被拒入站。

## 改法（单文件 + 注释）
`AnomalyView.tsx` 上屏文案改为点名三个 404 子路径 + `platforms` 只回平台配置 + 拦截只落
gateway.log 原文（日志读口能翻到但不按事件归一）。文件头注释同步。判定不变：
第三块只声明缺读口，不画 0、不摆样例行。

## 门禁
- `npx vitest run src/modules/audit` → 99 文件 / 773 例全过（exit 0）
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0
- pre-commit lint web 过（仅原有 set-state-in-effect warning）

## 上屏（重构建）
`npm run build` 前两次被 `scripts/build/freshness.mjs:199` 的
「Build inputs changed during compilation」拒收（逐文件 sha256 快照对比证明输入集未变，
是编译期瞬时抖动，第三次通过）。构建后 `hermes_cli/web_dist`：
- 入口 `index-BP2UyGr3.js` → `index-mZpr2BRd.js`
- 新文案落在 `AuditEventsModulePage-nmVZjHzJ.js`；MCP 那格的文案落在 `panes-CwM5olt0.js`
- 9122（`l7-ops/ops/v4_proxy.py` 静态目录 = `forks/hermes-agent/hermes_cli/web_dist`）
  现返回新入口，两个 chunk 均 200。

## 遗留候选（下一格可选）
1. 用 `/api/logs?file=gateway&search=<可命名串>` 把「最近拦截」做成真读数——但「拦截」需先定义
   可命名的拒绝串集合，属产品取舍，勿擅自造口径。
2. `web/src/modules/settings/ProviderKeyTable.tsx:172`、`ConfigTables.tsx:115` 的失败态前缀写作
   「未接入：配置读口 /api/config 这次没读到」——路由真实在（9122 200），是读取失败不是未接入，
   措辞层可改「读取失败」。

## 同拍第三格：provider 表读口失败不再自称「未接入」
- `ProviderKeyTable.tsx:172` 原「未接入：配置读口 /api/config 这次没读到（原因）」——`/api/config`
  在 9122 恒 200（25344B），失败是读取失败，不是没接线；前缀会把瞬时故障读成结构性缺口。
- 改「读取失败：…这次没读到（原因）。这不是「没有配置任何 provider」，也不是「未接入」」，
  文件头两处口径注释同步（空对象=真零；读口失败=读取失败）。用例断言随文案改，24 例过、tsc 0。
- 提交 `a72aacc05e`；重构建后 entry `index-LA1ilKJS.js`，新文案在 `SettingsPage-E02c4UZS.js`（9122 200）。
- 注意：lane/hermes-console 有并发写者（本轮 push 前远端出现 `950b098f48`、`46101da610` 两笔非本会话提交）；
  每次 push 用非 force 并回读 ls-remote。
