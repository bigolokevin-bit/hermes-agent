// @vitest-environment jsdom
//
// console-capabilities-gates 4.1 —— 提案行的三个审核动作：
//   · 批准 / 驳回走提案服务（8104）真实动作端点；
//   · 「要求补充」服务端没有端点 ⇒ 按钮不可点（disabled + aria-disabled + data-available=0 + title）；
//   · 每条提案上屏「凭什么批」：来源 / 生成时刻 / 当前状态，缺字段写「服务端无此字段」；
//   · 写成功按服务端平台返回显示状态并重读列表；失败显示原因与请求编号，状态不变、不出现「已批准」。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapSkillsPane } from "./SkillsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown; headers?: Record<string, string> };

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json", ...headers }),
  } as unknown as Response;
}

const routes = new Map<string, Reply>();
const calls: { url: string; method: string; headers: Record<string, string>; body: string | null }[] = [];

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  calls.length = 0;
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({
        url,
        method,
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: typeof init?.body === "string" ? init.body : null,
      });
      const hit =
        routes.get(`${method} ${url}`) ??
        routes.get(url) ??
        routes.get(`${method} ${new URL(url, "http://x").pathname}`) ??
        routes.get(new URL(url, "http://x").pathname);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body, hit.headers);
    }),
  );
}

