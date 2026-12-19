// @vitest-environment jsdom
// 2.2 · 运行步数降级形制：总步骤数 M 没有读口，所以只报已执行 N（`lastEventSeq`），
// 并且当场说明「不画进度条」。缺号写「上游未提供执行步数」，绝不写 0 步，
// 页面上也不允许出现任何 progressbar 角色元素。

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));
const clip = vi.hoisted(() => ({ copyTextToClipboard: vi.fn() }));
vi.mock("@/lib/clipboard", () => clip);

import { RunsModulePage } from "./RunsModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  let guard = 0;
  while (!cond()) {
    if (++guard > 600) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(entry: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(createElement(MemoryRouter, { initialEntries: [entry] }, createElement(RunsModulePage)));
  });
}

const node = (testid: string): HTMLElement | null =>
  document.querySelector(`[data-testid='${testid}']`) as HTMLElement | null;
const text = (testid: string): string => must(node(testid), testid).textContent ?? "";

const RUN_ID = "rn_steps_0000000000000000001";
const DEEP_LINK = `/runs?run=${encodeURIComponent(RUN_ID)}`;

const RUN = {
  runId: RUN_ID,
  status: "running",
  employeeId: "emp_steps_01",
  startedAt: "2026-11-18T02:00:00.000Z",
  costUsd: null,
};

const EVENTS = {
  items: [
    { seq: 1, eventType: "run.started", occurredAt: "2026-11-18T02:00:01.000Z", payload: {} },
    { seq: 2, eventType: "tool.called", occurredAt: "2026-11-18T02:00:02.000Z", payload: {} },
  ],
  hasMore: false,
};

function serve(detail: Record<string, unknown>) {
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/run-detail")) return { ...RUN, ...detail };
    if (url.includes("/api/run-events")) return EVENTS;
    if (url.includes("/api/employees")) return { items: [{ employeeId: "emp_steps_01", name: "陈可" }] };
    if (url.includes("/api/runs") || url.includes("/api/run-stats")) return { items: [RUN], nextCursor: null };
    return { items: [] };
  });
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  api.fetchJSON.mockReset();
  document.body.replaceChildren();
});

describe("2.2 运行步数：只报已执行步数，不画进度条", () => {
  it("lastEventSeq=7 时写「已执行 7 步」，来源可追溯，页面无 progressbar", async () => {
    serve({ lastEventSeq: 7 });
    await render(DEEP_LINK);
    await waitFor(() => node("run6-steps-executed") !== null, "steps line");

    const line = node("run6-steps-executed") as HTMLElement;
    expect(line.textContent).toContain("已执行 7 步");
    expect(line.textContent).toContain("服务端不提供总步骤数");
    expect(line.textContent).toContain("不画进度条");
    expect(line.getAttribute("data-steps-source")).toBe("lastEventSeq");
    expect(node("run6-steps-unknown")).toBeNull();
    expect(document.querySelector('[role="progressbar"]')).toBeNull();
    // 不出现任何百分比形制（进度条/百分比环都会被读成「已完成 x%」）
    expect(document.body.textContent ?? "").not.toMatch(/已完成\s*\d+\s*%/);
  });

  it("缺 lastEventSeq 时写「服务端未提供执行步数」，不写 0 步，也不画进度条", async () => {
    serve({});
    await render(DEEP_LINK);
    await waitFor(() => node("run6-steps-unknown") !== null, "unknown line");

    expect(text("run6-steps-unknown")).toContain("服务端未提供执行步数");
    expect(node("run6-steps-executed")).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(/已执行\s*0\s*步/);
    expect(document.querySelector('[role="progressbar"]')).toBeNull();
  });
});
