// @vitest-environment jsdom
/**
 * console-capabilities-gates 6.3（行为用例）：分类缺失时异常视图不出「0 条异常」的假读数，
 * 也不把全量事件当作异常列出来。
 *
 * 场景取真实回包形状：一批事件里混着 success / denied，且没有任何分类字段。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON }));

import { AnomalyView } from "./AnomalyView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

function ev(id: string, outcome: string): Record<string, unknown> {
  return {
    eventId: id,
    occurredAt: "2026-12-01T10:00:00.000Z",
    actor: { type: "system", id: "employee-api" },
    action: outcome === "denied" ? "employee.lifecycle.denied" : "employee.updated",
    resource: { type: "employee", id: "emp_beh" },
    outcome,
    decision: outcome === "denied" ? "deny" : "allow",
  };
}

async function open() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/audit?anomaly=1"]}>
        <AnomalyView />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 12; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("6.3 异常视图：分类缺失时不造假读数、不列全量", () => {
  it("五条事件里两条 denied：只列这两条，声明分类缺失，且不出现「0 条异常」", async () => {
    fetchJSON.mockResolvedValue({
      events: [ev("ev_ok_1", "success"), ev("ev_deny_1", "denied"), ev("ev_ok_2", "success"), ev("ev_deny_2", "denied"), ev("ev_ok_3", "success")],
    });
    await open();

    // 声明：块级结论 + 分类字段缺失，而不是「0 条异常」。
    expect(q("cg1-classification")?.getAttribute("data-classification")).toBe("missing");
    expect(text("cg1-declaration")).toBe("本环境没有异常分类能力");

    // 计数基于 outcome 派生；清单只放 denied 的两条。
    expect(text("cg1-count-denominator")).toContain("5 条");
    expect(text("cg1-count-anomalies")).toBe("异常 2 条");
    expect(q("cg1-row-0")).not.toBeNull();
    expect(q("cg1-row-1")).not.toBeNull();
    expect(q("cg1-row-2")).toBeNull();

    // 成功事件不许被当成异常列出来：清单里只该有两条 denied 的动作码。
    const rows = container.querySelectorAll('[data-testid^="cg1-row-"]').length;
    expect(rows).toBe(2);
    const list = text("cg1-list");
    expect(list).toContain("employee.lifecycle.denied");
    expect(list).not.toContain("employee.updated");

    // 全页不许出现把异常数说成 0 的句子（「未计入 0 条」这类是别的字段，不在此列）。
    const body = container.textContent ?? "";
    expect(body).not.toMatch(/异常\s*0\s*条/);
    expect(body).not.toMatch(/0\s*条异常/);
  });
});
