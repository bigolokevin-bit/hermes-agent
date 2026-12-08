# Tasks: console-employee-config-write

## 1. 已交付写口

- [x] 1.1 「模型与提示词」节接运行时档案真读数（模型/提供方/显示名/说明），
  身份正文可编辑保存（保存后新会话生效、未保存提示、放弃改动、失败原地报错、
  档案不存在不抢先建档、编号不可映射时整体降级）（提交 `cd5e687bed`）
- [x] 1.2 版本行「以此为底稿」：复制历史版字段起草发布表单，发布产出新版本、
  历史不改写；起草中可改回最近一版（提交 `bb341679f9`）
- [x] 1.3 配置左栏逐类标注「可改/只读」，带悬停释义（提交 `f49449bdba`）
- [x] 1.4 工具组按员工档案读写：`?profile=` 作用域读取，逐组启用/停用写回该档案，
  新会话生效；失败点名到组、缺名行禁用（提交 `e07b9d68ff`）
- [x] 1.5 工具组回包形制修正（带包装对象，此前按裸数组读会静默落空集）；
  技能清单接档案读数、逐条启停、锁定项禁用（提交 `648d109a5e`）
- [x] 1.6 BFF 代理白名单按档案作用域放行工具/技能读写（外部仓提交 `l7-ops@98288f5175`）

## 2. 测试

- [x] 2.1 `web/src/modules/employee-detail` 相关测试随各提交更新并归零
  （工具组按档案读、形制修正见 `648d109a5e`；构建已上 9122 环境）
- [x] 2.2 补行为用例：版本「以此为底稿」发布后历史版内容逐字未变（`EmployeeDetailModulePage.test.tsx` 新增：以 v4 起草 → 唯一写请求是 POST、body 带 v4 字段、列表两行原样不动；85 passed）；
  回包形制错误时清单按失败呈现而非空集（防再犯 `648d109a5e` 那类静默落空）

## 3. 实机证据

- [x] 3.1 真机往返（BFF 写口，2026-11-26）：改名/迁移/授权增删/发版全链实测通过
  （详见 `结论｜员工写口代理实测通过` 记录与 bff-v4-serve 仓证据）
- [ ] 3.2 9122 截图补档：模型与提示词节保存前后、底稿起草态、工具组停用后新会话验证

## 4. 新会话生效验证

- [ ] 4.1 停用某工具组后开新会话，确认该员工工具面确实不含该组（旧会话仍含）
  ——已取证到配置层（2026-11-27）：对 `emp-217a91ba` 停用 `web` 后，该 profile 的
  `platform_toolsets.cli` 不再含 `web`；全局 `~/.hermes/config.yaml` 无此节、零改动；
  恢复后再现。
  ——**已取证到工具面（schema）层（2026-12-08，SB2 生产环境）**：在该 profile 的临时副本上
  仅从 `platform_toolsets.cli` 删除 `- web`，再用网关**同一条**解析/构建函数
  `model_tools.get_tool_definitions(enabled_toolsets=sorted(_get_platform_tools(cfg, "cli")))`
  重算：基线 `toolsets=17 / tools=20`、`web_search=True web_extract=True`；
  去 web 后 `toolsets=16 / tools=19`、`web_search=False web_extract=False`，
  `delta_tools=['web_extract','web_search']`。即模型实际拿到的工具 schema 里该组确实消失，
  不是只改了配置文件。
  ——**新增发现（阻断该条按字面收口）**：控制台的工具组写口落在 `platform_toolsets.cli`
  （`hermes_cli/tools_config.py:136 _toolset_configuration_platform` 默认 `"cli"`），
  而网关按**来源**取组：`gateway/run.py:2840 _platform_config_key` = LOCAL→`cli`、
  飞书→`feishu`。SB2 实读：`emp-217a91ba` 的 `platform_toolsets.cli` 显式 17 项（含 web），
  `feishu`/`api_server` 未显式保存 ⇒ 各走默认全量（19/14，同样含 web）。
  ⇒ **对飞书来源的员工会话，控制台停用工具组不生效**；`emp-86a81ce8` 更是三平台全默认。
  该条保持未勾，待产品拍板「停用是否应覆盖该员工全部会话渠道」。
- [ ] 4.2 保存身份正文后开新会话，确认模型自称按新正文

