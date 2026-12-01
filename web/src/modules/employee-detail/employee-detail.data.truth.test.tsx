// @vitest-environment jsdom
/**
 * 员工详情数据真实性（审计 2026-12-01 B-07 / D-05）。
 *
 * - 运行成本合计不得把「没有 costUsd」的行当 $0 相加（B-07）；
 * - 会话小列表的工作区读口失败必须可见并可重试，不能静默消失筛选器（D-05）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { runCostSummary } from "@/modules/employee-detail/runCost";
import { ChatSessionsMini } from "@/modules/employee-detail/ChatSessionsMini";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("运行成本合计（B-07）", () => {
  it("只累计带金额的行，缺值行单独计数，不按 0 计入合计", () => {
    const summary = runCostSummary([
      { cost: 1.5 },
      { cost: null },
      { cost: 2 },
    ]);
    expect(summary.pricedRows).toBe(2);
    expect(summary.missingRows).toBe(1);
    expect(summary.sum).toBe(3.5);
  });

  it("全缺金额：合计口径为 0 行可计，sum 不冒充合计", () => {
    const summary = runCostSummary([{ cost: null }, { cost: null }]);
    expect(summary.pricedRows).toBe(0);
    expect(summary.missingRows).toBe(2);
    expect(summary.sum).toBe(0);
  });
});

describe("会话小列表：工作区读口失败可见（D-05）", () => {
  async function mount(): Promise<void> {
    api.fetchJSON.mockImplementation(((url: string) => {
      const u = String(url);
      if (u.includes("/api/sessions")) return Promise.resolve({ sessions: [] });
      if (u.includes("/api/chat/workspaces")) {
        return Promise.reject(new Error("工作区读口 502"));
      }
      return Promise.resolve({});
    }) as never);
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <ChatSessionsMini />
        </MemoryRouter>,
      );
    });
    await waitFor(() => !!document.querySelector('[data-testid="ed5-sessions-ws-error"]'), "ws error line");
  }

  it("写「工作区读取失败」并给重试，不静默降到 —", async () => {
    await mount();
    expect(mustText("ed5-sessions-ws-error")).toBe("读取失败");
    const section = must(
      document.querySelector('[data-testid="ed5-workbench-sessions"]'),
      "会话块",
    ) as HTMLElement;
    expect(section.textContent ?? "").toContain("工作区读取失败");
    const retry = Array.from(section.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "重试",
    );
    expect(retry, "重试按钮").toBeTruthy();
  });
});
