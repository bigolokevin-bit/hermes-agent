// @vitest-environment jsdom
// console-release-surface 3.0：`?view=release` 渲染服务端权威上线面（GET release/overview），
// 而不是与待处理完全同屏；缺口逐条点名（发布记录已有读口，渠道只剩写口缺）。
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

describe("console-release-surface 3.0：?view=release 渲染服务端权威上线面", () => {
  it("深链落点渲染上线面，不再渲染待处理队列", async () => {
    await render("/approvals?tab=pending&view=release", <ApprovalsPendingModulePage />);
    expect(q("apr5-release-surface")).not.toBeNull();
    expect(q("apr5-page-pending")).toBeNull();
    expect(text("apr5-release-title")).toBe("对外上线");
    expect(text("apr5-release-sub")).toContain("不是待处理队列");
    // 3.0 的数据源声明保留人话；wave-4G P2-2：默认正文不再出现 API 路径。
    expect(text("apr5-release-sub")).toContain("以服务端发布读数与发布记录为准");
    expect(text("apr5-release-sub")).not.toContain("/agent-api");
    const back = q("apr5-release-back")?.getAttribute("href") ?? "";
    expect(back).toBe("/approvals?tab=pending");
    // 375 不横溢：根容器沿用 min-w-0 / max-w-full（壳层不替它兜底）。
    const rootEl = q("apr5-release-surface");
    expect(rootEl?.className).toContain("min-w-0");
    expect(rootEl?.className).toContain("max-w-full");
  });

  it("只列已实测写口的动作入口，并逐条点名缺哪个口", async () => {
    await render("/approvals?tab=pending&view=release", <ApprovalsPendingModulePage />);
    for (const key of ["lifecycle", "access", "live-config", "decision"]) {
      expect(q(`apr5-release-action-${key}`)).not.toBeNull();
      expect(text(`apr5-release-port-${key}`)).toContain("写操作已实测");
    }
    // 3.0：发布记录已有服务端读口（overview.releases），不再是缺口；
    // 生效目标已可观察（active 工位），渠道只剩写口缺。
    expect(q("apr5-release-gap-history")).toBeNull();
    const gaps = ["rollback", "channel"].map((key) => text(`apr5-release-gap-${key}`));
    for (const gap of gaps) expect(gap).not.toBe("");
    expect(gaps[0]).toContain("缺写操作");
    expect(gaps[1]).toContain("数据源已接、保存能力仍未提供");
    expect(text("apr5-release-no-fixtures")).toContain("不写示例行");
    expect(text("apr5-release-no-fixtures")).toContain("配置已保存");
    // 已有的「配置发布审批」骨架卡仍只声明缺读口，不摆示例行。
    expect(q("apr5-release-card")).not.toBeNull();
    expect(text("apr5-release-missing")).toContain("平台未提供");
  });

  it("默认深链（待处理）仍渲染队列，上线面不外溢", async () => {
    await render("/approvals?tab=pending", <ApprovalsPendingModulePage />);
    expect(q("apr5-page-pending")).not.toBeNull();
    expect(q("apr5-release-surface")).toBeNull();
  });
});
