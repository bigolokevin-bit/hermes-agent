# 拍记 · console error 归因 expected-probe（2026-12-04 06:2x）

## 一、为什么要做

上一拍把 crawl-routes 修成真登录态读数（`eaa5d8842f`：transport 腿带 cookie、员工详情页参数替换、逐页 apiStatus），
仪器第一次看见真数据，也第一次把 `#/approvals` 的两条浏览器 error 暴露为 `unclassified`。
追下去发现它不是缺陷，是**探针的正确答案被浏览器当错误**：

1. 9122 对 `OPTIONS /agent-api/api/approval/decision` 修前回 501（静态 `SimpleHTTP`），BFF 直连回 405 + `console.read_only`。
2. l7-ops 补 `do_OPTIONS` 转发后（`e31645e5aa`），9122 回同 405，前端 `classifyProbeResponse` 分类为 `closed`，
   审批页芯片 `data-probe-state=closed` 并带采集时刻（修前 `unknown`/「—」）。
3. 但浏览器对**任何非 2xx** 都记一条 `Failed to load resource: ... 405 (Method Not Allowed)`。
   即使 405 是设计答案，归因器也只会说 `unclassified` ⇒ 仪器仍在报假红。

判据错在「有 console error 就算没解释」，而不是「这条 error 有没有对应的、已知的正确请求」。

## 二、改法（`web/scripts/crawl-routes.mjs`）

- `apiStatus` 增键 `probe405`：response 监听到 `405` 且同源且 pathname `endsWith('/approval/decision')` 时计数。
  放在 401/404/`>=500` 分支之前，避免被 `other` 先吞。
- 新纯函数 `consoleErrorEnvOf(apiStatus, consoleErrors)`，两处调用点（contentRows 映射、envAttribution reducer）统一走它：
  - `consoleErrors === 0` → `null`（无错不错归因）
  - `STATIC_NO_PROXY` → `static-no-proxy`
  - `401 > 0` → `auth-required-401`
  - `404 > 0` → `not-wired-404`
  - `probe405 > 0 && consoleErrors <= probe405` → **`expected-probe`**
  - 其余 → `unclassified`
- `--self-check`：8 条夹具纯函数自检，不联网不渲染；全过 `SELF_CHECK_PASS` exit 0，否则 `SELF_CHECK_FAIL n` exit 1。

关键判据是 `consoleErrors <= probe405`，不是 `probe405 > 0`：同页若除探针外还有别的 error（夹具 2：`probe405:1, errors:2`），
就必须落回 `unclassified`——宁可报不确定，也不能用一条探针的合法 405 替其它错误开脱。

## 三、读数

| 项 | 修前（/tmp/crawl-9122f.json） | 修后（/tmp/crawl-9122h.json） |
|---|---|---|
| approvals 两页 consoleErrorEnv | unclassified | **expected-probe**（probe405=1，other=0） |
| envAttribution | `{unclassified:3, not-wired-404:8}` | `{expected-probe:2, unclassified:1, not-wired-404:8}` |
| routesWithConsoleErrors | 11 | 11（**不变，且应不变**：ce 计的是浏览器记录数，归因只解释不消除） |
| 其余 | ok=true / mode=login-state / auth=200 opsadmin / unresolvedParams=0 / deadLinks=0 / contentEmpty=0 | 同左 |

`--self-check`：8/8 ok，`SELF_CHECK_PASS`，exit 0。
牙齿：把判据退化成 `if (apiStatus?.probe405) return 'expected-probe'` ⇒ 夹具 2 FAIL、`SELF_CHECK_FAIL 1`、exit 1（临时件已删）。

## 四、剩下那 1 条 unclassified 是什么（不是本仓缺陷）

`#/capabilities?tab=models`，2×`503 /api/model/options`，正文：

```
Restart required: This process is running code from 7d7144da51 but the checkout on disk is now e328950d1b...
```

BFF 8092 的新旧代码一致性守卫，进程跑的是 7d7144da51，盘上已是 e328950d1b。诚实、可解释、**需要一次重启**。
本轮不重启：bff-v4-serve 工作区里有他道未提交的 `server.py`/`conftest.py` 等改动，重启等于把别人的半成品推上验收脸。
重启后该条应自然消失；若届时仍 503，再按真缺陷查。

## 五、边界

- 只改仪器（`crawl-routes.mjs`），未动任何产品代码、未调任何门禁阈值。
- `expected-probe` 不是「放行 approvals 页」：它仍然出现在 `routesWithConsoleErrors` 里，`ok` 的判据仍只看
  deadLinks / contentEmpty / probeErrors / authState，没有放宽。
- 下一个人读这份输出时，`expected-probe` 的含义是「这些 error 全部来自写能力探针的 405」，不含别的。
