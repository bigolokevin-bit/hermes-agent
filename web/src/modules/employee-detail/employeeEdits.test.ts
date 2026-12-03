// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  buildBudgetPatch,
  buildGrantBody,
  buildIdentityPatch,
  buildKnowledgeVersionBody,
  budgetLimitOf,
  currentBudget,
  diffVersionFields,
  isoToLocalInput,
  parseActions,
  parseBudgetLimitInput,
  readCreatedGrant,
  readEffectiveLive,
  readHandoverCandidates,
  selectorHasWildcard,
  transitionOptions,
  validateGrantDraft,
  validateIdentityDraft,
  validateVersionDraft,
  versionScopeUnchecked,
  type GrantDraft,
  type VersionDraft,
} from "@/modules/employee-detail/employeeEdits";

const baseDraft: GrantDraft = {
  scopeType: "tool",
  source: "role",
  actions: "send, read",
  expiresAt: "2026-12-01T10:00",
  approvalRef: "",
  selectorText: '{"types":["tool"]}',
};

describe("employeeEdits — 身份草稿校验与补丁", () => {
  it("姓名/岗位非空且限长；部门可空，超 64 报错", () => {
    expect(validateIdentityDraft({ name: "", title: "", department: "" })).toHaveLength(2);
    expect(validateIdentityDraft({ name: "x".repeat(41), title: "t", department: "d" })).toEqual([
      { field: "name", message: "姓名最多 40 字。" },
    ]);
    expect(validateIdentityDraft({ name: "n", title: "t".repeat(61), department: "d" })).toEqual([
      { field: "title", message: "岗位最多 60 字。" },
    ]);
    expect(validateIdentityDraft({ name: "n", title: "t", department: "d".repeat(65) })[0]?.field).toBe("department");
    expect(validateIdentityDraft({ name: "n", title: "t", department: "" })).toHaveLength(0);
  });

  it("只发变化的键；部门清空发 null；永不发 ownerUserId", () => {
    const original = { name: "名", title: "岗", department: "产品部" };
    expect(buildIdentityPatch(original, original)).toEqual({});
    expect(buildIdentityPatch(original, { ...original, title: " 新岗 " })).toEqual({ title: "新岗" });
    expect(buildIdentityPatch(original, { ...original, department: "" })).toEqual({ department: null });
    expect(buildIdentityPatch(original, { ...original, department: "增长部" })).toEqual({ department: "增长部" });
    expect(buildIdentityPatch(original, { ...original, name: "新名", department: "" })).toEqual({
      name: "新名",
      department: null,
    });
  });
});

describe("employeeEdits — 生命周期合法边", () => {
  it("active 只给暂停与离职，且都可用", () => {
    const opts = transitionOptions("active");
    expect(opts.map((o) => o.to)).toEqual(["paused", "offboarding"]);
    expect(opts.every((o) => o.enabled)).toBe(true);
  });

  it("offboarding → archived 置灰并注明域侧未实现", () => {
    const archived = transitionOptions("offboarding").find((o) => o.to === "archived");
    expect(archived?.enabled).toBe(false);
    expect(archived?.reason).toContain("恒 409");
  });

  it("archived 是终态；未知态没有按钮", () => {
    expect(transitionOptions("archived")).toEqual([]);
    expect(transitionOptions("weird")).toEqual([]);
  });
});

