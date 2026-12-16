// @vitest-environment jsdom
// 指派台账的两个写口（改派 / 取消）与「open 到底叫什么」的标签契约。
// 用户投诉的根因：status=open 一律叫「待分配」，已指派的任务看起来没人接。
// 这里钉住四件事：标签看 assignee、已指派卡不丢、写成功后重新拉列表、
// 写失败只加一行原因而行的状态文本逐字不变。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({
  fetchJSON: (...args: unknown[]) => fetchJSON(...args),
}));

import TasksBoardModulePage from "./TasksBoardModulePage";
import { ASSIGNED_NOT_RUNNING_TITLE, statusLabel } from "./tasksBoard";
import { must, mustText } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Row = Record<string, unknown>;
let rows: Row[] = [];

const DIRECTORY = {
  items: [
    { employeeId: "emp_1a2b3c4d", name: "小鲤" },
    { employeeId: "emp_5f6a7b8c", name: "阿钛" },
  ],
};

function resetRows() {
  rows = [
    {
      taskId: "tk_assigned",
      title: "整理周报",
      status: "open",
      priority: "high",
      assignee: { type: "employee", id: "emp_1a2b3c4d" },
      updatedAt: "2026-11-18T02:00:00Z",
    },
    {
      taskId: "tk_free",
      title: "还没人接",
      status: "open",
      priority: "normal",
      updatedAt: "2026-11-18T03:00:00Z",
    },
    {
      taskId: "tk_prog",
      title: "渠道归因",
      status: "in_progress",
      assignee: { type: "employee", id: "emp_1a2b3c4d" },
      updatedAt: "2026-11-18T04:00:00Z",
    },
  ];
}

function boardAnswer(url: string): unknown {
  const status = new URL(url, "http://x").searchParams.get("status") ?? "open";
  return { items: rows.filter((row) => row.status === status) };
}

type WriteHandler = (body: string) => Promise<unknown>;

function serveWrites(handlers: { assign?: WriteHandler; cancel?: WriteHandler } = {}) {
  fetchJSON.mockImplementation((url: string, init?: { body?: unknown }) => {
    const body = typeof init?.body === "string" ? init.body : "{}";
    if (url.includes("/api/matrix")) return Promise.resolve(DIRECTORY);
    if (url.includes("/api/task-assign")) {
      return handlers.assign ? handlers.assign(body) : Promise.resolve({});
    }
    if (url.includes("/api/task-cancel")) {
      return handlers.cancel ? handlers.cancel(body) : Promise.resolve({});
    }
    if (url.includes("/api/tasks")) return Promise.resolve(boardAnswer(url));
    return Promise.resolve({});
  });
}

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/work"]}>
        <TasksBoardModulePage />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
}

async function click(testid: string) {
  const el = must(
    container.querySelector(`[data-testid="${testid}"]`),
    `[data-testid='${testid}']`,
  ) as HTMLElement;
  await act(async () => {
    el.click();
  });
  await act(async () => {});
}

async function pickOption(trigger: string, fragment: string) {
  await click(trigger);
  const option = Array.from(document.querySelectorAll('[role="option"]')).find((el) =>
    (el.textContent || "").includes(fragment),
  );
  await act(async () => {
    (must(option, `角色选项 ${fragment}`) as HTMLElement).click();
  });
}

beforeEach(() => {
  resetRows();
  document.cookie = "console_csrf=test-csrf-token; path=/";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.cookie = "console_csrf=; path=/; max-age=0";
  fetchJSON.mockReset();
});

