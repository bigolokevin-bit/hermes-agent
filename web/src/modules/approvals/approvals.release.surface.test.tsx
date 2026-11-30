// @vitest-environment jsdom
// console-release-surface 1.1：`?view=release` 必须渲染上线面，而不是与待处理完全同屏。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function render(entry: string, page: ReactNode): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

beforeEach(() => {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation(async () => ({ items: [], nextCursor: null }));
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("console-release-surface 1.1：?view=release 渲染上线面", () => {
  it("深链落点渲染上线面，不再渲染待处理队列", async () => {
    await render("/approvals?tab=pending&view=release", <ApprovalsPendingModulePage />);
    expect(q("apr5-release-surface")).not.toBeNull();
    expect(q("apr5-page-pending")).toBeNull();
    expect(text("apr5-release-title")).toBe("对外上线");
    expect(text("apr5-release-sub")).toContain("不是待处理队列");
    const back = q("apr5-release-back")?.getAttribute("href") ?? "";
    expect(back).toBe("/approvals?tab=pending");
  });

  it("只列已实测写口的动作入口，并逐条点名缺哪个口", async () => {
    await render("/approvals?tab=pending&view=release", <ApprovalsPendingModulePage />);
    for (const key of ["lifecycle", "access", "live-config", "decision"]) {
      expect(q(`apr5-release-action-${key}`)).not.toBeNull();
      expect(text(`apr5-release-port-${key}`)).toContain("写口已实测");
    }
    const gaps = ["history", "rollback", "channel"].map((key) => text(`apr5-release-gap-${key}`));
    for (const gap of gaps) expect(gap).not.toBe("");
    expect(gaps[0]).toContain("部分可读");
    expect(gaps[1]).toContain("缺写口");
    expect(gaps[2]).toContain("缺读口也缺写口");
    expect(text("apr5-release-no-fixtures")).toContain("不写示例行");
    // 已有的「配置发布审批」骨架卡仍只声明缺读口，不摆示例行。
    expect(q("apr5-release-card")).not.toBeNull();
    expect(text("apr5-release-missing")).toContain("缺读口");
  });

  it("默认深链（待处理）仍渲染队列，上线面不外溢", async () => {
    await render("/approvals?tab=pending", <ApprovalsPendingModulePage />);
    expect(q("apr5-page-pending")).not.toBeNull();
    expect(q("apr5-release-surface")).toBeNull();
  });
});
