// @vitest-environment jsdom
/**
 * 运行与发布（wave-4B）：第三块面板契约。三页签=既有 runs/metrics/发布面，
 * 这里只钉「地址 → 面板」的对应与页签顺序，不复制三块面板自身的行为。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConsoleModulePage, ConsoleNav } from "@/shell/console";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function mount(entry: string) {
  act(() => {
    root.render(
      <MemoryRouter key={entry} initialEntries={[entry]}>
        <ConsoleModulePage
          module="operations"
          live={{
            runs: <div data-testid="ops-runs" />,
            analytics: <div data-testid="ops-analytics" />,
            releases: <div data-testid="ops-releases" />,
          }}
        />
      </MemoryRouter>,
    );
  });
}

describe("运行与发布 · 地址与面板", () => {
  it("侧栏多一枚「运行与发布」，默认落到 /operations", () => {
    act(() => {
      root.render(
        <MemoryRouter initialEntries={["/overview"]}>
          <ConsoleNav />
        </MemoryRouter>,
      );
    });
    const link = container.querySelector('a[data-mod="operations"]');
    expect(link).toBeTruthy();
    expect(link?.getAttribute("href")).toBe("/operations");
    expect((link?.textContent ?? "").trim()).toBe("运行与发布");
    expect(container.querySelectorAll("a[data-mod]").length).toBe(9);
  });

  it("默认页签是运行记录，条上三页签按 运行记录/运行分析/发布记录 排列", () => {
    mount("/operations");
    const strip = container.querySelector('[role="tablist"]');
    const labels = Array.from(strip?.querySelectorAll('[role="tab"]') ?? []).map(
      (t) => (t.textContent ?? "").trim(),
    );
    expect(labels).toEqual(["运行记录", "运行分析", "发布记录"]);
    expect(container.querySelector('[data-testid="ops-runs"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ops-analytics"]')).toBeNull();
  });

  it("?tab=analytics 落到运行分析，?tab=releases 落到发布记录", () => {
    mount("/operations?tab=analytics");
    expect(container.querySelector('[data-testid="ops-analytics"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ops-runs"]')).toBeNull();

    act(() => root.unmount());
    root = createRoot(container);
    mount("/operations?tab=releases");
    expect(container.querySelector('[data-testid="ops-releases"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ops-analytics"]')).toBeNull();
  });

  it("旧地址仍在：/runs 与 /work?tab=runs 有路由行，不被新入口取代", async () => {
    const { ROUTE_TABLE } = await import("@/shell/routes");
    expect(ROUTE_TABLE.some((r) => r.path === "/runs" && r.hash === "#/runs")).toBe(true);
    expect(ROUTE_TABLE.some((r) => r.hash === "#/work?tab=runs")).toBe(true);
    expect(ROUTE_TABLE.some((r) => r.hash === "#/metrics")).toBe(true);
  });
});