describe("tasks 行内动作与 open 标签", () => {
  it("open 的标签看 assignee：无指派=待分配，有指派=已指派并带真相说明", async () => {
    expect(statusLabel("open")).toBe("待分配");
    expect(statusLabel("open", null)).toBe("待分配");
    expect(statusLabel("open", { type: "employee", id: "emp_1a2b3c4d" })).toBe("已指派");
    expect(statusLabel("in_progress", { type: "employee", id: "emp_1a2b3c4d" })).toBe("进行中");

    serveWrites();
    await render();
    expect(mustText("tsk4-status-tk_assigned")).toBe("已指派");
    expect(mustText("tsk4-status-tk_free")).toBe("待分配");
    const chip = must(
      container.querySelector('[data-testid="tsk4-status-tk_assigned"]'),
      "已指派 chip",
    );
    expect(chip.getAttribute("title")).toBe(ASSIGNED_NOT_RUNNING_TITLE);
  });

  it("已指派的任务留在第一列（未开始），不会两列都不显示", async () => {
    serveWrites();
    await render();
    const col = must(container.querySelector('[data-testid="tsk4-col-open"]'), "未开始列");
    expect(col.textContent).toContain("未开始");
    expect(col.textContent).toContain("整理周报");
    expect(col.textContent).toContain("还没人接");
    expect(container.querySelectorAll('[data-testid="tsk4-card-tk_assigned"]')).toHaveLength(1);
  });

  it("看板顶部的声明写明：写口是真的，开跑要等派发器认领", async () => {
    serveWrites();
    await render();
    const caveat = mustText("tasks-summary-caveat");
    expect(caveat).toContain("改派与取消会写回服务端");
    expect(caveat).toContain("已指派的任务由派发器认领");
    // 派发链路已实测接通（2026-12-01），不能再对用户说执行体没接入。
    expect(caveat).not.toContain("执行体尚未接入");
  });

  it("改派成功后重新拉列表，行上显示新员工（不做乐观更新）", async () => {
    let sent: Record<string, unknown> | null = null;
    serveWrites({
      assign: (body) => {
        sent = JSON.parse(body) as Record<string, unknown>;
        const target = rows.find((row) => row.taskId === sent?.id);
        if (target) target.assignee = { type: "employee", id: sent?.employeeId };
        return Promise.resolve({});
      },
    });
    await render();
    expect(mustText("tsk4-card-tk_assigned")).toContain("小鲤");

    await click("tsk4-reassign-tk_assigned");
    await pickOption("tsk4-reassign-pick-tk_assigned", "阿钛");
    await click("tsk4-reassign-ok-tk_assigned");

    expect(sent).toEqual({ id: "tk_assigned", employeeId: "emp_5f6a7b8c" });
    expect(mustText("tsk4-card-tk_assigned")).toContain("阿钛");
    expect(mustText("tsk4-card-tk_assigned")).not.toContain("小鲤");
  });

  it("改派失败 409：行内状态逐字不变，出现固定句与请求编号", async () => {
    serveWrites({
      assign: () =>
        Promise.reject(
          new ApiError("conflict", {
            status: 409,
            body: "{}",
            url: "/agent-api/api/task-assign",
            requestId: "req-assign-409",
          }),
        ),
    });
    await render();
    const before = mustText("tsk4-status-tk_free");
    expect(before).toBe("待分配");

    await click("tsk4-reassign-tk_free");
    await pickOption("tsk4-reassign-pick-tk_free", "小鲤");
    await click("tsk4-reassign-ok-tk_free");

    expect(mustText("tsk4-status-tk_free")).toBe(before);
    const error = mustText("tsk4-action-error-tk_free");
    expect(error).toContain("当前状态不允许该操作");
    expect(error).toContain("req-assign-409");
  });

  it("取消成功后重新拉列表：行离开未开始列，收进「已取消 / 其他终态」折叠区逐行可见", async () => {
    let sent: Record<string, unknown> | null = null;
    serveWrites({
      cancel: (body) => {
        sent = JSON.parse(body) as Record<string, unknown>;
        const target = rows.find((row) => row.taskId === sent?.id);
        if (target) target.status = "cancelled";
        return Promise.resolve({});
      },
    });
    await render();
    await click("tsk4-cancel-tk_free");
    expect(mustText("tsk4-cancel-warn-tk_free")).toContain("当前域服务不支持重开");
    await click("tsk4-cancel-ok-tk_free");

    expect(sent).toEqual({ id: "tk_free" });
    // Oracle P1-03：取消后行不再消失——离开未开始列，进终态折叠区逐行可定位。
    const openCol = must(container.querySelector('[data-testid="tsk4-col-open"]'), "未开始列");
    expect(openCol.textContent).not.toContain("还没人接");
    const terminal = must(container.querySelector('[data-testid="tsk4-terminal"]'), "终态折叠区");
    expect(terminal.querySelector('[data-testid="tsk4-card-tk_free"]')).toBeTruthy();
    expect(terminal.textContent).toContain("还没人接");
    expect(mustText("tsk4-terminal-count")).toBe("1");
  });

  it("取消失败：行的状态文本逐字不变，只多一行原因", async () => {
    serveWrites({
      cancel: () =>
        Promise.reject(
          new ApiError("conflict", {
            status: 409,
            body: "{}",
            url: "/agent-api/api/task-cancel",
            requestId: "req-cancel-409",
          }),
        ),
    });
    await render();
    const before = mustText("tsk4-status-tk_prog");
    expect(before).toBe("进行中");

    await click("tsk4-cancel-tk_prog");
    await click("tsk4-cancel-ok-tk_prog");

    expect(mustText("tsk4-status-tk_prog")).toBe(before);
    const error = mustText("tsk4-action-error-tk_prog");
    expect(error).toContain("当前状态不允许该操作");
    expect(error).toContain("req-cancel-409");
  });
});
