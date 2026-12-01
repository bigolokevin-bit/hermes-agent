// @vitest-environment jsdom
// 计划开始时间（TASK@v1.1 plannedAt）与「已指派」口径的呈现契约。
// 钉住六件事：
//  1) 域侧 task_public 缺 plannedAt 键 = 未设置计划时间（不是 0、不是空白）；
//  2) 有值时按北京时区逐字给出，并标明它是「计划开始」不是截止；
//  3) 400 task.invalid_planned_at 与 400 task.periodic_not_supported 各一句人话，
//     错误代号只进 title，不上屏，也不塌回同一句「保存失败」；
//  4) 有 assignee 且 status=open 叫「已指派」，并给一句等派发的说明；
//  5) done 行给完成时间与 progressNote 原文，原文里的 rn_ run id 链到 /runs?run=；
//  6) 详情抽屉的「执行链路」三条逐字可断言，周期诉求给定时任务页入口。
// 断言一律走 must/mustText（取不到即抛），否定断言只判目标块。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { pickOption } from "@/shell/selectHarness";
import { must, mustText } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({
  fetchJSON: (...args: unknown[]) => fetchJSON(...args),
}));

import TasksBoardModulePage from "./TasksBoardModulePage";
import { TaskCreateForm } from "./TaskCreateForm";
import {
  ASSIGNED_NOT_RUNNING_TITLE,
  ASSIGNED_WAIT_COPY,
  DISPATCH_CONDITION_COPY,
  DISPATCH_RETRY_COPY,
  MISSING_PLANNED_COPY,
  PERIODIC_ONESHOT_COPY,
  PLANNED_AT_BAD_COPY,
  PERIODIC_REJECT_COPY,
} from "./tasksBoard";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Row = Record<string, unknown>;
let rows: Row[] = [];

const DIRECTORY = { items: [{ employeeId: "emp_1a2b3c4d", name: "小鲤" }] };
/** 域回包的 run id（任务链路实测值，写进 progressNote 原文）。 */
const RUN_ID = "rn_01M8RCXS3RKFZQD5KA3HY3SMNR";

function resetRows() {
  rows = [
    {
      // 计划时间有值：09:00Z = 北京 17:00。
      taskId: "tk_plan_set",
      title: "有计划的活",
      status: "open",
      priority: "high",
      assignee: { type: "employee", id: "emp_1a2b3c4d" },
      plannedAt: "2026-12-05T09:00:00Z",
      updatedAt: "2026-12-01T02:00:00Z",
    },
    {
      // 域侧**不给** plannedAt 键（空值省略）：必须读成「未设置计划时间」。
      taskId: "tk_plan_none",
      title: "没安排的活",
      status: "open",
      priority: "normal",
      updatedAt: "2026-12-01T03:00:00Z",
    },
    {
      taskId: "tk_done_run",
      title: "跑完的活",
      status: "done",
      assignee: { type: "employee", id: "emp_1a2b3c4d" },
      closedAt: "2026-11-30T02:00:00Z",
      progressNote: `run ${RUN_ID} completed`,
      updatedAt: "2026-11-30T02:05:00Z",
    },
  ];
}

/** 详情回包：默认按 id 回对应的行，再补上详情才有的字段。 */
function detailFor(taskId: string): Row {
  const row = rows.find((r) => r.taskId === taskId) ?? rows[0];
  const { plannedAt, ...rest } = row;
  return {
    ...rest,
    ...(plannedAt === undefined ? {} : { plannedAt }),
    description: "把这条做完",
    createdAt: "2026-12-01T01:00:00Z",
    source: { kind: "manual" },
  };
}

function serve() {
  fetchJSON.mockImplementation((url: string) => {
    if (url.includes("/api/matrix")) return Promise.resolve(DIRECTORY);
    if (url.includes("/task-detail")) {
      const id = new URL(url, "http://x").searchParams.get("id") ?? "";
      return Promise.resolve(detailFor(id));
    }
    const status = new URL(url, "http://x").searchParams.get("status") ?? "open";
    // 「今日完成」按关闭时间落在北京今天算，所以 done 行的 closedAt 要跟着今天走。
    if (status === "done") {
      return Promise.resolve({
        items: rows
          .filter((row) => row.status === "done")
          .map((row) => ({ ...row, closedAt: new Date().toISOString() })),
      });
    }
    return Promise.resolve({ items: rows.filter((row) => row.status === status) });
  });
}

