// @vitest-environment jsdom
/**
 * workbench-ia 3.1：窄屏侧栏（档案摘要轨）默认收起 + 可见唤出/关闭控件。
 * 用例钉住：①窄屏初值是收起、有可见唤出控件；②唤出后侧栏上屏且有关闭控件，
 * 关闭即回落；③桌面保持展开（与摘要轨「桌面全展开」契约一致）；④「对话全屏」
 * 仍能收起整条侧栏，主对话区保留。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
vi.mock("@/modules/duty/api", () => ({
  fetchWorkstations: vi.fn(),
  fetchEffectiveConfig: vi.fn(),
  fetchApprovalsEvidence: vi.fn(),
}));
vi.mock("./ChatSessionsMini", () => ({ ChatSessionsMini: () => <div data-testid="stub-mini" /> }));
vi.mock("./EmployeeDetailRail", () => ({ default: () => <div data-testid="stub-rail" /> }));

import { fetchJSON } from "@/lib/api";
import { fetchApprovalsEvidence, fetchEffectiveConfig, fetchWorkstations } from "@/modules/duty/api";
import EmployeeDetailWorkbench from "@/modules/employee-detail/EmployeeDetailWorkbench";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";

/** 用固定的视口语义替换 matchMedia（jsdom 没有实现）。 */
function stubViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  // 本文件只关心侧栏开合：头部、四统计、四门、预算一律空壳回包。
  vi.mocked(fetchWorkstations).mockResolvedValue([] as never);
  vi.mocked(fetchEffectiveConfig).mockResolvedValue({ scopes: [], grants: [] } as never);
  vi.mocked(fetchApprovalsEvidence).mockResolvedValue([] as never);
  vi.mocked(fetchJSON).mockImplementation(((url: string) => {
    if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
    if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
    if (url.includes("/api/budget-usage")) return Promise.resolve({ items: [] });
    if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
    return Promise.resolve({});
  }) as never);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

async function render(employeeId = EMP) {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <EmployeeDetailWorkbench employeeId={employeeId} />
      </MemoryRouter>,
    );
  });
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe("工作台侧栏开合（3.1）", () => {
  it("窄屏默认收起，唤出控件可见且能打开，关闭控件能收起", async () => {
    stubViewport(false);
    await render();

    const slot = q("ed5-workbench-rail-slot")!;
    expect(slot.getAttribute("data-rail-open")).toBe("0");
    expect(slot.className).toContain("hidden");

    const toggle = q("ed5-workbench-rail-toggle") as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toContain("展开档案轨");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe("ed5-workbench-rail-slot");

    await act(async () => toggle.click());

    const opened = q("ed5-workbench-rail-slot")!;
    expect(opened.getAttribute("data-rail-open")).toBe("1");
    expect(opened.className).not.toContain("hidden");
    expect(q("ed5-workbench-rail-toggle")!.textContent).toContain("收起档案轨");
    expect(q("ed5-workbench-rail-toggle")!.getAttribute("aria-expanded")).toBe("true");

    const close = q("ed5-workbench-rail-close") as HTMLButtonElement;
    expect(close).not.toBeNull();
    expect(close.textContent).toContain("关闭侧栏");

    await act(async () => close.click());
    expect(q("ed5-workbench-rail-slot")!.getAttribute("data-rail-open")).toBe("0");
    expect(q("ed5-workbench-rail-slot")!.className).toContain("hidden");
    // 主对话区在两种状态下都还在（开合不挪走对话）
    expect(q("ed5-workbench-chat")).not.toBeNull();
  });

  it("桌面默认展开，同一控件可收起再展开", async () => {
    stubViewport(true);
    await render();

    expect(q("ed5-workbench-rail-slot")!.getAttribute("data-rail-open")).toBe("1");
    const toggle = q("ed5-workbench-rail-toggle") as HTMLButtonElement;
    expect(toggle.textContent).toContain("收起档案轨");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    await act(async () => toggle.click());
    expect(q("ed5-workbench-rail-slot")!.getAttribute("data-rail-open")).toBe("0");
    expect(q("ed5-workbench-rail-slot")!.className).toContain("hidden");

    await act(async () => (q("ed5-workbench-rail-toggle") as HTMLButtonElement).click());
    expect(q("ed5-workbench-rail-slot")!.getAttribute("data-rail-open")).toBe("1");
  });

  it("「对话全屏」仍收起整条侧栏，且不再显示唤出控件", async () => {
    stubViewport(true);
    await render();

    await act(async () => (q("ed5-workbench-fullscreen") as HTMLButtonElement).click());

    expect(q("ed5-workbench-rail-slot")!.className).toContain("hidden");
    expect(q("ed5-workbench-rail-toggle")).toBeNull();
    expect(q("ed5-workbench-chat")).not.toBeNull();
  });
});
