# 孤儿模块真值表 + 闸门（2026-12-04 02:5x 实测）

本格目的：把「改了文件但屏幕零效果」这一类事故从人肉纪律升级为可执行闸门。
起因：本夜 `modules/channels/**` 三笔、`modules/people/EmployeeDetailPanel.tsx` 一笔，全部落在**没有路由引用的目录**里。

## 一、判据（已脚本化）

`web/scripts/check-orphan-modules.mjs`（`pnpm -C web check:orphans` / `node web/scripts/check-orphan-modules.mjs`）：

- **表面** = `web/src/modules/<m>/` 下有非测试、非 `manifest.ts` 的 `.ts/.tsx`。只有 `manifest.ts` 的目录（`system`/`work`）是 IA 元数据，不参与判定。
- **在屏** = 模块目录之外的非测试、非 manifest 文件出现强引用：
  - import 说明符（`from "…modules/<m>/…"`、`import(…)`、`require(…)`）；
  - **不带通配符**的字符串字面量含 `modules/<m>/`（`pickModulePage` 的候选键就属这类）。
- **不算在屏**：`import.meta.glob` 的通配串、注释里的提及、测试文件里的引用。
- 棘轮：`web/scripts/orphan-modules.baseline.json` 冻结已知孤儿；**新孤儿报红**，**基线条目已接线/已删除也报红**（防陈旧豁免变成永久白名单）。
- 牙齿：`--self-test` 6 项（glob 不算在屏、manifest-only 不参与、注入新孤儿被点名、陈旧基线报红、基线覆盖时清零、已删目录算陈旧），全 PASS 才 exit 0。

## 二、真值表（33 个表面，5 个孤儿）

| 模块 | 判定 | 屏幕真身 | 证据 |
|---|---|---|---|
| access | 孤儿 | `/access` → `Navigate /identity?tab=roles` | `App.tsx:1408-1411`；模块外引用 0 |
| org | 孤儿 | `/org` → `Navigate /identity?tab=departments` | `App.tsx:1394-1399`；模块外引用 0 |
| people | 孤儿 | 无 `/people` 路由；人员能力由 `modules/employees` 承担 | `PeopleModulePage`/`EmployeeDetailPanel` 模块外引用 0 |
| tenant | 孤儿 | 无 `/tenant` 路由 | `TenantQuotaPage.tsx` 无 import 者 |
| channels | 孤儿 | `/channels` 挂 `pages/ChannelsPage.tsx`（1617 行上游英文交互页） | `App.tsx:362`；`modules/channels/` 仅出现在 App.tsx 注释；产物 grep「网关连接清单」0 命中 |

其余 28 个模块均有模块外强引用（`App.tsx` 或已挂载模块）。`system`/`work` 只有 `manifest.ts`，是 IA 元数据。

## 三、重要更正：产物里有 chunk **不等于**在屏

`shell/bridge.ts:192` 的 `import.meta.glob("../modules/*/*ModulePage.tsx")` 会让**每个** `*ModulePage.tsx` 都成一个 chunk：

```
hermes_cli/web_dist/assets/AccessModulePage-bzKUgzJb.js   31,493 B   （02:36 构建）
hermes_cli/web_dist/assets/AccessModulePage-DMaU_FRs.css   6,107 B
```

但 `/access` 是重定向，这个 chunk **永远不会被加载**。所以：

- `live-vs-dead-surfaces.md` 写的「只在 bundle 里搜到才算上屏」是**必要不充分**条件；
- 充分条件只有一条：**从路由可达**（静态/懒加载引用，或 `pickModulePage` 这种按键取值的显式候选）。

## 四、对既往结论的影响

- 本夜三笔 channels 文案、一笔 people 面板改动 ⇒ 屏幕零效果，**不得据以勾任何用户可见验收**（与原判一致，现由闸门兜底）。
- 既有的 `modules/people/EmployeeDetail.test.tsx:300` 红例（「待处理」vs「待分配」）测的是孤儿页，**即使改绿也不改变屏幕**；真身是 `employee-detail/EmployeeDetailModulePage.tsx`。该红例归属应改判为「孤儿面测试」，不计入产品缺陷（已记入本节，供台账核对）。

## 五、待决策

八个孤儿目录的处置（删除 / 接线 / 保留待用）是产品与所有权决定，已写「待决策｜」note。闸门只保证**新增死面会被拦下**，不替人做删除。

> **后续更正（`6aeac79225`）**：本文的「5 孤儿」是判据洞产物——「模块内任意文件被外部引用即在屏」让 `models`/`skills`/`tools`
> 三张死页面被 `.ts` 支撑件（`capabilities/counts.tsx` 的 `SKILLS_GAP`/`TOOLS_GAP`、`fetchJson.ts`）洗白。
> 判据已收紧为「外部引到组件面（.tsx）才算接线」，真值表 33 表面 / **8 孤儿**（+models/+skills/+tools），
> 详见 `orphan-modules.json` 与 `pending-decisions-20261204.md` ③。
