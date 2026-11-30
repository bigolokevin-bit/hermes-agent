// @vitest-environment jsdom
// console-approvals-trail 1.1：关系/类型 chips 行只负责入口与 URL 语义——
// 选中哪一个就把哪一组参数写进查询串，刷新（用同一 URL 重新渲染）能复现同一选择；
// 未接读口的维度不得用「未过滤全量」冒充筛选结果，必须挂一句说明。
import { act, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let currentPath = "";

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (q(id)?.textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

// MemoryRouter 不改 window.location；用 useLocation + effect 把当前查询串读出来。
// （不在渲染期改模块级变量——react-hooks/globals 会判为副作用。）
function LocationProbe({ onChange }: { onChange: (next: string) => void }): null {
  const loc = useLocation();
  const next = `${loc.pathname}${loc.search}`;
  useEffect(() => {
    onChange(next);
  }, [next, onChange]);
  return null;
}

async function open(path: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  currentPath = "";
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[path]}>
        {page}
        <LocationProbe onChange={(next) => (currentPath = next)} />
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function pick(id: string): Promise<void> {
  const el = q(id) as HTMLButtonElement | null;
  expect(el).not.toBeNull();
  await act(async () => {
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  api.fetchJSON.mockImplementation(async () => ({ items: [], nextCursor: null }));
  currentPath = "";
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("console-approvals-trail 1.1：关系/类型 chips 行", () => {
  it("默认「全部待办」选中，URL 不带 view 参数", async () => {
    await open("/approvals?tab=pending");
    expect(q("apr5-trail-row")).not.toBeNull();
    expect(attr("apr5-trail-all", "data-selected")).toBe("1");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("true");
    expect(attr("apr5-trail-mine", "data-selected")).toBe("0");
    expect(attr("apr5-trail-config-publish", "data-selected")).toBe("0");
    expect(currentPath).not.toContain("view=");
    // 默认态不挂「尚未接读口」的说明（没有声明任何筛选）
    expect(q("apr5-trail-note")).toBeNull();
  });

  it("点「我发起的」写入 ?view=mine 并显示未接线说明", async () => {
    await open("/approvals?tab=pending");
    await pick("apr5-trail-mine");
    expect(currentPath).toContain("view=mine");
    expect(attr("apr5-trail-mine", "aria-pressed")).toBe("true");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("false");
    const note = text("apr5-trail-note");
    expect(note).toContain("还没接读口");
    expect(note).toContain("不是筛选结果");
  });

  it("刷新复现：同一 URL 重新渲染后选中项与说明都回来；点回「全部待办」清掉参数", async () => {
    await open("/approvals?tab=pending&type=config-publish");
    expect(attr("apr5-trail-config-publish", "aria-pressed")).toBe("true");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("false");
    expect(text("apr5-trail-note")).toContain("不是筛选结果");

    await pick("apr5-trail-all");
    expect(currentPath).not.toContain("view=");
    expect(currentPath).not.toContain("type=");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("true");
    expect(q("apr5-trail-note")).toBeNull();
  });

  it("?view=release 仍由发布面接管，chips 行不出现", async () => {
    await open("/approvals?tab=pending&view=release");
    expect(q("apr5-release-surface")).not.toBeNull();
    expect(q("apr5-trail-row")).toBeNull();
  });
});
