// @vitest-environment jsdom
// 覆盖规格 Scenario: 上游返回空集合
// 覆盖规格 Scenario: 调整知识范围
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import type { ReactElement, ReactNode } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));

// @nous-research/ui ships .webp assets that node-sser vitest cannot load (no
// existing suite in this repo ever imported it — T12 included). Stub the four
// primitives with the DOM shapes the module relies on.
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
import { DEPT_UNLABELED_LABEL, FIELD_MISSING, departmentView } from "@/modules/employees/EmployeesModulePage";
import {
  APPROVAL_DENIED_BODY,
  APPROVAL_DENIED_TITLE,
  APPROVAL_EMPTY_SENTENCE,
  APPROVAL_FAILED_TITLE,
  APPROVAL_RETRY_LABEL,
} from "@/modules/approvals/stateCopy";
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
});

function mockApi(handler: (url: string) => Promise<unknown>) {
  vi.mocked(fetchJSON).mockImplementation(((url: string) => handler(url)) as never);
}

const silent502 = (url: string, requestId = "req-default") =>
  Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url, requestId }));
const missing = (url: string) =>
  Promise.reject(new ApiError("not found", { status: 404, body: "", url }));
const forbidden = (url: string) =>
  Promise.reject(new ApiError("forbidden", { status: 403, body: "", url }));

async function renderAt(element: ReactElement, entry: string) {
  await act(async () => {
    root.render(
      <MemoryRouter key={entry} initialEntries={[entry]}>
        <Routes>
          <Route path="/employees/:employeeId" element={element} />
        </Routes>
      </MemoryRouter>,
    );
  });
  // flush the fetch promise chain
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

const at = (zone?: string) =>
  `/employees/${encodeURIComponent(EMP)}${zone ? `?zone=${zone}` : ""}`;

const page = <EmployeeDetailModulePage employeeId={EMP} />;

function SearchProbe() {
  const loc = useLocation();
  useEffect(() => {
    document.body.setAttribute("data-r47-search", loc.search);
  }, [loc.search]);
  return null;
}

async function renderStack(r: Root, entries: string[], element: ReactNode) {
  await act(async () => {
    r.render(
      <MemoryRouter initialEntries={entries}>
        <Routes>
          <Route path="/employees/:employeeId" element={element} />
        </Routes>
        <SearchProbe />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

describe("EmployeeDetailModulePage — identity card (R45)", () => {
  const qid = (t: string) => container.querySelector(`[data-testid="${t}"]`);

  it("ed1-identity renders name/code/role/state/reports/created from the real detail body", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({
            id: EMP,
            name: "AgentOS 产品助理",
            title: "产品助理（数字员工 · Pilot）",
            lifecycleState: "active",
            ownerUserId: "1",
            createdAt: "2026-11-13T22:15:30Z",
            department: null,
            duty: null,
            asOf: "2026-11-20T07:00:00Z",
          })
        : silent502(url),
    );
    await renderAt(page, at());
    expect(qid("ed1-identity")).toBeTruthy();
    expect(qid("ed1-identity-name")?.textContent).toBe("AgentOS 产品助理");
    expect(qid("ed1-identity-code")?.textContent).toBe("emp_a3f1b2c4…");
    expect(qid("ed1-identity-code")?.getAttribute("title")).toBe(EMP);
    expect(qid("ed1-identity-role")?.textContent).toBe("产品助理（数字员工 · Pilot）");
    expect(qid("ed1-identity-state")?.textContent).toBe("在岗");
    expect(qid("ed1-identity-reports")?.textContent).toBe("—");
    expect(qid("ed1-identity-reports")?.getAttribute("title")).toContain("后台没有回传这位员工的汇报对象");
    expect(qid("ed1-identity-created")?.textContent).toBe("2026-11-14 06:15");
    expect(qid("ed1-identity")?.textContent).not.toContain(EMP); // 整段编号不上屏，只上 8 位短码
  });

  it("an answered reports-to becomes a real /employees link with the masked label", async () => {
    const MGR = "emp_BEEF000011112222333344AA";
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({ id: EMP, name: "小鲤", reportsTo: `employee:${MGR}`, reportsToName: "主管", lifecycleState: "active" })
        : silent502(url),
    );
    await renderAt(page, at());
    const link = qid("ed1-identity-reports")?.querySelector("a") as HTMLAnchorElement | null;
    expect(link).toBeTruthy();
    expect(link?.getAttribute("href")).toBe(`/employees/${MGR}`);
    expect(link?.textContent).toBe("主管 · BEEF0000");
    expect(link?.getAttribute("title")).toBe(`employee:${MGR}`);
  });

  it("unknown lifecycle reads 待核实 and every missing field dashes with a stated reason", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({ id: EMP, lifecycleState: "weird_state" })
        : silent502(url),
    );
    await renderAt(page, at());
    expect(qid("ed1-identity-state")?.textContent).toBe("待核实");
    expect(qid("ed1-identity-state")?.getAttribute("title")).toBe("原始值：weird_state");
    for (const id of ["name", "role", "created"]) {
      expect(qid(`ed1-identity-${id}`)?.textContent).toBe("该字段未返回");
      expect(qid(`ed1-identity-${id}`)?.getAttribute("title")).toContain("读口没有回传该字段");
    }
    // R68: 读口没有 requestId 键时，请求编号与列表预览同句口径。
    expect(qid("ed1-identity-rid")?.textContent).toContain("请求编号：该字段未返回");
    expect(container.textContent).not.toMatch(/\?\? 0|undefined|null/);
  });
});

