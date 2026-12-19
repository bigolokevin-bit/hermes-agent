// @vitest-environment jsdom
// 定时任务页：真实 `/api/cron/jobs`、人话调度、北京时间到分、
// 缺失值「—」+原因、403/404 同体、四态与复现腿；
// 暂停/启用走写门（三门头 + 回读确认），「立即执行」仍是禁用占位。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { CronModulePage } from "./CronModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(entry: string): Promise<void> {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}><CronModulePage /></MemoryRouter>);
  });
}

const text = (): string => document.body.textContent ?? "";
const rows = (): Element[] => [...document.querySelectorAll("[data-testid='cron5-row']")];

const JOB = {
  id: "job_12345678",
  name: "l7-state-backup",
  schedule: { kind: "cron", expr: "10 4 * * *", display: "10 4 * * *" },
  enabled: true,
  next_run_at: "2026-11-20T04:10:00+08:00",
  last_run_at: "2026-11-19T04:10:48.973546+08:00",
  last_status: "ok",
};

async function mount(payload: unknown = [JOB], entry = "/work?tab=board&view=cron"): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((url?: string) => {
    if (!url) return Promise.resolve([]);
    return Promise.resolve(payload);
  });
  await render(entry);
  await waitFor(() => !document.querySelector(".animate-pulse"), "settled");
}

const rejects = (status: number, requestId?: string) => (url?: string) => {
  if (!url) return Promise.resolve([]);
  return Promise.reject(new ApiError("failed", { status, body: "{}", url, requestId }));
};