describe("employeeEdits — 授权表单", () => {
  it("临时来源必须带审批引用", () => {
    const issues = validateGrantDraft({ ...baseDraft, source: "temporary" });
    expect(issues.map((i) => i.field)).toContain("approvalRef");
    expect(validateGrantDraft({ ...baseDraft, source: "temporary", approvalRef: "appr_1" })).toHaveLength(0);
  });

  it("选择器必须是 JSON 对象、非空、递归禁通配", () => {
    expect(validateGrantDraft({ ...baseDraft, selectorText: "" })[0]?.field).toBe("selectorText");
    expect(validateGrantDraft({ ...baseDraft, selectorText: "{}" })[0]?.field).toBe("selectorText");
    expect(validateGrantDraft({ ...baseDraft, selectorText: "[]" })[0]?.field).toBe("selectorText");
    expect(validateGrantDraft({ ...baseDraft, selectorText: '{"a":{"b":["x","*"]}}' })[0]?.field).toBe("selectorText");
    expect(selectorHasWildcard({ a: { b: ["x", "*"] } })).toBe(true);
    expect(selectorHasWildcard({ a: { b: ["x", "y"] } })).toBe(false);
  });

  it("有效期必填且可解析；空则报错", () => {
    expect(validateGrantDraft({ ...baseDraft, expiresAt: "" })[0]?.field).toBe("expiresAt");
    expect(validateGrantDraft({ ...baseDraft, expiresAt: "not-a-date" })[0]?.field).toBe("expiresAt");
  });

  it("动作按逗号/空白切分去重", () => {
    expect(parseActions(" send, read，send  write ")).toEqual(["send", "read", "write"]);
    expect(validateGrantDraft({ ...baseDraft, actions: " , " })[0]?.field).toBe("actions");
  });

  it("请求体：角色来源不带 approvalRef，临时来源带上；无 scopeId；到期转 ISO", () => {
    const role = buildGrantBody("emp_X", baseDraft);
    expect(role).toEqual({
      employeeId: "emp_X",
      scopeType: "tool",
      source: "role",
      resourceSelector: { types: ["tool"] },
      actions: ["send", "read"],
      expiresAt: new Date("2026-12-01T10:00").toISOString(),
    });
    const temp = buildGrantBody("emp_X", { ...baseDraft, source: "temporary", approvalRef: "appr_9" });
    expect(temp.approvalRef).toBe("appr_9");
    expect("scopeId" in temp).toBe(false);
  });

  it("回包 grant id 支持平铺与嵌套，缺了不编造", () => {
    expect(readCreatedGrant({ id: "gr_A" }).id).toBe("gr_A");
    expect(readCreatedGrant({ grant: { id: "gr_B" } }).id).toBe("gr_B");
    expect(readCreatedGrant({}).id).toBeNull();
  });

  it("交接候选排除当前员工", () => {
    const rows = readHandoverCandidates(
      { items: [{ employeeId: "emp_A", name: "甲" }, { employeeId: "emp_SELF", name: "我" }, { employeeId: "" }] },
      "emp_SELF",
    );
    expect(rows).toEqual([{ employeeId: "emp_A", name: "甲" }]);
  });
});

describe("employeeEdits — 版本对比（纯函数）", () => {
  const base = {
    jobDescription: "新职责",
    knowledgeScopes: ["b", "a"],
    skillRefs: [],
    grantIds: ["gr_A"],
    responsePolicy: { triggers: ["dm"], mode: "realtime" },
    memoryScope: { employeeScope: true },
    budget: { dailyTokens: 10 },
    effectiveFrom: "2026-11-26T04:30:00.000Z",
    changeNote: "新",
  };

  it("固定 9 个字段，逐个给出取值与标记；集合按键序无关比较", () => {
    const rows = diffVersionFields(base, { ...base, knowledgeScopes: ["a", "b", "c"], jobDescription: "旧职责" });
    expect(rows.map((r) => r.field)).toEqual([
      "jobDescription",
      "knowledgeScopes",
      "skillRefs",
      "grantIds",
      "responsePolicy",
      "memoryScope",
      "budget",
      "effectiveFrom",
      "changeNote",
    ]);
    const mark = (field: string) => rows.find((r) => r.field === field)?.mark;
    expect(mark("jobDescription")).toBe("修改");
    // 顺序不同但集合相同 → 相同；多一项 → 修改。
    expect(diffVersionFields(base, { ...base, knowledgeScopes: ["a", "b"] }).find((r) => r.field === "knowledgeScopes")?.mark).toBe("相同");
    expect(mark("knowledgeScopes")).toBe("修改");
    expect(mark("memoryScope")).toBe("相同");
  });

  it("缺字段只写 null（界面说「该版无此字段」），不补默认值；对象列出差异键", () => {
    const withoutBudget: Record<string, unknown> = { ...base };
    delete withoutBudget.budget;
    const rows = diffVersionFields(base, withoutBudget);
    const budget = rows.find((r) => r.field === "budget")!;
    expect(budget.mark).toBe("删除");
    expect(budget.targetText).toBeNull();
    expect(budget.baseText).toContain("10");

    const added = diffVersionFields(withoutBudget, base).find((r) => r.field === "budget")!;
    expect(added.mark).toBe("新增");
    expect(added.baseText).toBeNull();

    const policy = diffVersionFields(base, { ...base, responsePolicy: { ...base.responsePolicy, mode: "batch" } }).find(
      (r) => r.field === "responsePolicy",
    )!;
    expect(policy.mark).toBe("修改");
    expect(policy.diffKeys).toEqual(["mode"]);
  });
});

