// @vitest-environment jsdom
/**
 * P1「配置即版本」前端半（2026-12-03）：预算节保存 = POST /api/employee-versions，
 * 不再是 PATCH /api/employee。
 *
 * 契约逐字对偶 BFF b5134e8c EMPLOYEE_EDIT_ROUTES["/api/employee-versions"]：
 *  required_strings ("employeeId",)；required_present 六字段；budget 选填、
 *  缺省套 DEFAULT_BUDGET（不是 0）；effectiveFrom 选填、缺省 now。
 * 域侧非法形状 → 400 employee.invalid_initial_version（语义拒绝，不重试）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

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
  Card: ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { must, mustText } from "@/test/must";
import EmployeeDetailModulePage from "@/modules/employee-detail/EmployeeDetailModulePage";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.cookie = "console_csrf=; path=/; max-age=0";
});

type Call = { url: string; init?: RequestInit };

/** 生效版本行：BFF required_present 六字段齐全，budget 是域侧 DEFAULT_BUDGET 形制。 */
const VERSION_ROW = {
  id: "empv_3",
  versionNo: 3,
  jobDescription: "负责售前咨询与工单跟进",
  knowledgeScopes: ["kb_sales"],
  skillRefs: ["kb"],
  grantIds: ["gr_A1B2C3D4E5"],
  responsePolicy: { triggers: ["mention"], tone: "brief" },
  memoryScope: { profile: "read", sessions: "read" },
  budget: { dailyTokens: 100000, monthlyCostUsd: 10, perRunMaxUsd: 0.5 },
  effectiveFrom: "2026-11-20T02:00:00Z",
};

const EMPLOYEE = {
  id: EMP,
  name: "小鲤",
  lifecycleState: "active",
  revision: 5,
  budget: null,
};

function serve(calls: Call[], onPatch?: () => Promise<unknown>) {
  vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    // 预算走实时层：PATCH 档案即写入生效层，不存在版本写口。
    if (init?.method === "PATCH" && url.includes("/api/employee?id=")) {
      return (onPatch ?? (() => Promise.resolve({ ...EMPLOYEE, revision: 6 })))();
    }
    if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE });
    if (url.includes("/api/effective-config")) {
      return Promise.resolve({ version: { ...VERSION_ROW }, liveConfig: null, overrides: [] });
    }
    return Promise.resolve({});
  }) as never);
}

async function renderAt(element: ReactNode, entry: string) {
  await act(async () => {
    root.render(
      <MemoryRouter key={entry} initialEntries={[entry]}>
        <Routes>
          <Route path="/employees/:employeeId" element={element} />
          <Route path="/detail" element={element} />
        </Routes>
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);

async function typeInto(testid: string, value: string) {
  const node = must(qid(testid) as HTMLInputElement | null, testid);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(testid: string) {
  const node = must(qid(testid) as HTMLElement | null, testid);
  await act(async () => {
    node.click();
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

async function openBudget(pageEntry: string, element: ReactNode) {
  await renderAt(element, pageEntry);
  await press("edcfg-rail-item-budget");
}

const page = <EmployeeDetailModulePage employeeId={EMP} />;
const budgetEntry = `/employees/${encodeURIComponent(EMP)}?zone=config`;

describe("EmployeeDetailModulePage — 预算节走实时写入（保存即生效，不建版本）", () => {
  it("①点保存发 PATCH /api/employee（零版本 POST）：只带 budget，If-Match 取当前 revision", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const patches = calls.filter((c) => c.init?.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(0);
    const patch = must(patches[0], "预算 PATCH");
    expect(patch.url).toBe(`/agent-api/api/employee?id=${encodeURIComponent(EMP)}`);
    const headers = must(patch.init, "PATCH init").headers as Record<string, string>;
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(headers["If-Match"]).toBe("5");
    const body = JSON.parse(String(patch.init!.body)) as Record<string, unknown>;
    // 只发改动的那一项：沿用生效预算的其它字段，不整份重造。
    expect(body).toEqual({
      budget: { dailyTokens: 100000, monthlyCostUsd: 250, perRunMaxUsd: 0.5 },
    });
  });

  it("②成功只说「已保存，立即生效」，不出现版本号；生效时机仍如实标未知", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const line = mustText("edcfg-budget-limit-version");
    expect(line).toContain("已保存，立即生效");
    expect(line).toContain("生效时机未知");
    expect(line).not.toContain("已创建版本");
    const block = must(qid("edcfg-budget-limit"), "预算卡片");
    expect(block.textContent).not.toContain("已创建版本");
  });

  it("③上游 400：code/message 逐字 + 请求编号上屏，无成功字样，PATCH 恰 1 次不自动重试", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls, () =>
      Promise.reject(
        new ApiError("HTTP 400", {
          status: 400,
          url: "/agent-api/api/employee",
          requestId: "rid-bv-400",
          body: JSON.stringify({
            code: "employee.invalid_field",
            message: "budget.monthlyCostUsd must be a non-negative number",
          }),
        }),
      ),
    );
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const err = mustText("edcfg-budget-limit-error");
    expect(err).toContain("employee.invalid_field");
    expect(err).toContain("HTTP 400");
    expect(err).toContain("rid-bv-400");
    expect(qid("edcfg-budget-limit-version")).toBeNull();
    expect(must(qid("edcfg-budget-limit"), "预算卡片").textContent).not.toContain("已保存");
    expect(calls.filter((c) => c.init?.method === "PATCH")).toHaveLength(1);
  });

  it("④无写入会话：点保存零请求并给一行原因", async () => {
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    const before = calls.length;
    await press("edcfg-budget-limit-save");
    expect(calls.length).toBe(before);
    expect(calls.filter((c) => c.init?.method === "PATCH")).toHaveLength(0);
    expect(mustText("edcfg-budget-limit-error")).toContain("需要登录");
    expect(qid("edcfg-budget-limit-version")).toBeNull();
  });
});
