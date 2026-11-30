# Tasks: console-knowledge-space

工量：S ≤ 0.5 天，M 0.5–1.5 天，L > 1.5 天。

## 0. 前置

- [x] 0.1 确认四个读口的契约与归属（空间台账 / 库明细 / 空间授权 / 记忆条目），
  落成 `docs/contracts/` 条目；读口未就绪的块按「缺读口」先行上屏（S，无阻塞）
  - 契约条目 `docs/contracts/knowledge-space-read-ports.md`（本仓新建；seakoi-agent-os 的 docs/contracts 属 L0 写域未触碰）；证据 `evidence-0-1.md`。
  - 现测（经 9122 已登录同源，2026-11-30）：`/api/knowledge/spaces` **404 `knowledge.not_wired`**（逐 id 扇出全部失败）、`/api/documents` 与别名 **404 `documents.read_not_wired`**。同刻直探 `7860/api/v1/knowledge` = **401** ⇒ 根因是 **BFF 侧 Bisheng cookie 缺失/过期**，不是「无上游能力」，契约里按「故障（上游未登录）」登记。
  - 授权与记忆两口不同：`/api/knowledge/grants`、`/api/memory/entries`、`/api/memories` 均 **404 `console.unknown_route`**（BFF 根本没有路由）⇒ 真「缺读口」，上屏只声明、不设默认放行、不写「0 条」。
  - 附带登记：`knowledge/sources`、`knowledge/citations`、`knowledge/ingest-status` 均 404 read_not_wired；`mcp/servers`、`tools` 仍未接线。
  - 后续口径：四块块位常驻，故障态带原因与重试，缺读口态只声明；空间 tile 库数与库明细同源核对；零源码改动，tsc app exit 0。
- [ ] 0.2 与「检索诊断归口」待拍板项（PARITY §六 #4）划清边界：本 change 不动检索面板，
  拍板结果另立 delta（S，无阻塞）

## 1. 块位与状态分层

- [ ] 1.1 知识空间页建立四块常驻块位（空间 / 库明细 / 权限边界 / 记忆条目），
  每块自带状态区，读口未接时不是隐藏而是声明（M）
- [ ] 1.2 三态文案落地：真零 / 缺读口 / 故障互不冒充，故障态带原因与重试（S，依赖 1.1）

## 2. 四块数据

- [ ] 2.1 空间 tile：空间名、库数、条目数、索引状态；tile 库数与库明细行数同源核对（M，依赖 1.1、空间读口）
- [ ] 2.2 库明细：按空间归组，列名称 / 来源类型 / 条目数 / 索引状态 / 最近更新；
  空库与读失败分陈（M，依赖 2.1、库明细读口）
- [ ] 2.3 权限边界：每空间列可读/可写主体与读取时刻；授权读口未接时声明缺读口，
  禁止「全员可见」默认（M，依赖 1.1、授权读口）
- [ ] 2.4 记忆条目：摘要 / 归属员工 / 来源会话 / 写入时刻，可按空间过滤；
  计数与回包一致，不展开正文（M，依赖 1.1、记忆条目读口）

## 3. 两档验收

- [ ] 3.1 1440 与 375 两档各拍一次：四块可见、状态文案正确、库明细容器内滚动、
  文档级无横向溢出（S，依赖第 2 节）
- [ ] 3.2 断网/5xx 各模拟一次，确认故障态与真零可区分、块位不消失（S，依赖第 2 节）

## 4. 收尾

- [ ] 4.1 `openspec validate --strict console-knowledge-space` 通过，
  evidence 目录补齐命令与读数（S）
- [ ] 4.2 归档：把 `knowledge-space` 能力并入主 specs（S，全部前置完成后）
