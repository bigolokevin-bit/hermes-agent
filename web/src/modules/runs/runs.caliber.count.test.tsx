// @vitest-environment jsdom
/**
 * 运行页首屏口径行（审计 P2 C-06）：有游标时不能既写「共 N 条」又写「还有更多」。
 * N 只覆盖本页，写「共」会被读成全量。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));
vi.mock("@/lib/clipboard", () => ({ copyTextToClipboard: vi.fn(() => Promise.resolve(true)) }));

import { RunsModulePage } from "@/modules/runs/RunsModulePage";
import { must } from "@/test/must";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function runRow(n: number) {
  return {
    runId: `rn_01M7822CAL${String(n).padStart(4, "0")}`,
    employeeId: "emp_aaaabbbbcccc",
    status: "completed",
    startedAt: "2026-11-18T02:00:00.000Z",
    endedAt: "2026-11-18T02:11:00.000Z",
  };
}

async function waitFor(cond: () => boolean, label: string) {
  for (let i = 0; i < 400; i += 1) {
    if (cond()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  throw new Error(`timeout: ${label}`);
}

async function mount(nextCursor: string | null) {
  const rows = [runRow(1), runRow(2), runRow(3)];
  api.fetchJSON.mockImplementation(((url: string) => {
    const u = String(url);
    if (u.includes("/api/runs")) return Promise.resolve({ items: rows, nextCursor });
    return Promise.resolve({ items: [] });
  }) as never);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(createElement(MemoryRouter, { initialEntries: ["/runs"] }, createElement(RunsModulePage)));
  });
  await waitFor(
    () => {
      const el = document.querySelector('[data-testid="run5-caliber"]');
      return el !== null && (el.textContent ?? "").includes("条");
    },
    "caliber line",
  );
}

const caliber = () => must(document.querySelector('[data-testid="run5-caliber"]'), "run5-caliber").textContent ?? "";

beforeEach(() => {
  api.fetchJSON.mockReset();
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  document.body.replaceChildren();
});

describe("运行页口径行：本页 ≠ 全量", () => {
  it("有游标时写「已加载 N 条（另有更多）」，不写「共 N 条运行」", async () => {
    await mount("cursor-2");
    const line = caliber();
    expect(line).toContain("已加载 3 条（另有更多）");
    expect(line).not.toContain("共 3 条运行");
  });

  it("读尽后才可以写「共 N 条运行」", async () => {
    await mount(null);
    expect(caliber()).toContain("共 3 条运行");
  });
});
