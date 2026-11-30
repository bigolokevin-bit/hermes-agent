# Evidence — 6.1 / 6.2 / 6.3 / 6.4（行为用例与两档实机截图）

> 2026-12-02。6.x 的每一条都在下面给出「测试文件 + 用例名 / 图文件」指针，按指针可直接读到断言与读数；
> 没有指针的条目一律不勾（本次四条都有指针）。

## 一、6.1 三块在无读口时保留声明、不出现 kv 占位

**测试文件**：`web/src/modules/settings/settings.behaviour.gaps.test.tsx`

| 用例名 | 锁的行为 |
|---|---|
| `配置读口不可用时三块各自声明，且页面上没有任何 kv 占位行与 0 行计数` | `/api/config` 失败时 `set5-gap-{keystore,rotation,snapshots}` 三块都在、`data-state=failed`、各自点名缺的读口与所需字段；页面上没有 kv 容器/`set5-kv`、没有 `<dl>`、没有 `<table>`、不出现「0 行」 |
| `配置读口给出检查点策略时保留固定列头，行数与策略项一致` | 有读口时检查点表列头逐字 `项 / 值 / 来源字段`，行数 = 策略项 7 行 |

判据取舍：词表不能当 kv 判据（「最近轮换」「保留数量」等也是检查点行名与声明标题），故按**形制**判
（无 kv 容器、无 `dl`、无表）。

## 二、6.2 飞书不重复出现 + 发送门不渲染 0 拦截

**测试文件**：`web/src/modules/capabilities/capabilities.behaviour.manifest.test.tsx`

| 用例名 | 锁的行为 |
|---|---|
| `飞书已连接时只出现在已连接侧，可接入清单里没有第二次` | `cap-channel-state-feishu` 在；`cap-channel-connectable-feishu` 为 null；telegram 写「可接入，尚未连接」；目录 3 项 − 明细 1 项 ⇒「2 个可接入」 |
| `发送门等三块无读口时只出声明，不出现 0 拦截或假绿结论` | `cap-send-gate` / `cap-breaker` / `cap-recent-blocks` 均 `data-state=missing` 且各自点名读口；全页不匹配 `拦截 0 次` / `0 次拦截`，不含「全部放行」「熔断未触发」「即将支持」「后续版本」 |

## 三、6.3 异常视图分类缺失时不出 0、不列全量

**测试文件**：`web/src/modules/audit/audit.anomaly.behaviour.test.tsx`

| 用例名 | 锁的行为 |
|---|---|
| `五条事件里两条 denied：只列这两条，声明分类缺失，且不出现「0 条异常」` | `cg1-classification[data-classification=missing]` + 声明逐字「本环境没有异常分类能力」；分母 5 条、异常 2 条；清单行数 2（不是 5）；`employee.updated` 不出现在清单；全页不匹配 `异常 0 条` / `0 条异常` |

## 四、6.4 四页 × 两档实机截图与 DOM 读数

**探针**：`docs/_artifacts/capabilities-gates/_probe-6-4-shots.mjs`（只读：不点批准/驳回、不提交表单）
**读数**：`docs/_artifacts/capabilities-gates/readout-6-4-shots.json` → `ok:true, fails:[], count:8`
**图**（8 张，均为视口图 `fullPage:false`；外壳 `h-dvh` 锁页）：

| 页 | 地址 | 1440×900 | 375×812 |
|---|---|---|---|
| 审计异常视图 | `/audit?anomaly=1` | `cg-6-4-events-1440x900.png` | `cg-6-4-events-375x812.png` |
| 默认设置 | `/system?tab=defaults` | `cg-6-4-defaults-1440x900.png` | `cg-6-4-defaults-375x812.png` |
| 渠道与发送门 | `/capabilities?tab=channels` | `cg-6-4-channels-1440x900.png` | `cg-6-4-channels-375x812.png` |
| 工具与 MCP | `/capabilities?tab=tools` | `cg-6-4-tools-1440x900.png` | `cg-6-4-tools-375x812.png` |

读数（两档一致，均 `docWidth == bodyWidth == innerWidth`：1440/1440 与 375/375，页高 900 / 812）：

- events：`classification=missing`、声明「本环境没有异常分类能力」、分母 36 条、异常 8 条、清单 8 行。
- defaults：`set5-provkeys[data-phase=ready]`、`set5-checkpoint[data-phase=ready]`、2 张表；三块声明分别为
  `keystore=zero`（`providers:{}` 真零）、`rotation=zero`、`snapshots=missing`（配置里没有 `snapshots` 段）。
- channels：`data-authority=gateway`、`data-conflicts=0`、可接入 29、发送门/熔断/拦截三块均 `missing`。
- tools：添加表单在、名称输入在、空名称提交按钮 `disabled`、0 行服务器、「没有服务器，就没有可展开的工具清单。」。

## 五、6.4 抓到的真缺陷（已修）

三块声明的组件 `ConfigGaps.tsx` 原写 `CONFIG_URL = "/agent-api/api/config"`：9122 只把 `/api/config`
直通 Hermes 54458，`/agent-api/*` 走 BFF 而 BFF 没有这条路由 ⇒ 404。后果是**设置页三块永远显示
「读取失败」**，与同页 Provider 表、检查点表（都读 `/api/config`，均为 ready）自相矛盾，也把「真零 /
缺字段」两种诚实态压成了「故障」一种。

- 修法：`CONFIG_URL` 改为 `/api/config`（带注释说明实测依据）。
- 修后读数：`keystore=zero`、`rotation=zero`、`snapshots=missing`（此前三项均 `failed`）。
- 回归：`vitest run src/modules/settings` **5 files / 24 passed**（含新增 6.1 两例）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**；`-p tsconfig.json` → **0**。
- `vitest run src/modules/settings` **24 passed**；`vitest run src/modules/capabilities` **204 passed**；
  `vitest run src/modules/audit` **773 passed**（各自含本拍新增用例）。
- `npm run build` → entry **`assets/index-DHgKr8ZQ.js`**；9122 `/` 200 且引用同一 entry、entry 200。
