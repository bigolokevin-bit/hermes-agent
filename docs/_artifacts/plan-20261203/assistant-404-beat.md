# 助手详情「不存在」误报上游不可达（2026-12-04 02:0x 夜班）

## 问题（现网实测）

`GET /api/assistant?assistantId=<不存在的 id>` 经 9122 回 **502 `assistant.upstream_unreachable`**，
UI（工作流行详情卡）据此显示「读取失败 / 上游不可达」。而真实原因是**助手不存在**：
Bisheng `GET /api/v1/assistant/info/{id}` 对未知 id 回 **HTTP 200 + `status_code=10400` + `data={}`**。

证据：Bisheng 前端口径表 `src/frontend/platform/public/locales/zh-Hans/api_errors.json:56`
—— `"10400": "助手不存在"`（en-US: "Assistant not found"）。

原实现只把「上游 HTTP 404」当不存在，业务码 10400 落进「其余失败 → 502」分支，
⇒ 一条已删除/写错 id 的记录被说成「Bisheng 挂了」。

## 改法（bff-v4-serve `9e30061e`）

- `_assistant_from_bisheng()`：`http=200 && biz=10400` → `not_found`，与 HTTP 404 同路。
- 路由层 `assistant.not_found` 的 message 改为带实测读数（`上游无此助手（GET … -> http=200 biz=10400 (助手不存在)）`），
  不再一律写成 404 文案。
- 新增用例 `test_http_biz_10400_is_404_not_found_never_unreachable`（真 404、码为 `assistant.not_found`、
  无 `upstream_unreachable`、不回空对象）。
- 前端无需改：`workflows.ts` 已把 404 映射为「上游没有这条记录（可能已删除）」，
  这次修复让该句第一次真的可达（此前只有 HTTP 404 才能走到，现网实际走不到）。

## 线上复验（9122，cookie 为 `login-refresh.mjs` 写出的 opsadmin storageState）

| 请求 | 修复前 | 修复后 |
|---|---|---|
| `/api/assistant?assistantId=definitely-missing-0000` | 502 `assistant.upstream_unreachable` | **404 `assistant.not_found`**（message 点名 biz=10400） |
| `/api/assistant?assistantId=285e7a0d…(真 id)` | 200 | 200（字段不变） |
| 同上但无 cookie | 401 | 401 |
| `/api/workflows?limit=2`（真读） | 200 | 200 |

BFF 重启方式：`launchctl kickstart -k gui/$(id -u)/cn.seakoi.console-bff`。

## 门禁

`uvx --with pytest --with fastapi --with httpx --with pydantic --with 'psycopg[binary]' python -m pytest apps/console/tests -q -p no:cacheprovider`
→ **7 failed / 624 passed**（failed 与夜班基线 7 条逐名一致，新红 0；passed 比 549 多，是另一车道新增用例）。

## 边界（未做）

- 「上游 biz=10400 但 data 非空」这种漂移仍按不存在处理（Bisheng 契约上不存在该形态）。
- 工作流**写**口（上下线 / run_once）仍未接，属 P3，别把本次读口修复当成「工作流已接」。
