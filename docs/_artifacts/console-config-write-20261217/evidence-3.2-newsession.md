# 证据 3.2 补证 — 工具组停用后真实新会话（SB2，2026-12-17）

对象：测试员工 `emp_217A91BA995044DFBB3E2E940B`（QA2 契约验证 1794894768），运行时档案 `emp-217a91ba`。
环境：SB2 公网入口 `https://agent-os.h1ee.cn`（反代 SB2 `127.0.0.1:9122`），构建入口 `assets/index-BB0QV6LI.js`
（SB2 磁盘 md5 `01dcfcb6fb250d92a6f004dad71fe0eb`）。
口径：Playwright `waitUntil: 'domcontentloaded'` + 显式 settle（1.8–2.5s），禁 `networkidle`；
页面内先断言 `GET /auth/whoami` = **200** 才继续。

## 前置（基线）

- 登录态前置：页面内 `fetch('/auth/whoami')` → **200** `{"user_id":1,"tenant_id":null,"granted":true,"display":"opsadmin"}`。
- 基线 `config.yaml` sha256 = `b2b9c84eee3e45738f16643e2c5b00f7fe03da11eeb08fe23b92c982f3e92a39`；
  `platform_toolsets.{cli,feishu,api_server}` 三渠道均含 `web`。
- 停用前 `GET /p/emp-217a91ba/v1/toolsets`（网关 per-profile 读口）：`STATUS 200`，`total 26`，
  `web enabled=True configured=True tools=['web_extract','web_search']`。

## 停用（UI 写门，同一档案）

- 路径：`/employees/emp_217A91BA995044DFBB3E2E940B?zone=config` → 左栏 `edcfg-rail-item-tools`。
- 基线行（`sb2-tools-before-1440.png`）：`Web Search & Scraping 已启用 是 · 可用 是 停用 web_extract web_search`
  （26 组；节内 `生效条件：下一次新会话生效`）。
- 点击该行「停用」后成功条原文：
  `已保存：web 已停用；对该员工所有会话渠道生效（CLI/飞书/API），下一次新会话生效（已打开的会话仍用旧工具面）。`
  （`error=null`，`pageerror=0`；`console_csrf` cookie 存在。）
- 停用后重载页面实测行（`sb2-tools-disabled-1440.png`）：
  `Web Search & Scraping 已启用 否 · 可用 否 启用 web_extract web_search`（26 组）。
- 停用后磁盘 `config.yaml` sha256 = `b8e93c2dc46d4b310701d08239b1e4c4957f92a13d7edcbddce9dc57c72e719c`；
  `platform_toolsets.{cli,feishu,api_server}` 均不含 `web`（`cli: False / feishu: False / api_server: False`）。
- 停用态 `GET /p/emp-217a91ba/v1/toolsets`：`STATUS 200`，`total 26`，`web enabled=False`；
  其余 25 组保持启用。

## 真实新会话（关停窗口内提交）

- 经 SB2 网关 per-profile api_server 创建新会话：
  `POST /p/emp-217a91ba/api/sessions`（`{"title":"tool-group-verify-20261217","source":"api_server"}`）
  → **201**，`session.id = api_1797483322_2172840e`（`started_at 1797483322.2915022` = 2026-12-17 12:55:22 CST）。
- 会话提问：`只回答一行：你当前可调用的工具中，名称以 web_ 开头的是哪些？如果没有，请只输出 NONE。不要调用任何工具。`
- `POST /p/emp-217a91ba/api/sessions/api_1797483322_2172840e/chat` → **200** `status=completed`（3.8s）：
  - `message.content = "NONE"`
  - `usage = {input_tokens:10934, output_tokens:139, total_tokens:11073}`
- 会话落库（`/root/.hermes/profiles/emp-217a91ba/state.db`）：
  - `sessions`: `id=api_1797483322_2172840e`, `source=api_server`, `message_count=3`,
    `tool_call_count=0`, `title=tool-group-verify-20261217`。
  - `messages` 逐行：`('user', '只回答一行：你当前可调用的工具中，名称以 web_ 开头的是哪些？...', None)`
    → `('assistant', 'NONE', None)` → `('session_meta', None, None)`。
- 原始回包落盘：`session-transcript-api_1797483322_2172840e.json`
  （含 `session_get` 与 `messages` 两个 200 对象）。
- 口径说明：会话内模型回答为 `NONE`（无 `web_*` 工具）；会话可用工具面的确定性枚举由同一时窗的
  `GET /p/emp-217a91ba/v1/toolsets`（`web enabled=False`）与既有 schema 层复算互补。
  本会话新于停用写入（12:55:22 CST），非旧会话复用（api_server 按 system+首句复用的坑已用独立新标题 + 新会话创建规避）。

## 复原与 sha 核对（UI 同一写门）

- 在停用态页点该行「启用」→ 成功条原文：
  `已保存：web 已启用；对该员工所有会话渠道生效（CLI/飞书/API），下一次新会话生效（已打开的会话仍用旧工具面）。`
- 复原后行（`sb2-tools-restored-1440.png`）：`已启用 是 · 可用 是`，26 组；`pageerror=0`。
- 磁盘 `config.yaml` sha256 = `b2b9c84eee3e45738f16643e2c5b00f7fe03da11eeb08fe23b92c982f3e92a39`，与基线**逐字节一致**；
  三渠道 `web` 均回到 `True`；`GET /p/emp-217a91ba/v1/toolsets` → `web enabled=True`。
- `SOUL.md` 未改（sha256 `08e7e2ecf0b2be9d8bf4b3e487b80cbc627d448026e4dff74cf9a504e95884ae`）。

## 产物

- `sb2-tools-before-1440.png`（基线启用）
- `sb2-tools-disabled-1440.png`（停用态）
- `sb2-tools-restored-1440.png`（复原态）
- `session-transcript-api_1797483322_2172840e.json`（会话 API 回包）

## 诚实缺口（3.2 剩余）

- 3.2 的「底稿起草态」口径因 2026-12-14 移除 versions 栏已失效，归 `s3-fix` 卡处理，本趟不动；
  本趟仅补「停用工具组后真实新会话」腿。4.2 与 `console-shell-navigation` 三脸由前趟复核已满足
  （4.2 见 `openspec/changes/archive/2026-12-14-console-employee-config-write/evidence-4.2.md`）。
- 验证遗留测试会话 `api_1797483322_2172840e`（source=api_server）保留作证据，未删除。
