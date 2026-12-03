# identity 角色定义接线（2026-12-04）

## 结论
身份页三处「角色定义没有读口 / 角色读口返回 404」是 BFF 缺口，不是平台缺口。
Bisheng 的 `GET /api/v1/roles` 一直可读（HTTP 200 + `status_code:200`），只是控制台
没有转发。本格新增 BFF 只读路由并把角色与权限屏的矩阵行换成平台角色。

## 实测（opsadmin 登录态，直连 127.0.0.1:7860）
- `GET /api/v1/roles` → `data:{data:[{id, role_name, role_type, department_name,
  quota_config, remark, user_count, creator_name, is_readonly, create_time, update_time}], total}`
- 端点签名 `role/api/endpoints/role.py`：`page≥1`、`limit 1..100`，本格取缺省页。
- `GET /api/v1/roles/{id}/menu` 只返回菜单可见性；**六类动作的允许与条件没有读数**，
  所以权限矩阵格子仍留 `—`，这条缺口是真的。

## BFF（bff-v4-serve）
- 新路由 `GET /api/identity/roles` → `_roles_from_bisheng()`：
  - 无 cookie → 503 `roles.upstream_unauthorized`
  - HTTP 或业务码 401/403 → 503 同码
  - 非 200 / 业务码非 200 / `data.data` 非 list → 502 `roles.upstream_unreachable`
    （message 带行形，并打 `[bff] roles-probe` 日志）
  - 成功 envelope `{source:"bisheng:/api/v1/roles", items, asOf, asOfSource:"bff-read-time"}`，
    上游带 total 时附 `total`，`total > len(items)` 时附 `truncated:true`
- 行映射：`id / name / type / department / userCount / remark / readonly / createdAt / updatedAt`
- 测试 `apps/console/tests/test_bff_identity_roles.py` 7 例：映射、部门角色与 truncated、
  空列表不是错误、无 cookie 503、业务码 401 503、形状漂移 502 + probe 日志、HTTP 腿 200 且不泄 cookie

## 前端（hermes-agent）
- `model.ts`：`IdentityData` 增 `rolesReady/roles`；`RoleRow` 与 `rolesFrom()`；
  `loadIdentity()` 第六腿 `/api/identity/roles`（allSettled，失败不改整页状态）
- `IdentityRolesPage.tsx`：矩阵行优先用平台角色（`userCount`），读不到才退回成员台账的
  显式角色字段；权限矩阵的可用性说明按「读到角色 / 没读到」分开写，不再声称 404
- `IdentityPeoplePage.tsx`：三条可用性理由改为真实口径（角色已在角色屏接入；平台角色
  只有名称与成员数、没有管理员级别；真人名录属组织目录屏）
- `manifest.ts` / `model.ts` 头注释同步

## 门禁读数
- `npx tsc --noEmit -p tsconfig.app.json` → 0
- `npx vitest run src/modules/identity` → 28 passed（新增 1 例：平台角色接管矩阵行）
- `npx vitest run src` → 1 failed / 4952 passed；唯一红是既有 `font-scale.test.ts`（待决策⑧）
- `node_modules/.bin/vite build` → 0；entry `assets/index-DsQenjSC.js` 与 9122 所引一致
- bff `bash scripts/check-python-tests.sh` → TOTAL failed=0 passed=3328
- 375：`assert-375 --paths='/identity?tab=roles'` → 52/52，fail=0，notMeasured=0

## 真机回读
BFF 重启（`cn.seakoi.console-bff`）后经 9122 带登录态：
`GET /agent-api/api/identity/roles` → HTTP 200，`source=bisheng:/api/v1/roles`，
2 个角色（Agent Console Viewer / 普通用户），`asOfSource=bff-read-time`。
