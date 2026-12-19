// @vitest-environment jsdom
/**
 * 4.1 行为用例：三态在一页内可区分，且互不冒充。
 *
 * 1) 缺读口 → 「未接入」（主模型列接批量读口 /api/model/infos，没给真值时格内只给指针「看详情」；矩阵腿失败时技能列点名 /api/matrix）
 * 2) 部分可用 → 逐列分陈（矩阵通、运行断：技能写真值，成本/近 7 天/成功率写「未接入」；反之亦然）
 * 3) 真 0 与失败 → 文案可区分（真空集写「无」+ `.emp-zero`，失败写「未接入」+ `.emp-na`）
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { must } from "@/test/must";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  CardContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import { fetchJSON } from "@/lib/api";
import EmployeesModulePage from "@/modules/employees/EmployeesModulePage";

const mock = vi.mocked(fetchJSON);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP_ID = "emp_AAAA1111BBBB2222";

const employees = {
  items: [
    {
      employeeId: EMP_ID,
      name: "小鲤",
      title: "内容编辑",
      lifecycleState: "active",
      updatedAt: "2026-11-17T05:52:48.030Z",
      department: "内容中心",
    },
  ],
};

type LegMode = "ok" | "empty" | "fail";

function serve({ matrix, runs }: { matrix: LegMode; runs: LegMode }): void {
  mock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/api/employees?")) return employees;
    if (u.endsWith("/api/matrix")) {
      if (matrix === "fail") throw new Error("502 matrix upstream down");
      if (matrix === "empty") return { items: [] };
      return {
        items: [
          {
            employeeId: EMP_ID,
            skillRefs: ["skill:检索", "skill:写作"],
            skillCount: 2,
            budget: { dailyTokens: 2000000, monthlyCostUsd: 100, perRunMaxUsd: 1 },
          },
        ],
      };
    }
    if (u.includes("/api/runs?")) {
      if (runs === "fail") throw new Error("502 runs upstream down");
      if (runs === "empty") return { items: [] };
      const now = new Date().toISOString();
      return {
        items: [
          { employeeId: EMP_ID, status: "completed", startedAt: now, costUsd: 0.25 },
          { employeeId: EMP_ID, status: "completed", startedAt: now, costUsd: 0.25 },
        ],
      };
    }
    if (u.includes("/api/employee-stats")) return { total: 1, byLifecycle: { active: 1 } };
    if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
    if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
    if (u.includes("/api/workstations")) return { items: [{ bindingType: "group", status: "active" }] };
    if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
    if (u.includes("/api/approvals?status=all")) return { items: [] };
    return {};
  });
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  mock.mockReset();
});

async function render(): Promise<void> {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <EmployeesModulePage />
      </MemoryRouter>,
    );
  });
  // 第二腿（矩阵 + 运行）在首屏之后到位，再多给一拍。
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const cellText = (id: string) => must(q(id), id).textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("员工列表 · 三态行为用例（4.1）", () => {
  it("主模型列只给指针「看详情」（批量读口没给真值）；矩阵腿断时技能列点名 /api/matrix", async () => {
    serve({ matrix: "fail", runs: "ok" });
    await render();

    const model = q(`emp-model-${EMP_ID}`);
    expect(cellText(`emp-model-${EMP_ID}`)).toBe("看详情");
    expect(model?.getAttribute("title") ?? "").toContain("model/infos");

    expect(cellText(`emp-skills-${EMP_ID}`)).toBe("平台未提供");
    expect(q(`emp-skills-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("/api/matrix");
  });

  it("部分可用逐列分陈：矩阵通/运行断 → 技能真值，成本与近 7 天与成功率「未接入」，不落 0/$0/0%", async () => {
    serve({ matrix: "ok", runs: "fail" });
    await render();

    // 技能腿通：真值上屏（两个 chip 或计数），不是「未接入」也不是「无」
    const skills = cellText(`emp-skills-${EMP_ID}`);
    expect(skills).not.toBe("平台未提供");
    expect(skills).not.toBe("无");
    expect(skills).toContain("检索");

    // 运行腿断：三列逐列写「未接入」，各自的 title 点名「不是 $0 / 不是 0 / 不是 0%」
    for (const id of [`emp-cost-${EMP_ID}`, `emp-runs-${EMP_ID}`, `emp-rate-${EMP_ID}`]) {
      expect(cellText(id)).toBe("平台未提供");
      expect(q(id)?.getAttribute("title") ?? "").toContain("平台未提供");
    }
    expect(q(`emp-cost-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("不是 $0");
    expect(q(`emp-runs-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("不是 0");
    expect(q(`emp-rate-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("不是 0%");

    // 同页里「未接入」与「无」不混用：技能腿通但无引用时才算真零，这里技能有值
    expect(q(`emp-skills-${EMP_ID}`)?.querySelector(".emp-zero")).toBeNull();
  });

  it("真 0 与失败文案可分：真空集写「无」+ 真空集说明，失败写「未接入」+ 缺读口说明，两态互不出现对方标记", async () => {
    // 第一态：两条腿都通但都空 → 真零
    serve({ matrix: "ok", runs: "empty" });
    await render();
    expect(cellText(`emp-cost-${EMP_ID}`)).toBe("无");
    expect(q(`emp-cost-${EMP_ID}`)?.querySelector(".emp-zero")).not.toBeNull();
    expect(q(`emp-cost-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("已确认没有");
    expect(cellText(`emp-runs-${EMP_ID}`)).toBe("无");
    expect(cellText(`emp-rate-${EMP_ID}`)).toBe("无");
    // 只对这四个「有读口」的格断言不出现失败标记；主模型列本来就该是「未接入」，不在其列
    for (const id of [`emp-skills-${EMP_ID}`, `emp-cost-${EMP_ID}`, `emp-runs-${EMP_ID}`, `emp-rate-${EMP_ID}`]) {
      expect(q(id)?.querySelector(".emp-na")).toBeNull();
    }

    // 第二态：两条腿都断 → 未接入（换一个新挂载，避免复用首态已落定的 state）
    mock.mockReset();
    act(() => root.unmount());
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    serve({ matrix: "fail", runs: "fail" });
    await render();
    expect(cellText(`emp-cost-${EMP_ID}`)).toBe("平台未提供");
    expect(q(`emp-cost-${EMP_ID}`)?.querySelector(".emp-na")).not.toBeNull();
    expect(q(`emp-cost-${EMP_ID}`)?.getAttribute("title") ?? "").toContain("平台未提供");
    expect(cellText(`emp-runs-${EMP_ID}`)).toBe("平台未提供");
    expect(cellText(`emp-rate-${EMP_ID}`)).toBe("平台未提供");
    // 失败态不得出现真零标记
    expect(container.querySelector(".emp-zero")).toBeNull();
  });
});