## 5. 收尾

- [x] 5.1 左栏「可改/只读」标签同步写口现状（已随 `d768b066c9` 落地：能力/工具/模型改「可改」）：模型/工具/技能节已接写口后，
  对应分类标签仍停留 `f49449bdba` 时点的「只读」——按本规格「标签与控件一致」
  条款属过期台账，需改为「可改」（含 `capability`、`tools`、`model` 三类现状核对）
- [ ] 5.2 归档本 change（`openspec archive console-employee-config-write`），
  把 `employee-config` 能力并入主 specs
  - **未打勾**：P5 明确不执行 archive；3.2/4.1/4.2 仍缺运行态证据，
    归档由总控在补齐并请示后执行。

## 6. Scenario 证据台账（P5 收口）

- 证据：Scenario「有写口的分类」→ `web/src/modules/employee-detail/EmployeeDetailModulePage.effect.test.tsx:233`
  「P1-9: 通信桥元数据是可写节，左栏不再标只读，并真有保存口」（`:229` 另断言身份节标签为「可改」）。
- 证据：Scenario「无写口的分类」→ `EmployeeDetailModulePage.effect.test.tsx`「无写口的分类：
  历史版本标「只读」，节内没有发布/底稿/保存控件」（`writable: false` 唯一一节）。
- 证据：Scenario「档案已存在」→ `EmployeeDetailModulePage.effect.test.tsx`「档案已存在：
  档案标识与真读数上屏，身份正文可改、有未保存提示、可放弃」；写口表单形制另见
  `ModelChoiceSection.test.tsx:226`「profile 形制：两条读口按员工档取…」。
- 证据：Scenario「保存后的生效范围」→ `ModelChoiceSection.test.tsx:178`
  「保存成功：文案写明下一次新会话生效，本块不出现立即生效」。
- 证据：Scenario「档案尚不存在」→ `EmployeeDetailModulePage.effect.test.tsx`「档案尚不存在：
  说明「打开一次对话会自动创建」，不建空档、不显示猜测值」。
- 证据：Scenario「员工编号无法映射到档案」→ `EmployeeDetailModulePage.effect.test.tsx`
  「员工编号无法映射到档案：本节不展示模型与人设，也没有可提交的写控件」。
- 缺证据：Scenario「以历史版为底稿」——现行实现已无底稿入口：
  `EmployeeDetailModulePage.test.tsx:2335`「只读版本链：没有发布/底稿入口，逐字段对比仍在」。
- 缺证据：Scenario「撤销底稿」——同上，底稿起草态已不存在。
- 缺证据：Scenario「底稿发布完成」——同上，无「以旧版发布生成新版本」的执行入口。
- 证据：Scenario「停用某工具组」→ `EmployeeDetailModulePage.effect.test.tsx`「停用某工具组：
  刷新后该组显示未启用，并写明下一次新会话生效」（`:253` P1-10 另钉成功小签口径）。
- 证据：Scenario「开关失败」→ `EmployeeDetailModulePage.effect.test.tsx`「开关失败：
  卡片内点名是哪个组，其余组状态不被改动」。
- 证据：Scenario「回包缺标识的行」→ `EmployeeDetailModulePage.effect.test.tsx`「回包缺标识的行：
  没有组名的行开关禁用，不猜测组名发起写入」。
- 证据：Scenario「启用一条技能」→ `EmployeeDetailModulePage.effect.test.tsx`「启用一条技能：
  刷新后该技能显示已启用，并写明下一次新会话生效」。
- 证据：Scenario「锁定项」→ `EmployeeDetailModulePage.effect.test.tsx`「锁定项：
  该行显示「已锁定」，开关不可用」。
- 证据：Scenario「上游返回空集合」→ `EmployeeDetailModulePage.test.tsx:246`
  「a missing skillCount reads — while a real empty refs set says 真 0」（能力节的真 0，非工具/技能清单）。
- 证据：Scenario「读口失败或无法解析」→ `EmployeeDetailModulePage.effect.test.tsx`
  「读口失败或无法解析：按失败呈现（原因 + 重试），不显示空清单」（重试即再一次读口请求）；
  模型清单的失败形制另见 `ModelChoiceSection.test.tsx:151`「清单读不到：不渲染空下拉…」。
