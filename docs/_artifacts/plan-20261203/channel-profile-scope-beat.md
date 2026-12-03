# 渠道写口的档案落点（2026-12-04 夜班，P3 渠道写门补漏）

## 要解决的问题

`cb172176f9` 把渠道页写口改走 BFF 写门后，写请求仍只带 `{enabled, env, clear_env}`。
渠道读口是 profile 域（`PROFILE_SCOPED_PREFIXES` 含 `/api/messaging/platforms`，`getMessagingPlatforms`
会拼 `?profile=<切换器档案>`），但写口用了 `skipProfileScope`、正文又没 profile ⇒ **读在朋友档案、
写在默认档案**，写门回读也回默认档案 → `verified.id` 命中、前端报「已保存」。这是本夜重点打击的
「假确认」类缺陷：写没落到用户正在看的档案，屏幕却背书了。

## 上游真实契约

- `hermes_cli/web_routers/messaging.py:1046` `update_messaging_platform`：
  `target_profile = body.profile or profile`，随后 `_profile_scope(target_profile)` 下解析平台、写 `.env`。
  ⇒ 正文 `profile` 是一等落点，且优先级高于 query。
- `web_models.py` `MessagingPlatformUpdate` 已有 `profile: Optional[str]`（注释：显式正文 profile 胜过切���器 query）。
- BFF `f9865104`/`9865104` 侧：spec `profile_field: "profile"`、readback callable →
  `/api/messaging/platforms?profile=<同 profile>`、`_PROFILE_SLUG` 非法 slug 400 `console.invalid_param` 零回源、
  `require_any_present` 只看 `enabled/env/clear_env`（不含 profile，防空写被转发成 no-op）。

## 交付

- `web/src/lib/api.ts:updateMessagingPlatform`：`const profile = body.profile || getManagementProfile();`
  非空则并入正文（`payload`），`skipProfileScope` 保持（不拼 `?profile=`，落点只由正文决定）。
  显式 `body.profile` 优先，员工级调用方不被切换器覆盖。
- `web/src/lib/api.messaging-write.test.ts` 新增两例：
  ① 切换器选 `friend` → URL 无 query、正文 `{enabled, profile:"friend"}`；
  ② 显式 `profile:"employee-a"` → 不被切换器覆盖。`beforeEach/afterEach` 重置 `setManagementProfile("")`。
- 注释写清失败模式与上游解析式，避免下一个人再去掉 profile。

## 门禁（本拍）

- 聚焦：`vitest run src/lib/api.messaging-write.test.ts src/pages/ChannelsPage.state.test.tsx`
  → **2 files / 12 tests passed**。
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0。
- `npx vitest run src` → 3 failed files / 5 例（全为既有 CSS 棘轮三件：font-scale / inline-style-ratchet /
  scrollbar-utility；基线 11 files/18 例，本拍无新增红）。期间一次跑出 4/6 含 `employees.create-modal.test.tsx`，
  数分钟后自愈 → 共享树里有别的车道正在写该文件，非本拍产物（该文件未被我改动）。
- `node_modules/.bin/vite build` → exit 0；`hermes_cli/web_dist/index.html` entry `assets/index-CE1ZnavC.js`
  = `curl 127.0.0.1:9122/` 所引。
- 提交 `3749c31c5a`（只 add 两个文件）；push 后 `git ls-remote origin refs/heads/lane/hermes-console`
  回读 `3749c31c5a05baca7c6e1dba822885d3d95ed4a5`。

## 边界（没做什么）

- 没有为取证去对第二档案发真写：会改用户渠道配置。落点正确性由上游解析式 + BFF callable readback
  的单测证据支撑；跨档案真写留到有一次性测试档案时再做。
- 前端不复刻 slug 校验：BFF `_PROFILE_SLUG` 已是唯一闸，非法档案 400 零回源（上拍已证）。