const PROPOSAL = {
  proposalId: "ap_1",
  name: "检索增强",
  status: "pending_review",
  submittedBy: { id: "emp_01" },
  submittedAt: "2026-11-25T02:30:00Z",
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  // 写门四件里的 CSRF 双提交：页面上有同名 cookie 才会带头。
  document.cookie = "console_csrf=csrf-probe";
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/capabilities"]}>
        <CapSkillsPane />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const q = (sel: string) => container.querySelector<HTMLElement>(sel);
const click = async (sel: string) => {
  const node = q(sel);
  if (!node) throw new Error(`未找到 ${sel}`);
  await act(async () => {
    node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe("提案审核 4.1", () => {
  it("每条提案写出「凭什么批」三项；「要求补充」不可点且点名服务端无端点", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [], asOf: "2026-12-01T02:00:00Z" } },
      "/api/skill-proposals": { status: 200, body: { items: [PROPOSAL], nextCursor: null } },
    });
    await mount();

    const meta = q('[data-testid="cap-proposal-meta-ap_1"]');
    expect(must(meta, "文本节点").textContent).toContain("来源 emp_01");
    expect(must(meta, "文本节点").textContent).toContain("生成");
    expect(must(meta, "文本节点").textContent).toContain("状态 待审");

    const supplement = q('[data-testid="cap-proposal-supplement-ap_1"]') as HTMLButtonElement;
    expect(supplement.disabled).toBe(true);
    expect(supplement.getAttribute("aria-disabled")).toBe("true");
    expect(supplement.getAttribute("data-available")).toBe("0");
    expect(supplement.getAttribute("title")).toContain("服务端无此端点");

    // 批准可点；驳回在填理由前不可点。
    expect((q('[data-testid="cap-proposal-approve-ap_1"]') as HTMLButtonElement).disabled).toBe(false);
    const reject = q('[data-testid="cap-proposal-reject-ap_1"]') as HTMLButtonElement;
    expect(reject.disabled).toBe(true);
    expect(reject.getAttribute("title")).toContain("驳回需要理由");

    // 点击「要求补充」不发任何请求。
    const before = calls.length;
    await click('[data-testid="cap-proposal-supplement-ap_1"]');
    expect(calls.length).toBe(before);
  });

  it("批准成功：走真实动作端点（写门四件齐），按服务端平台返回显示状态并重读列表", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [] } },
      "/api/skill-proposals": { status: 200, body: { items: [PROPOSAL], nextCursor: null } },
      "POST /agent-api/api/skill-proposals/ap_1/approve": {
        status: 200,
        body: { proposalId: "ap_1", status: "approved" },
      },
    });
    await mount();
    const listReads = () => calls.filter((call) => call.method === "GET" && call.url.includes("/api/skill-proposals")).length;
    const skillReads = () => calls.filter((call) => call.method === "GET" && call.url.includes("/api/skills")).length;
    const firstReads = listReads();
    const firstSkillReads = skillReads();

    await click('[data-testid="cap-proposal-approve-ap_1"]');

    const write = calls.find((call) => call.method === "POST" && call.url.includes("/ap_1/approve"));
    expect(write).toBeTruthy();
    expect(write?.headers["x-console-write"]).toBe("1");
    expect(write?.headers["x-console-csrf"]).toBe("csrf-probe");
    expect(String(write?.headers["idempotency-key"] ?? "")).toMatch(/^proposal-approve-ap_1-/);
    expect(write?.body).toBe("{}");

    const result = q('[data-testid="cap-proposal-result-ap_1"]');
    expect(result?.getAttribute("data-phase")).toBe("ok");
    expect(must(result, "文本节点").textContent).toContain("批准已写入");
    expect(must(result, "文本节点").textContent).toContain("服务端返回状态 已批准");
    // 写完必须重读列表：列表 GET 至少多一次。
    expect(listReads()).toBeGreaterThan(firstReads);
    // 技能台账也要重读：批准改的是员工可用技能，只重读提案台账会让上方台账停在旧读数。
    expect(skillReads()).toBeGreaterThan(firstSkillReads);
  });

  it("批准失败：显示原因与请求编号，状态不变，页面上不出现「已批准」", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [] } },
      "/api/skill-proposals": { status: 200, body: { items: [PROPOSAL], nextCursor: null } },
      "POST /agent-api/api/skill-proposals/ap_1/approve": {
        status: 403,
        body: { code: "skill.approver_required", message: "agent 不能自批，需要具名人类审批人" },
        headers: { "x-console-request-id": "rid-403-abc" },
      },
    });
    await mount();
    await click('[data-testid="cap-proposal-approve-ap_1"]');

    const result = q('[data-testid="cap-proposal-result-ap_1"]');
    expect(result?.getAttribute("data-phase")).toBe("fail");
    expect(must(result, "文本节点").textContent).toContain("批准没有成功");
    expect(must(result, "文本节点").textContent).toContain("agent 不能自批");
    expect(must(result, "文本节点").textContent).toContain("状态未变");
    expect(must(result, "文本节点").textContent).toContain("rid-403-abc");
    // 行状态仍是「待审」；该行内不出现「已批准」。
    //（失败句本身含「不当作已批准」的否定说明，所以只查行、不查整页。）
    expect(must(q('[data-testid="cap-proposal-meta-ap_1"]'), "文本节点").textContent).toContain("状态 待审");
    expect(must(q('[data-testid="cap-proposal-row"]'), "文本节点").textContent).not.toContain("已批准");
    // 失败不重读列表（没有乐观改状态，也就没有刷新必要）。
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("驳回：理由为空时不可点，填了理由才发写口且体里带 reason", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [] } },
      "/api/skill-proposals": { status: 200, body: { items: [PROPOSAL], nextCursor: null } },
      "POST /agent-api/api/skill-proposals/ap_1/reject": {
        status: 200,
        body: { proposalId: "ap_1", status: "rejected" },
      },
    });
    await mount();
    const input = q('[data-testid="cap-proposal-reason"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "评测未过门槛");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    const reject = q('[data-testid="cap-proposal-reject-ap_1"]') as HTMLButtonElement;
    expect(reject.disabled).toBe(false);
    expect(reject.getAttribute("data-available")).toBe("1");

    await click('[data-testid="cap-proposal-reject-ap_1"]');
    const write = calls.find((call) => call.method === "POST" && call.url.includes("/ap_1/reject"));
    expect(write?.body).toBe(JSON.stringify({ reason: "评测未过门槛" }));
    expect(must(q('[data-testid="cap-proposal-result-ap_1"]'), "文本节点").textContent).toContain("服务端返回状态 已驳回");
  });
});