beforeEach(() => api.fetchJSON.mockReset());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("real cron read", () => {
  it("asks the Hermes cron read route and renders the job", async () => {
    await mount();
    expect(api.fetchJSON).toHaveBeenCalledWith("/api/cron/jobs");
    expect(rows()).toHaveLength(1);
    expect(text()).toContain("l7-state-backup");
    expect(document.querySelector("[data-testid='cron5-schedule']")?.textContent).toContain("每天 04:10");
    expect(document.querySelector("[data-testid='cron5-last']")?.textContent).toContain("2026-11-19 04:10");
    expect(document.querySelector("[data-testid='cron5-next']")?.textContent).toContain("2026-11-20 04:10");
    expect(document.querySelector("[data-testid='cron5-status']")?.textContent).toBe("启用");
    expect(document.querySelector("[data-testid='cron5-result']")?.textContent).toContain("成功");
  });

  it("keeps missing schedule/time/status as 「—」 with reasons, never 0", async () => {
    await mount([{ name: "最小任务" }]);
    expect(text()).toContain("调度：—");
    expect(text()).toContain("上次运行：—");
    expect(text()).toContain("下次运行：—");
    expect(text()).toContain("待核实");
    expect(document.querySelector("[data-testid='cron5-status']")?.textContent).toBe("待核实");
    expect(text()).toContain("接口没有提供调度表达式");
    expect(text()).toContain("接口没有提供上次运行时间");
    expect(text()).toContain("还没有运行记录");
    expect(text()).not.toMatch(/1970|NaN|: 0\b/);
  });

  it("shows failed results with a human reason and keeps disabled rows visible", async () => {
    await mount([
      { name: "失败任务", enabled: false, schedule: "*/5 * * * *", last_status: "error", last_error: "远端拒绝了连接" },
    ]);
    expect(document.querySelector("[data-testid='cron5-schedule']")?.textContent).toContain("每 5 分钟");
    expect(document.querySelector("[data-testid='cron5-result']")?.textContent).toContain("失败");
    expect(text()).toContain("远端拒绝了连接");
    expect(document.querySelector("[data-testid='cron5-status']")?.textContent).toBe("停用");
    expect(rows()[0]?.className).toContain("opacity-60");
  });

  it("shows the run count from repeat.completed and flags delivery failures next to a successful run", async () => {
  await mount([
    {
      ...JOB,
      repeat: { times: null, completed: 19 },
      last_status: "ok",
      last_delivery_error: "飞书返回 99991663：机器人不在群内",
    },
  ]);
  expect(document.querySelector("[data-testid='cron5-runs']")?.textContent).toContain("已运行：19 次");
  const result = document.querySelector("[data-testid='cron5-result']")?.textContent;
  expect(result).toContain("成功，但结果投递失败");
  const delivery = document.querySelector("[data-testid='cron5-delivery']");
  expect(delivery?.textContent).toContain("投递：失败");
  expect(delivery?.textContent).toContain("机器人不在群内");
});

it("never invents a run count or a delivery verdict the payload did not carry", async () => {
  await mount([{ ...JOB, last_delivery_unverified: true }]);
  expect(document.querySelector("[data-testid='cron5-runs']")?.textContent).toContain("已运行：—");
  expect(text()).toContain("接口没有提供累计运行次数");
  expect(document.querySelector("[data-testid='cron5-delivery']")?.textContent).toContain("投递：未确认");
  expect(text()).not.toContain("已运行：0 次");
});

describe("pause and resume through the write gate", () => {
  const JOB_ID = JOB.id;

  function stubGate(opts: {
    verified?: Record<string, unknown> | null;
    after?: Record<string, unknown>;
    postError?: Error;
  }): void {
    let reads = 0;
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation((url?: string, init?: { method?: string }) => {
      if (!url) return Promise.resolve([]);
      if (init?.method === "POST") {
        if (opts.postError) return Promise.reject(opts.postError);
        return Promise.resolve(opts.verified === null ? { ok: true } : { ok: true, verified: opts.verified, upstream: {} });
      }
      reads += 1;
      return Promise.resolve(reads === 1 ? [JOB] : [opts.after ?? { ...JOB, enabled: false, state: "paused" }]);
    });
  }

  async function mountStubbed(): Promise<void> {
    await render("/work?tab=board&view=cron");
    await waitFor(() => !document.querySelector(".animate-pulse"), "settled");
  }

  const toggle = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>("[data-testid='cron5-toggle']")!;
  const statusText = (): string | null | undefined =>
    document.querySelector("[data-testid='cron5-status']")?.textContent;

  beforeEach(() => {
    document.cookie = "console_csrf=csrf-test";
  });
  afterEach(() => {
    document.cookie = "console_csrf=; max-age=0";
  });

  it("pauses through the gate with all three headers and paints the server's readback", async () => {
    stubGate({ verified: { id: JOB_ID, enabled: false, state: "paused" } });
    await mountStubbed();
    expect(toggle().disabled).toBe(false);
    await act(async () => toggle().click());
    await waitFor(() => statusText() === "停用", "readback painted as paused");
    const post = api.fetchJSON.mock.calls.find(([, init]) => (init as { method?: string } | undefined)?.method === "POST");
    expect(post?.[0]).toBe(`/agent-api/api/cron/jobs/${JOB_ID}/pause`);
    const init = post?.[1] as { body?: string; headers?: Record<string, string> } | undefined;
    expect(init?.body).toBe("{}");
    expect(init?.headers?.["x-console-write"]).toBe("1");
    expect(init?.headers?.["X-Console-CSRF"]).toBe("csrf-test");
    expect(init?.headers?.["Idempotency-Key"]).toMatch(/^cron-toggle-\d+$/);
    expect(post?.[2]).toEqual({ skipProfileScope: true });
    expect(rows()[0]?.getAttribute("data-status")).toBe("disabled");
    expect(document.querySelector("[data-testid='cron5-write-flash']")?.textContent).toContain("已暂停");
    expect(document.querySelector("[data-testid='cron5-toggle-error']")).toBeNull();
    expect(text()).not.toMatch(/pause|resume/i);
  });

  it("resumes a paused job and shows the state the server read back", async () => {
    api.fetchJSON.mockReset();
    let reads = 0;
    api.fetchJSON.mockImplementation((url?: string, init?: { method?: string }) => {
      if (!url) return Promise.resolve([]);
      if (init?.method === "POST") return Promise.resolve({ ok: true, verified: { id: JOB_ID, enabled: true, state: "scheduled" } });
      reads += 1;
      return Promise.resolve([{ ...JOB, enabled: reads === 1 ? false : true, state: reads === 1 ? "paused" : "scheduled" }]);
    });
    await mountStubbed();
    expect(statusText()).toBe("停用");
    expect(toggle().textContent).toBe("启用");
    await act(async () => toggle().click());
    await waitFor(() => statusText() === "启用", "readback painted as enabled");
    const post = api.fetchJSON.mock.calls.find(([, init]) => (init as { method?: string } | undefined)?.method === "POST");
    expect(post?.[0]).toBe(`/agent-api/api/cron/jobs/${JOB_ID}/resume`);
    expect(document.querySelector("[data-testid='cron5-write-flash']")?.textContent).toContain("已启用");
  });

  it("never flips the row itself when the gate cannot verify the write", async () => {
    stubGate({ verified: null });
    await mountStubbed();
    await act(async () => toggle().click());
    await waitFor(() => !!document.querySelector("[data-testid='cron5-toggle-error']"), "unverified notice");
    expect(statusText()).toBe("启用");
    expect(rows()[0]?.getAttribute("data-status")).toBe("enabled");
    expect(document.querySelector("[data-testid='cron5-toggle-error']")?.textContent).toContain(
      "动作已经被接受，但写门回读仍是旧状态",
    );
    expect(document.querySelector("[data-testid='cron5-write-flash']")).toBeNull();
    expect(text()).not.toMatch(/console\.write_unverified/);
  });

  it("refuses to write without a CSRF cookie and never sends the POST", async () => {
    document.cookie = "console_csrf=; max-age=0";
    stubGate({ verified: { id: JOB_ID, enabled: false, state: "paused" } });
    await mountStubbed();
    await act(async () => toggle().click());
    await waitFor(() => !!document.querySelector("[data-testid='cron5-toggle-error']"), "no_session notice");
    expect(api.fetchJSON.mock.calls.some(([, init]) => (init as { method?: string } | undefined)?.method === "POST")).toBe(false);
    expect(document.querySelector("[data-testid='cron5-toggle-error']")?.textContent).toContain("登录状态已经失效");
  });

  it("keeps 立即执行 a disabled placeholder and never offers trigger", async () => {
    stubGate({ verified: { id: JOB_ID, enabled: false, state: "paused" } });
    await mountStubbed();
    const run = document.querySelector<HTMLButtonElement>("[data-testid='cron5-run-now']")!;
    expect(run.disabled).toBe(true);
    expect(run.getAttribute("title")).toContain("只读");
    expect(api.fetchJSON.mock.calls.some(([url]) => String(url).includes("/trigger"))).toBe(false);
  });
});

  describe("create a job through the write gate", () => {
    const CREATED = { id: "job_new", name: "每日异常汇总", enabled: true, state: "scheduled" };

    function stubCreate(opts: { verified?: Record<string, unknown> | null; postError?: Error }): void {
      let reads = 0;
      api.fetchJSON.mockReset();
      api.fetchJSON.mockImplementation((url?: string, init?: { method?: string }) => {
        if (!url) return Promise.resolve([]);
        if (init?.method === "POST") {
          if (opts.postError) return Promise.reject(opts.postError);
          return Promise.resolve(opts.verified === null ? { ok: true } : { ok: true, verified: opts.verified, upstream: {} });
        }
        reads += 1;
        return Promise.resolve(reads === 1 ? [JOB] : [JOB, { ...CREATED }]);
      });
    }

    async function mountStubbed(): Promise<void> {
      await render("/work?tab=board&view=cron");
      await waitFor(() => !document.querySelector(".animate-pulse"), "settled");
    }

    function typeInto(el: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
      if (!el) throw new Error("field missing");
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }

    async function openForm(): Promise<void> {
      const open = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-open']");
      if (!open) throw new Error("create control missing");
      await act(async () => open.click());
    }

    const postCalls = () =>
      api.fetchJSON.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "POST");

    beforeEach(() => {
      document.cookie = "console_csrf=csrf-test";
    });
    afterEach(() => {
      document.cookie = "console_csrf=; max-age=0";
    });

    it("creates through the gate, then paints the list the server read back", async () => {
      stubCreate({ verified: { ...CREATED } });
      await mountStubbed();
      await openForm();
      typeInto(document.querySelector("[data-testid='cron5-create-name']"), "每日异常汇总");
      typeInto(document.querySelector("[data-testid='cron5-create-schedule']"), "every 2h");
      typeInto(document.querySelector("[data-testid='cron5-create-prompt']"), "汇总昨日异常并投递");
      typeInto(document.querySelector("[data-testid='cron5-create-repeat']"), "3");
      const submit = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-submit']")!;
      await act(async () => submit.click());
      await waitFor(() => text().includes("每日异常汇总"), "created row painted");
      const post = postCalls()[0];
      expect(post?.[0]).toBe("/agent-api/api/cron/jobs");
      const init = post?.[1] as { body?: string; headers?: Record<string, string> } | undefined;
      expect(JSON.parse(init?.body ?? "{}")).toEqual({
        name: "每日异常汇总",
        schedule: "every 2h",
        prompt: "汇总昨日异常并投递",
        repeat: 3,
      });
      expect(init?.headers?.["x-console-write"]).toBe("1");
      expect(init?.headers?.["X-Console-CSRF"]).toBe("csrf-test");
      expect(init?.headers?.["Idempotency-Key"]).toMatch(/^cron-create-\d+$/);
      expect(post?.[2]).toEqual({ skipProfileScope: true });
      expect(document.querySelector("[data-testid='cron5-write-flash']")?.textContent).toContain("已创建");
      expect(document.querySelector("[data-testid='cron5-create-error']")).toBeNull();
      expect(text()).not.toMatch(/console\.write_unverified/);
    });

    it("does not claim success when the gate cannot find the new row", async () => {
      stubCreate({ verified: null });
      await mountStubbed();
      await openForm();
      typeInto(document.querySelector("[data-testid='cron5-create-name']"), "每日异常汇总");
      typeInto(document.querySelector("[data-testid='cron5-create-schedule']"), "every 2h");
      typeInto(document.querySelector("[data-testid='cron5-create-prompt']"), "汇总昨日异常");
      const submit = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-submit']")!;
      await act(async () => submit.click());
      await waitFor(() => !!document.querySelector("[data-testid='cron5-create-error']"), "unverified notice");
      expect(document.querySelector("[data-testid='cron5-create-error']")?.textContent).toContain("可能已经创建");
      expect(document.querySelector("[data-testid='cron5-write-flash']")).toBeNull();
      expect(rows()).toHaveLength(1);
    });

    it("does not claim success when the gate returns a row without an id", async () => {
      stubCreate({ verified: { ...CREATED, id: undefined } as unknown as typeof CREATED });
      await mountStubbed();
      await openForm();
      typeInto(document.querySelector("[data-testid='cron5-create-name']"), "每日异常汇总");
      typeInto(document.querySelector("[data-testid='cron5-create-schedule']"), "every 2h");
      typeInto(document.querySelector("[data-testid='cron5-create-prompt']"), "汇总昨日异常");
      const submit = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-submit']")!;
      await act(async () => submit.click());
      await waitFor(() => !!document.querySelector("[data-testid='cron5-create-error']"), "unverified notice");
      expect(document.querySelector("[data-testid='cron5-write-flash']")).toBeNull();
    });

    it("refuses to submit with a missing field and sends no POST", async () => {
      stubCreate({ verified: { ...CREATED } });
      await mountStubbed();
      await openForm();
      typeInto(document.querySelector("[data-testid='cron5-create-name']"), "只有名字");
      const submit = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-submit']")!;
      await act(async () => submit.click());
      await waitFor(() => !!document.querySelector("[data-testid='cron5-create-error']"), "missing field notice");
      expect(document.querySelector("[data-testid='cron5-create-error']")?.textContent).toContain("都要填");
      expect(postCalls()).toHaveLength(0);
    });

    it("refuses to write without a CSRF cookie and never sends the POST", async () => {
      document.cookie = "console_csrf=; max-age=0";
      stubCreate({ verified: { ...CREATED } });
      await mountStubbed();
      await openForm();
      typeInto(document.querySelector("[data-testid='cron5-create-name']"), "每日异常汇总");
      typeInto(document.querySelector("[data-testid='cron5-create-schedule']"), "every 2h");
      typeInto(document.querySelector("[data-testid='cron5-create-prompt']"), "汇总昨日异常");
      const submit = document.querySelector<HTMLButtonElement>("[data-testid='cron5-create-submit']")!;
      await act(async () => submit.click());
      await waitFor(() => !!document.querySelector("[data-testid='cron5-create-error']"), "no_session notice");
      expect(document.querySelector("[data-testid='cron5-create-error']")?.textContent).toContain("登录状态已经失效");
      expect(postCalls()).toHaveLength(0);
    });
  });

  it("shows a true empty answer without sample rows", async () => {
    await mount([]);
    expect(document.querySelector("[data-testid='cron5-empty']")).toBeTruthy();
    expect(text()).toContain("没有定时任务");
    expect(rows()).toHaveLength(0);
  });

  it("PC-2/3.4: one read entry per phase and a one-sentence human header", async () => {
    // 空相：不再有第二个「重新读取」（R-OP-1：默认读入口唯一，重试只在失败相）。
    await mount([]);
    expect(document.querySelector("[data-testid='cron5-empty'] [data-testid='cron5-retry']")).toBeNull();
    expect(document.querySelectorAll("[data-testid='cron5-retry']")).toHaveLength(0);
    expect(document.querySelector("[data-testid='cron5-refresh']")).toBeTruthy();
    // 页头一句人话；工程口径收进默认收起的折叠。
    expect(text()).toContain("查看定时任务的运行时刻、累计次数与最近结果");
    const details = document.querySelector("[data-testid='cron5-header-details']");
    expect(details).toBeTruthy();
    expect(details?.querySelector("summary")?.textContent).toContain("口径说明");
    expect(details?.textContent).toContain("新建与暂停/启用经写门执行、以服务端回读为准");
    expect(details?.hasAttribute("open")).toBe(false);
  });

  it("PC-2/3.4: ready phase keeps the toolbar refresh as the only read entry", async () => {
    await mount([JOB]);
    expect(rows()).toHaveLength(1);
    expect(document.querySelectorAll("[data-testid='cron5-retry']")).toHaveLength(0);
    expect(document.querySelector("[data-testid='cron5-refresh']")).toBeTruthy();
  });
});