describe("employeeEdits — 发版草稿校验（字段级）", () => {
  const draft: VersionDraft = {
    jobDescription: "负责产品助理工作：整理需求与会议要点。",
    knowledgeScopesText: "product_assistant",
    skillRefsText: "",
    grantIdsText: "",
    responsePolicyText: '{"triggers":["dm"]}',
    memoryScopeText: '{"employeeScope":true}',
    budgetText: "",
    effectiveFrom: "",
    changeNote: "",
  };
  // 秒位为 0：datetime-local 只有分钟精度，比较才可复现。
  const base = "2026-11-21T18:39:00.000Z";
  const check = (patch: Partial<VersionDraft>, scope?: Parameters<typeof validateVersionDraft>[2]) =>
    validateVersionDraft({ ...draft, ...patch }, base, scope);

  it("岗位职责按 trim 后字数判 10–4000", () => {
    const nine = "一二三四五六七八九";
    expect(check({ jobDescription: `  ${nine}  ` })).toEqual([{ field: "jobDescription", message: "岗位职责需 10–4000 字" }]);
    expect(check({ jobDescription: `${nine}十` })).toEqual([]);
    expect(check({ jobDescription: "字".repeat(4001) })[0]?.field).toBe("jobDescription");
    expect(check({ jobDescription: "字".repeat(4000) })).toEqual([]);
  });

  it("生效时间不得早于上一版；相等放行，空值按立即生效放行", () => {
    expect(check({ effectiveFrom: "2020-01-01T00:00" })[0]?.field).toBe("effectiveFrom");
    expect(check({ effectiveFrom: isoToLocalInput(base) })).toEqual([]);
    expect(check({ effectiveFrom: "" })).toEqual([]);
  });

  it("授权 ID 必须形如 gr_ + 至少 6 位十六进制", () => {
    expect(check({ grantIdsText: "gr_A1B2C3\ngr_ZZ" })).toEqual([
      { field: "grantIds", message: "授权 ID 形态不对：gr_ZZ" },
    ]);
    expect(check({ grantIdsText: "gr_A1B2C3\ngr_D4E5F6" })).toEqual([]);
  });

  it("存在性按已加载清单判；清单为 null 时跳过（不因未加载误报）", () => {
    const scope = { skillNames: ["skill_query"], grantIds: ["gr_A1B2C3"] };
    expect(check({ skillRefsText: "skill_missing" }, scope)).toEqual([
      { field: "skillRefs", message: "该技能/授权不在当前可用范围内：skill_missing" },
    ]);
    expect(check({ grantIdsText: "gr_FFFFFF" }, scope)[0]?.field).toBe("grantIds");
    expect(check({ skillRefsText: "skill_missing", grantIdsText: "gr_FFFFFF" }, { skillNames: null, grantIds: null })).toEqual([]);
    expect(versionScopeUnchecked(scope)).toBe(false);
    expect(versionScopeUnchecked({})).toBe(true);
  });
});

