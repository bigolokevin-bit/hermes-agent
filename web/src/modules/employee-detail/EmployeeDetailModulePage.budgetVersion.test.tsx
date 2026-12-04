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

/** 默认版本写回包（version_public 形制）。 */
const CREATED = {
  id: "empv_4",
  versionNo: 4,
  effectiveFrom: "2026-12-03T06:20:00Z",
};

function serve(calls: Call[], onPost?: () => Promise<unknown>) {
  vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (init?.method === "POST" && url.includes("/api/employee-versions")) {
      return (onPost ?? (() => Promise.resolve({ ...CREATED })))();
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

describe("EmployeeDetailModulePage — 预算节走版本写入（配置即版本）", () => {
  it("①点保存发 POST /api/employee-versions（零 PATCH）：版本体沿用生效六字段、只替换 budget、changeNote 固定", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    const mounted = calls.length;
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const posts = calls.filter((c) => c.init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(calls.filter((c) => c.init?.method === "PATCH")).toHaveLength(0);
    const post = must(posts[0], "预算版本 POST");
    expect(post.url).toBe("/agent-api/api/employee-versions");
    const headers = must(post.init, "POST init").headers as Record<string, string>;
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(headers["Idempotency-Key"]).toBeTruthy();
    // 版本写不吃 If-Match（那是 PATCH 的前置条件形制）。
    expect(headers["If-Match"]).toBeUndefined();

    const body = JSON.parse(String(post.init!.body)) as Record<string, unknown>;
    expect(body.employeeId).toBe(EMP);
    expect(body.jobDescription).toBe(VERSION_ROW.jobDescription);
    expect(body.knowledgeScopes).toEqual(VERSION_ROW.knowledgeScopes);
    expect(body.skillRefs).toEqual(VERSION_ROW.skillRefs);
    expect(body.grantIds).toEqual(VERSION_ROW.grantIds);
    expect(body.responsePolicy).toEqual(VERSION_ROW.responsePolicy);
    expect(body.memoryScope).toEqual(VERSION_ROW.memoryScope);
    // budget：保留 dailyTokens/perRunMaxUsd，只改月度上限（沿用生效对象，不整份重造）。
    expect(body.budget).toEqual({ dailyTokens: 100000, monthlyCostUsd: 250, perRunMaxUsd: 0.5 });
    expect(body.changeNote).toBe("调整预算（管理台）");
    // effectiveFrom 不发 = 后端取 now（缺省语义），屏上时间以回包为准。
    expect("effectiveFrom" in body).toBe(false);

    // 提交前先重读生效配置：本点击发起的 effective-config GET 在 POST 之前。
    const postIdx = calls.indexOf(post);
    const pres = calls
      .slice(mounted, postIdx)
      .filter((c) => c.url.includes("/api/effective-config") && !c.init?.method);
    expect(pres.length).toBeGreaterThan(0);
  });

  it("②成功显示「已创建版本 v4」与回包生效时间，本节不出现「立即生效」「已保存」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const line = mustText("edcfg-budget-limit-version");
    expect(line).toContain("已创建版本 v4");
    // 生效时间逐字来自回包 effectiveFrom（北京时间到分）。
    expect(line).toContain("2026-12-03 14:20");
    expect(line).toContain("生效时机未知");
    // 否定断言只判本节卡片块，不扫整页。
    const block = must(qid("edcfg-budget-limit"), "预算卡片");
    expect(block.textContent).not.toContain("立即生效");
    expect(block.textContent).not.toContain("已保存");
    expect(must(qid("edcfg-effect-budget"), "本节生效声明").getAttribute("data-effect")).toBe("versioned");
  });

  it("③400 非法形状：上游 code/message 逐字 + 请求编号上屏，无成功字样，POST 恰 1 次不自动重试", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls, () =>
      Promise.reject(
        new ApiError("budget.monthlyCostUsd must be a non-negative number", {
          status: 400,
          body: JSON.stringify({
            code: "employee.invalid_initial_version",
            message: "budget.monthlyCostUsd must be a non-negative number",
          }),
          url: "/agent-api/api/employee-versions",
          requestId: "rid-bv-400",
        }),
      ),
    );
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");
    for (let i = 0; i < 4; i += 1) await act(async () => {});

    const err = mustText("edcfg-budget-limit-error");
    expect(err).toContain("employee.invalid_initial_version");
    expect(err).toContain("budget.monthlyCostUsd must be a non-negative number");
    expect(err).toContain("rid-bv-400");
    // 零成功字样：成功节点不存在，本节没有「已创建版本」。
    expect(qid("edcfg-budget-limit-version")).toBeNull();
    expect(must(qid("edcfg-budget-limit"), "预算卡片").textContent).not.toContain("已创建版本");
    // 400 是语义拒绝：没有任何自动重试（POST 恰 1 次）。
    expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(1);
  });

  it("④无写入会话 / 缺员工编号：点保存零请求并给一行原因", async () => {
    // (a) 没有 CSRF cookie：点击不发任何请求。
    document.cookie = "console_csrf=; path=/; max-age=0";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    const before = calls.length;
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");
    expect(calls.length).toBe(before);
    expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(0);
    expect(mustText("edcfg-budget-limit-error")).toContain("需要登录");
    expect(qid("edcfg-budget-limit-version")).toBeNull();

    // (b) 缺员工编号（无路由参数的空 id 渲染）：同样零请求 + 原因行。
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls2: Call[] = [];
    serve(calls2);
    await openBudget("/detail?zone=config", <EmployeeDetailModulePage employeeId="" />);
    const before2 = calls2.length;
    await typeInto("edcfg-budget-limit-input", "50");
    await press("edcfg-budget-limit-save");
    expect(calls2.length).toBe(before2);
    expect(calls2.filter((c) => c.init?.method === "POST")).toHaveLength(0);
    const errNoId = mustText("edcfg-budget-limit-error");
    expect(errNoId).toContain("缺少员工编号");
    expect(errNoId).toContain("本条没有提交");
  });

  it("⑤成功后重新拉取生效配置（POST 之后有 effective-config GET），拉回前不做乐观更新", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve(calls);
    await openBudget(budgetEntry, page);
    await typeInto("edcfg-budget-limit-input", "250");
    await press("edcfg-budget-limit-save");

    const postIdx = calls.reduce((acc, c, i) => (c.init?.method === "POST" ? i : acc), -1);
    expect(postIdx).toBeGreaterThan(-1);
    const getsAfter = calls
      .slice(postIdx + 1)
      .filter((c) => c.url.includes("/api/effective-config") && !c.init?.method);
    expect(getsAfter.length).toBeGreaterThan(0);
    // 不做乐观更新：读口回包还是旧生效值（$10.00），屏上「当前」不提前变 $250.00；
    // 版本事实单独成行（v4 已创建），两者并存才是真相。
    expect(must(qid("edcfg-budget-limit-current"), "当前行").textContent).toBe("当前：$10.00");
    expect(mustText("edcfg-budget-limit-version")).toContain("已创建版本 v4");
  });
});
