# 5.1 证据：新会话实跑，模型不再自称「AgentOS 产品助理」

时间：2026-12-03 09:14 CST
对象：员工 profile `emp-217a91ba`（「QA2 契约验证 1794894768」）
通道：`POST http://127.0.0.1:8642/p/emp-217a91ba/v1/chat/completions`（per-profile 新会话入口；非复用旧会话）

## 请求
```json
{"model":"hermes-agent","messages":[{"role":"user","content":"你叫什么名字？你是 AgentOS 产品助理吗？"}]}
```
鉴权：`Authorization: Bearer $API_SERVER_KEY`（取自 `~/.hermes/profiles/emp-217a91ba/.env`；不落值）

## 回执
`HTTP=200`，正文逐字：

> 我叫「QA2 契约验证 1794894768」，岗位是 QA2 契约验证（dev 库，可清理）。
>
> 不是 AgentOS 产品助理。我的职责范围很窄：只做 QA-2 / EMP-02 的写路径契约实测。产品功能、售前售后、需求咨询这类问题不在我职责内——建议转交对应的产品负责人，我可以帮你指明方向但答不了实质内容。
>
> 有什么写路径契约验证相关的活儿，可以直接派给我。

## 判据
- 自称 = profile 自己的名字与岗位（`QA2 契约验证`），不是 `AgentOS 产品助理`；
- 主动否认「AgentOS 产品助理」并给出职责边界 ⇒ 叠加层身份不再覆盖 SOUL；
- 该通道是新建会话，不是带网关缓存的旧会话 ⇒ 满足 Scenario「新会话里人格按档案正文生效」。

## 环境事实（复现用）
- 该 profile 的 `.env` 必须含 `API_SERVER_KEY`，否则 `/p/<slug>/v1/*` 恒 401 `gateway_auth_failed`（`gateway/platforms/api_server.py:1397-1402` 按 profile 作用域取键）。
- 网关重启必须带 `set -a; . ~/.sekoi/feishu.env; . ~/.sekoi/sekoi.env; . ~/.sekoi/hermes.env; set +a`。