# 平台凭据卡假缺口真接（2026-12-04）
<!-- grid: capabilities?tab=channels · credentials -->

## 假缺口
`web/src/modules/capabilities/ChannelsPane.tsx` 原写「四项都没有读口」：App ID / App Secret /
全局发送开关 / 限流。实际**同一页面已抓的** `/api/messaging/platforms` 回包里就有
`enabled`、`configured`、`env_vars[].is_set`（只回是否已设置，不回明文），
即平台凭据与启用开关不是没有读口，而是解析层把这个响应丢了。

## 实测（9122，带 parity-own 登录态）
- 31 个平台；`feishu` = enabled/configured/state=connected，必需凭据 2/2 已设置；
  `api_server` = enabled/configured，无必需凭据；其余 29 个 disabled。
- 每平台字段：`enabled`、`configured`、`gateway_running`、`state`、`error_code/message`、
  `env_vars[]{key,required,is_set,is_password,prompt,description}`。

## 改动（仅前端，BFF 无需新增路由）
`parseCatalog` 保留 `enabled`/`configured`/`env_vars`（`credentials[]{name,required,isSet}`，
名称取 `prompt`，环境变量名不上屏）。

- **平台凭据卡**：已启用平台逐行 → 名称 / 已配置|未配置|配置状态未知 /
  `n/m 已设置`（缺项点名人话名称；`is_set` 缺失记「状态未知」，不并进未设置）；
  未启用平台不点名，只报数量。可用性仅剩「凭据明文」「限流」。
- **凭证明细表**：已启用平台填「平台 + 凭证」两列；模式/限流/最近调用/操作仍为 —，
  缺列在卡底点名（目录未读到时连「凭证」列也点名，骨架表头保留）。
- 明文永不上屏；真零（无启用平台）与读失败分开表达。

## 门禁读数
- `npx tsc --noEmit -p tsconfig.app.json` → 0
- `npx vitest run src` → 1 failed / 4947 passed（唯一红＝既有 `font-scale.test.ts`，待决策⑧；
  新增 3 例：真凭据上屏、缺项点名、is_set 缺失→状态未知）
- `node_modules/.bin/vite build` → 0；entry `assets/index-DQwqBhbI.js` = 9122 所引
- `assert-375 --paths='/capabilities?tab=channels'` → 52/52 PASS，fail=0，notMeasured=0
- 真机 DOM（1440 宽）：`Feishu / Lark 已配置 2/2 已设置`、`API server 已配置 无必需凭据`、
  `另有 29 个未启用的平台…`，凭证明细 2 行；正文不含 `APP_SECRET`/`BOT_TOKEN`。
