/**
 * console-approvals-trail 4.1：引用门（V3）保持「未接入 · 不进分母」的回归保护。
 *
 * 为什么要这条用例：V3 的「强制引用策略」读口在 BFF 从未接线（GATE_READ_PORTS.V3
 * decidable:false）。只要有人把它算进分母——哪怕只是「顺手把 unknown 当 fail」——
 * 可上岗率的分母和百分比就会变。这条用例故意把 V3 从「未接入」改成「失败」和「通过」，
 * 断言分母、分子、百分比三者**完全不变**；以后谁误把它算进去，这里立刻红。
 *
 * 第三条硬口径（提示语与状态一致）由既有 `EmployeeDetailWorkbench.gates.test.tsx`
 * 的「V3 恒未接策略」用例与 `useHeaderGates` 里写死的 `V3: { verdict: "policy" }`
 * 承接；本档补一句断言：V3 行在任何证据下都拿不到 pass/fail。
 */
import { describe, expect, it } from "vitest";
import { GATE_READ_PORTS } from "@/modules/duty/readiness";
import { buildReadiness } from "@/modules/duty/aggregate";
import type { ReadinessEvidence } from "@/modules/duty/readiness";
import type { EmployeeRow, Loadable } from "@/modules/duty/types";

const NOW = Date.parse("2026-11-23T08:00:00Z");
const ready = <T,>(data: T): Loadable<T> => ({ k: "ready", data });

const employees: EmployeeRow[] = [
  { employeeId: "emp_F2B540", name: "产品助理", lifecycleState: "active" },
  { employeeId: "emp_A22649", name: "助理B", lifecycleState: "active" },
  { employeeId: "emp_2E940B", name: "草稿", lifecycleState: "draft" },
];
const stats = { total: 3, byLifecycle: { draft: 1, active: 2, paused: 0, offboarding: 0 } };

/** 可判定三门（V1/V2/V6）两人全过、V3 按参数切换的同一套证据。 */
function evidenceWithV3(knowledge: ReadinessEvidence["knowledge"]): ReadinessEvidence {
  return {
    stations: {
      emp_F2B540: ready([{ bindingType: "group", channel: "feishu", status: "active", capabilities: ["reply"] }]),
      emp_A22649: ready([{ bindingType: "group", channel: "feishu", status: "active", capabilities: ["reply"] }]),
    },
    configs: {
      emp_F2B540: ready({ scopes: ["product_assistant"], grants: [{ expiresAt: "2027-12-31T00:00:00Z" }], resolvedAt: null }),
      emp_A22649: ready({ scopes: ["product_assistant"], grants: [{ expiresAt: "2027-12-31T00:00:00Z" }], resolvedAt: null }),
    },
    approvals: ready([
      { subjectId: "emp_F2B540", status: "approved", expiresAt: "2026-12-31T00:00:00Z", hasApprover: true },
      { subjectId: "emp_A22649", status: "approved", expiresAt: null, hasApprover: true },
    ]),
    knowledge,
    coverage: { covered: 2, requested: 2 },
  };
}

const pct = (pass: number | null, denom: number | null) =>
  pass === null || denom === null || denom === 0 ? null : Math.round((pass / denom) * 1000) / 10;

const V3_UNWIRED = ready({ wired: false, count: null, asOf: null });
const V3_FAIL = ready({ wired: true, count: 0, asOf: null }); // 真 fail 读数
const V3_PASS = ready({ wired: true, count: 3, asOf: null, policy: { wired: true, reason: "" } });

describe("4.1 引用门不进分母（回归保护）", () => {
  it("V3 从「未接入」改成「失败」：分母/分子/百分比逐字不变", () => {
    const unwired = buildReadiness(employees, stats, evidenceWithV3(V3_UNWIRED), "s", NOW);
    const failing = buildReadiness(employees, stats, evidenceWithV3(V3_FAIL), "s", NOW);

    expect(unwired.decidableDenom).toBe(2);
    expect(failing.decidableDenom).toBe(2);
    expect(unwired.confirmed).toBe(failing.confirmed);
    expect(pct(unwired.confirmed, unwired.decidableDenom)).toBe(
      pct(failing.confirmed, failing.decidableDenom),
    );
    // 两档都只按三门判：V3 的 fail 读数不会让任何人掉出分母或掉出分子
    expect(unwired.decidableGateCount).toBe(3);
    expect(failing.decidableGateCount).toBe(3);
  });

  it("V3 即便给出 pass 读数，也不进分母：三重读数分母恒 2、百分比恒 100%", () => {
    const readings = [V3_UNWIRED, V3_FAIL, V3_PASS].map((k) =>
      buildReadiness(employees, stats, evidenceWithV3(k), "s", NOW),
    );
    for (const view of readings) {
      expect(view.decidableDenom).toBe(2);
      expect(view.confirmed).toBe(2);
      expect(pct(view.confirmed, view.decidableDenom)).toBe(100);
    }
    // 三门之外的那门被点名排除，且理由写的是「没有读口」，不是「通过」
    expect(readings.map((v) => v.excludedGates.map((g) => g.key))).toEqual([["V3"], ["V3"], ["V3"]]);
    for (const view of readings) {
      expect(view.excludedGates[0].reason).toContain("数据源");
      expect(view.gates.find((g) => g.key === "V3")?.decidable).toBe(false);
    }
  });

  it("V3 行在任何证据下都不可判定（decidable=false ⇒ 屏上只能写「未接策略」）", () => {
    expect(GATE_READ_PORTS.V3.decidable).toBe(false);
    expect(GATE_READ_PORTS.V3.reason ?? "").toContain("数据源");
    for (const k of [V3_UNWIRED, V3_FAIL, V3_PASS]) {
      const row = buildReadiness(employees, stats, evidenceWithV3(k), "s", NOW).gates.find(
        (g) => g.key === "V3",
      );
      // decidable=false 是「屏上写未接策略、且不进交集」的唯一开关：状态列即便有原始读数，
      // 也不参与可上岗的分子/分母（上面两条用例已逐字证明）。
      expect(row?.decidable).toBe(false);
      expect(row?.excludedReason ?? GATE_READ_PORTS.V3.reason ?? "").toContain("数据源");
    }
    // 未接线这一档（现网唯一真实形态）连原始读数都没有，只能写「未接策略」
    const unwiredRow = buildReadiness(employees, stats, evidenceWithV3(V3_UNWIRED), "s", NOW).gates.find(
      (g) => g.key === "V3",
    );
    expect(unwiredRow?.pass).toBeNull();
    expect(unwiredRow?.fail).toBeNull();
    expect(unwiredRow?.state).toBe("unknown");
  });
});
