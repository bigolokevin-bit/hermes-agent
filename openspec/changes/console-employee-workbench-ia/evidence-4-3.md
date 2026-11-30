# 4.3 页高对照读数（收敛前后工作台）

> 读数归证据，不写成规格阈值。所有数字均为本次实测；未测得的一律写「未测」，不外推。
> 日期：2026-11-30。员工 `emp_86A81CE8FF6F42E187BCF2B540`，裸地址 `/employees/<EMP>`（带 `?zone=` 会走分区页，不是工作台）。

## 一、量什么

| 量 | 定义 | 取法 |
|---|---|---|
| 页高 | `document.documentElement.scrollHeight` | 外壳是 `h-dvh overflow-hidden`，页面本身**锁定视口**；真滚动在内层 pane（`overflow-y:auto`，1440 实测 clientH 818 / scrollH 2579） |
| 轨高 | `[data-testid="ed5-workbench-rail"]` 的 `getBoundingClientRect().height` | 档案摘要轨整条的自然高度（含 7 卡或 20 卡） |
| 视口 | 1440×900 与 375×812 | 两档各量「轨展开」「轨收起」两态 |

脚本：`_height-4-3.mjs`（playwright + chrome + storageState，等 `ed5-workbench-chat` 与 `ed5-workbench-rail` 挂载后再量，停顿 2.5s 让读口回包）。

## 二、两代产物怎么来的

| 代 | 来源 | 产物 |
|---|---|---|
| 收敛前（20 卡） | `git worktree add <tmp> cfd39c4174 --detach`（2.1 之前的最后一个提交），`web/node_modules` 软链主仓，`npx vite build --outDir <tmp>/wb-old-dist` 单独出包，再起本地 node 静态服（`/agent-api/*` 去前缀转发到 BFF 8092） | 临时目录，**未触碰 `hermes_cli/web_dist`** |
| 现役（7 卡） | 9122 托管的 `hermes_cli/web_dist`，entry `assets/index-C9lhWr5d.js` + `assets/index-D5coRedu.css` | 线上同一份 |

读数文件：`height-4-3-old.json`（收敛前）、`height-4-3.json`（现役）。

## 三、读数

| 视口 / 轨状态 | 收敛前 20 卡 页高 | 收敛前 轨高 | 现役 7 卡 页高 | 现役 轨高 |
|---|---|---|---|---|
| 1440×900 · 轨展开 | 900 | **4466** | 900 | **1763** |
| 1440×900 · 轨收起 | 无此控件 | — | 900 | 0（`slot display:none`） |
| 375×812 · 轨默认（收起） | 812 | **1880**（当时无收起控件，20 卡常驻在对话下方） | 812 | 0（默认收起） |
| 375×812 · 轨展开 | 无此控件 | — | 812 | **827** |

补充读数（现役，1440×900·轨展开）：对话宿主 `clientHeight 675`；轨槽 `#ed5-workbench-rail-slot` 高 2239（= `ChatSessionsMini` + 轨）；真滚动容器 clientH 818 / scrollH 2579。

## 四、读数说明（只陈述数字之间的关系，不设阈）

1. **页面高两代都等于视口高**（1440 → 900；375 → 812）。外壳 `h-dvh … overflow-hidden` 把页面锁死，内容增长不抬高页面，全部吃在内层滚动容器里。故「收敛前后」的差别不体现在页高，体现在**轨内容高度**。
2. 轨内容高：1440 展开 4466 → 1763（减少 2703px，−60.5%）；375 常驻 1880 → 默认不渲染（展开时 827，−56.0%）。
3. 收起态不改变页高（仍 900 / 812），对话区高度不受轨开合影响（1440 两态 `chat clientHeight` 均 675）。
4. 收敛前**没有**档案轨开合控件（`ed5-workbench-rail-toggle` 当时不存在，`data-rail-open` 属性也没有），因此「收起」两格记「无此控件」而不是 0。

## 五、坑记

- 探针的前置锚不能只认 `ed5-workbench-stats`：它由 2.2 引入，收敛前那代没有，直接等它会 20s 超时（首次跑就栽了）。改为等两代共有的 `ed5-workbench-chat` + `ed5-workbench-rail`（`state: "attached"`，375 上轨默认 `display:none`，不能用默认的 visible 等待）。
- 收敛前的包只能用 `--outDir` 出到临时目录再单独起服量；**不要**在主仓 `npm run build` 前切源码，否则会把线上 9122 的产物换掉。
- 临时 worktree 用完即 `git worktree remove --force`（已核对 `git worktree list` 无残留），临时 dist 删除。

## 六、自验

- 本拍零源码改动：`npx tsc --noEmit -p tsconfig.app.json` exit 0；`node_modules/.bin/vitest run src/modules/employee-detail` 9 files / 175 tests passed；未重建 `hermes_cli/web_dist`，9122 `/` 仍 200 且引用 `assets/index-C9lhWr5d.js`。
