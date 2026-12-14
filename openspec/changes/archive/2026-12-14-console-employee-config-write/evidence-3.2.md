# 证据 3.2 — 模型与提示词保存前后 / 提案底稿起草态 / 工具组停用态（9122，2026-12-10）

对象：样本档 `emp-2952d733`（本机 `~/.hermes/profiles/emp-2952d733`，早前建档链路 E2E 遗留，feishu 已停用）。
环境：本机 9122（`v4_proxy` → hermes dashboard 54458），登录态由 `node web/scripts/login-refresh.mjs`
刷出（`whoami=200 user=opsadmin`，取自页面请求的**前置断言**，不成立即中止拍摄）。

图在 `docs/_artifacts/console-shots-20261209/`：

| 图 | 覆盖面 | 读数 |
|---|---|---|
| `employee-config-model-before-1440.png` | 「模型与提示词」节保存前 | 正文 358 字符；保存钮 disabled；生效声明「下一次新会话生效」 |
| `employee-config-model-dirty-1440.png` | 追加一行后的**未保存**态 | 出现「未保存改动」；保存钮可用 |
| `employee-config-model-saved-1440.png` | 保存后 | 状态「已写入档案。」；`GET /api/profiles/emp-2952d733/soul` 回读含追加行（`exists:true`） |
| `employee-config-proposal-draft-1440.png` | 配置提案**底稿起草态** | 面板含「本入口只提交 budget.monthlyCostUsd…」「变更说明 changeNote 必填」；填了预算与说明，**未点提交**（本拍不写提案） |
| `employee-config-tools-disabled-1440.png` | 工具组停用态 | 26 组全渲染；`Web Search & Scraping` 行「已启用 否 · 可用 否」；节内声明「下一次新会话生效」 |

三张图 1440 视口下 `documentElement.scrollWidth == innerWidth == 1440`（无横溢）；无 pageerror。

## 复原（逐项核过）

- SOUL：脚本内把原文逐字写回，API 回读 `content === orig`；磁盘补回被写口去掉的**末尾换行**后
  sha256 回到基线 `78133852dfa5c3239929b34d56bece92fd3af28e8816e2534402dcc580f2c502`（836B）。
- 工具组：临时给该档写入 `platform_toolsets.cli`（17 组，去掉 `web`），拍完 `cp` 回原件，
  读口回读 `web.enabled=true`；`grep -c platform_toolsets config.yaml` = 0，与改前一致。

## 「停用后新会话」的工具面读数（同档，配置层 → 工具面）

停用前后各抓一次同一读口（`toolsets-before.json` / `toolsets-after.json` 即原始回包）：

- 26 组行数两次相同；`web` 行 `enabled/available`: `true/true` → `false/false`；`tools` 恒为 `web_extract, web_search`。
- 用网关同一条解析/构建函数复算（`_get_platform_tools(cfg,"cli")` + `model_tools.get_tool_definitions`）：
  停用后 `toolsets=17`、`tools=19`、名称以 `web` 开头的工具 = **0**（`web_search`/`web_extract` 均缺席）。
- 行为验证沿用 4.1 的三层证据（配置层/工具面 schema 层/真会话），本条不重复宣称。

## 顺带修掉一个真缺陷（假 0）

拍摄时发现：工具组读口回包是**裸数组**（`hermes_cli/web_routers/tools.py::get_toolsets` 直接
`return result`，实测 26 行），而页面用 `listAt(b, "toolsets")` 取具名键，回落 `itemsOf` 只认
`items`/`events` ⇒ 页面把 26 行读成 0 行，并配文「工具读口返回空集（真 0，不是加载失败）」。
这是「把读法错误写成真 0」的一类假读数。

修法：`listAt` 先认裸数组；测试里的 mock 从后端从不返回的 `{toolsets:[...]}` 改为真实裸数组，
并新增用例「回裸数组：按组渲染，不把真行数读成空集」（对旧实现打红，已验证）。

## 已知差异（未改，如实记）

- 身份正文经本页保存后，磁盘文件末尾换行被去掉（内容回读相同，字节 836 → 835）。本次已手工补回；
  写口归一化在 hermes 侧，不在本 change 范围。
- 工具组**开关**在本机 8092 仍走 BFF 写门；`CONSOLE_DASHBOARD_WRITE_ENABLED` 未开，故本拍用配置层
  制造「停用态」，不经 UI 写口。UI 写口的真实链路证据见 3.1 / 4.1。