# knowledge-space 2.3 — 权限边界（逐空间列主体，缺读口不写「全员可见」）

任务原文：`2.3 权限边界：每空间列可读 / 可写主体与读取时刻；授权读口未接时声明缺读口，禁止「全员可见」默认（M，依赖 1.1、授权读口）`

## 一、读口现状（0.1 契约已实测，本拍复核不变）

- 控制台**没有空间授权路由**：`/api/knowledge/grants` → 404 `console.unknown_route`；上游 8101/8103 同族无路由。因此本 task 不可能接出真授权数据，落地口径只能是「结构就位 + 缺读口声明 + 禁止默认放行」。

## 二、落地（`KnowledgeSpaceBlocks.tsx`）

- 「权限边界」块（`knw5-block-grants`）仍走 1.1 的恒 `unwired` 态（块头「缺读口」、块体说明）。
- 块体内新增 `PermissionBoundary`：
  - 有真实空间台账（`spacesRow.spaceTiles` 非空）时渲染 `knw5-grant-table`（`data-auth="unwired"`），逐空间一行：`knw5-grant-row-<空间 id>`（`data-auth="unwired"`），四列 **空间 / 可读主体 / 可写主体 / 读取时刻**；后三列一律「未接入」，理由只进 title（「不知道谁能读，不等于所有人能读」）。
  - 空间台账未读或形状认不出（`spaceTiles === null` / 空数组）时**不列表**，写 `knw5-grant-nospaces`「空间台账也还没有可用的空间行，无法列出权限边界；本块不凭想象补空间。」
- 关键纪律：**任何分支都不写「全员可见」或其它默认放行结论**（块体原有那句是「不写『全员可见』之类的默认结论」，是否定式说明，不是放行声明）。

## 三、机器可判属性

| 属性 | 值 | 含义 |
|---|---|---|
| `knw5-block-grants[data-state]` | `unwired` | 授权读口未接，不是「已接入」 |
| `knw5-grant-table[data-auth]` | `unwired` | 表格内没有一条授权结论 |
| `knw5-grant-row-<id>[data-auth]` | `unwired` | 逐行同口径，便于采样断言 |
| `knw5-grant-{read,write,at}-<id>` 文本 | `未接入` | 三列都是「不知道」，不是 0 条、不是全员 |

## 四、测试（`knowledge.space-blocks.test.tsx` 新增 describe，3 例）

1. 空间台账两行 → `knw5-grant-table` 存在且 `data-auth="unwired"`，两行 `data-auth="unwired"`，三列文本均「未接入」，表头四列逐字，权限块 `data-state="unwired"`。
2. 空间未读 → 无表格，`knw5-grant-nospaces` 含「不凭想象补空间」，块仍 `unwired`。
3. 空间回包形状认不出（`{asOf, meta}`）→ 无表格，文案含「无法列出权限边界」，块仍 `unwired`。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（root 空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 330 passed**（2.2 的 327 + 3）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime **Nov 30 23:41**），entry **`assets/index-BLV8yvUU.js`**；9122 `/` = 200 引同一 entry，entry = 200。

## 六、诚实登记

- 本环境 `spaces` 读口仍 404（BFF 侧 Bisheng 登录态缺失），所以现场只能看到 `knw5-grant-nospaces` 一句；逐空间表格由台账注入单测覆盖，未拿样例空间冒充真读数。
- 授权读口从零到一（BFF 加路由 + 上游策略查询）属跨仓跨 lane，本 change 不做；接了之后只需把 `PermissionBoundary` 的数据源从 `tiles` 换成真实授权行，三列表头与「未接入」兜底保持不变。
