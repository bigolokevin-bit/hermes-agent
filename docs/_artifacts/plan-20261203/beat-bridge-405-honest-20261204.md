# 拍：通信桥保存失败不再裸甩英文原文（2026-12-04 02:5x）

## 现场口径（先摸清「写口是否真的开着」）
- BFF `apps/console/server.py`：`DASHBOARD_WRITE_ENABLED` 只有在 `CONSOLE_DASHBOARD_WRITE_ENABLED=="1"` 时才注册三条写路由；
  `~/Library/LaunchAgents/cn.seakoi.console-bff.plist` 里**没有**这个变量 ⇒ 现网写门是关的。
- 实测（登录态 cookie，`/api/auth/me` → 200 `opsadmin`）：
  `PUT 8092/api/tools/toolsets/probe_none` → **405** `{"code":"console.read_only","message":"first console is read-only; only GET/HEAD allowed"}`。
- 同一 405 在员工详情三处写口的表现并不一致：
  - 技能开关 / 工具组开关走 `writeErrorText` → `writeFailure`（`employeeEdits.ts:77`），405 映成 `readOnly`，
    上屏「写口未接，已降级为只读。」+ `code · message` ⇒ 已诚实；
  - 通信桥 `CommBridgeSection.tsx` 自带的 `writeErrorInfo` 直接 `err.message` ⇒ 用户看到的是
    **`first console is read-only; only GET/HEAD allowed` 这句英文**，既没说是运维开关没开，也没标只读降级。

## 改动
`web/src/modules/employee-detail/CommBridgeSection.tsx` 的 `writeErrorInfo`：
- `NoWriteSessionError` → 原样用本地中文提示（本机无写会话，不发网络）；
- 其余走 `writeFailure` + `failureLine`，`readOnly` 时前缀「写口未接，已降级为只读。」；
- 请求编号继续透传 `requestId`。
与技能/工具组写口共用同一套投影，不再各写一套。

`CommBridgeSection.write.test.tsx` 新增「写口 6b」一条用例：PUT 405（body 带 `console.read_only`）⇒
`edcfg-bridge-error-feishu` 含「写口未接，已降级为只读。」、`console.read_only`、`请求编号 REQ-405`，
且整块不出现「已保存并读回生效」「已绑定」。

## 牙齿（反向注入）
把 prefix 临时置空 → **1 failed | 24 passed**，红的正是该用例；随即从 `/tmp/CBS.keep.tsx` 还原（grep = 1）。

## 门禁读数
- 该测试文件：**25 passed**。
- `npx vitest run src/modules/employee-detail` → **18 files / 285 tests passed**（无红）。
- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `node web/scripts/check-test-helpers.mjs` → OK（463 个测试文件）。

## 提交与回读
- `8d6ea0aaf47557012622f12faad8b2b26afebb35`（`lane/hermes-console`）
- `git ls-remote origin refs/heads/lane/hermes-console` → 同一 sha；push 输出 `d4c8c52fb1..8d6ea0aaf4`。

## 上屏
- 构建前 entry `index-BvfArrGc.js` → 构建后 `index-n6Y2S2Tz.js`；`web_dist/index.html` 与 `curl 9122/` 所引一致。
- 含 `edcfg-bridge-error` 的产物块 `EmployeeDetailModulePage-OFK3hJ9z.js` 内「写口未接，已降级为只读。」命中 1。

## 仍需老板拍板
写门本身（`CONSOLE_DASHBOARD_WRITE_ENABLED=1`）是否开，属运维决策；本拍只保证门关着时用户看到的是中文成因，而不是上游英文原文。
