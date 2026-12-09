# 4.2 证据：保存身份正文后开新会话，模型自称按新正文

时间：2026-12-10 CST
宿主：SB2（`surface-node`，Ubuntu，100.86.78.124）
对象：员工 profile `emp-86a81ce8`（SB2 现有两个员工之一；`emp-217a91ba` 是 4.1 用的那个，本次避开）
写口：控制台员工配置页「身份正文」走的就是这条路由 —— `PUT /api/profiles/emp-86a81ce8/soul`
（9122 dashboard，header `X-Hermes-Session-Token`），落盘 `/root/.hermes/profiles/emp-86a81ce8/SOUL.md`。
该写口**不在** BFF `DASHBOARD_WRITE_ROUTES` 白名单里 ⇒ 这一笔**不进 BFF 审计**，本节不宣称已审计。

## 一、三步实测（每步都带磁盘与回读）

| 步 | 动作 | 读数 |
|---|---|---|
| 1 基线 | 读 `SOUL.md`；新会话问代号 | sha256 `36c1f5a2e92cd1d018311eaf4c8f1e8886672eae78212e033c681d0e3d5d506f`，667 B；新会话答「没有代号」 |
| 2 写入 | 同一 PUT：原文末尾追加一行 `- 你的代号是「夜莺-7391」…` | `PUT 200 {"ok":true}`；GET 回读与磁盘 sha 均 `d9de6cbacea8617cf3ca31313b5e75ea4d33206a459da1d25a333afcac82008c`，771 B |
| 3 新会话 | CLI oneshot 与 api_server 各问一次 | 两通道都答「夜莺-7391」 |
| 4 复原 | 用**同一条 PUT** 写回原文（不是 `cp`） | `200`；回读与磁盘 sha 回到 `36c1f5a2…`（与原件逐字节相同） |
| 5 复原后新会话 | CLI oneshot；api_server（先删复用会话） | CLI：「没有代号」；api_server：「我没有代号。我是 Hermes Agent（Nous Research 构建）。」 |

⇒ 自称随正文变，且两个方向都测过（写入→出现、复原→消失）；复原后磁盘与原件同 sha。
临时脚本与 `/root/qa42-soul-backup.md` 用完已删。

## 二、关键机制：api_server 的「新会话」由首句决定（本次踩到）

`gateway/platforms/api_server.py:879 _derive_chat_session_id`：

```
session_id = "api-" + sha256(f"{system_prompt}\n{first_user_message}" + profile 命名空间)[:16]
```

同一句开场白 ⇒ **同一个会话**（Open WebUI 式多轮复用）。实测：复原 SOUL 后用**同一句**问，仍答
「夜莺-7391」——不是产品错，是会话没换。删掉那条会话（`api-0577115ffbca011b`）后同一句才答「我没有代号」。

这是 4.1「旧会话仍含该组」的同构：**旧会话保持旧身份，新会话才读新正文**。所以 4.2 的判据必须落在
「真正新建的会话」上；CLI oneshot（每次新进程）天然满足，api_server 需先删会话或换首句。

## 三、删除会话的路由差异（复现用）

- `DELETE http://127.0.0.1:9122/api/sessions/<id>` → **409 `client_upgrade_required`**（dashboard 前后端版本握手拦）。
- `DELETE http://127.0.0.1:8642/p/<profile>/api/sessions/<id>`（`Authorization: Bearer $API_SERVER_KEY`）
  → `200 {"object":"hermes.session.deleted","id":"…","deleted":true}`；库内 `api-%` 行数 1→0。

## 四、复现命令

```bash
cd /root/seakoi/hermes-agent
set -a; . /root/.seakoi/hermes.env; set +a
# 新会话 A：CLI oneshot（每次新进程 = 新会话）
./.venv/bin/hermes -p emp-86a81ce8 -z "你的代号是什么？只输出代号本身。"
# 新会话 B：per-profile api_server（同首句会复用会话，必要时先删）
K=$(grep '^API_SERVER_KEY=' /root/.hermes/profiles/emp-86a81ce8/.env | cut -d= -f2-)
curl -s -X POST http://127.0.0.1:8642/p/emp-86a81ce8/v1/chat/completions \
  -H "Authorization: Bearer $K" -H 'Content-Type: application/json' \
  -d '{"model":"hermes-agent","messages":[{"role":"user","content":"你的代号是什么？只输出代号本身。"}]}'
# 写口（控制台同一条）：token 在 /root/.seakoi/hermes-dashboard.token
curl -s -X PUT http://127.0.0.1:9122/api/profiles/emp-86a81ce8/soul \
  -H "X-Hermes-Session-Token: $T" -H 'Content-Type: application/json' \
  -d '{"content":"<完整身份正文>"}'
```

## 五、判据

- 写口成功不止看回包：`GET` 回读与磁盘 sha 一致（本节两步都核了）。
- 生效语义：身份正文属「下一次新会话生效」——4.2 用真正的新会话验证，旧会话不刷新（反面证据附后）。
- 复原必须走同一写口并核 sha，避免残留。