describe("employeeEdits — 实时配置（budget / knowledgeScopes）", () => {
  it("effective-config 的 liveConfig/overrides 只按真实回包读取，缺键不补默认值", () => {
    expect(readEffectiveLive(null)).toEqual({ liveConfig: null, overrides: [], versionNo: null });
    expect(readEffectiveLive({ version: { versionNo: "3" }, overrides: "budget" })).toEqual({
      liveConfig: null,
      overrides: [],
      versionNo: null,
    });
    expect(
      readEffectiveLive({
        version: { versionNo: 3 },
        liveConfig: { budget: { monthlyCostUsd: 80 } },
        overrides: ["budget", 7],
      }),
    ).toEqual({
      liveConfig: { budget: { monthlyCostUsd: 80 } },
      overrides: ["budget"],
      versionNo: 3,
    });
  });

  it("预算上限优先实时层；实时层覆盖成空 = 未设置，不回落到档案旧值", () => {
    const archive = { budget: { monthlyCostUsd: 10, dailyTokens: 1000 } };
    const live = readEffectiveLive({
      version: { versionNo: 4 },
      liveConfig: { budget: { monthlyCostUsd: 80 } },
      overrides: ["budget"],
    });
    expect(currentBudget(archive, live)).toMatchObject({ limit: 80, from: "live" });

    const cleared = readEffectiveLive({ liveConfig: {}, overrides: ["budget"] });
    expect(currentBudget(archive, cleared)).toEqual({ budget: null, limit: null, from: "live" });

    expect(currentBudget(archive, null)).toMatchObject({ limit: 10, from: "archive" });
    expect(currentBudget({}, null)).toEqual({ budget: null, limit: null, from: null });
  });

  it("预算输入：空 = 未设置上限；负数与非数字在本地拦下；0 是合法的零上限", () => {
    expect(parseBudgetLimitInput("")).toEqual({ value: null, error: null });
    expect(parseBudgetLimitInput("   ")).toEqual({ value: null, error: null });
    expect(parseBudgetLimitInput("12.5")).toEqual({ value: 12.5, error: null });
    expect(parseBudgetLimitInput("0")).toEqual({ value: 0, error: null });
    expect(parseBudgetLimitInput("-1").error).toContain("不能是负数");
    expect(parseBudgetLimitInput("abc").error).toContain("要填数字");
  });

  it("写 budget 时保留其它键，只改写月度上限；清空发 null", () => {
    const base = { dailyTokens: 1000, monthlyCostUsd: 10, perRunMaxUsd: 1 };
    expect(buildBudgetPatch(base, 250)).toEqual({ dailyTokens: 1000, monthlyCostUsd: 250, perRunMaxUsd: 1 });
    expect(buildBudgetPatch(base, null)).toEqual({ dailyTokens: 1000, monthlyCostUsd: null, perRunMaxUsd: 1 });
    expect(buildBudgetPatch(null, 5)).toEqual({ monthlyCostUsd: 5 });
    expect(budgetLimitOf({ monthlyCostUsd: 0 })).toBe(0);
    expect(budgetLimitOf({})).toBeNull();
  });
});

describe("employeeEdits — 知识范围版本体", () => {
  const ROW = {
    id: "empv_3",
    versionNo: 3,
    jobDescription: "负责售前咨询",
    knowledgeScopes: ["kb_sales"],
    skillRefs: ["kb"],
    grantIds: ["gr_A1"],
    responsePolicy: { triggers: ["mention"] },
    memoryScope: { profile: "read" },
    budget: { monthlyCostUsd: 10 },
  };

  it("六字段原样沿用，只替换 knowledgeScopes，changeNote 固定", () => {
    const pre = buildKnowledgeVersionBody("emp_1", ROW, ["kb_sales", "kb_fin"]);
    expect(pre.ok).toBe(true);
    if (!pre.ok) return;
    expect(pre.body.employeeId).toBe("emp_1");
    expect(pre.body.knowledgeScopes).toEqual(["kb_sales", "kb_fin"]);
    expect(pre.body.jobDescription).toBe(ROW.jobDescription);
    expect(pre.body.skillRefs).toEqual(ROW.skillRefs);
    expect(pre.body.grantIds).toEqual(ROW.grantIds);
    expect(pre.body.responsePolicy).toEqual(ROW.responsePolicy);
    expect(pre.body.memoryScope).toEqual(ROW.memoryScope);
    expect(pre.body.changeNote).toBe("调整知识范围（管理台）");
    // 不擅自带 effectiveFrom：生效时间由后端取 now。
    expect("effectiveFrom" in pre.body).toBe(false);
  });

  it("缺员工编号 / 缺版本行 / 六字段缺一：ok:false 且一行原因，零发写", () => {
    expect(buildKnowledgeVersionBody("", ROW, []).ok).toBe(false);
    expect(buildKnowledgeVersionBody("emp_1", null, []).ok).toBe(false);
    const partial: Record<string, unknown> = { ...ROW };
    delete partial.memoryScope;
    const pre = buildKnowledgeVersionBody("emp_1", partial, []);
    expect(pre.ok).toBe(false);
    if (pre.ok) return;
    expect(pre.reason).toContain("memoryScope");
    expect(pre.reason).toContain("本条没有提交");
  });
});