describe("errors and access", () => {
  it("403 and 404 draw one neutral body without a path or code", async () => {
    const once = async (status: number): Promise<string> => {
      api.fetchJSON.mockReset();
      api.fetchJSON.mockImplementation(rejects(status, "req-cron"));
      await render("/work?tab=board&view=cron");
      await waitFor(() => !!document.querySelector("[data-testid='cron5-denied']"), "denied");
      return document.body.innerHTML;
    };
    const a = await once(403);
    const b = await once(404);
    expect(a).toBe(b);
    expect(text()).toContain("定时任务数据源平台未提供");
    expect(text()).toContain("请求编号：req-cron");
    expect(text()).not.toMatch(/\/api\/|403|404|GAP-CRON-01/);
    expect(document.querySelector("[data-testid='cron5-denied']")?.getAttribute("title")).toBe("GAP-CRON-01");
    expect(document.querySelector("[data-testid='cron5-apply']")?.getAttribute("href")).toBe("/approvals");
  });

  it("500 shows human wording, a copyable request id and a retry that recovers", async () => {
    let fail = true;
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation((url?: string) => {
      if (!url) return Promise.resolve([]);
      if (fail) return Promise.reject(new ApiError("boom", { status: 500, body: "{}", url, requestId: "req-cron-5" }));
      return Promise.resolve([JOB]);
    });
    await render("/work?tab=board&view=cron");
    await waitFor(() => !!document.querySelector("[data-testid='cron5-error']"), "error");
    expect(text()).toContain("处理时出了错");
    expect(text()).toContain("请求编号：req-cron-5");
    expect(text()).not.toMatch(/500|boom|\/api\//);
    expect(document.querySelector("[aria-label='复制请求编号']")).toBeTruthy();
    fail = false;
    const retry = document.querySelector<HTMLButtonElement>("[data-testid='cron5-retry']")!;
    await act(async () => retry.click());
    await waitFor(() => rows().length === 1, "retry recovered");
  });

  it("forced states make no request and no longer carry fixture marker", async () => {
    for (const state of ["loading", "empty", "error", "denied"]) {
      api.fetchJSON.mockReset();
      await render(`/work?tab=board&view=cron&state=${state}`);
      await waitFor(() => !document.querySelector(".animate-pulse") || state === "loading", `${state} painted`);
      expect(document.querySelector("[data-testid='cron5-page']")?.hasAttribute("data-" + "fixture")).toBe(false);
      expect(api.fetchJSON).not.toHaveBeenCalled();
    }
  });
});
