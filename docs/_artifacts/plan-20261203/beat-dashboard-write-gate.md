# 拍记：员工详情技能开关改走 BFF 写门（写门真启用）

日期：2026-12-04 03:10 CST｜仓库：bff-v4-serve（lane/console-task-actions）+ hermes-agent（lane/hermes-console）

## 问题（现查旧态）

- 8092 由 `~/Library/LaunchAgents/cn.seakoi.console-bff.plist` 拉起（`/bin/sh -c` 脚本 → `exec /usr/bin/python3 apps/console/server.py`），env 里**没有** `CONSOLE_DASHBOARD_WRITE_ENABLED`。
  ⇒ `DASHBOARD_WRITE_ENABLED` 为假，`DASHBOARD_WRITE_ROUTES` 四条路由**未注册**；「写门已交付」只存在于代码与测试，部署实态是没开。
- 前端员工详情「能力与技能」开关直写 dashboard：`PUT /api/skills/toggle`，体带 `profile`，无 CSRF/幂等头，绕掉写门与审计、不随版本。

## 改动

BFF（3 文件）：

1. `apps/console/field_allowlist.py`：`dashboard.skills-toggle` 放行 `profile`（toolsets 仍不放行）。
2. `apps/console/server.py`：
   - `_PROFILE_SLUG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")`；`_dashboard_write` 在字段白名单后、回源前校验 `profile_field`，非法 400 `console.invalid_param` 且零回源。
   - skills-toggle 的 `readback["path"]` 改 callable：`/api/skills?profile=<quote(profile)>`，回读按同一 profile 取行（否则拿默认 profile 行「验证」= 假验证）。
   - 回读段支持 callable path（字符串形制保持兼容）。
3. `apps/console/tests/test_bff_dashboard_writes.py`：DO_GET 记录 `reads`；新增「profile 透传且回读带 profile」「8 组非法 slug → 400 零回源零回读」；原「skills 带 profile → 400」改到 toolsets。

前端（2 文件）：

4. `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx`：`toggleSkill` 改 `PUT /agent-api/api/skills/toggle`，头 `x-console-write: 1` + `Idempotency-Key: skill-toggle-<ts36>` + `X-Console-CSRF`（`csrfWriteHeaders()`），`credentials: include`；无 CSRF cookie 时**不发请求**并说「需要登录后提交」；2xx 但回读未确认开关值时上屏「未确认生效」而不是报成功。
5. `...effect.test.tsx`：写口 URL/三头/体内 profile 断言；新增「回读未确认」「无 CSRF cookie」两例。

部署：

6. `cn.seakoi.console-bff.plist` 加 `export CONSOLE_DASHBOARD_WRITE_ENABLED=1`（备份 `cn.seakoi.console-bff.plist.bak-dashboard-write`）。`kickstart` 不重读 plist（缓存 ProgramArguments），必须 `bootout` + `bootstrap` 才生效——实测 kickstart 后新 PID 仍无该 env。

## 验证读数

- `apps/console`：`uvx --with pytest --with fastapi --with httpx --with pydantic python -m pytest tests/test_bff_dashboard_writes.py -q` → **21 passed**。
- 全仓 `bash scripts/check-python-tests.sh` → TOTAL `failed=7 passed=3257`，与基线一致（apps/console 7/665 允许 ≤7）。
- 重启后 `ps eww` 读到 `CONSOLE_DASHBOARD_WRITE_ENABLED=1`（PID 13912）。
- 无 cookie 写探针（带 Origin，无 CSRF 头）：三条写口均 `403 console.csrf_token_mismatch` — 不是 404/405，说明路由已注册且走到门内（CSRF 门在 handler 内，未注册会 404）。
- 前端 `npx vitest run src/modules/employee-detail` → **18 files / 288 tests passed**。

## 已知边界

- 探针无法完成真实写+回读（保存的 `v4-auth-state.json` 无 `console_csrf` cookie，属登录页下发）；故「回读 verified」一条由单测覆盖，线上只证到门已开、路由已注册。
- 同拍的 `npx tsc` 被并发车道的 `web/src/modules/metrics/*` 半成品挡住（`MetricsModulePage.tsx(91,3) TS6133 sumIfComplete`），非本格改动。
- 工具集（`PUT /api/tools/toolsets/...`）与通信桥（`commBridgeWrite.ts`）仍直写 dashboard，留作下一格；toolsets 的 profile 仍被白名单拒，需同形补 + 回读带 profile。
