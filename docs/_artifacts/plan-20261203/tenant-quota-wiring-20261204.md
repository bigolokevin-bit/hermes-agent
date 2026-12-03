# tenant 页假缺口 → 平台实时读口（2026-12-04 · 第七轮后拍）

## 缺陷
`/tenant-quota`（`web/src/modules/tenant/TenantQuotaPage.tsx`）整页断言「租户资料与配额上限接口尚未接入（GAP-TEN-01）」，20 处「未接入/待核实」。实测 BFF 与 Bisheng 原生读口都在：

- `GET /api/v1/user/tenants` → `data:[{tenant_id,name,code,logo,status,last_access_time,is_default}]`
- `GET /api/v1/quota/effective` → 每资源 `{resource_type, role_quota, tenant_quota, tenant_used, user_used, effective}`
- `GET /api/v1/quota/usage`（未用）、`/api/v1/tenants/quota/tree`（admin-only，未用）

语义源：`bisheng/src/backend/bisheng/role/domain/services/quota_service.py` —— **-1=不限、0=禁止、正数=上限**。

## 改法
### BFF（bff-v4-serve `apps/console/server.py`）
- 新只读路由 `GET /api/tenant-quota`，一次汇总 profile + `quota/effective`，cookie 走 `_bisheng_cookie()`，成败按 HTTP **与** `status_code` 业务码双判（Bisheng 常见 200+非 200 biz）。
- 半成功不编造：缺的半带 `tenantError`/`quotaError ∈ {unauthorized, unreachable, empty}`；两半皆败 → 503 `tenant.upstream_unauthorized` / 502 `tenant.upstream_unreachable`（message 点名哪半）。
- envelope：`{tenant?, tenantError?, quotas?, quotaError?, source, asOf, asOfSource:"bff-read-time"}`；数值原样（`_quota_num` 不把 -1/0 折成 null）。
- l7-ops 无需改：`v4_proxy.py` 的 Hermes 前缀表不含 `/api/tenant*`，9122 直落 BFF。
- 测试 `apps/console/tests/test_bff_tenant_quota.py` 12 例（映射、-1 不变 0、default 优先、无 cookie 503、单半 401/漂移、双败 502、空读、HTTP 腿）。

### 前端（hermes-agent `web/src/modules/tenant/`）
- `tenant.ts`：删 `TENANT_GAP`；新增 `readTenantQuota`、`QuotaRow`、`QUOTA_RESOURCES` 中文标签、`quotaLimitText`（-1→不限 / 0→禁用）、`quotaUsedText`（小数两位；正且 <0.01 → `<0.01`，不折 0）、`quotaRemainingText`（仅同资源「生效上限 − 本人已用」，负→已超出）、`tenantStatusText`、`platformProblem`。
- 页面：租户卡显示真实名称/8 位短码/状态；新增「平台资源配额」逐资源行（上限/本人已用/租户已用/剩余）；员工数·运行数·并发·月度预算·存储 token 五行的额度说明由假「接口未接入」改为「平台配额未覆盖此指标」；横幅/页脚/耗尽说明按平台语义改写。
- `tenant.css` 增 `.ten4-platform*` 行样式（只复用令牌字号）。

## 读数（本拍实测）
- `npx tsc --noEmit -p tsconfig.app.json` → 0
- `npx vitest run src/modules/tenant` → **13 passed**
- `npx vitest run src` → **1 failed / 4944 passed**，唯一红 `font-scale` 乙条（382/292，待决策⑧既有红）
- `node_modules/.bin/vite build` → 0；dist entry `assets/index-BXxjylgv.js` = 9122 所引
- `bash scripts/check-python-tests.sh` → **TOTAL failed=0 passed=3321**
- 375 闸（`--paths=/tenant-quota`，真登录态）→ **52/52 PASS、fail=0**
- 重启 BFF（`cn.seakoi.console-bff`，注意 label 是 seakoi 不是 sekoi）后经 **9122** 带 storageState cookie 回读：`HTTP 200`，`tenant.name=Default Tenant`，10 条配额，`knowledge_space {tenantUsed:3, effective:-1}`，`asOfSource=bff-read-time`。
- 真机读数里 `knowledge_space_file.tenantUsed=5.0012e-07`（GB）→ 上屏 `<0.01 GB`，不显示成 0。

## 未做 / 待拍板
- 配额调整写口（Bisheng 侧 PUT/POST）未接；页面仍指向审批中心。
- `/api/v1/quota/usage` 的 10 个计数未单独上屏（`effective` 已覆盖同资源用量，避免双源）。

## 追修（同日，复核发现本页仍有一条假「未接入」）
- 原「存储与 token」行写着「接口未接入」，但存储数就在本页已抓的配额响应里（`knowledge_space_file`），属同格假缺口残留。
- 处理：该行改为「模型 token 用量」并明说平台没有租户级 token 读数、控制台 token 统计不区分租户（不冒充、不显示 0）；存储占用由上方「知识空间存储」行呈现（真实读数，避免双源重复）。
- 门禁：tenant 13 passed；全量 1 failed/4944 passed（唯一红＝既有 font-scale）；tsc 0；build entry `index-nQjO7BWp.js` 与 9122 同读；375 腿 52/52 PASS。
