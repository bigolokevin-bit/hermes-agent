// @vitest-environment jsdom
// 覆盖规格 Scenario: 提示字段无读口（看板卡声明派人建议的能力边界）
// console-overview-runs 1.2：派人/排期的能力边界声明必须常显。
// 上游任务读口只有截止时间（dueAt）与计划开始时间（plannedAt），没有候选人、
// 预算与排期字段，所以这块写死一句「本视图不提供派人建议」，不随筛选、空集或读
// 失败消失，也不编人选；周期诉求给一句引导并给出定时任务页入口。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({
  fetchJSON: (...args: unknown[]) => fetchJSON(...args),
}));

import TasksBoardModulePage from "./TasksBoardModulePage";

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
  fetchJSON.mockReset();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => must(q(id), id).textContent?.trim() ?? "";

function serve(rows: Record<string, unknown[]>) {
  fetchJSON.mockImplementation((url: string) => {
    if (url.includes("/api/matrix")) return Promise.resolve({ items: [{ employeeId: "emp_a1", name: "小鲤" }] });
    const status = new URL(url, "http://x").searchParams.get("status") ?? "open";
    return Promise.resolve({ items: rows[status] ?? [] });
  });
}

async function render(entry = "/work") {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <TasksBoardModulePage />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
}

describe("看板派人/排期能力边界 1.2", () => {
  it("有任务时声明常显，逐字写明缺候选人与预算，且不出现任何人选建议", async () => {
    serve({
      open: [{ taskId: "tsk_1", title: "整理周报", status: "open", assignee: { type: "employee", id: "emp_a1" }, dueAt: "2026-12-02T10:00:00Z" }],
    });
    await render();

    const block = q("tsk4-plan-gap");
    expect(block, "声明块必须在").toBeTruthy();
    expect(block?.getAttribute("data-capability")).toBe("assignee-schedule");
    expect(block?.getAttribute("data-missing")).toBe("candidates,budget,schedule");
    expect(text("tsk4-plan-gap-title")).toBe(
      "本视图不提供派人建议：上游任务读口没有候选人与预算字段，只有截止时间与计划开始时间。周期请建定时任务。",
    );
    expect(text("tsk4-plan-gap-detail")).toContain("没有候选人、预算与排期时刻");
    // 有任务也不许冒出「建议人选」这类编造：整页不含建议句式。
    expect(container.textContent ?? "").not.toContain("建议人选：");
    expect(container.textContent ?? "").not.toContain("建议指派");
  });

  it("空看板（真空集）时声明仍在，不随空态消失", async () => {
    serve({});
    await render();

    expect(q("tsk4-plan-gap"), "空集时声明必须在").toBeTruthy();
    expect(text("tsk4-plan-gap-title")).toContain("本视图不提供派人建议");
    // 空态文案与声明并存，不互相顶替。
    expect(container.textContent ?? "").toContain("还没有任务");
  });
});
