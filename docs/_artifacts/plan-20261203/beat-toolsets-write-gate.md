# 拍记：工具组开关改走 BFF 写门（回读按同一 profile）

日期：2026-12-04 03:15
前置拍：`beat-dashboard-write-gate.md`（技能开关走门 + 写门在现网启用）

## 改了什么

### bff-v4-serve（`lane/console-task-actions`）
1. `apps/console/field_allowlist.py`：`dashboard.toolsets` 由 `{enabled}` 改为
   `{enabled, profile}`。profile 是员工档案维度，必须过 `server._PROFILE_SLUG`。
2. `apps/console/server.py`：`/api/tools/toolsets/` 条目加 `"profile_field": "profile"`；
   回读 path 由常量改为 callable：`/api/tools/toolsets?profile=<slug>`。
   固定 path 会拿默认 profile 的行去「验证」别的 profile 的写 = 假验证。
   `DASHBOARD_WRITE_ROUTES` 上方注释同步（原写「profile 不放行」，已不成立）。
3. `apps/console/tests/test_bff_dashboard_writes.py`：
   - 新增 `test_toolset_profile_forwarded_and_readback_scoped`（体三键完整 +
     `reads == ["/api/tools/toolsets?profile=emp-042"]`）。
   - 新增 `test_toolset_profile_bad_slug_rejected`（8 个非法值 → 400
     `console.invalid_param`，零回源、零回读）。
   - `test_unknown_field_rejected` 里原「toolsets 带 profile → 400」改为
     「messaging 带 profile → 400」（toolsets 现已放行，该断言不再成立）。

读数：`apps/console/tests/test_bff_dashboard_writes.py` → **30 passed**。

### forks/hermes-agent（`lane/hermes-console`）
`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx` 的 `ToolsSection.toggleToolset`：
- URL `PUT /api/tools/toolsets/{name}?profile=` → `PUT /agent-api/api/tools/toolsets/{name}`（写门）。
- 三门头：`x-console-write: 1`、`Idempotency-Key: toolset-toggle-<ts36>`、
  `X-Console-CSRF`（`csrfWriteHeaders()`）；`credentials: include`。无 CSRF → 不发网络，直接说需登录。
- profile 进体（白名单已放行），不再拼在 query。
- 回包 `verified.enabled !== enabled` → 上屏「未确认生效」，不把 2xx 当成功。
- 读口不动（`GET /api/tools/toolsets?profile=` 走 v4 白名单直读，读不需要写门）。

`EmployeeDetailModulePage.effect.test.tsx`：
- 「停用某工具组」改为门形断言：URL `/agent-api/api/tools/toolsets/core`、三门头、
  幂等键前缀 `toolset-toggle-`、体内 `profile === PROFILE`。
- 新增「回包 2xx 但回读未确认 → 未确认生效」「无 CSRF → 零写入并提示登录」。

读数：`npx vitest run src/modules/employee-detail` → **18 files / 290 tests passed**；
`npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；
`npx vitest run src` → 3 failed files / 5 failed tests（全部是既有 CSS 棘轮三件：
font-scale ×2、inline-style ×2、scrollbar ×1；基线 11/18，无新红）。

## 线上取证

构建 `hermes_cli/web_dist` entry `index-dZJDrRVt.js` 与 `curl 127.0.0.1:9122/` 所引一致。

写口探针（带 `v4-auth-state.json` 的 cookie + `Origin: http://127.0.0.1:9122`，无 CSRF 头）：

| 路由 | 结果 | 判读 |
|---|---|---|
| `PUT /api/tools/toolsets/core` | 403 `console.csrf_token_mismatch` | 路由已注册，卡在 CSRF 门内 |
| `PUT /api/skills/toggle` | 403 `console.csrf_token_mismatch` | 同上（前置拍） |

未注册路由会 404 ⇒ 404 与 403 的差别就是「门在不在」。真实写+回读的 `verified`
由 BFF 单测覆盖（保存的 auth-state 不含 `console_csrf` cookie，页面登录才下发）。

## 剩余直写点（下一格候选）

- 通信桥：`web/src/modules/comm-bridge/commBridgeWrite.ts:220`
  `/api/messaging/platforms/{id}`，profile 只走体，无 CSRF/幂等头。
  白名单 `dashboard.messaging-platform` 仍不放行 profile（需同形补 + 回读带 profile）。