async function render(entry = "/work") {
  // 整页重挂（等价于换 URL 重进）：先卸旧树再建新容器，
  // 否则 mustText 走 document 会先命中上一屏的同名节点。
  if (root) await act(async () => root.unmount());
  container?.remove();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <TasksBoardModulePage />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
}

beforeEach(() => {
  resetRows();
  document.cookie = "console_csrf=test-csrf-token; path=/";
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.cookie = "console_csrf=; path=/; max-age=0";
  fetchJSON.mockReset();
});

describe("计划开始时间与已指派口径（呈现层）", () => {
  it("缺 plannedAt 键：看板行与详情都说「未设置计划时间」，不摆 0 也不留空白", async () => {
    serve();
    await render();
    const card = mustText("tsk4-planned-tk_plan_none");
    expect(card).toBe(MISSING_PLANNED_COPY);
    expect(card).not.toBe("");

    await render("/tasks/tk_plan_none");
    const drawer = mustText("tsk4-detail-planned");
    expect(drawer).toBe(MISSING_PLANNED_COPY);
    // 「未设置」不能被读成已到期：这块里不出现到期/逾期字样。
    expect(drawer).not.toContain("已到期");
    expect(drawer).not.toContain("0");
  });

  it("plannedAt 有值：逐字给北京时区那一刻，并写明是计划开始", async () => {
    serve();
    await render();
    expect(mustText("tsk4-planned-tk_plan_set")).toBe("计划开始 2026-12-05 17:00（北京时间）");

    await render("/tasks/tk_plan_set");
    const drawer = mustText("tsk4-detail-planned");
    expect(drawer).toBe("计划开始 2026-12-05 17:00（北京时间）");
    // 与截止语义正交：同一抽屉里截止时间仍按 dueAt 独立呈现。
    expect(must(container.querySelector('[data-testid="tsk4-detail-planned"]'), "计划字段").getAttribute("title")).toContain(
      "不是截止",
    );
  });

  it("计划时间读不懂：点名读不懂，不假装「未设置」", async () => {
    rows = [
      {
        taskId: "tk_plan_junk",
        title: "脏值",
        status: "open",
        plannedAt: "计划时间待补",
        updatedAt: "2026-12-01T02:00:00Z",
      },
    ];
    serve();
    await render();
    const text = mustText("tsk4-planned-tk_plan_junk");
    expect(text).toContain("读不到");
    expect(text).not.toBe(MISSING_PLANNED_COPY);
  });

  it("已指派且未开跑：状态说「已指派」并给一句等派发的说明", async () => {
    serve();
    await render();
    expect(mustText("tsk4-status-tk_plan_set")).toBe("已指派");
    expect(mustText("tsk4-assigned-note-tk_plan_set")).toBe(ASSIGNED_WAIT_COPY);
    const chip = must(container.querySelector('[data-testid="tsk4-status-tk_plan_set"]'), "已指派 chip");
    expect(chip.getAttribute("title")).toBe(ASSIGNED_NOT_RUNNING_TITLE);
    // 没有指派对象的 open 行仍叫待分配，且不带等派发的说明。
    expect(mustText("tsk4-status-tk_plan_none")).toBe("待分配");
    expect(container.querySelector('[data-testid="tsk4-assigned-note-tk_plan_none"]')).toBeNull();

    await render("/tasks/tk_plan_set");
    expect(mustText("tsk4-detail-assigned-note")).toBe(ASSIGNED_WAIT_COPY);
  });

  it("done 行：完成时间 + progressNote 原文 + run 链接到 /runs?run=", async () => {
    serve();
    await render();
    const closed = mustText("tsk4-closed-tk_done_run");
    expect(closed).toMatch(/^完成 \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(mustText("tsk4-progress-tk_done_run")).toBe(`run ${RUN_ID} completed`);

    await render("/tasks/tk_done_run");
    expect(mustText("tsk4-detail-closed")).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    // 原文逐字保留（域侧完成任务的 progressNote 形如 "run rn_… completed"）。
    expect(mustText("tsk4-detail-progress")).toBe(`run ${RUN_ID} completed`);
    const link = must(
      container.querySelector<HTMLAnchorElement>('[data-testid="tsk4-run-link"]'),
      "run 链接",
    );
    expect(link.getAttribute("href")).toContain(`/runs?run=${RUN_ID}`);
    expect(link.textContent).toBe(RUN_ID);
    // 没回传进展时点名缺，不摆裸破折号冒充原文。
    expect(mustText("tsk4-detail-planned")).toBe(MISSING_PLANNED_COPY);
  });

  it("详情抽屉「执行链路」三条逐字，周期诉求给定时任务页入口", async () => {
    serve();
    await render("/tasks/tk_plan_set");
    expect(mustText("tsk4-exec-chain-title")).toBe("执行链路");
    expect(mustText("tsk4-exec-1")).toBe(PERIODIC_ONESHOT_COPY);
    expect(mustText("tsk4-exec-2")).toBe(DISPATCH_CONDITION_COPY);
    expect(mustText("tsk4-exec-3")).toBe(DISPATCH_RETRY_COPY);
    const cron = must(
      container.querySelector<HTMLAnchorElement>('[data-testid="tsk4-cron-link"]'),
      "定时任务入口",
    );
    expect(cron.getAttribute("href")).toBe("/cron");
    // 工程语言不上屏：链路这块不出现字段名/端点。
    expect(mustText("tsk4-exec-chain")).not.toContain("plannedAt");
    expect(mustText("tsk4-exec-chain")).not.toContain("agent-api");
    expect(mustText("tsk4-exec-chain")).not.toContain("task.");
  });

  it("看板的能力边界声明也给出周期出口", async () => {
    serve();
    await render();
    expect(mustText("tsk4-plan-gap-cron")).toContain(PERIODIC_ONESHOT_COPY);
    expect(mustText("tsk4-plan-gap-detail")).toContain("计划开始时间");
    const link = must(
      container.querySelector<HTMLAnchorElement>('[data-testid="tsk4-board-cron-link"]'),
      "看板定时任务入口",
    );
    expect(link.getAttribute("href")).toBe("/cron");
  });
});

/* ── 建单表单：写侧键名与两个 400 专码 ─────────────────────────────────── */

function renderForm() {
  // 重挂前先卸干净：同一份 testid 在 document 里不能有两棵树。
  if (root) act(() => root.unmount());
  container?.remove();
  container = document.createElement("div");
  document.body.appendChild(container);
  const onCreated = vi.fn();
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <TaskCreateForm nameMap={{ emp_1a2b3c4d: "小鲤" }} onCreated={onCreated} onClose={() => undefined} />
      </MemoryRouter>,
    );
  });
  return { onCreated };
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function field(testid: string): HTMLInputElement {
  return must(
    container.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`),
    `[data-testid='${testid}']`,
  );
}

function area(testid: string): HTMLTextAreaElement {
  return must(
    container.querySelector<HTMLTextAreaElement>(`[data-testid="${testid}"]`),
    `[data-testid='${testid}']`,
  );
}

function submitForm() {
  const btn = must(
    container.querySelector<HTMLButtonElement>('[data-testid="tsk4-create-submit"]'),
    "提交按钮",
  );
  act(() => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

/** 指派是建单必填（域侧缺 assignee 直接 400），所以发请求前先选上。 */
async function pickAssignee() {
  await pickOption("tsk4-create-assignee", "小鲤");
}

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function sentBody(): Record<string, unknown> {
  const call = must(fetchJSON.mock.calls[0], "建单请求") as unknown as [string, RequestInit];
  return JSON.parse(call[1].body as string) as Record<string, unknown>;
}

describe("建单表单的计划开始时间与域侧 400 专码", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });
  afterEach(() => {
    act(() => root?.unmount());
    container.remove();
  });

  it("填了计划时间就转成带 Z 的 UTC 提交；留空则整个键都不发", async () => {
    fetchJSON.mockResolvedValue({ taskId: "tk_new" });
    renderForm();
    setValue(field("tsk4-create-title"), "带计划的活");
    setValue(field("tsk4-create-planned"), "2026-12-05T17:00");
    await pickAssignee();
    submitForm();
    await flush();
    expect(fetchJSON).toHaveBeenCalledTimes(1);
    const body = sentBody();
    expect(typeof body.plannedAt).toBe("string");
    const iso = body.plannedAt as string;
    expect(iso.endsWith("Z")).toBe(true);
    // 墙上时间按本机时区解释后换算，瞬时值必须与用户填的一致。
    expect(Date.parse(iso)).toBe(Date.parse("2026-12-05T17:00"));
    expect(body).not.toHaveProperty("planned_at");

    // 空值分支：不带该键（带空串会被域侧判成非法形制）。
    fetchJSON.mockClear();
    renderForm();
    setValue(field("tsk4-create-title"), "没有计划的活");
    await pickAssignee();
    submitForm();
    await flush();
    expect(sentBody()).not.toHaveProperty("plannedAt");
  });

  it("400 task.invalid_planned_at → 点名计划时间格式，不是泛化保存失败", async () => {
    fetchJSON.mockRejectedValue(
      new ApiError("bad plannedAt", {
        status: 400,
        body: '{"code":"task.invalid_planned_at","message":"plannedAt must be ISO-8601 with an explicit timezone"}',
        url: "/agent-api/api/tasks",
        requestId: "req-plan-400",
      }),
    );
    renderForm();
    setValue(field("tsk4-create-title"), "脏计划时间");
    setValue(field("tsk4-create-planned"), "2026-12-05T17:00");
    await pickAssignee();
    submitForm();
    await flush();
    const block = must(container.querySelector('[data-testid="tsk4-create-error"]'), "建单错误块");
    expect(block.textContent).toContain(PLANNED_AT_BAD_COPY);
    // 不许塌回泛化 400 那句，也不许串到周期那句。
    expect(block.textContent).not.toContain("提交的内容后台没有接受");
    expect(block.textContent).not.toContain("周期");
    expect(block.textContent).not.toContain("task.invalid_planned_at");
    expect(block.getAttribute("title")).toContain("task.invalid_planned_at");
    expect(block.textContent).toContain("req-plan-400");
  });

  it("400 task.periodic_not_supported → 说一次性容器并指向定时任务，与上一条不同句", async () => {
    fetchJSON.mockRejectedValue(
      new ApiError("periodic", {
        status: 400,
        body: '{"code":"task.periodic_not_supported","message":"周期诉求请建定时任务（cron job）","details":{"fields":["cron"]}}',
        url: "/agent-api/api/tasks",
        requestId: "req-periodic-400",
      }),
    );
    renderForm();
    setValue(field("tsk4-create-title"), "每天跑一次的活");
    await pickAssignee();
    submitForm();
    await flush();
    const block = must(container.querySelector('[data-testid="tsk4-create-error"]'), "建单错误块");
    expect(block.textContent).toContain(PERIODIC_REJECT_COPY);
    expect(block.textContent).not.toContain("提交的内容后台没有接受");
    expect(block.textContent).not.toContain("格式不对");
    expect(block.getAttribute("title")).toContain("task.periodic_not_supported");
    expect(block.textContent).toContain("req-periodic-400");
    // 表单本身就给了周期出口，不用等报错才知道去哪建。
    const cron = must(
      container.querySelector<HTMLAnchorElement>('[data-testid="tsk4-create-cron-link"]'),
      "表单里的定时任务入口",
    );
    expect(cron.getAttribute("href")).toBe("/cron");
    expect(mustText("tsk4-create-periodic-hint")).toContain(PERIODIC_ONESHOT_COPY);
  });

  it("写体键名对齐域侧：plannedAt / dueAt / description（此前发 due_at 与 note 是没人读的键）", async () => {
    fetchJSON.mockResolvedValue({ taskId: "tk_new" });
    renderForm();
    setValue(field("tsk4-create-title"), "带期限的活");
    setValue(field("tsk4-create-due"), "2026-12-08T09:00");
    setValue(field("tsk4-create-planned"), "2026-12-05T17:00");
    setValue(area("tsk4-create-note"), "先看数据再定");
    await pickAssignee();
    submitForm();
    await flush();
    const body = sentBody();
    expect((body.dueAt as string).endsWith("Z")).toBe(true);
    expect((body.plannedAt as string).endsWith("Z")).toBe(true);
    expect(body.description).toBe("先看数据再定");
    expect(body).not.toHaveProperty("due_at");
    expect(body).not.toHaveProperty("note");
  });
});