describe("EmployeeDetailModulePage — overview", () => {
  it("loading: skeleton, no engineering text", async () => {
    mockApi(() => new Promise(() => {}));
    await renderAt(page, at());
    expect(container.querySelector('[data-testid="ed5-overview-loading"]')).toBeTruthy();
    expect(container.textContent).not.toMatch(/emp_|human:|undefined/);
  });

  it("ready from the employee detail endpoint: name · code, lifecycle badge", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({ name: "小鲤", title: "客服专员", lifecycleState: "active", ownerUserId: "human:kevin", updatedAt: "2026-11-18T02:30:00Z" })
        : silent502(url),
    );
    await renderAt(page, at());
    const card = container.querySelector('[data-testid="ed5-overview"]');
    expect(card?.textContent).toContain("小鲤 · A3F1B2C4");
    expect(card?.textContent).toContain("在岗");
    expect(card?.textContent).toContain("真人操作");
    expect(card?.textContent).toContain("2026-11-18 10:30");
    expect(card?.textContent).not.toContain(`emp_`);
    expect(card?.querySelector("dd")?.getAttribute("title")).toBe(EMP);
  });

  it("detail 404 falls back to the matrix row before declaring missing", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/`)
        ? missing(url)
        : url.includes("/api/matrix")
          ? Promise.resolve({ items: [{ name: "阿澜", lifecycleState: "paused", risk: "medium" }] })
          : silent502(url),
    );
    await renderAt(page, at());
    const card = container.querySelector('[data-testid="ed5-overview"]');
    expect(card?.textContent).toContain("阿澜");
    expect(card?.textContent).toContain("已暂停");
  });

  it("error carries the plain sentence, request id, and a retry", async () => {
    mockApi((url) => silent502(url, "req-77"));
    await renderAt(page, at());
    const err = container.querySelector('[data-testid="ed5-overview-error"]');
    expect(err?.textContent).toContain("请求编号：req-77");
    expect(err?.textContent).toContain("重试");
    expect(err?.textContent).not.toMatch(/HTTP 502|ApiError/);
  });

  it("empty overview: cause shown, never a blank pane", async () => {
    mockApi((url) => (url.includes("/api/employees/") ? Promise.resolve({}) : Promise.resolve({ items: [] })));
    await renderAt(page, at());
    const card = container.querySelector('[data-testid="ed5-overview-empty"]');
    expect(card?.textContent).toContain("还没找到这位员工的档案");
  });
});

describe("EmployeeDetailModulePage — 能力与技能节（配置竖栏 · reuse: /api/matrix）", () => {
  // 2026-11-26 收口：原「能力与权限」分区已并入配置竖栏的「能力与技能」节
  // (?zone=capability 别名直达)。读口仍是全量矩阵行 + 前端按 employeeId 匹配。
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);

  it("a missing skillCount reads — while a real empty refs set says 真 0 (never a fake number)", async () => {
    mockApi((url) =>
      url.includes("/api/matrix")
        ? Promise.resolve({ items: [{ employeeId: EMP, skillRefs: [] }] })
        : Promise.resolve({ items: [] }),
    );
    await renderAt(page, at("capability"));
    const card = container.querySelector('[data-testid="edcfg-cap"]');
    expect(card).toBeTruthy();
    // 缺 skillCount → 「—」，不回退成 0（缺失与真 0 必须可区分）。
    expect(qid("edcfg-cap-field-count")?.textContent).toBe("—");
    expect(qid("edcfg-cap-field-refs")?.textContent).toBe("0 项挂载（真 0）");
    expect(qid("edcfg-cap-field-refs")?.getAttribute("title")).toContain("skillRefs 为空集");
    expect(card?.textContent).not.toMatch(/技能数\s*0 项/);
    // 矩阵读口没有按员工过滤的能力：本页前端筛选，口径常驻。
    expect(qid("edcfg-cap-note")?.textContent).toContain("矩阵读口不支持按员工过滤，本页为前端筛选");
  });

  it("a matrix row for another employee is never borrowed (honest empty row state)", async () => {
    mockApi((url) =>
      url.includes("/api/matrix")
        ? Promise.resolve({ items: [{ employeeId: "emp_OTHER0001", skillCount: 9, skillRefs: ["skill_other"] }] })
        : Promise.resolve({ items: [] }),
    );
    await renderAt(page, at("capability"));
    const card = container.querySelector('[data-testid="edcfg-cap"]');
    expect(card?.textContent).toContain("矩阵里没有这位员工的行");
    expect(card?.textContent).not.toContain("skill_other");
  });

  it("403 → permission sentence, not a fake empty", async () => {
    mockApi((url) => forbidden(url));
    await renderAt(page, at("capability"));
    const denied = container.querySelector('[data-testid="edcfg-cap-denied"]');
    expect(denied?.textContent).toContain("这块数据还没接入，或你没有查看权限");
    expect(denied?.textContent).toContain("重试");
  });

  it("404 → honest not-connected state", async () => {
    mockApi((url) => missing(url));
    await renderAt(page, at("capability"));
    const denied = container.querySelector('[data-testid="edcfg-cap-denied"]');
    expect(denied?.textContent).toContain("还没接入");
  });

  // R56 P0: the overview catch paths must read the requestId from the real
  // error object (they used to reference a free variable `api`, throwing a
  // ReferenceError that left the state at loading as an unhandled rejection).
  it("R56: overview 403 catch carries the ApiError requestId into the denied state", async () => {
    mockApi((url) =>
      url.includes("/api/employees/")
        ? Promise.reject(new ApiError("forbidden", { status: 403, body: "", url, requestId: "req-r56-403" }))
        : Promise.resolve({}),
    );
    await renderAt(page, at("overview"));
    const denied = container.querySelector('[data-testid="ed5-overview-denied"]');
    expect(denied?.textContent).toContain("req-r56-403");
    expect(denied?.querySelector('[data-testid="req-copy"]')).toBeTruthy();
  });

  it("R56: overview 403 without a request id says so instead of inventing one", async () => {
    mockApi((url) => (url.includes("/api/employees/") ? forbidden(url) : Promise.resolve({})));
    await renderAt(page, at("overview"));
    const denied = container.querySelector('[data-testid="ed5-overview-denied"]');
    expect(denied?.textContent).toContain("本次请求没有带回编号");
  });
});

describe("EmployeeDetailModulePage — approvals / runs / audit", () => {
  it("approval rows link to the real approvals surface; raw task id stays in title", async () => {
    mockApi((url) =>
      url.includes("/api/approvals")
        ? Promise.resolve({
            items: [
              { taskId: "task_9F3A1B2C3D", status: "pending", title: "预算上调", createdAt: "2026-11-18T04:00:00Z", amountUsd: 300, requestedBy: { id: EMP } },
            ],
          })
        : Promise.resolve({}),
    );
    await renderAt(page, at("approvals"));
    const card = container.querySelector('[data-testid="ed5-approvals"]');
    // R89 起卡内第一个 a 是口径行的队列去处，行链按 testid 精确取。
    const link = card?.querySelector('[data-testid="ed8-appr-link-0"]');
    expect(link?.getAttribute("href")).toBe("/approvals?status=pending");
    expect(link?.getAttribute("title")).toBe("task_9F3A1B2C3D");
    expect(card?.textContent).not.toContain("task_9F3A1B2C3D");
    expect(card?.textContent).toContain("待处理");
    // R78: 缺更新时间→与队列同款「该字段未返回」（不回退提交时间）。
    expect(card?.textContent).toContain("该字段未返回");
  });

  it("runs: USD money, Beijing minute time, zero tokens stay 0", async () => {
    mockApi((url) =>
      url.includes("/api/runs")
        ? Promise.resolve({
            items: [{ runId: "run_X1Y2Z3", status: "completed", startedAt: "2026-11-18T16:30:00Z", costUsd: 2.5, totalTokens: 0 }],
          })
        : Promise.resolve({}),
    );
    await renderAt(page, at("runs"));
    const card = container.querySelector('[data-testid="ed5-runs"]');
    // R48: 每行真深链。R48b: href 走 /runs 页支持的 run 查询参数
    // （/runs/<id> 无路由=死链；活体实证 /runs?run=<id> 渲出该运行的 run5-detail）。
    expect(card?.querySelector("a")?.getAttribute("href")).toBe("/runs?run=run_X1Y2Z3");
    expect(card?.textContent).toContain("$2.50");
    expect(card?.textContent).toContain("2026-11-19 00:30");
    expect(card?.textContent).toContain("已完成");
    expect(card?.textContent).not.toContain("run_X1Y2Z3");
  });

  it("R48: runs rows carry real deep links, duration, and 0-vs-missing cost", async () => {
    mockApi((url) =>
      url.includes("/api/runs")
        ? Promise.resolve({
            items: [
              { runId: "rn_01M7D7421P5PA27TEXMT9YVDZ8", status: "completed", startedAt: "2026-11-14T14:24:28.752Z", endedAt: "2026-11-14T14:36:28.752Z", costUsd: 0, totalTokens: 120 },
              { runId: "rn_02AAAA1111BBBB2222CCCC3333", status: "teleporting", startedAt: "2026-11-15T01:00:00Z", endedAt: null, totalTokens: 0 },
            ],
          })
        : Promise.resolve({}),
    );
    await renderAt(page, at("runs"));
    const card = container.querySelector('[data-testid="ed5-runs"]');
    expect(card?.querySelector("a")?.getAttribute("href")).toBe("/runs?run=rn_01M7D7421P5PA27TEXMT9YVDZ8");
    const text = must(card, "文本节点").textContent;
    expect(text).toContain("12 分钟");
    // 真 0 与缺失可区分：$0.00 有金额，null 走「—」。
    expect(text).toContain("$0.00");
    expect(text).toContain("待核实");
    expect(text).not.toContain("teleporting");
    expect(text).not.toContain("rn_01M7");
    expect(text).toContain("01M7D742");
    expect(card?.querySelector('[data-testid="ed7-runs-duration-1"]')?.getAttribute("title")).toContain("还没有结束");
    // 查询腿带 employeeId（活体实证真过滤：13 行/0 行差集）。
    const runUrl = vi.mocked(fetchJSON).mock.calls.map((c) => String(c[0])).find((u) => u.includes("/api/runs"));
    expect(runUrl).toContain("employeeId=");
  });

  it("audit: actor codes are masked, action verbs become words", async () => {
    mockApi((url) =>
      url.includes("/api/audit")
        ? Promise.resolve({
            items: [{ createdAt: "2026-11-18T01:00:00Z", actor: "emp_B2C4D6E8F0", action: "budget.update", detail: "上调预算" }],
          })
        : Promise.resolve({}),
    );
    // 证据区左竖栏把「审计」单列：?zone=audit 直达该节（证据区默认落在审批）。
    await renderAt(page, at("audit"));
    const card = container.querySelector('[data-testid="ed5-audit"]');
    expect(card?.textContent).toContain("预算调整");
    expect(card?.textContent).toContain("B2C4D6E8");
    expect(card?.textContent).not.toContain("emp_B2C4D6E8F0");
    expect(card?.querySelector('[title="emp_B2C4D6E8F0"]')).toBeTruthy();
  });

  it("R32: audit rows from the real events shape state outcome, system actor and a copyable request id slot", async () => {
    mockApi((url) =>
      url.includes("/api/audit")
        ? Promise.resolve({
            events: [
              {
                eventId: "ev_EED6C34F4CB140EABD674C42A0",
                occurredAt: "2026-11-16T14:46:56.464Z",
                actor: { type: "system", id: "employee-api" },
                action: "budget.ledger_ensured",
                outcome: "success",
              },
            ],
          })
        : Promise.resolve({}),
    );
    await renderAt(page, at("audit"));
    const card = container.querySelector('[data-testid="ed5-audit"]');
    expect(card?.querySelector('[data-testid="ed5-zone-audit-row"]')).toBeTruthy();
    expect(card?.textContent).toContain("2026-11-16 22:46");
    expect(card?.textContent).toContain("系统操作");
    expect(card?.textContent).toContain("成功");
    expect(card?.textContent).toContain("这条记录未携带编号");
    expect(card?.textContent).not.toMatch(/emp_[0-9A-Fa-f]{8,}|human:/);
  });

  it("approvals empty names the reason", async () => {
    mockApi(() => Promise.resolve({ items: [] }));
    await renderAt(page, at("approvals"));
    const card = container.querySelector('[data-testid="ed5-approvals-empty"]');
    // R93: 空集主句与队列 apv-state 单点同值（该条件下无审批），
    // hint 保留本区范围说明；11px 口径行在有行/空集两种态都常驻。
    expect(card?.textContent).toContain(APPROVAL_EMPTY_SENTENCE);
    expect(card?.textContent).toContain("聚合为空集");
    const note = container.querySelector('[data-testid="ed8-appr-note"]');
    expect(note?.textContent).toContain("服务端未按员工过滤，本页为前端筛选");
  });
});

describe("EmployeeDetailModulePage — approvals zone R49", () => {
  it("reads the honest aggregate (no fake employee filter) and renders the four-column spec", async () => {
    const urls: string[] = [];
    mockApi((url) => {
      urls.push(url);
      if (url.includes("/api/approvals")) {
        return Promise.resolve({
          items: [
            { approvalId: "apr_R49A", status: "expired", riskLevel: "high", updatedAt: "2026-11-19T02:30:00Z", title: "密钥轮换", requestedBy: { id: EMP } },
            { approvalId: "ap_R49B", status: "weird_state", riskLevel: "purple", requestedBy: { id: EMP } },
          ],
        });
      }
      return Promise.resolve({});
    });
    await renderAt(page, at("approvals"));
    const calls = urls.filter((u) => u.includes("/api/approvals"));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("status=all");
    expect(calls[0]).toContain("limit=200");
    expect(calls[0]).not.toContain("employeeId");
    const note = container.querySelector('[data-testid="ed8-appr-note"]');
    expect(note?.textContent).toContain("服务端未按员工过滤，本页为前端筛选");
    expect(note?.getAttribute("title")).toContain("requestedBy");
    const card = container.querySelector('[data-testid="ed5-approvals"]');
    expect(container.querySelector('[data-testid="ed8-appr-title-0"]')?.textContent).toBe("密钥轮换");
    expect(container.querySelector('[data-testid="ed8-appr-risk-0"]')?.textContent).toBe("高风险");
    expect(container.querySelector('[data-testid="ed8-appr-time-0"]')?.getAttribute("title")).toContain("2026-11-19 10:30:00（北京时间）");
    const link0 = container.querySelector('[data-testid="ed8-appr-link-0"]') as HTMLAnchorElement;
    expect(link0?.getAttribute("href")).toBe("/approvals?status=expired");
    expect(container.querySelector('[data-testid="ed8-appr-status-1"]')?.textContent).toBe("状态未识别");
    const risk1 = container.querySelector('[data-testid="ed8-appr-risk-1"]');
    expect(risk1?.textContent).toBe("未标注风险");
    expect(risk1?.getAttribute("title")).toContain("purple");
    expect(container.querySelector('[data-testid="ed8-appr-time-1"]')?.textContent).toBe("该字段未返回");
    expect(container.querySelector('[data-testid="ed8-appr-time-1"]')?.getAttribute("title")).toContain("不补当前时间");
    expect(card?.textContent).not.toContain("apr_R49A");
    expect(card?.textContent).not.toContain("ap_R49B");
    expect(card?.textContent).not.toContain("apr_");
    expect(card?.textContent).not.toContain("human:");
  });
});

describe("EmployeeDetailModulePage — sessions zone R52", () => {
  it("reads the employee-scoped list and renders code/channel/count/activity honestly", async () => {
    const urls: string[] = [];
    mockApi((url) => {
      urls.push(url);
      if (url.includes("/api/console-sessions")) {
        return Promise.resolve({
          items: [
            { sessionId: "cs_AAAA1111BBBB2222CCCC", channel: "feishu", messageCount: 7, updatedAt: "2026-11-19T02:30:00Z" },
            { session_id: "cs_DDDD3333EEEE4444", status: "open" },
          ],
        });
      }
      return Promise.resolve({});
    });
    await renderAt(page, at("sessions"));
    const calls = urls.filter((u) => u.includes("/api/console-sessions"));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain(`employeeId=${encodeURIComponent(EMP)}`);
    expect(calls[0]).toContain("limit=20");
    const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
    expect(qid("ed9-sessions")).toBeTruthy();
    const link0 = qid("ed9-sessions-link-0") as HTMLAnchorElement;
    expect(link0?.getAttribute("href")).toBe("/chat");
    expect(link0?.getAttribute("title")).toBe("cs_AAAA1111BBBB2222CCCC");
    expect(link0.textContent).toContain("会话 · AAAA1111");
    expect(qid("ed9-sessions-channel-0")?.textContent).toBe("飞书");
    expect(qid("ed9-sessions-count-0")?.textContent).toBe("7 条");
    expect(qid("ed9-sessions-time-0")?.textContent).toBe("2026-11-19 10:30");
    // 缺渠道=「—」+原因；缺计数=「—」+原因；无时间=「—」。
    expect(qid("ed9-sessions-channel-1")?.textContent).toBe("—");
    expect(qid("ed9-sessions-channel-1")?.getAttribute("title")).toContain("没有回传");
    expect(qid("ed9-sessions-count-1")?.textContent).toBe("—");
    expect(qid("ed9-sessions-time-1")?.textContent).toBe("—");
    expect(container.textContent).not.toContain("cs_AAAA1111BBBB2222CCCC");
    expect(container.querySelector("[data-chat-host]")).toBeNull();
  });

  it("empty answers with the stated real zero, not a failure", async () => {
    mockApi((url) =>
      url.includes("/api/console-sessions")
        ? Promise.resolve({ items: [] })
        : Promise.resolve({}),
    );
    await renderAt(page, at("sessions"));
    const empty = container.querySelector('[data-testid="ed9-sessions-empty"]');
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain("该员工暂无可查会话");
    expect(empty?.textContent).toContain("真实空集");
  });
});

describe("EmployeeDetailModulePage — shell zone spelling (收口后)", () => {
  it("no in-module segment row and no tab role: the five shell zones each land on real content", async () => {
    mockApi(() => Promise.resolve({ items: [] }));
    // 2026-11-26 收口：模块内「分区/小节」两排导航全部删除；唯一导航是外壳
    // zone 条。模块内必须 0 条 tablist / tab / data-zone 行。
    await renderAt(page, at("config"));
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(container.querySelector('[data-testid="ed5-tabs"]')).toBeNull();
    expect(container.querySelectorAll("[data-zone]")).toHaveLength(0);
    expect(container.querySelector('[data-testid="ed5-module"]')).toBeTruthy();

    // 五格各自有真内容（用页面根节点判，不看导航）。
    const panels: Array<[string, string]> = [
      ["workbench", "ed5-overview-wrap"],
      ["config", "edcfg-rail"],
      ["tasks", "ed5-zone-tasks-empty"],
      ["runs", "ed5-zone-runs-wrap"],
      ["evidence", "edevi-rail"],
    ];
    for (const [zone, testid] of panels) {
      await renderAt(page, at(zone));
      expect(container.querySelector(`[data-testid="${testid}"]`), `${zone} → ${testid}`).toBeTruthy();
      expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(0);
      expect(container.querySelectorAll("[data-zone]")).toHaveLength(0);
    }
  });

  it("legacy spellings resolve: capability→配置·能力节, tasklist→任务, usage→运行, audit→证据·审计, chat→工作台", async () => {
    mockApi(() => Promise.resolve({ items: [] }));

    await renderAt(page, at("capability"));
    expect(container.querySelector('[data-testid="edcfg-rail-item-capability"]')?.getAttribute("aria-current")).toBe("true");
    expect(container.querySelector('[data-testid="edcfg-cap"]')).toBeTruthy();

    await renderAt(page, at("tasklist"));
    expect(container.querySelector('[data-testid="ed5-zone-tasks-empty"]')).toBeTruthy();

    await renderAt(page, at("usage"));
    expect(container.querySelector('[data-testid="ed5-zone-runs-wrap"]')).toBeTruthy();

    await renderAt(page, at("audit"));
    expect(container.querySelector('[data-testid="edevi-rail-item-audit"]')?.getAttribute("aria-current")).toBe("true");
    expect(container.querySelector('[data-testid="ed5-audit-empty"]')).toBeTruthy();

    await renderAt(page, at("chat"));
    expect(container.querySelector('[data-testid="ed5-overview-wrap"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ed9-sessions"]')).toBeNull();
  });

  it("renders the capability panel for ?zone=capability and the approvals panel for ?zone=approvals", async () => {
    mockApi((url) =>
      url.includes("/api/matrix")
        ? Promise.resolve({ items: [{ employeeId: EMP, skillCount: 2, skillRefs: ["skill_query", "skill_call"] }] })
        : url.includes("/api/approvals")
          ? Promise.resolve({ items: [{ taskId: "task_1", status: "pending", title: "预算上调", requestedBy: { id: EMP } }] })
          : Promise.resolve({ items: [] }),
    );
    await renderAt(page, at("capability"));
    expect(container.querySelector('[data-testid="edcfg-cap"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="edcfg-cap-field-refs"]')?.textContent).toContain("skill_query");
    await renderAt(page, at("approvals"));
    expect(container.querySelector('[data-testid="ed5-approvals"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ed5-approvals"]')?.textContent).toContain("预算上调");
  });

});

describe("EmployeeDetailModulePage — R28 not-found honesty", () => {
  const GHOST = "emp_000000000000000000000000";
  const ghostPage = <EmployeeDetailModulePage employeeId={GHOST} />;

  it("404 for an unknown id falls back to matrix, and a borrowed row is refused with an honest not-found card", async () => {
    mockApi((url) => {
      if (url.includes("/api/employees/")) {
        return Promise.reject(new ApiError("gone", { status: 404, body: "", url, requestId: "nf-rid-1" }));
      }
      if (url.includes("/api/matrix")) {
        return Promise.resolve({ items: [{ employeeId: "emp_OTHER9999AA", name: "别的人", lifecycle: "active", monthlyCostUsd: 10 }] });
      }
      return Promise.resolve({ items: [] });
    });
    await renderAt(ghostPage, `/employees/${GHOST}`);
    const card = container.querySelector('[data-testid="ed5-overview-notfound"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain("员工不存在或无权查看");
    expect(card?.textContent).toContain("nf-rid-1");
    expect(container.textContent).not.toContain("别的人");
    expect(container.textContent).not.toContain("$10.00");
  });

  it("a 200 detail body that is NOT this employee is refused, never rendered", async () => {
    mockApi((url) => {
      if (url.includes("/api/employees/")) {
        return Promise.resolve({ employeeId: "emp_OTHER9999AA", name: "别的人", lifecycleState: "active", monthlyBudgetUsd: 10 });
      }
      return Promise.resolve({ items: [] });
    });
    await renderAt(ghostPage, `/employees/${GHOST}`);
    const card = container.querySelector('[data-testid="ed5-overview-notfound"]');
    expect(card).toBeTruthy();
    expect(container.textContent).not.toContain("别的人");
    expect(container.textContent).not.toContain("$10.00");
  });

  it("a real employee whose detail route 404s still falls back to its own matrix row", async () => {
    mockApi((url) => {
      if (url.includes("/api/employees/")) {
        return Promise.reject(new ApiError("route missing", { status: 404, body: "", url, requestId: "fb-rid-2" }));
      }
      if (url.includes("/api/matrix")) {
        return Promise.resolve({ items: [{ employeeId: EMP, name: "小鲤", lifecycle: "active" }] });
      }
      return Promise.resolve({ items: [] });
    });
    await renderAt(page, at());
    expect(container.querySelector('[data-testid="ed5-overview"]')).toBeTruthy();
    expect(container.textContent).toContain("小鲤");
    expect(container.textContent).not.toContain("员工不存在");
  });

  // ---- R35 · PRD 聊天区：真数据或诚实未接入（只读摘要，禁第二 chat host） ----

  it("sessions zone: real session rows render title/BJT minute/count/plain status", async () => {
    // 2026-11-26 收口：原「对话区」并入证据区左竖栏的「会话」节
    // （?zone=sessions 直达）；本区仍是只读摘要，不是宿主、零写入口。
    mockApi((url) => {
      if (url.includes("console-sessions")) {
        return Promise.resolve({
          items: [
            { sessionId: "sess_7C1D2E3F", title: "周报讨论", updatedAt: "2026-11-18T02:00:00Z", messageCount: 12, status: "active" },
            { sessionId: "sess_9A8B", status: "archived" },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });
    await renderAt(<EmployeeDetailModulePage />, `/employees/${EMP}?zone=sessions`);
    expect(container.querySelector('[data-testid="ed9-sessions"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="ed9-sessions-row-0"], [data-testid="ed9-sessions-row-1"]')).toHaveLength(2);
    const text = container.textContent ?? "";
    expect(text).toContain("周报讨论");
    expect(text).toContain("2026-11-18 10:00");
    expect(text).toContain("12 条");
    expect(text).toContain("进行中");
    expect(text).toContain("已结束");
    expect(text).not.toContain("sess_9A8B");
    // ②本区不是宿主、不是消息流、零写入口
    expect(container.querySelector("[data-chat-host]")).toBeNull();
    expect(text).not.toContain("发送");
  });

  it("sessions zone: an empty server answer states the real empty set with the reason", async () => {
    mockApi((url) => Promise.resolve(url.includes("console-sessions") ? { items: [] } : { items: [] }));
    await renderAt(<EmployeeDetailModulePage />, `/employees/${EMP}?zone=sessions`);
    const empty = container.querySelector('[data-testid="ed9-sessions-empty"]');
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain("该员工暂无可查会话");
    expect(empty?.textContent).toContain("真实空集");
    expect(container.textContent).not.toContain("会话摘要为空（bug");
  });

  it("sessions zone: error keeps plain copy with a copyable rid and retry", async () => {
    mockApi((url) => (url.includes("console-sessions") ? silent502(url, "req-chat-1") : Promise.resolve({ items: [] })));
    await renderAt(<EmployeeDetailModulePage />, `/employees/${EMP}?zone=sessions`);
    const err = container.querySelector('[data-testid="ed9-sessions-error"]');
    expect(err).toBeTruthy();
    expect(container.textContent).toContain("请求编号：req-chat-1");
    expect(container.querySelector('[data-testid="req-copy"]')).toBeTruthy();
    expect(container.textContent).toContain("重试");
  });

  it("sessions zone: 403 and 404 share one denied body and echo no path", async () => {
    let first: string | null = null;
    for (const fail of [forbidden, missing]) {
      mockApi((url) => (url.includes("console-sessions") ? fail(url) : Promise.resolve({ items: [] })));
      await renderAt(<EmployeeDetailModulePage />, `/employees/${EMP}?zone=sessions`);
      const denied = container.querySelector('[data-testid="ed9-sessions-denied"]');
      expect(denied).toBeTruthy();
      expect(denied?.textContent).toContain("这块数据还没接入，或你没有查看权限");
      expect(container.textContent).not.toContain("console-sessions");
      if (first === null) first = must(denied, "文本节点").textContent;
      else expect(denied?.textContent).toBe(first);
    }
  });
});

describe("EmployeeDetailModulePage — tasks zone (R43)", () => {
  it("queries by real assignee and renders title link, 待核实 status, priority words, BJT minute", async () => {
    const urls: string[] = [];
    mockApi((url) => {
      urls.push(url);
      if (url.includes("/api/tasks")) {
        return Promise.resolve({
          items: [
            { taskId: "tk_0762C4D5", title: "周报合并", status: "open", priority: "high", updatedAt: "2026-11-18T02:00:00Z" },
            { taskId: "tk_1B4EA3C9", status: "reviewing", priority: "normal", updatedAt: "2026-11-17T01:30:00Z" },
          ],
        });
      }
      return Promise.resolve({});
    });
    await renderAt(page, at("tasks"));
    const call = urls.find((u) => u.includes("/api/tasks"));
    expect(call).toContain("assignee=employee%3A" + EMP);
    expect(call).toContain("status=all");
    const link = container.querySelector('[data-testid="ed5-zone-tasks-name-tk_0762C4D5"]');
    expect(link?.getAttribute("href")).toBe("/tasks/tk_0762C4D5");
    expect(link?.textContent).toBe("周报合并");
    expect(link?.getAttribute("title")).toBe("tk_0762C4D5");
    // 这份清单本身就是按 assignee=employee:<工号> 过滤出来的：夹具行没带 assignee，
    // 也只能是「已指派」，不能因为缺字段把已指派的任务说成「待分配」（用户投诉的根因）。
    expect(container.textContent).toContain("已指派");
    expect(container.textContent).not.toContain("待分配");
    expect(container.textContent).toContain("待核实");
    expect(container.textContent).toContain("高优先级");
    expect(container.textContent).toContain("2026-11-18 10:00");
    expect(container.textContent).toContain("2026-11-17 09:30");
    // untitled row falls back to a masked code, never a bare tk_ id
    expect(container.querySelector('[data-testid="ed5-zone-tasks-name-tk_1B4EA3C9"]')?.textContent).toBe("任务 · 1B4EA3C9");
    expect(container.querySelector('[data-testid="ed5-zone-tasks-list"]')).toBeTruthy();
  });

  it("an empty server answer states 该员工暂无任务 with the filter note", async () => {
    mockApi((url) => (url.includes("/api/tasks") ? Promise.resolve({ items: [] }) : Promise.resolve({})));
    await renderAt(page, at("tasks"));
    const card = container.querySelector('[data-testid="ed5-zone-tasks-empty"]');
    expect(card?.textContent).toContain("该员工暂无任务");
    expect(card?.textContent).toContain("不放宽筛选");
    expect(container.querySelector('[data-testid="ed5-zone-tasks"]')).toBeNull();
  });

  it("task error keeps plain copy with a copyable rid and retry; 403 and 404 share one body", async () => {
    mockApi((url) =>
      url.includes("/api/tasks")
        ? Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url, requestId: "req-tsk-43" }))
        : Promise.resolve({}),
    );
    await renderAt(page, at("tasks"));
    const card = container.querySelector('[data-testid="ed5-zone-tasks-error"]');
    expect(card?.textContent).toContain("任务没能加载出来");
    expect(card?.textContent).toContain("请求编号：req-tsk-43");
    expect(card?.querySelector('[data-testid="req-copy"]')).toBeTruthy();
    expect(Array.from(card?.querySelectorAll("button") ?? []).some((b) => b.textContent?.includes("重试"))).toBe(true);
  });

  it("task zone 403 and 404 share one denied body with no path echo", async () => {
    mockApi((url) => (url.includes("/api/tasks") ? forbidden(url) : Promise.resolve({})));
    await renderAt(page, at("tasks"));
    const denied403 = container.querySelector('[data-testid="ed5-zone-tasks-denied"]')?.textContent;
    expect(denied403).toBeTruthy();
    expect(denied403).toContain("任务");
    expect(denied403).not.toContain("api/tasks");
    act(() => root.unmount());
    root = createRoot(container);
    mockApi((url) => (url.includes("/api/tasks") ? missing(url) : Promise.resolve({})));
    await renderAt(page, at("tasks"));
    const denied404 = container.querySelector('[data-testid="ed5-zone-tasks-denied"]')?.textContent;
    expect(denied404).toBe(denied403);
  });
});

describe("R47 cross-zone consistency (edx-*)", () => {
  const qq = (t: string) => container.querySelector(`[data-testid="${t}"]`);

  it("edx-back uses real history, keeping the list filter query on the way back", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({ id: EMP, name: "小鲤", lifecycleState: "active", createdAt: "2026-11-13T22:15:30Z" })
        : Promise.resolve({}),
    );
    document.body.removeAttribute("data-r47-search");
    await renderStack(root, ["/employees?q=%E5%B0%8F%E9%B2%A4&lifecycle=active", at()], page);
    expect(qq("edx-back")).toBeTruthy();
    const back = qq("edx-back") as HTMLButtonElement;
    await act(async () => {
      back.click();
    });
    await act(async () => {});
    expect(document.body.getAttribute("data-r47-search")).toBe("?q=%E5%B0%8F%E9%B2%A4&lifecycle=active");
  });

  it("denied zones carry the request id with a copy control that round-trips", async () => {
    mockApi((url) => {
      if (url.includes("/api/tasks?")) {
        return Promise.reject(
          new ApiError("forbidden", { status: 403, body: "", url, requestId: "req-d-1" }),
        );
      }
      if (url.includes(`/api/employees/${encodeURIComponent(EMP)}`)) {
        return Promise.resolve({ id: EMP, name: "小鲤", lifecycleState: "active" });
      }
      return Promise.resolve({});
    });
    let copied: string | null = null;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (t: string) => { copied = t; return Promise.resolve(); } },
    });
    await renderAt(page, at("tasks"));
    const card = qq("ed5-zone-tasks-denied");
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain("req-d-1");
    const copy = qq("req-copy") as HTMLButtonElement;
    expect(copy).toBeTruthy();
    await act(async () => {
      copy.click();
    });
    expect(copied).toBe("req-d-1");
    expect(document.body.textContent).toContain("已复制");
  });

  it("edx-back sits on the default zone without breaking existing families", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({ id: EMP, name: "小鲤", lifecycleState: "active" })
        : Promise.resolve({}),
    );
    await renderAt(page, at());
    expect(qq("edx-back")).toBeTruthy();
    expect(qq("ed1-identity-name")?.textContent).toContain("小鲤");
  });
});

describe("EmployeeDetailModulePage — zone nav (R51 → 收口后)", () => {
  it("the five shell zones are addressable by ?zone= and the module owns no nav link of its own", async () => {
    mockApi((url) =>
      url.includes("/api/tasks")
        ? Promise.resolve({ items: [{ taskId: "tk_A1", title: "周报合并", status: "open" }] })
        : Promise.resolve({ items: [] }),
    );
    await renderAt(page, at("tasks"));
    expect(container.querySelector('[data-testid="ed5-module"]')).toBeTruthy();
    // 收口契约：模块内不再自己画一排分区链接（导航归外壳 zone 条）。
    expect(container.querySelectorAll('a[href*="?zone="]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(0);
    // 五格各自可达：每格渲出自己的真内容根节点。
    const reachable: Array<[string, string]> = [
      ["workbench", "ed5-overview-wrap"],
      ["config", "edcfg-rail"],
      ["tasks", "ed5-zone-tasks"],
      ["runs", "ed5-zone-runs-wrap"],
      ["evidence", "edevi-rail"],
    ];
    for (const [zone, testid] of reachable) {
      await renderAt(page, at(zone));
      expect(container.querySelector(`[data-testid="${testid}"]`), `${zone} → ${testid}`).toBeTruthy();
    }
  });

  it("entering a zone fetches only that zone's data — measured request counts", async () => {
    const urls: string[] = [];
    mockApi((url) => {
      urls.push(url);
      return Promise.resolve({ items: [] });
    });
    await renderAt(page, at("runs"));
    const runsCalls = urls.filter((u) => u.includes("/api/runs?"));
    expect(runsCalls).toHaveLength(1);
    expect(runsCalls[0]).toContain("employeeId=");
    expect(urls.some((u) => u.includes("/api/tasks"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/approvals"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/audit"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/console-sessions"))).toBe(false);
    // 任务区同理：只打任务腿，不打运行腿。
    urls.length = 0;
    await renderAt(page, at("tasks"));
    expect(urls.filter((u) => u.includes("/api/tasks"))).toHaveLength(1);
    expect(urls.some((u) => u.includes("/api/runs"))).toBe(false);
    expect(container.querySelector('[data-testid="ed5-zone-tasks-empty"]')).toBeTruthy();
  });
});

describe("EmployeeDetailModulePage — usage zone R57", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const usageApi = (
    day: unknown,
    month: unknown,
    statsDay: unknown,
    statsMonth: unknown,
    urls: string[] = [],
  ) =>
    mockApi((url) => {
      urls.push(url);
      if (url.includes("periodKind=day")) return Promise.resolve(day);
      if (url.includes("periodKind=month")) return Promise.resolve(month);
      if (url.includes("/api/run-stats")) {
        const from = Date.parse(decodeURIComponent(url.split("from=")[1].split("&")[0]));
        const to = Date.parse(decodeURIComponent(url.split("to=")[1].split("&")[0]));
        return Promise.resolve(to - from === 86400000 ? statsDay : statsMonth);
      }
      return Promise.resolve({});
    });

  it("sends exactly three whitelisted queries and renders ledger/stats/asOf honestly", async () => {
    const urls: string[] = [];
    usageApi(
      { items: [], missingEmployeeIds: [EMP], asOf: "2026-11-19T23:58:08Z", asOfSource: "bff-read-time" },
      { items: [{ employeeId: EMP, period: "2026-11", costUsd: 0.12119800000000001 }], asOf: "2026-11-19T23:58:08Z", asOfSource: "bff-read-time" },
      { totals: {}, asOf: "2026-11-19T23:58:08Z" },
      { totals: { runs: 13 }, asOf: "2026-11-19T23:58:08Z" },
      urls,
    );
    await renderAt(page, at("usage"));
    const usageCalls = urls.filter((u) => u.includes("/api/budget-usage") || u.includes("/api/run-stats"));
    expect(usageCalls).toHaveLength(4);
    for (const u of usageCalls) expect(u).toContain(`employeeId=${encodeURIComponent(EMP)}`);
    expect(usageCalls.some((u) => u.includes("periodKind=day") && u.includes("period="))).toBe(true);
    expect(usageCalls.some((u) => u.includes("periodKind=month"))).toBe(true);
    expect(usageCalls.some((u) => u.includes("/api/run-stats") && u.includes("bucket=day"))).toBe(true);
    expect(qid("ed10-usage")).toBeTruthy();
    expect(qid("ed10-usage-runs-month")?.textContent).toBe("13");
    expect(qid("ed10-usage-cost-month")?.textContent).toBe("$0.12");
    expect(qid("ed10-usage-cost-month")?.getAttribute("title")).toContain("实扣金额");
    expect(qid("ed10-usage-asof-month")?.textContent).toBe("2026-11-20 07:58");
    expect(qid("ed10-usage-asof-month")?.getAttribute("title")).toContain("bff-read-time");
    // 今日：账本缺行 + 今日窗合计缺值 → 都是缺值，不作 0。
    expect(qid("ed10-usage-runs-day")?.textContent).toBe("—");
    expect(qid("ed10-usage-runs-day")?.getAttribute("title")).toContain("不作 0");
    expect(qid("ed10-usage-cost-day")?.textContent).toBe("—");
    expect(qid("ed10-usage-cost-day")?.getAttribute("title")).toContain("账本在该日没有这位员工的行");
    expect(container.textContent).not.toContain("0.121198");
  });

  it("keeps a real zero distinct from a missing value", async () => {
    usageApi(
      { items: [], missingEmployeeIds: [EMP], asOf: null },
      { items: [{ employeeId: EMP, period: "2026-11", costUsd: 0 }], asOf: null },
      { totals: { runs: 0 }, asOf: null },
      { totals: { runs: 0 }, asOf: null },
    );
    await renderAt(page, at("usage"));
    expect(qid("ed10-usage")).toBeTruthy();
    expect(qid("ed10-usage-cost-month")?.textContent).toBe("$0.00");
    expect(qid("ed10-usage-runs-month")?.textContent).toBe("0");
    expect(qid("ed10-usage-asof-month")?.textContent).toBe("—");
    expect(qid("ed10-usage-asof-month")?.getAttribute("title")).toContain("本机时钟");
  });

  it("empty ledger plus a real zero in stats is stated as an empty answer", async () => {
    usageApi(
      { items: [], missingEmployeeIds: [EMP] },
      { items: [], missingEmployeeIds: [EMP] },
      { totals: { runs: 0 } },
      { totals: { runs: 0 } },
    );
    await renderAt(page, at("usage"));
    const empty = qid("ed10-usage-empty");
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain("该员工暂无成本记录");
    expect(empty?.textContent).toContain("真实回答");
  });

  it("error keeps the plain sentence, a copyable request id and a retry", async () => {
    mockApi((url) =>
      url.includes("/api/budget-usage") || url.includes("/api/run-stats")
        ? Promise.reject(new ApiError("服务暂时不可用。", { status: 500, body: "", url, requestId: "req-r57-500" }))
        : Promise.resolve({}),
    );
    await renderAt(page, at("usage"));
    expect(qid("ed10-usage-error")?.textContent).toContain("请求编号：req-r57-500");
    expect(qid("req-copy")).toBeTruthy();
    expect(container.textContent).toContain("重试");
  });

  it("403 and 404 share one denied body without leaking the path", async () => {
    mockApi((url) =>
      url.includes("/api/budget-usage") || url.includes("/api/run-stats")
        ? Promise.reject(new ApiError("forbidden", { status: 403, body: "", url, requestId: "req-r57-403" }))
        : Promise.resolve({}),
    );
    await renderAt(page, at("usage"));
    const denied = qid("ed10-usage-denied");
    expect(denied).toBeTruthy();
    expect(denied?.textContent).toContain("这块数据还没接入");
    expect(denied?.textContent).not.toContain("budget-usage");
    expect(qid("req-copy")).toBeTruthy();
  });

  it("404 denied renders the same body as 403", async () => {
    mockApi((url) =>
      url.includes("/api/budget-usage") || url.includes("/api/run-stats")
        ? Promise.reject(new ApiError("not found", { status: 404, body: "", url }))
        : Promise.resolve({}),
    );
    await renderAt(page, at("usage"));
    const denied = qid("ed10-usage-denied");
    expect(denied).toBeTruthy();
    expect(denied?.textContent).toContain("这块数据还没接入");
  });

  it("R45-P0: run-stats from/to are full ISO-8601 timestamps, never YYYY-MM", async () => {
    const urls: string[] = [];
    usageApi({ items: [] }, { items: [] }, {}, {}, urls);
    await renderAt(page, at("usage"));
    const stats = urls.filter((u) => u.includes("/api/run-stats"));
    expect(stats).toHaveLength(2);
    for (const u of stats) {
      const from = u.split("from=")[1].split("&")[0];
      const to = u.split("to=")[1].split("&")[0];
      expect(from).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);
      expect(to).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);
      expect(u).not.toMatch(/from=\d{4}-\d{2}&/);
    }
    const dayLeg = stats.find((u) => Date.parse(decodeURIComponent(u.split("to=")[1].split("&")[0])) - Date.parse(decodeURIComponent(u.split("from=")[1].split("&")[0])) === 86400000);
    expect(dayLeg).toBeTruthy();
  });

  it("R45-P0: December rolls the month window into next January (boundary)", async () => {
    // BJT 2027-01-01 04:00 (= UTC 2026-12-31 20:00): the day window is
    // 2027-01-01, the month window must be 2027-01-01 .. 2027-02-01.
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 31, 20, 0, 0));
    const urls: string[] = [];
    usageApi({ items: [] }, { items: [] }, {}, {}, urls);
    await renderAt(page, at("usage"));
    const stats = urls.filter((u) => u.includes("/api/run-stats"));
    const monthLeg = stats.find((u) => Date.parse(decodeURIComponent(u.split("to=")[1].split("&")[0])) - Date.parse(decodeURIComponent(u.split("from=")[1].split("&")[0])) !== 86400000);
    expect(monthLeg).toBeTruthy();
    expect(monthLeg).toContain("from=2027-01-01T00:00:00.000Z");
    expect(monthLeg).toContain("to=2027-02-01T00:00:00.000Z");
  });
});

describe("R68 preview↔identity parity (edx-parity)", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  it("a full record reads the same words on the identity card as the list preview uses", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve({
            id: EMP,
            name: "小鲤",
            title: "内容编辑",
            lifecycleState: "weird_state",
            updatedAt: "2026-11-17T05:52:48.030Z",
            createdAt: "2026-11-14T02:15:00Z",
          })
        : silent502(url),
    );
    await renderAt(page, at());
    expect(qid("ed1-identity-name")?.textContent).toBe("小鲤");
    expect(qid("ed1-identity-code")?.textContent).toBe("emp_a3f1b2c4…"); // 与行内预览同形制
    expect(qid("ed1-identity-code")?.getAttribute("title")).toBe(EMP); // title 全 id
    expect(qid("ed1-identity-state")?.textContent).toBe("待核实");
    expect(qid("ed1-identity-state")?.getAttribute("title")).toBe("原始值：weird_state");
    expect(qid("ed1-identity-role")?.textContent).toBe("内容编辑");
    expect(qid("ed1-identity-created")?.textContent).toBe("2026-11-14 10:15"); // BJT 到分
    expect(qid("ed1-identity-rid")?.textContent).toContain("请求编号：该字段未返回");
    expect(qid("ed1-identity-rid")?.getAttribute("title")).toContain("读口没有回传该字段");
  });

  it("a 404 read never fakes an identity card — fields only come from the payload", async () => {
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? missing(url)
        : silent502(url),
    );
    await renderAt(page, at());
    expect(qid("ed1-identity"), "no card on 404").toBeNull();
  });
});

describe("R86 approvals zone announcement (apv-live)", () => {
  it("the zone speaks through one derived status node, empty and error share the sentences", async () => {
    mockApi(async (url: string) => {
      if (String(url).includes("/api/approvals"))
        return { items: [{ approvalId: "ap_e86", status: "pending", title: "播报单", requestedBy: { id: EMP } }] };
      return {};
    });
    await renderAt(page, at("approvals"));
    await act(async () => {});
    const live = container.querySelector('[data-testid="apv-live"]');
    expect(live?.textContent, "ready announces the loaded count").toBe("已加载 1 条");
    expect(live?.getAttribute("role")).toBe("status");
    expect(live?.getAttribute("aria-live")).toBe("polite");
  });

  it("error sentence carries no request id; the card keeps the copyable one", async () => {
    mockApi(async (url: string) => silent502(url, "req-e86-502"));
    await renderAt(page, at("approvals"));
    await act(async () => {});
    const live = container.querySelector('[data-testid="apv-live"]');
    expect(live?.textContent).toBe("列表读取失败，可复制请求编号重试");
    expect(live?.textContent).not.toContain("req-e86-502");
    expect(container.textContent).toContain("req-e86-502");
  });
});

// R87: 成本口径互指——本页常量与 metrics（ui2）句族的「实扣」关键短语同侧断言。
import metricsSource from "@/modules/metrics/MetricsModulePage.tsx?raw";
import { must } from "@/test/must";

describe("R87 cost caliber note (ed10-cost-caliber)", () => {
  it("states the caliber under the cost column and cross-points /metrics in the title", async () => {
    mockApi(async (url: string) => {
      const u = String(url);
      if (u.includes("periodKind=day")) return { items: [], missingEmployeeIds: [EMP], asOf: null };
      if (u.includes("periodKind=month"))
        return { items: [{ employeeId: EMP, costUsd: 0, period: "2026-11" }], asOf: null };
      if (u.includes("/api/run-stats")) return { totals: { runs: 3 }, buckets: [], asOf: null };
      return {};
    });
    await renderAt(page, at("usage"));
    const note = container.querySelector('[data-testid="ed10-cost-caliber"]');
    expect(note?.textContent).toBe(
      "成本为账本实扣金额；与 /metrics 的成本视图口径一致，与运行次数口径不同",
    );
    expect(note?.getAttribute("title")).toContain("/metrics");
    expect(note?.getAttribute("title")).toContain("实扣");
    // 真 0 写 $0.00、缺行写「—」（未知/缺失永不显示 0）。
    expect(container.querySelector('[data-testid="ed10-usage-cost-month"]')?.textContent).toBe("$0.00");
    expect(container.querySelector('[data-testid="ed10-usage-cost-day"]')?.textContent).toBe("—");
    // 两处关键短语同族（ui2 不跨模块 import，源码级比对）。
    expect(metricsSource).toContain("实扣");
    expect(metricsSource).toContain("平台扣费账本");
  });
});

describe("R89 approvals zone honest scope (ed8-appr-scope)", () => {
  const APPROVALS_BODY = {
    items: [
      { approvalId: "ap_r89", status: "pending", action: "rotate.secret", riskLevel: "high", updatedAt: "2026-11-19T02:30:00Z", requestedBy: { id: EMP } },
    ],
    nextCursor: null,
  };
  const urls = () => vi.mocked(fetchJSON).mock.calls.map((c) => String(c[0]));
  const approvalsHandler = async (url: string) => {
    if (String(url).includes("/api/approvals")) return APPROVALS_BODY;
    return {};
  };

  it("states the page cap instead of faking paging, with a real queue exit", async () => {
    mockApi(approvalsHandler);
    await renderAt(page, at("approvals"));
    const scope = container.querySelector('[data-testid="ed8-appr-scope"]');
    expect(scope?.textContent).toContain("本区按聚合口径单页最多 200 条，超出部分请到");
    expect(scope?.textContent).toContain("审批队列");
    expect(scope?.getAttribute("title")).toContain("不在这里伪造加载更多");
    const link = container.querySelector('[data-testid="ed8-appr-scope-queue"]') as HTMLAnchorElement | null;
    expect(link?.getAttribute("href")).toBe("/approvals?status=all");
    expect(container.querySelector('[data-testid="ed8-appr-row-0"]')).toBeTruthy();
    expect(urls().filter((u) => u.includes("/api/approvals")).every((u) => !u.includes("cursor="))).toBe(true);
  });

  it("re-entering the zone re-queries without a stale cursor and keeps no rows across zones", async () => {
    mockApi(approvalsHandler);
    await renderAt(page, at("approvals"));
    expect(container.querySelector('[data-testid="ed8-appr-row-0"]')).toBeTruthy();
    const before = urls().length;
    mockApi(async () => ({ items: [] }));
    await renderAt(page, at("tasks"));
    expect(container.querySelector('[data-testid="ed8-appr-row-0"]')).toBeNull();
    mockApi(approvalsHandler);
    await renderAt(page, at("approvals"));
    expect(container.querySelector('[data-testid="ed8-appr-row-0"]')).toBeTruthy();
    const fresh = urls().slice(before);
    expect(fresh.some((u) => u.includes("/api/approvals"))).toBe(true);
    expect(fresh.every((u) => !u.includes("cursor="))).toBe(true);
  });
});

describe("R93 approvals zone state parity with the queue", () => {


  it("error reads the queue's failure sentence and retry refires exactly once", async () => {
    let hits = 0;
    mockApi((url: string) => {
      if (String(url).includes("/api/approvals")) {
        hits += 1;
        return Promise.reject(new ApiError("boom", { status: 500, body: "{}", url: String(url), requestId: "req-r93-500" }));
      }
      return Promise.resolve({ items: [] });
    });
    await renderAt(page, at("approvals"));
    const card = container.querySelector('[data-testid="ed5-approvals-error"]');
    expect(card?.querySelector("p")?.textContent).toBe(APPROVAL_FAILED_TITLE);
    expect(card?.textContent).toContain("req-r93-500");
    const btn = Array.from((card ?? document.createElement("div")).querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === APPROVAL_RETRY_LABEL,
    ) as HTMLButtonElement | undefined;
    expect(btn, "retry button with the shared label").toBeTruthy();
    const before = hits;
    await act(async () => {
      btn!.click();
    });
    expect(hits, "retry refires exactly once").toBe(before + 1);
  });

  it("403 and 404 render one body with the queue's denied sentences", async () => {
    mockApi((url: string) => forbidden(String(url)));
    await renderAt(page, at("approvals"));
    const denied = container.querySelector('[data-testid="ed5-approvals-denied"]');
    const ps = Array.from(denied?.querySelectorAll("p") ?? []);
    expect(ps[0]?.textContent).toBe(APPROVAL_DENIED_TITLE);
    expect(ps[1]?.textContent).toBe(APPROVAL_DENIED_BODY);
    const asForbidden = must(denied, "文本节点").textContent;
    mockApi((url: string) => missing(String(url)));
    await renderAt(page, at("approvals"));
    const denied404 = container.querySelector('[data-testid="ed5-approvals-denied"]');
    expect(denied404?.textContent).toBe(asForbidden);
  });

  it("the empty card opens with the queue's empty sentence", async () => {
    mockApi(() => Promise.resolve({ items: [] }));
    await renderAt(page, at("approvals"));
    const card = container.querySelector('[data-testid="ed5-approvals-empty"]');
    expect(card?.querySelector("p")?.textContent).toBe(APPROVAL_EMPTY_SENTENCE);
  });
});

describe("R52-obs employee approvals scope carrier", () => {
  it("the fixed-cap sentence hangs on a real data attribute", async () => {
    mockApi((url) =>
      url.includes("/api/approvals")
        ? Promise.resolve({
            items: [{ approvalId: "ap_c81", status: "pending", title: "口径载体单", createdAt: "2026-11-18T04:00:00Z", requestedBy: { id: EMP } }],
          })
        : Promise.resolve({}),
    );
    await renderAt(page, at("approvals"));
    const scope = container.querySelector('[data-testid="ed8-appr-scope"]');
    expect(scope, "cap sentence").toBeTruthy();
    expect(scope!.getAttribute("data-ed8-appr-scope")).toBe("aggregate-cap-200");
  });
});

describe("R96 department caliber parity (ed1-identity-department)", () => {
  const qid = (t: string) => container.querySelector(`[data-testid="${t}"]`);
  const body = (dept: unknown) => ({
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理",
    lifecycleState: "active",
    ownerUserId: "1",
    createdAt: "2026-11-13T22:15:30Z",
    asOf: "2026-11-20T07:00:00Z",
    ...(dept === "MISSING" ? {} : { department: dept }),
  });
  // R43 老坑复证：同 it 内换 mock 再 render 不重发（useResourceList deps=[url,nonce]），三态各拆一个 it。
  const serve = (dept: unknown) =>
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve(body(dept))
        : silent502(url),
    );

  it("identity department: a real value renders verbatim without a title", async () => {
    serve("增长组");
    await renderAt(page, at());
    expect(qid("ed1-identity-department")?.textContent).toBe(departmentView(true, "增长组").label);
    expect(qid("ed1-identity-department")?.getAttribute("title")).toBeNull();
  });

  it("identity department: an empty value reads 未标注部门 like the list bucket", async () => {
    serve(null);
    await renderAt(page, at());
    expect(qid("ed1-identity-department")?.textContent).toBe(DEPT_UNLABELED_LABEL);
    expect(qid("ed1-identity-department")?.getAttribute("title")).toContain("值为空");
  });

  it("identity department: a missing key reads 该字段未返回, never faking a bucket", async () => {
    serve("MISSING");
    await renderAt(page, at());
    expect(qid("ed1-identity-department")?.textContent).toBe(FIELD_MISSING);
    expect(qid("ed1-identity-department")?.getAttribute("title")).toContain("读口没有回传");
  });
});

describe("UI-C2 header department reads the same caliber as the identity card", () => {
  const body = (dept: unknown) => ({
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理",
    lifecycleState: "active",
    ownerUserId: "1",
    createdAt: "2026-11-13T22:15:30Z",
    asOf: "2026-11-20T07:00:00Z",
    ...(dept === "MISSING" ? {} : { department: dept }),
  });
  const serve = (dept: unknown) =>
    mockApi((url) =>
      url.includes(`/api/employees/${encodeURIComponent(EMP)}`)
        ? Promise.resolve(body(dept))
        : silent502(url),
    );
  // 头部没有 testid（禁新增）——按 header 内的「部门 · 」前缀取那一段。
  const headerDept = () =>
    Array.from(container.querySelectorAll("header p span")).find((el) =>
      (el.textContent ?? "").startsWith("部门 · "),
    ) ?? null;
  const qid2 = (t: string) => container.querySelector(`[data-testid="${t}"]`);

  it("real value: header and identity card show the identical departmentView label", async () => {
    serve("增长组");
    await renderAt(page, at());
    expect(headerDept()?.textContent).toBe(`部门 · 增长组`);
    expect(headerDept()?.getAttribute("title")).toBeNull();
    expect(qid2("ed1-identity-department")?.textContent).toBe(
      (must(headerDept(), "文本节点").textContent).replace("部门 · ", ""),
    );
  });

  it("empty value: header reads 未标注部门 with the shared hover reason", async () => {
    serve(null);
    await renderAt(page, at());
    expect(headerDept()?.textContent).toBe(`部门 · ${DEPT_UNLABELED_LABEL}`);
    expect(headerDept()?.getAttribute("title")).toContain("值为空");
  });

  it("missing key: header reads 该字段未返回, never faking a bucket", async () => {
    serve("MISSING");
    await renderAt(page, at());
    expect(headerDept()?.textContent).toBe(`部门 · ${FIELD_MISSING}`);
    expect(headerDept()?.getAttribute("title")).toContain("读口没有回传");
  });
});

/* ------------------------------------------------------------------ *
 * 配置三族写口（身份 / 生命周期 / 授权）—— EMP-EDIT 2026-11-26
 * ------------------------------------------------------------------ */

describe("EmployeeDetailModulePage — 配置写口（身份 / 生命周期 / 授权）", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const EMPLOYEE = {
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理（数字员工 · Pilot）",
    department: "产品部",
    lifecycleState: "active",
    revision: 5,
    updatedAt: "2026-11-26T03:53:07.456Z",
  };

  type Call = { url: string; init?: RequestInit };

  function serveCalls(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => handler(url, init)) as never);
  }

  async function typeInto(testid: string, value: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
    expect(el, testid).toBeTruthy();
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
    await act(async () => {
      setter.call(el!, value);
      el!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  async function openConfigSub(sub: "lifecycle" | "permission") {
    await renderAt(page, at("config"));
    await press(`edcfg-rail-item-${sub}`);
  }

  afterEach(() => {
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("身份三输入可编辑：PATCH 带 If-Match=当前 revision / 幂等键 / CSRF，成功后用回包刷新并提示 revision", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serveCalls((url, init) => {
      calls.push({ url, init });
      if (init?.method === "PATCH") {
        return Promise.resolve({ ...EMPLOYEE, title: "资深产品助理", revision: 6 });
      }
      return Promise.resolve(EMPLOYEE);
    });
    await renderAt(page, at("config"));
    expect((qid("edcfg-id-input-name") as HTMLInputElement).value).toBe("AgentOS 产品助理");
    expect((qid("edcfg-id-input-department") as HTMLInputElement).value).toBe("产品部");
    expect(qid("edcfg-id-revision")?.textContent).toBe("revision 5");

    await typeInto("edcfg-id-input-title", "资深产品助理");
    await press("edcfg-id-save");

    const patch = calls.find((c) => c.init?.method === "PATCH");
    expect(patch?.url).toBe(`/agent-api/api/employee?id=${encodeURIComponent(EMP)}`);
    const headers = patch!.init!.headers as Record<string, string>;
    expect(headers["If-Match"]).toBe("5");
    expect(headers["Idempotency-Key"]).toBeTruthy();
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(headers["content-type"]).toBe("application/json");
    expect(JSON.parse(String(patch!.init!.body))).toEqual({ title: "资深产品助理" });

    expect(qid("edcfg-id-status")?.textContent).toContain("已写入档案（revision 6）");
    expect(qid("edcfg-id-revision")?.textContent).toBe("revision 6");
    expect((qid("edcfg-id-input-title") as HTMLInputElement).value).toBe("资深产品助理");
  });

  it("身份：改部门走同一条 PATCH，体里带 department；声明同时说明不产生新版本", async () => {
  document.cookie = "console_csrf=csrf-test; path=/";
  const calls: Call[] = [];
  serveCalls((url, init) => {
    calls.push({ url, init });
    if (init?.method === "PATCH") {
      return Promise.resolve({ ...EMPLOYEE, department: "增长部", revision: 6 });
    }
    return Promise.resolve(EMPLOYEE);
  });
  await renderAt(page, at("config"));
  await typeInto("edcfg-id-input-department", "增长部");
  await press("edcfg-id-save");

  const patch = calls.find((c) => c.init?.method === "PATCH");
  expect(JSON.parse(String(patch!.init!.body))).toEqual({ department: "增长部" });
  // 写档案 ≠ 发版本：本节声明两个事实都要说清。
  const effect = qid("edcfg-effect-identity")?.textContent ?? "";
  expect(effect).toContain("立即写入员工档案");
  expect(effect).toContain("不产生新版本");
  expect(qid("edcfg-id-status")?.textContent).toContain("已写入档案（revision 6）");
});

it("409 revision 过期：原样显示上游码并静默重读新 revision，用户输入不清空", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let getCount = 0;
    const patches: Call[] = [];
    serveCalls((url, init) => {
      if (init?.method === "PATCH") {
        patches.push({ url, init });
        return Promise.reject(
          new ApiError("revision is stale", {
            status: 409,
            body: JSON.stringify({ code: "request.precondition_failed", message: "revision is stale" }),
            url,
            requestId: "rid-conflict",
          }),
        );
      }
      getCount += 1;
      return Promise.resolve({ ...EMPLOYEE, revision: getCount === 1 ? 5 : 8 });
    });
    await renderAt(page, at("config"));
    await typeInto("edcfg-id-input-title", "改到一半");
    await press("edcfg-id-save");

    const err = qid("edcfg-id-error");
    expect(err?.textContent).toContain("request.precondition_failed");
    expect(err?.textContent).toContain("revision is stale");
    expect(err?.textContent).toContain("别处已更新，已为你刷新");
    expect(err?.textContent).toContain("rid-conflict");
    // 静默重读拿到新 revision，但草稿保留。
    expect(qid("edcfg-id-revision")?.textContent).toBe("revision 8");
    expect((qid("edcfg-id-input-title") as HTMLInputElement).value).toBe("改到一半");

    await press("edcfg-id-save");
    const headers = patches[1]!.init!.headers as Record<string, string>;
    expect(headers["If-Match"]).toBe("8");
  });

  it("写口 405 时降级只读并注明「写口未接」，不伪装成功", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveCalls((url, init) => {
      if (init?.method === "PATCH") {
        return Promise.reject(
          new ApiError("该操作当前只读", {
            status: 405,
            body: JSON.stringify({ code: "console.read_only", message: "read only" }),
            url,
          }),
        );
      }
      return Promise.resolve(EMPLOYEE);
    });
    await renderAt(page, at("config"));
    await typeInto("edcfg-id-input-title", "不允许保存的标题");
    await press("edcfg-id-save");

    expect(qid("edcfg-id-readonly")?.textContent).toContain("写口未接");
    expect(qid("edcfg-id-status")).toBeNull();
    expect((qid("edcfg-id-save") as HTMLButtonElement).disabled).toBe(true);
    expect(qid("edcfg-id-error")?.textContent).toContain("console.read_only");
  });

  it("生命周期：只显示当前态可达的按钮（active → 暂停 / 离职）", async () => {
    serveCalls(() => Promise.resolve(EMPLOYEE));
    await openConfigSub("lifecycle");
    expect(qid("edcfg-life-field-state")?.textContent).toBe("在岗");
    expect(qid("edcfg-life-to-paused")).toBeTruthy();
    expect(qid("edcfg-life-to-offboarding")).toBeTruthy();
    expect(qid("edcfg-life-to-archived")).toBeNull();
  });

  it("生命周期：离职中 → 已归档 置灰并注明域侧未实现（恒 409）", async () => {
    serveCalls(() => Promise.resolve({ ...EMPLOYEE, lifecycleState: "offboarding" }));
    await openConfigSub("lifecycle");
    const archived = qid("edcfg-life-to-archived") as HTMLButtonElement;
    expect(archived).toBeTruthy();
    expect(archived.disabled).toBe(true);
    expect(archived.getAttribute("title")).toContain("恒 409");
    expect(qid("edcfg-life-disabled-note")?.textContent).toContain("尚未实现");
    expect(qid("edcfg-life-field-state")?.textContent).toBe("离职中");
  });

  it("生命周期：确认要填原因，POST 体对且成功后回显新状态", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const posts: Call[] = [];
    serveCalls((url, init) => {
      if (init?.method === "POST") {
        posts.push({ url, init });
        return Promise.resolve({ lifecycleState: "paused" });
      }
      return Promise.resolve(EMPLOYEE);
    });
    await openConfigSub("lifecycle");
    await press("edcfg-life-to-paused");
    expect(qid("edcfg-life-confirm")).toBeTruthy();

    await press("edcfg-life-confirm-submit");
    expect(posts).toHaveLength(0);
    expect(qid("edcfg-life-error-line")?.textContent).toContain("原因必填");

    await typeInto("edcfg-life-reason", "例行排期暂停");
    await press("edcfg-life-confirm-submit");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe("/agent-api/api/employee-transitions");
    expect(JSON.parse(String(posts[0]!.init!.body))).toEqual({
      employeeId: EMP,
      to: "paused",
      reason: "例行排期暂停",
    });
    expect(qid("edcfg-life-status")?.textContent).toContain("已提交迁移");
    expect(qid("edcfg-life-field-state")?.textContent).toBe("已暂停");
    expect(qid("edcfg-life-confirm")).toBeNull();
  });

  it("生命周期：开始离职必须选交接对象，handoverTo 进 POST 体", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const posts: Call[] = [];
    serveCalls((url, init) => {
      if (init?.method === "POST") {
        posts.push({ url, init });
        return Promise.resolve({});
      }
      if (url.includes("/api/employees?")) return Promise.resolve({ items: [] });
      return Promise.resolve(EMPLOYEE);
    });
    await openConfigSub("lifecycle");
    await press("edcfg-life-to-offboarding");
    await typeInto("edcfg-life-reason", "转岗交接");
    await press("edcfg-life-confirm-submit");
    expect(posts).toHaveLength(0);
    expect(qid("edcfg-life-error-line")?.textContent).toContain("交接");

    await typeInto("edcfg-life-handover-input", "emp_HANDOVER01");
    await press("edcfg-life-confirm-submit");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]!.init!.body))).toEqual({
      employeeId: EMP,
      to: "offboarding",
      reason: "转岗交接",
      handoverTo: "emp_HANDOVER01",
    });
  });

  const EFFECTIVE = {
    version: { versionNo: 5 },
    grants: [
      { id: "gr_A", scopeType: "channel", actions: ["send"], source: "role", expiresAt: "2026-12-31T00:00:00.000Z" },
      { id: "gr_B", scopeType: "business_api", actions: ["execute"], source: "temporary", expiresAt: "2027-12-31T00:00:00.000Z" },
    ],
    resolvedAt: "2026-11-26T03:58:02.193Z",
    snapshotRef: "snap_7d6dfe80",
    evidence: { schemaVersion: "v2" },
  };

  function servePermission(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    serveCalls((url, init) => {
      if (url.includes("/api/effective-config")) return Promise.resolve(EFFECTIVE);
      if (url.includes("/api/workstations")) return Promise.resolve({ items: [] });
      if (url.includes("/api/approvals")) return Promise.resolve({ items: [] });
      return handler(url, init);
    });
  }

  it("授权：列出 grants[] 的 scopeType/actions/来源/到期，撤销走 DELETE 并从列表移除", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const deletes: Call[] = [];
    servePermission((url, init) => {
      if (init?.method === "DELETE") {
        deletes.push({ url, init });
        return Promise.resolve({ grantId: "gr_A", revokedAt: "2026-11-26T04:00:00.000Z" });
      }
      return Promise.resolve({});
    });
    await openConfigSub("permission");
    const first = qid("edcfg-perm-grant-0");
    expect(first?.textContent).toContain("通信渠道");
    expect(first?.textContent).toContain("send");
    expect(first?.textContent).toContain("角色");
    expect(first?.textContent).toContain("2026-12-31");

    await press("edcfg-perm-revoke-0");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]!.url).toBe(`/agent-api/api/employee-grants/gr_A?employeeId=${encodeURIComponent(EMP)}`);
    expect((deletes[0]!.init!.headers as Record<string, string>)["X-Console-CSRF"]).toBe("csrf-test");
    expect(qid("edcfg-perm-revoke-status")?.textContent).toContain("已撤销（gr_A）");
    expect(qid("edcfg-perm-grants")?.textContent).not.toContain("gr_A");
    expect(qid("edcfg-perm-grants")?.textContent).toContain("execute");
  });

  it("授权：创建返回 200 的 gr_ 编号，如实说明以最近一次读取为准；本次新建可直接撤销", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const posts: Call[] = [];
    const deletes: Call[] = [];
    servePermission((url, init) => {
      if (init?.method === "POST") {
        posts.push({ url, init });
        return Promise.resolve({ id: "gr_NEW", employeeId: EMP, scopeType: "tool" });
      }
      if (init?.method === "DELETE") {
        deletes.push({ url, init });
        return Promise.resolve({ grantId: "gr_NEW", revokedAt: "2026-11-26T04:10:00.000Z" });
      }
      return Promise.resolve({});
    });
    await openConfigSub("permission");
    await typeInto("edcfg-perm-grant-actions", "send, read");
    await press("edcfg-perm-grant-submit");

    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe("/agent-api/api/employee-grants");
    const body = JSON.parse(String(posts[0]!.init!.body));
    expect(body.employeeId).toBe(EMP);
    expect(body.scopeType).toBe("tool");
    expect(body.source).toBe("role");
    expect(body.resourceSelector).toEqual({ types: ["tool"] });
    expect(body.actions).toEqual(["send", "read"]);
    expect(Number.isFinite(Date.parse(body.expiresAt))).toBe(true);
    expect("approvalRef" in body).toBe(false);
    expect("scopeId" in body).toBe(false);

    expect(qid("edcfg-perm-grant-status")?.textContent).toContain("已创建（gr_NEW）");
    expect(qid("edcfg-perm-grant-status")?.textContent).toContain("以最近一次读取为准");
    expect(qid("edcfg-perm-grant-created-list")?.textContent).toContain("gr_NEW");
    // 可见性纪律：新建行不本地塞进「有效授权」列表充数。
    expect(qid("edcfg-perm-grants")?.textContent).not.toContain("gr_NEW");
    expect(qid("edcfg-perm-grant-visibility")?.textContent).toContain("以最近一次读取为准");
    expect(qid("edcfg-perm-grant-visibility")?.textContent).toContain("审计");

    // 新建行不在有效授权列表，但本次会话可以直接撤销（撤销口只认 grantId）。
    await press("edcfg-perm-created-revoke-0");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]!.url).toBe(`/agent-api/api/employee-grants/gr_NEW?employeeId=${encodeURIComponent(EMP)}`);
    expect(qid("edcfg-perm-grant-created-list")).toBeNull();
    expect(qid("edcfg-perm-revoke-status")?.textContent).toContain("已撤销（gr_NEW）");
  });

  it("授权：来源≠角色时审批引用必填，缺了就拦住提交（400 grant.approval_ref_required 不上演）", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const posts: Call[] = [];
    servePermission((url, init) => {
      if (init?.method === "POST") {
        posts.push({ url, init });
        return Promise.resolve({ id: "gr_SHOULD_NOT_EXIST" });
      }
      return Promise.resolve({});
    });
    await openConfigSub("permission");
    await typeInto("edcfg-perm-grant-actions", "invoke");
    await press("edcfg-perm-grant-source");
    const temp = Array.from(container.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent ?? "").includes("temporary"),
    );
    expect(temp).toBeTruthy();
    await act(async () => {
      (temp as HTMLElement).click();
    });
    // 未点提交前不先铺红字；点了才把校验摆出来并拦在本地。
    expect(qid("edcfg-perm-grant-issue-approval")).toBeNull();
    await press("edcfg-perm-grant-submit");
    expect(posts).toHaveLength(0);
    expect(qid("edcfg-perm-grant-issue-approval")?.textContent).toContain("审批引用");
    expect(qid("edcfg-perm-grant-error")?.textContent).toContain("审批引用");
  });

  it("授权：写口 405 时整节降级只读并注明写口未接", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    servePermission((url, init) => {
      if (init?.method === "POST") {
        return Promise.reject(
          new ApiError("该操作当前只读", {
            status: 405,
            body: JSON.stringify({ code: "console.read_only", message: "read only" }),
            url,
          }),
        );
      }
      return Promise.resolve({});
    });
    await openConfigSub("permission");
    await typeInto("edcfg-perm-grant-actions", "send");
    await press("edcfg-perm-grant-submit");
    expect(qid("edcfg-perm-readonly")?.textContent).toContain("写口未接");
    expect(qid("edcfg-perm-grant-status")).toBeNull();
  });
});

/* ------------------------------------------------------------------ *
 * 访问范围（accessMode 三态 + 白名单）—— 2026-11-29
 * 判据：模式改动只发一次 PATCH 且体里只有 accessMode；满 50 禁用添加；
 * 409 上游文案上屏；accessMode 缺失显示「未设置（按仅负责人执行）」。
 * ------------------------------------------------------------------ */

describe("EmployeeDetailModulePage — 访问范围（accessMode 三态 + 白名单）", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const EMPLOYEE = {
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理（数字员工 · Pilot）",
    department: "产品部",
    lifecycleState: "active",
    revision: 5,
  };
  const EFFECTIVE = {
    version: { versionNo: 5 },
    grants: [],
    resolvedAt: "2026-11-26T03:58:02.193Z",
  };

  type Call = { url: string; init?: RequestInit };

  const MEMBERS_EMPTY = { items: [], memberCount: 0, limit: 50 };
  const isMemberRead = (url: string, init?: RequestInit) =>
    url.includes("/api/employee-access-members") && (init?.method === undefined || init.method === "GET");

  function serveScene(
    handler: (url: string, init?: RequestInit) => Promise<unknown>,
    members: () => Promise<unknown> = () => Promise.resolve(MEMBERS_EMPTY),
  ) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => {
      if (url.includes("/api/effective-config")) return Promise.resolve(EFFECTIVE);
      if (url.includes("/api/workstations")) return Promise.resolve({ items: [] });
      if (url.includes("/api/approvals")) return Promise.resolve({ items: [] });
      if (isMemberRead(url, init)) return members();
      return handler(url, init);
    }) as never);
  }

  async function renderPermission() {
    await renderAt(page, at("config"));
    const tab = container.querySelector('[data-testid="edcfg-rail-item-permission"]') as HTMLElement | null;
    expect(tab).toBeTruthy();
    await act(async () => {
      tab!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  async function typeInto(testid: string, value: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | null;
    expect(el, testid).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(el!, value);
      el!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  afterEach(() => {
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("三态切换只发一次 PATCH，体里只有 accessMode，If-Match 取当前 revision", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const patches: Call[] = [];
    serveScene((url, init) => {
      if (init?.method === "PATCH") {
        patches.push({ url, init });
        return Promise.resolve({ ...EMPLOYEE, accessMode: "open", revision: 6 });
      }
      return Promise.resolve({ ...EMPLOYEE, accessMode: "owner" });
    });
    await renderPermission();
    expect((qid("edcfg-access-mode-owner") as HTMLInputElement).checked).toBe(true);
    expect(qid("edcfg-access-current")?.textContent).toBe("当前：仅负责人");

    // 来回切换不触发请求，只有点保存才写。
    await act(async () => {
      (qid("edcfg-access-mode-allowlist") as HTMLInputElement).click();
    });
    await act(async () => {
      (qid("edcfg-access-mode-open") as HTMLInputElement).click();
    });
    expect(patches).toHaveLength(0);
    await press("edcfg-access-save");

    expect(patches).toHaveLength(1);
    expect(patches[0]!.url).toBe(`/agent-api/api/employee?id=${encodeURIComponent(EMP)}`);
    const headers = patches[0]!.init!.headers as Record<string, string>;
    expect(headers["If-Match"]).toBe("5");
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(JSON.parse(String(patches[0]!.init!.body))).toEqual({ accessMode: "open" });
    expect(qid("edcfg-access-current")?.textContent).toBe("当前：不限制");
    expect(qid("edcfg-access-status")?.textContent).toContain("已保存访问范围（revision 6）");
  });

  it("读口有数据：每行显示成员标识、加入时间（北京时间）与操作人", async () => {
    serveScene(
      () => Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" }),
      () =>
        Promise.resolve({
          items: [
            { subjectId: "human:7", addedAt: "2026-11-30T11:02:00.000Z", addedBy: "emp_A3F1B2C4D5E6" },
            { subjectId: "human:9", addedAt: "2026-11-30T02:05:00.000Z" },
          ],
          memberCount: 2,
          limit: 50,
        }),
    );
    await renderPermission();

    const first = qid("edcfg-access-member-0");
    expect(first?.textContent).toContain("human:7");
    expect(qid("edcfg-access-member-meta-0")?.textContent).toContain("加入于 2026-11-30 19:02");
    expect(qid("edcfg-access-member-meta-0")?.textContent).toContain("操作人 emp_A3F1B2C4D5E6");
    expect(qid("edcfg-access-member-1")?.textContent).toContain("human:9");
    expect(qid("edcfg-access-member-meta-1")?.textContent).toContain("加入于 2026-11-30 10:05");
    expect(qid("edcfg-access-member-meta-1")?.textContent).not.toContain("操作人");
    expect(qid("edcfg-access-count")?.textContent).toBe("白名单人数：2 / 50");
    expect(qid("edcfg-access-empty")).toBeNull();
    expect(qid("edcfg-access-inactive")).toBeNull();
  });

  it("空名单：写明只有负责人可访问，不是加载失败", async () => {
    serveScene(() => Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" }));
    await renderPermission();

    expect(qid("edcfg-access-empty")?.textContent).toBe("名单为空，当前只有负责人可访问。");
    expect(qid("edcfg-access-count")?.textContent).toBe("白名单人数：0 / 50");
    expect(qid("edcfg-access-members-error")).toBeNull();
    expect((qid("edcfg-access-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("非白名单模式仍可看名单，但提示切换后才生效", async () => {
    serveScene(
      () => Promise.resolve({ ...EMPLOYEE, accessMode: "owner" }),
      () => Promise.resolve({ items: [{ subjectId: "human:7", addedAt: null, addedBy: null }], memberCount: 1, limit: 50 }),
    );
    await renderPermission();

    expect(qid("edcfg-access-member-0")?.textContent).toContain("human:7");
    expect(qid("edcfg-access-inactive")?.textContent).toContain("切换为白名单后名单才会生效");
  });

  it("添加成功后重读读口再渲染，不在本地拼接", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let reads = 0;
    serveScene(
      (_url, init) => {
        if (init?.method === "POST") {
          return Promise.resolve({ employeeId: EMP, subjectId: "human:8", added: true, memberCount: 1 });
        }
        return Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" });
      },
      () => {
        reads += 1;
        return Promise.resolve(
          reads === 1
            ? MEMBERS_EMPTY
            : { items: [{ subjectId: "human:8", addedAt: "2026-11-30T11:30:00.000Z", addedBy: null }], memberCount: 1, limit: 50 },
        );
      },
    );
    await renderPermission();
    expect(qid("edcfg-access-empty")).toBeTruthy();

    await typeInto("edcfg-access-add", "human:8");
    await press("edcfg-access-submit");

    expect(reads).toBe(2);
    expect(qid("edcfg-access-member-0")?.textContent).toContain("human:8");
    expect(qid("edcfg-access-count")?.textContent).toBe("白名单人数：1 / 50");
    expect(qid("edcfg-access-empty")).toBeNull();
  });

  it("400 employee.invalid_field：原样上屏 code 与 message，且不改写当前访问范围", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const patches: Call[] = [];
    serveScene((url, init) => {
      if (init?.method === "PATCH") {
        patches.push({ url, init });
        return Promise.reject(
          new ApiError("accessMode is not one of owner|allowlist|open", {
            status: 400,
            body: JSON.stringify({
              code: "employee.invalid_field",
              message: "accessMode is not one of owner|allowlist|open",
            }),
            url,
            requestId: "rid-mode-400",
          }),
        );
      }
      return Promise.resolve({ ...EMPLOYEE, accessMode: "owner" });
    });
    await renderPermission();

    await act(async () => {
      (qid("edcfg-access-mode-open") as HTMLInputElement).click();
    });
    await press("edcfg-access-save");

    expect(patches).toHaveLength(1);
    const err = qid("edcfg-access-error")?.textContent ?? "";
    expect(err).toContain("employee.invalid_field");
    expect(err).toContain("accessMode is not one of owner|allowlist|open");
    expect(err).toContain("rid-mode-400");
    // 失败不改界面基线：当前范围仍是服务端的 owner，没有「已保存」字样。
    expect(qid("edcfg-access-current")?.textContent).toBe("当前：仅负责人");
    expect(qid("edcfg-access-status")).toBeNull();
  });

  it("重复添加幂等 200（added=false）：如实说「本来就在」，仍按读口重读", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let reads = 0;
    serveScene(
      (_url, init) => {
        if (init?.method === "POST") {
          return Promise.resolve({ employeeId: EMP, subjectId: "human:7", added: false, memberCount: 1 });
        }
        return Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" });
      },
      () => {
        reads += 1;
        return Promise.resolve({
          items: [{ subjectId: "human:7", addedAt: "2026-11-30T11:02:00.000Z", addedBy: null }],
          memberCount: 1,
          limit: 50,
        });
      },
    );
    await renderPermission();

    await typeInto("edcfg-access-add", "human:7");
    await press("edcfg-access-submit");

    expect(reads).toBe(2);
    const ok = qid("edcfg-access-member-status")?.textContent ?? "";
    expect(ok).toContain("本来就在白名单里");
    expect(ok).not.toContain("已加入白名单");
    expect(qid("edcfg-access-member-error")).toBeNull();
    expect(qid("edcfg-access-count")?.textContent).toBe("白名单人数：1 / 50");
  });

  it("添加撞跨租户 404：显示上游码与请求编号，绝不显示「已加入白名单」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveScene(
      (url, init) => {
        if (init?.method === "POST") {
          return Promise.reject(
            new ApiError("employee not found", {
              status: 404,
              body: JSON.stringify({ code: "employee.not_found", message: "employee not found" }),
              url,
              requestId: "rid-cross-tenant",
            }),
          );
        }
        return Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" });
      },
    );
    await renderPermission();

    await typeInto("edcfg-access-add", "human:8");
    await press("edcfg-access-submit");

    const err = qid("edcfg-access-member-error")?.textContent ?? "";
    expect(err).toContain("employee.not_found");
    expect(err).toContain("employee not found");
    expect(err).toContain("rid-cross-tenant");
    expect(qid("edcfg-access-member-status")).toBeNull();
    const block = qid("edcfg-access-members")?.textContent ?? "";
    expect(block).not.toContain("已加入白名单");
  });

  it("移除不存在的成员（404）：原样上屏，不显示「已移除」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveScene(
      (url, init) => {
        if (init?.method === "DELETE") {
          return Promise.reject(
            new ApiError("access member not found", {
              status: 404,
              body: JSON.stringify({ code: "employee.access_member_not_found", message: "access member not found" }),
              url,
              requestId: "rid-remove-404",
            }),
          );
        }
        return Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" });
      },
      () => Promise.resolve({ items: [{ subjectId: "human:7", addedAt: null, addedBy: null }], memberCount: 1, limit: 50 }),
    );
    await renderPermission();

    await press("edcfg-access-remove-0");

    const err = qid("edcfg-access-member-error")?.textContent ?? "";
    expect(err).toContain("employee.access_member_not_found");
    expect(err).toContain("access member not found");
    expect(err).toContain("rid-remove-404");
    expect(qid("edcfg-access-member-status")).toBeNull();
    const block = qid("edcfg-access-members")?.textContent ?? "";
    expect(block).not.toContain("已移除");
    // 读口仍是同一个人：失败没有把行从列表里抹掉。
    expect(qid("edcfg-access-member-0")?.textContent).toContain("human:7");
  });

  it("读口失败时把上游 code 上屏并可重试", async () => {
    let reads = 0;
    serveScene(
      () => Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" }),
      () => {
        reads += 1;
        if (reads === 1) {
          return Promise.reject(
            new ApiError("名单暂时取不到", {
              status: 502,
              body: JSON.stringify({ code: "employee.access_members_unavailable" }),
              url: "/agent-api/api/employee-access-members",
              requestId: "rid-members",
            }),
          );
        }
        return Promise.resolve({ items: [{ subjectId: "human:7", addedAt: null, addedBy: null }], memberCount: 1, limit: 50 });
      },
    );
    await renderPermission();

    const err = qid("edcfg-access-members-error");
    expect(err?.textContent).toContain("employee.access_members_unavailable");
    expect(err?.textContent).toContain("rid-members");
    expect(qid("edcfg-access-count")).toBeNull();

    await press("edcfg-access-members-retry");
    expect(reads).toBe(2);
    expect(qid("edcfg-access-member-0")?.textContent).toContain("human:7");
    expect(qid("edcfg-access-members-error")).toBeNull();
  });

  it("白名单满 50 人时添加按钮与输入框禁用，并写明原因", async () => {
    serveScene(
      () => Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" }),
      () =>
        Promise.resolve({
          items: Array.from({ length: 50 }, (_, i) => ({ subjectId: `human:${i + 1}`, addedAt: null, addedBy: null })),
          memberCount: 50,
          limit: 50,
        }),
    );
    await renderPermission();

    expect(qid("edcfg-access-count")?.textContent).toBe("白名单人数：50 / 50");
    expect((qid("edcfg-access-submit") as HTMLButtonElement).disabled).toBe(true);
    expect((qid("edcfg-access-add") as HTMLInputElement).disabled).toBe(true);
    expect(qid("edcfg-access-full")?.textContent).toContain("白名单已满 50 人");
  });

  it("第 51 人回 409 时把上游 code 与文案原样上屏，不吞错", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveScene((url, init) => {
      if (init?.method === "POST") {
        return Promise.reject(
          new ApiError("allowlist is full (50)", {
            status: 409,
            body: JSON.stringify({ code: "employee.access_allowlist_full", message: "allowlist is full (50)" }),
            url,
            requestId: "rid-full",
          }),
        );
      }
      return Promise.resolve({ ...EMPLOYEE, accessMode: "allowlist" });
    });
    await renderPermission();
    await typeInto("edcfg-access-add", "human:51");
    await press("edcfg-access-submit");

    const err = qid("edcfg-access-member-error");
    expect(err?.textContent).toContain("employee.access_allowlist_full");
    expect(err?.textContent).toContain("allowlist is full (50)");
    expect(err?.textContent).toContain("rid-full");
    // 人数未知就不冒充「已满」；输入保留，用户可换人重试。
    expect((qid("edcfg-access-submit") as HTMLButtonElement).disabled).toBe(false);
    expect((qid("edcfg-access-add") as HTMLInputElement).value).toBe("human:51");
  });

  it("accessMode 缺失显示「未设置（按仅负责人执行）」，不默认画成不限制", async () => {
    serveScene(() => Promise.resolve(EMPLOYEE));
    await renderPermission();

    expect(qid("edcfg-access-current")?.textContent).toBe("当前：未设置（按仅负责人执行）");
    expect((qid("edcfg-access-mode-owner") as HTMLInputElement).checked).toBe(false);
    expect((qid("edcfg-access-mode-allowlist") as HTMLInputElement).checked).toBe(false);
    expect((qid("edcfg-access-mode-open") as HTMLInputElement).checked).toBe(false);
    expect((qid("edcfg-access-save") as HTMLButtonElement).disabled).toBe(true);
  });
});

/* ------------------------------------------------------------------ *
 * 保存反馈四态（saving / published / localOnly / failed）—— 2026-11-29
 * 核心判据：写档类保存成功后只能是 localOnly（档案变了、会话没变），
 * 只有发版请求本身才置 published 并带版本号；失败保留请求编号。
 * ------------------------------------------------------------------ */

describe("EmployeeDetailModulePage — 保存反馈四态", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const kindOf = () => qid("edcfg-save-state-kind")?.textContent?.trim() ?? null;
  const EMPLOYEE = {
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理（数字员工 · Pilot）",
    department: "产品部",
    lifecycleState: "active",
    revision: 5,
    currentVersionId: "empv_5",
    updatedAt: "2026-11-26T03:53:07.456Z",
  };
  const V5 = {
    id: "empv_5",
    employeeId: EMP,
    versionNo: 5,
    effectiveFrom: "2026-11-21T18:39:20.008Z",
    jobDescription: "负责产品助理工作：整理需求与会议要点。",
    knowledgeScopes: ["product_assistant"],
    skillRefs: [] as string[],
    grantIds: ["gr_A1B2C3"],
    responsePolicy: { triggers: ["mention"], mode: "realtime" },
    memoryScope: { employeeScope: true, retentionDays: 30 },
    budget: { dailyTokens: 2000000 },
    changeNote: "v5 收尾",
  };

  function serve(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => handler(url, init)) as never);
  }

  async function typeInto(testid: string, value: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
    expect(el, testid).toBeTruthy();
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
    await act(async () => {
      setter.call(el!, value);
      el!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  afterEach(() => {
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("(a) 改名成功 → localOnly：档案写了并说清「保存即生效」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((_url, init) => {
      if (init?.method === "PATCH") return Promise.resolve({ ...EMPLOYEE, title: "资深产品助理", revision: 6 });
      return Promise.resolve(EMPLOYEE);
    });
    await renderAt(page, at("config"));

    // 未点保存前没有任何反馈条。
    expect(qid("edcfg-save-state")).toBeNull();

    await typeInto("edcfg-id-input-title", "资深产品助理");
    await press("edcfg-id-save");

    expect(kindOf()).toBe("localOnly");
    expect(qid("edcfg-save-state")?.getAttribute("data-kind")).toBe("localOnly");
    const line = must(qid("edcfg-id-status"), "文本节点").textContent;
    expect(line).toContain("已写入档案（revision 6）");
    // 2026-12-02 P0-2：生效说法只在逐节声明里，保存反馈自己不再追加。
    expect(line).not.toContain("生效");
    expect(qid("edcfg-effect-identity")?.textContent).toBe("生效条件：立即写入员工档案，不产生新版本");
    // 不再把发版当成改配置的必经路径。
    expect(line).not.toContain("需发布新版本");
    expect(line).not.toContain("尚未生效");
  });

  it("(b) 版本节只读：没有发布/底稿入口，引导去审计", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url) => {
      if (url.includes("/api/employee-versions")) return Promise.resolve({ items: [V5] });
      return Promise.resolve(EMPLOYEE);
    });
    await renderAt(page, at("config"));
    await press("edcfg-rail-item-versions");

    expect(qid("edcfg-vers-publish-toggle")).toBeNull();
    expect(qid("edcfg-vers-seed-0")).toBeNull();
    expect(qid("edcfg-vers-readonly-note")?.textContent).toContain("历史版本不会被改写");
    expect(qid("edcfg-vers-readonly-note")?.textContent).toContain("审计");
    expect(qid("edcfg-vers-row-0")?.textContent).toContain("v5");
    // 只读档不会产生任何写请求。
    expect(fetchJSON).not.toHaveBeenCalledWith(
      "/agent-api/api/employee-versions",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("(c) 保存失败 → failed，原样带原因与请求编号", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url, init) => {
      if (init?.method === "PATCH") {
        return Promise.reject(
          new ApiError("权限不足", {
            status: 403,
            body: JSON.stringify({ code: "auth.forbidden", message: "只有责任人能改这位员工的档案" }),
            url,
            requestId: "rid-四态-403",
          }),
        );
      }
      return Promise.resolve(EMPLOYEE);
    });
    await renderAt(page, at("config"));
    await typeInto("edcfg-id-input-title", "改不动的标题");
    await press("edcfg-id-save");

    expect(kindOf()).toBe("failed");
    expect(qid("edcfg-save-state")?.getAttribute("data-kind")).toBe("failed");
    const err = must(qid("edcfg-id-error"), "文本节点").textContent;
    expect(err).toContain("请求编号 rid-四态-403");
    expect(err).toContain("auth.forbidden");
    expect(err).toContain("权限不足");
    // 失败不给绿色回执。
    expect(qid("edcfg-id-status")).toBeNull();
  });
});

describe("EmployeeDetailModulePage — 历史版本与对比（历史只读 + 回滚写口）", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const V5 = {
    id: "empv_5",
    employeeId: EMP,
    versionNo: 5,
    effectiveFrom: "2026-11-21T18:39:20.008Z",
    jobDescription: "负责产品助理工作：整理需求与会议要点。",
    knowledgeScopes: ["product_assistant"],
    skillRefs: [] as string[],
    grantIds: ["gr_A1B2C3"],
    responsePolicy: { triggers: ["mention"], mode: "realtime" },
    memoryScope: { employeeScope: true, retentionDays: 30 },
    budget: { monthlyCostUsd: 100 },
    changeNote: "v5 收尾",
  };
  const V4 = {
    ...V5,
    id: "empv_4",
    versionNo: 4,
    effectiveFrom: "2026-11-20T18:39:20.008Z",
    jobDescription: "负责产品助理的日常整理。",
    knowledgeScopes: ["product_assistant", "nist-ai-rmf-100-1"],
    grantIds: ["gr_A1B2C3", "gr_B2C3D4"],
    changeNote: "v4 底稿",
  };

  type Call = { url: string; init?: RequestInit };

  function serve(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => handler(url, init)) as never);
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  async function openVersions() {
    await renderAt(page, at("config"));
    await press("edcfg-rail-item-versions");
  }

  it("版本链只读：没有发布/底稿入口，逐字段对比仍在；不点回滚就一个写请求都不发", async () => {
    const writes: Call[] = [];
    serve((url, init) => {
      if (init?.method) writes.push({ url, init });
      if (url.includes("/api/employee-versions")) return Promise.resolve({ items: [V4, V5] });
      return Promise.resolve({});
    });
    await openVersions();

    expect(qid("edcfg-vers-publish-toggle")).toBeNull();
    expect(qid("edcfg-vers-seed-0")).toBeNull();
    expect(qid("edcfg-vers-seed-1")).toBeNull();
    expect(qid("edcfg-vers-readonly-note")?.textContent).toContain("历史版本不会被改写");
    expect(qid("edcfg-vers-readonly-note")?.textContent).toContain("审计");
    expect(qid("edcfg-vers-row-0")?.textContent).toContain("v4");
    expect(qid("edcfg-vers-row-1")?.textContent).toContain("v5");

    await press("edcfg-vers-diff-0");
    expect(qid("edcfg-vers-diff-panel")).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("空集：服务端真实回答，并指向审计而不是发布", async () => {
    serve((url) => (url.includes("/api/employee-versions") ? Promise.resolve({ items: [] }) : Promise.resolve({})));
    await openVersions();
    expect(qid("edcfg-vers-empty")?.textContent).toContain("暂无版本记录");
    expect(qid("edcfg-vers-empty")?.textContent).toContain("审计");
  });
});

describe("EmployeeDetailModulePage — 版本对比（与当前生效版逐字段）", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  // 当前生效版（versionNo 最大）。
  const V6 = {
    id: "empv_6",
    employeeId: EMP,
    versionNo: 6,
    effectiveFrom: "2026-11-26T04:30:00.000Z",
    jobDescription: "负责产品助理工作：整理需求、会议要点与周报。",
    knowledgeScopes: ["product_assistant", "nist-ai-rmf-100-1"],
    skillRefs: [] as string[],
    grantIds: ["gr_A", "gr_B"],
    responsePolicy: { triggers: ["mention", "dm"], mode: "realtime", loopGuard: { maxTurnsPerConversation: 4, maxToolCallsPerRun: 8 } },
    memoryScope: { employeeScope: true, retentionDays: 30 },
    budget: { dailyTokens: 2000000 },
    changeNote: "v6 当前生效",
    createdBy: "human:kevin",
  };
  // 历史版：职责/范围/授权/策略都不同，budget 整个字段不存在（缺字段不补默认值）。
  const V5 = {
    id: "empv_5",
    employeeId: EMP,
    versionNo: 5,
    effectiveFrom: "2026-11-21T18:39:20.008Z",
    jobDescription: "负责产品助理工作：整理需求与会议要点。",
    knowledgeScopes: ["product_assistant"],
    skillRefs: [] as string[],
    grantIds: ["gr_A"],
    responsePolicy: { triggers: ["mention"], mode: "realtime", loopGuard: { maxTurnsPerConversation: 3, maxToolCallsPerRun: 8 } },
    memoryScope: { employeeScope: true, retentionDays: 30 },
    changeNote: "v5 旧版",
    createdBy: "human:kevin",
  };

  function serve(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => handler(url, init)) as never);
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  async function openVersions() {
    await renderAt(page, at("config"));
    await press("edcfg-rail-item-versions");
  }

  afterEach(() => {
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("点「与生效版对比」展开面板：首行是岗位职责的差异，集合与对象按各自形制比较", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url) => (url.includes("/api/employee-versions") ? Promise.resolve({ items: [V6, V5] }) : Promise.resolve({})));
    await openVersions();

    expect(qid("edcfg-vers-diff-panel")).toBeNull();
    // 行 0 = 生效版 v6，行 1 = 历史版 v5。
    expect(qid("edcfg-vers-effective-0")?.textContent).toContain("当前生效");
    await press("edcfg-vers-diff-1");

    const panel = qid("edcfg-vers-diff-panel");
    expect(panel).toBeTruthy();
    expect(qid("edcfg-vers-diff-1")?.getAttribute("aria-expanded")).toBe("true");
    expect(qid("edcfg-vers-diff-head")?.textContent).toContain("v6（当前生效）→ v5");

    const rowIds = Array.from(panel!.querySelectorAll('[data-testid^="edcfg-vers-diff-row-"]')).map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(rowIds).toHaveLength(9);
    expect(rowIds[0]).toBe("edcfg-vers-diff-row-jobDescription");

    // 岗位职责：文本不同 → 修改，两侧各显示自己的取值。
    expect(qid("edcfg-vers-diff-jobDescription-mark")?.textContent).toBe("修改");
    expect(qid("edcfg-vers-diff-jobDescription-base")?.textContent).toContain("周报");
    expect(qid("edcfg-vers-diff-jobDescription-target")?.textContent).toContain("整理需求与会议要点");

    // 集合：知识范围多一项 → 修改；技能引用两边都是空集 → 相同。
    expect(qid("edcfg-vers-diff-knowledgeScopes-mark")?.textContent).toBe("修改");
    expect(qid("edcfg-vers-diff-skillRefs-mark")?.textContent).toBe("相同");

    // 对象：深比较给出「修改」，并列出差异键名。
    expect(qid("edcfg-vers-diff-responsePolicy-mark")?.textContent).toBe("修改");
    const keys = must(qid("edcfg-vers-diff-responsePolicy-keys"), "文本节点").textContent;
    expect(keys).toContain("triggers");
    expect(keys).toContain("loopGuard");
    // 完全相同的对象不列差异键。
    expect(qid("edcfg-vers-diff-memoryScope-mark")?.textContent).toBe("相同");
    expect(qid("edcfg-vers-diff-memoryScope-keys")).toBeNull();

    // 切到生效版自己：说清「就是当前生效版」，各字段相同；再点一次收起。
    await press("edcfg-vers-diff-0");
    expect(qid("edcfg-vers-diff-panel")?.textContent).toContain("就是当前生效版");
    expect(qid("edcfg-vers-diff-jobDescription-mark")?.textContent).toBe("相同");
    await press("edcfg-vers-diff-close");
    expect(qid("edcfg-vers-diff-panel")).toBeNull();
  });

  it("该版缺字段时写「该版无此字段」：不补默认值、不显示 0", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url) => (url.includes("/api/employee-versions") ? Promise.resolve({ items: [V6, V5] }) : Promise.resolve({})));
    await openVersions();
    await press("edcfg-vers-diff-1");

    expect(qid("edcfg-vers-diff-budget-mark")?.textContent).toBe("删除");
    expect(qid("edcfg-vers-diff-budget-base")?.textContent).toContain("2000000");
    expect(qid("edcfg-vers-diff-budget-base")?.textContent).not.toContain("该版无此字段");
    const missingSide = must(qid("edcfg-vers-diff-budget-target"), "文本节点").textContent;
    expect(missingSide).toContain("该版无此字段");
    expect(missingSide).not.toMatch(/\d/);
  });

  it("对比是纯读：展开、切换、收起期间一个写请求都不发，也不新增读请求", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Array<{ url: string; method: string }> = [];
    serve((url, init) => {
      calls.push({ url, method: (init?.method ?? "GET").toUpperCase() });
      if (url.includes("/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      return Promise.resolve({});
    });
    await openVersions();
    const before = calls.length;

    await press("edcfg-vers-diff-1");
    await press("edcfg-vers-diff-0");
    await press("edcfg-vers-diff-0");

    expect(qid("edcfg-vers-diff-panel")).toBeNull();
    expect(calls.filter((c) => c.method !== "GET")).toHaveLength(0);
    expect(calls.length).toBe(before);
  });
});

describe("EmployeeDetailModulePage — 配置块的数据来源与读取时刻", () => {
  const qid = (t: string) => container.querySelector(`[data-testid="${t}"]`);
  const PROFILE = "emp-a3f1b2c4"; // emp_A3F1B2C4D5E6 → 尾段 8 位小写

  /** 七个配置块各自读口的真回包形状，一网打尽（切分类时页面会按需再问）。 */
  function serveAll() {
    mockApi((url) => {
      if (url.includes("/agent-api/api/employee?id=")) {
        return Promise.resolve({ id: EMP, name: "小鲤", title: "客服专员", lifecycleState: "active", revision: 3 });
      }
      if (url.includes("/agent-api/api/effective-config")) {
        return Promise.resolve({ grants: [], version: { versionNo: 1, knowledgeScopes: [] }, snapshotRef: "snap_1" });
      }
      if (url.includes("/agent-api/api/matrix")) {
        return Promise.resolve({ items: [{ employeeId: EMP, skillCount: 1, skillRefs: ["kb"] }] });
      }
      if (url.includes("/api/skills")) return Promise.resolve([{ name: "kb", enabled: true }]);
      if (url.includes("/api/tools/toolsets")) {
        return Promise.resolve({ toolsets: [{ name: "core", label: "核心工具", enabled: true }] });
      }
      if (url.includes("/agent-api/api/mcp/servers")) return Promise.resolve({ servers: [] });
      if (url.includes("/agent-api/api/employee-versions")) {
        return Promise.resolve({ items: [{ id: "empv_1", versionNo: 1, effectiveFrom: "2026-11-20T02:00:00Z", changeNote: "首版" }] });
      }
      if (url.includes(`/api/profiles/${PROFILE}/soul`)) return Promise.resolve({ content: "你是谁", exists: true });
      if (url.includes("/api/profiles")) {
        return Promise.resolve({ profiles: [{ name: PROFILE, model: "deepseek-v4", provider: "opencode-go" }] });
      }
      return Promise.resolve({});
    });
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  /** 七块 → 它的中文业务来源名。 */
  const BLOCKS: ReadonlyArray<{ sub: string; block: string; source: string }> = [
    { sub: "identity", block: "identity", source: "员工档案" },
    { sub: "lifecycle", block: "lifecycle", source: "员工档案" },
    { sub: "permission", block: "permission", source: "授权记录" },
    { sub: "capability", block: "capability", source: "能力矩阵" },
    { sub: "tools", block: "tools", source: "运行时工具配置" },
    { sub: "versions", block: "versions", source: "版本链" },
    { sub: "model", block: "model", source: "运行时档案" },
  ];

  it("(a) 身份块底部标出「数据来源：员工档案」", async () => {
    serveAll();
    await renderAt(page, at("config"));
    const line = qid("edcfg-source-identity");
    expect(line).toBeTruthy();
    expect(line?.textContent).toContain("数据来源：员工档案");
  });

  it("(b) 同一行写出「读取于 HH:mm:ss」，且不冒充服务端的更新时间", async () => {
    serveAll();
    await renderAt(page, at("config"));
    const txt = must(qid("edcfg-source-identity"), "文本节点").textContent;
    expect(txt).toMatch(/读取于 \d{2}:\d{2}:\d{2}/);
    // 口径纪律：这一刻是浏览器收到回包的时刻，不是服务端生成/更新时间。
    expect(txt).not.toContain("数据更新于");
    expect(txt).not.toContain("生成于");
  });

  it("(c) 七块都有一行来源，文案里没有网址、端口号与档案名", async () => {
    serveAll();
    await renderAt(page, at("config"));
    for (const b of BLOCKS) {
      await press(`edcfg-rail-item-${b.sub}`);
      const line = qid(`edcfg-source-${b.block}`);
      expect(line, b.block).toBeTruthy();
      const txt = must(line, "文本节点").textContent;
      expect(txt, b.block).toContain(`数据来源：${b.source}`);
      expect(txt, b.block).toMatch(/读取于 \d{2}:\d{2}:\d{2}/);
      expect(txt, b.block).not.toMatch(/https?:\/\//);
      expect(txt, b.block).not.toMatch(/\d{4,5}/); // 端口号形态；时刻只有两位一组
      expect(txt, b.block).not.toContain("emp-");
      expect(txt, b.block).not.toContain("localhost");
    }
  });
});

/* ------------------------------------------------------------------ *
 * 实时配置写口：预算上限 / 知识范围（2026-12-03 起知识范围改走版本写入）
 * ------------------------------------------------------------------ */

describe("EmployeeDetailModulePage — 实时配置（预算上限 / 知识范围）", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const EMPLOYEE = {
    id: EMP,
    name: "AgentOS 产品助理",
    title: "产品助理",
    department: "产品部",
    lifecycleState: "active",
    revision: 5,
  };

  type Call = { url: string; init?: RequestInit };

  function serve(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => handler(url, init)) as never);
  }

  async function typeInto(testid: string, value: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | null;
    expect(el, testid).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(el!, value);
      el!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function press(testid: string) {
    const el = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
    expect(el, testid).toBeTruthy();
    await act(async () => {
      el!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  async function openSub(sub: "budget" | "knowledge") {
    await renderAt(page, at("config"));
    await press(`edcfg-rail-item-${sub}`);
  }

  afterEach(() => {
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("预算上限：缺值显示「未设置上限」而不是 0；生效版与档案都没有才留空，改动后按钮叫「保存为新版本」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url) => {
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE, budget: null });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({ version: { versionNo: 3 }, liveConfig: null, overrides: [] });
      }
      return Promise.resolve({});
    });
    await openSub("budget");

    expect(qid("edcfg-budget-limit-current")?.textContent).toBe("当前：未设置上限");
    expect((qid("edcfg-budget-limit-input") as HTMLInputElement).value).toBe("");
    expect((qid("edcfg-budget-limit-save") as HTMLButtonElement).disabled).toBe(true);

    await typeInto("edcfg-budget-limit-input", "250");
    const save = must(qid("edcfg-budget-limit-save"), "预算保存按钮") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    expect(save.textContent).toBe("保存为新版本");
    // 本节的生效声明不再承诺「立即生效」（写的是新版本，生效按回包 effectiveFrom）。
    expect(qid("edcfg-effect-budget")?.textContent).toBe("生效条件：新建一个版本，按该版本的生效时间生效（本页不指定计划时间）");
  });

  it("预算被实时层覆盖：上限取 liveConfig，卡上标「已覆盖版本 v3 的预算」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url) => {
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE, budget: { monthlyCostUsd: 10 } });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({
          version: { versionNo: 3 },
          liveConfig: { budget: { monthlyCostUsd: 80 } },
          overrides: ["budget"],
        });
      }
      return Promise.resolve({});
    });
    await openSub("budget");

    expect(qid("edcfg-budget-limit-current")?.textContent).toBe("当前：$80.00");
    expect(qid("edcfg-budget-limit-override")?.textContent).toBe("已覆盖版本 v3 的预算");
  });

  it("预算版本写失败：上游码与原文上屏并可手动重试，不画假成功", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let posts = 0;
    serve((url, init) => {
      if (init?.method === "POST" && url.includes("/api/employee-versions")) {
        posts += 1;
        return Promise.reject(
          new ApiError("权限不足", {
            status: 403,
            body: JSON.stringify({ code: "auth.forbidden", message: "只有责任人能改预算" }),
            url,
            requestId: "rid-budget-403",
          }),
        );
      }
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE, budget: null });
      if (url.includes("/api/effective-config")) {
        // 版本写要求完整版本体：生效读数必须六字段齐全，POST 才会发出去。
        return Promise.resolve({
          version: {
            versionNo: 3,
            jobDescription: "负责售前咨询",
            knowledgeScopes: ["kb_sales"],
            skillRefs: ["kb"],
            grantIds: ["gr_A1B2C3D4E5"],
            responsePolicy: { triggers: ["mention"] },
            memoryScope: { profile: "read" },
            budget: { monthlyCostUsd: 10 },
          },
          liveConfig: null,
          overrides: [],
        });
      }
      return Promise.resolve({});
    });
    await openSub("budget");

    await typeInto("edcfg-budget-limit-input", "50");
    await press("edcfg-budget-limit-save");

    const err = must(qid("edcfg-budget-limit-error"), "文本节点").textContent;
    expect(err).toContain("auth.forbidden");
    expect(err).toContain("权限不足");
    expect(err).toContain("rid-budget-403");
    expect(qid("edcfg-budget-limit-status")).toBeNull();
    expect(qid("edcfg-budget-limit-version")).toBeNull();
    expect(qid("edcfg-budget-limit-current")?.textContent).toBe("当前：$10.00");

    await press("edcfg-budget-limit-retry");
    expect(posts).toBe(2);
  });

  it("知识范围：保存写新版本（六字段齐全 + 新 knowledgeScopes），不 PATCH、不承诺立即生效", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    const VERSION_ROW = {
      id: "empv_3",
      versionNo: 3,
      jobDescription: "负责售前咨询",
      knowledgeScopes: ["sp_a"],
      skillRefs: ["kb"],
      grantIds: ["gr_A1B2C3D4E5"],
      responsePolicy: { triggers: ["mention"] },
      memoryScope: { profile: "read" },
    };
    serve((url, init) => {
      calls.push({ url, init });
      if (init?.method === "POST" && url.includes("/api/employee-versions")) {
        return Promise.resolve({ id: "empv_4", versionNo: 4, effectiveFrom: "2026-12-03T06:20:00Z" });
      }
      if (init?.method === "PATCH") {
        return Promise.reject(new Error("知识范围不应再走 PATCH"));
      }
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({
          version: { ...VERSION_ROW },
          liveConfig: { knowledgeScopes: ["sp_a"] },
          overrides: ["knowledgeScopes"],
        });
      }
      if (url.includes("/api/knowledge/spaces")) {
        return Promise.resolve({
          spaces: [
            { space_id: "sp_a", name: "产品知识库" },
            { space_id: "sp_b", name: "财务知识库" },
          ],
        });
      }
      return Promise.resolve({});
    });
    await openSub("knowledge");

    expect(qid("edcfg-knowledge-scopes-count")?.textContent).toBe("已选 1 个分区");
    expect((qid("edcfg-knowledge-scope-toggle-0") as HTMLInputElement).checked).toBe(true);
    expect((qid("edcfg-knowledge-scope-toggle-1") as HTMLInputElement).checked).toBe(false);
    expect(qid("edcfg-knowledge-scopes-override")?.textContent).toBe("已覆盖版本 v3 的知识范围");

    await press("edcfg-knowledge-scope-toggle-1");
    expect(qid("edcfg-knowledge-scopes-count")?.textContent).toBe("已选 2 个分区");
    await press("edcfg-knowledge-scopes-save");

    expect(calls.find((c) => c.init?.method === "PATCH")).toBeUndefined();
    const post = calls.find((c) => c.init?.method === "POST" && c.url.includes("/api/employee-versions"));
    const body = JSON.parse(String(post!.init!.body));
    expect(body.employeeId).toBe(EMP);
    expect(body.knowledgeScopes).toEqual(["sp_a", "sp_b"]);
    // 其余五个必填字段原样沿用生效值，缺一个 BFF 就 400。
    expect(body.jobDescription).toBe(VERSION_ROW.jobDescription);
    expect(body.skillRefs).toEqual(VERSION_ROW.skillRefs);
    expect(body.grantIds).toEqual(VERSION_ROW.grantIds);
    expect(body.responsePolicy).toEqual(VERSION_ROW.responsePolicy);
    expect(body.memoryScope).toEqual(VERSION_ROW.memoryScope);
    expect(body.changeNote).toBe("调整知识范围（管理台）");

    const version = must(qid("edcfg-knowledge-scopes-version"), "版本行").textContent;
    expect(version).toContain("已创建版本 v4");
    expect(version).toContain("生效时机未知");
    // 不做乐观更新：重读的生效范围仍是旧值，不把刚提交的集合画成已生效。
    expect(qid("edcfg-knowledge-scopes-count")?.textContent).toBe("已选 1 个分区");
    // 本节声明不再承诺「立即生效」。
    expect(qid("edcfg-effect-knowledge")?.textContent).toBe("生效条件：新建一个版本，按该版本的生效时间生效（本页不指定计划时间）");
  });

  it("知识范围版本写失败：400 employee.invalid_field 原文上屏，不画成功", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serve((url, init) => {
      if (init?.method === "POST" && url.includes("/api/employee-versions")) {
        return Promise.reject(
          new ApiError("knowledgeScopes invalid", {
            status: 400,
            body: JSON.stringify({ code: "employee.invalid_field", message: "knowledgeScopes invalid" }),
            url,
            requestId: "rid-know-400",
          }),
        );
      }
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({
          version: {
            id: "empv_3",
            versionNo: 3,
            jobDescription: "负责售前咨询",
            knowledgeScopes: ["sp_a"],
            skillRefs: ["kb"],
            grantIds: ["gr_A1B2C3D4E5"],
            responsePolicy: { triggers: ["mention"] },
            memoryScope: { profile: "read" },
          },
          liveConfig: null,
          overrides: [],
        });
      }
      if (url.includes("/api/knowledge/spaces")) {
        return Promise.resolve({ spaces: [{ space_id: "sp_a", name: "产品知识库" }, { space_id: "sp_b", name: "财务知识库" }] });
      }
      return Promise.resolve({});
    });
    await openSub("knowledge");
    await press("edcfg-knowledge-scope-toggle-1");
    await press("edcfg-knowledge-scopes-save");

    const err = must(qid("edcfg-knowledge-scopes-save-error"), "错误行").textContent;
    expect(err).toContain("employee.invalid_field");
    expect(err).toContain("knowledgeScopes invalid");
    expect(err).toContain("rid-know-400");
    expect(qid("edcfg-knowledge-scopes-version")).toBeNull();
    // 失败不改写生效基线：已生效的 sp_a 仍在，草稿里的新勾选也没有被冒充成已保存。
    expect((qid("edcfg-knowledge-scope-toggle-0") as HTMLInputElement).checked).toBe(true);
    expect(qid("edcfg-knowledge-scopes-status")).toBeNull();
  });

  it("当前范围里有分区列表未收录的条目：仍显示且可取消，新版本体里去掉它", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    const calls: Call[] = [];
    serve((url, init) => {
      calls.push({ url, init });
      if (init?.method === "POST" && url.includes("/api/employee-versions")) {
        return Promise.resolve({ id: "empv_4", versionNo: 4, effectiveFrom: "2026-12-03T06:20:00Z" });
      }
      if (url.includes("/api/employee?id=")) return Promise.resolve({ ...EMPLOYEE });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({
          version: {
            versionNo: 3,
            jobDescription: "负责售前咨询",
            knowledgeScopes: ["sp_a", "legacy_sp"],
            skillRefs: ["kb"],
            grantIds: ["gr_A1B2C3D4E5"],
            responsePolicy: { triggers: ["mention"] },
            memoryScope: { profile: "read" },
          },
          liveConfig: { knowledgeScopes: ["sp_a", "legacy_sp"] },
          overrides: ["knowledgeScopes"],
        });
      }
      if (url.includes("/api/knowledge/spaces")) {
        return Promise.resolve({ spaces: [{ space_id: "sp_a", name: "产品知识库" }] });
      }
      return Promise.resolve({});
    });
    await openSub("knowledge");

    expect((qid("edcfg-knowledge-scope-toggle-1") as HTMLInputElement).checked).toBe(true);
    expect(qid("edcfg-knowledge-scope-1")?.textContent).toContain("分区列表未收录");

    await press("edcfg-knowledge-scope-toggle-1");
    await press("edcfg-knowledge-scopes-save");

    const post = calls.find((c) => c.init?.method === "POST" && c.url.includes("/api/employee-versions"));
    expect(JSON.parse(String(post!.init!.body)).knowledgeScopes).toEqual(["sp_a"]);
  });

  it("知识范围读失败：原样显示原因并可重试，不画假范围", async () => {
    serve((url) => {
      if (url.includes("/api/employee?id=")) {
        return Promise.reject(
          new ApiError("服务暂时不可用。", { status: 502, body: "", url, requestId: "rid-know-502" }),
        );
      }
      return Promise.resolve({ spaces: [] });
    });
    await openSub("knowledge");

    const err = must(qid("edcfg-knowledge-scopes-error"), "文本节点").textContent;
    expect(err).toContain("服务暂时不可用");
    expect(qid("edcfg-knowledge-scopes-retry")).toBeTruthy();
    expect(qid("edcfg-knowledge-scope-toggle-0")).toBeNull();
  });
});

describe("EmployeeDetailModulePage — 工具与 MCP 的读口地址", () => {
  const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
  const asked = (): string[] => vi.mocked(fetchJSON).mock.calls.map((call) => String(call[0]));

  async function openTools(handler: (url: string) => Promise<unknown>) {
    vi.mocked(fetchJSON).mockImplementation(((url: string) => handler(url)) as never);
    await renderAt(page, at("config"));
    const rail = container.querySelector('[data-testid="edcfg-rail-item-tools"]') as HTMLElement | null;
    expect(rail, "edcfg-rail-item-tools").toBeTruthy();
    await act(async () => {
      rail!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
  }

  it("MCP 清单读 dashboard 的 /api/mcp/servers，不再问 BFF 的幻影路由", async () => {
    // `hermes_cli/web_routers/mcp.py:94` 注册了 GET /api/mcp/servers，且
    // `/api/mcp/` 在 v4 代理白名单里；`/agent-api/api/mcp/servers` 不在 BFF 的
    // PROXY_ROUTES，只会 404。这一条把地址逐字钉住，并证明真回包形状能上屏。
    await openTools((url) => {
      if (url === "/api/mcp/servers") {
        return Promise.resolve({ servers: [{ name: "filesystem", transport: "stdio" }] });
      }
      if (url.startsWith("/api/tools/toolsets")) return Promise.resolve({ toolsets: [] });
      return Promise.resolve({});
    });

    expect(asked()).toContain("/api/mcp/servers");
    expect(asked().join("\n")).not.toContain("/agent-api/api/mcp/servers");
    // 成功态只由真数据达成：名单在，失败文案与空态都不在。
    expect(qid("edcfg-mcp-list")).toBeTruthy();
    expect(qid("edcfg-mcp-row-0")?.textContent).toContain("filesystem");
    expect(qid("edcfg-mcp-failed")).toBeNull();
    expect(qid("edcfg-mcp-empty")).toBeNull();
  });

  it("MCP 读口被拒时如实报未接线，不画静默空列表", async () => {
    await openTools((url) => {
      if (url === "/api/mcp/servers") return missing(url);
      if (url.startsWith("/api/tools/toolsets")) return Promise.resolve({ toolsets: [] });
      return Promise.resolve({});
    });

    expect(qid("edcfg-mcp-failed")?.textContent).toContain("未接线");
    expect(qid("edcfg-mcp-list")).toBeNull();
    expect(qid("edcfg-mcp-empty")).toBeNull();
  });
});
