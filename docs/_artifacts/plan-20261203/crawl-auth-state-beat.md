# 拍记：crawl-routes 登录态仪器修三处伪读数（2026-12-04）

## 为什么算缺陷，不是"工具小事"

`web/scripts/crawl-routes.mjs` 是本仓唯一"逐路由 + 渲染内容"的只读证据腿。它上一轮
在 9122 上给出 `ok=true / exit 0 / contentEmpty=0`——但同一份 JSON 里写着
`paramSubstitution: "GET /api/employees?limit=1 -> HTTP 401"`、
`unresolvedParams: 5`、`envAttribution: {"auth-required-401":16}`。三个读数都不是产品
事实，是仪器自身的问题：

1. **transport 腿匿名**：`probe()` 与 `resolveEmployeeId()` 用 Node 原生 `fetch`，只有
   渲染腿 `browser.newContext({storageState})` 带了 cookie。同一张 cookie 用 urllib 打
   9122 `/api/employees?limit=1` 与 `/api/auth/me` 都是 200（opsadmin），故 401 是仪器
   匿名，不是 cookie 早衰。参数替换因此恒失败，5 条参数路由只打占位符。
2. **consoleErrorEnv 恒为 `auth-required-401`**：旧代码只在 `STATIC_NO_PROXY` 分流，
   从未测"本页有没有 401"，把诚实 404（未接读口）和真 JS 错全贴上鉴权标签，
   `envAttribution` 于是给出一个假归因。
3. **渲染腿不替换参数**：`measure(`${BASE}/${row.hash}`)` 直接拿 `#/employees/:employeeId`
   导航，浏览器请求 `/api/employees/%3AemployeeId` → 404。员工详情页整族量到的是错误态
   （2705 字符却判 content-ok），即"内容非空"这个判据在那 5 条上从未生效。

## 改法（单文件，三个判据都改成"测到才算"）

- `authCookieHeader()` / `authHeaders`：Node 侧从 storageState 取 cookie，`probe()` 与
  `resolveEmployeeId()` 的 fetch 都带上；参数替换与 transport 判据落在同一登录态上。
- `readAuthState()`：带 cookie `GET /api/auth/me`，输出 `authState{required,path,status,
  user,verified}`。显式传 `--auth-state` 却被拒（非 200）时 `ok=false` 且 `mode=anonymous`，
  notes 写明"这一跑不是登录态读数，401 归因不可当产品结论"——不再有"看着绿其实是匿名"。
- `measure()` 逐页监听 response，记 `apiStatus{401,404,other}`；`consoleErrorEnv` 由该页
  实测分流：有 401 → `auth-required-401`，仅 404 → `not-wired-404`，否则 `unclassified`。
- 渲染腿与 transport 腿共用同一条替换规则：`probedHash` 进每行，另记 `paramUnresolved`。

## 读数对照（9122，同一 cookie）

| 项 | 修前 | 修后 |
|---|---|---|
| mode / authState | 无此字段，实际匿名 | `login-state` / opsadmin 200 verified |
| paramSubstitution | `null`（HTTP 401） | `emp_2952D7334F8E4368949E640C8D` |
| unresolvedParams | 5 | 0 |
| envAttribution | `{"auth-required-401":16}` | `{"unclassified":3,"not-wired-404":8}` |
| 员工详情主内容 | 2705 字（占位符 404 的错误态） | 2556 字，`probedHash` 已替换，**apiStatus 404=0** |
| routesWithConsoleErrors | 16 | 11 |
| deniedEndpoints | 13（含 5 条占位符 404） | 8 |

牙齿（反证）：`--auth-state /tmp/ss-bogus.json`（cookie 值为 `bogus.not.a.token`）⇒
`ok=false`、exit 1、`mode=anonymous`、`authState={status:401,verified:false}`、
`unresolvedParams=5`、notes 两条含"auth-state 未被接受"。同一份代码在真 cookie 上 exit 0，
证明"绿"来自登录态成立，而不是判据松。

复跑命令：

```
cd web
node scripts/crawl-routes.mjs --base http://127.0.0.1:9122 \
  --auth-state ../docs/_artifacts/parity-own/storageState.json --out /tmp/crawl.json
```

## 仪器修好后露出的三个真读数（本拍只报不修，见下）

- **501 `OPTIONS /agent-api/api/approval/decision`**（#/approvals 与 ?tab=policy，同源、
  页面自己发的写能力探测腿 `PROBE_METHOD="OPTIONS"`）。应答方是 `SimpleHTTP/0.6
  Python/3.9.6`——静态预览服务，不是 BFF：v4 反代没转 OPTIONS。后果是审批页的能力
  芯片判 `unknown`（按关处理）而不是 BFF 会答的 `405 console.read_only`。**写域在
  l7-ops（ops/v4_proxy.py），需独立车道 + 重启 9122，本拍不动。** 注意这不是"页面猜成功"：
  分类器对 501 一律 unknown→关，方向保守，但读数理由失真且掩盖将来真开写。
- **503 `/api/model/options`**（#/capabilities?tab=models）：正文是
  `Restart required: This process is running code from 7d7144da51 but the checkout on disk
  is now e328950d1b` —— 诚实的新旧代码守卫，需要重启对应进程，不是缺陷。
- **8×404**：`config`、`knowledge/{ingest-status,search,sources}`、`models/pricing`、
  `pump-status` —— BFF 诚实未接读口（404 + JSON code），归 `not-wired-404` 侧证。

## 边界

- 只改 `web/scripts/crawl-routes.mjs`；未动 src、未动 BFF/l7、未重启任何服务。
- 该脚本无 CI 消费者（grep 仅自身与 375/路由注释引用），改判据不影响既有门。
- `redirects=24 vs 门定值 23` 仍为既有归因（routes.ts 并发新增形态），本拍不改门值。
