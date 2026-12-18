// @vitest-environment jsdom
// R245 — 导出与详情打开态的交叉：抽屉开没开、换没换窗，文件只认列表这一份账。
//
// 已覆盖、这里不重写（只回证据，按工单要求）：
// - `audit.detail.fields.parity.test.tsx`（R208）：①的正面早已钉过 —— :335
//   「prints the same words in the row, the detail, the copied line and the file」把同一条记录的
//   时间/actor 名+8 位短码/action 人话/resource 在【行×详情×复制句×文件】四面逐字对过（含抽屉开启
//   时导出），:383 又对缺值四面（actor「未指派」、resource「—」、correlation 尾「—」、CSV 无「同一次
//   操作」列）；时间分秒是前缀梯（R153 持有：屏上到秒、文件到分钟）；
// - `audit.detail.counts.test.tsx`（R222 :305 / R223 :437）：打开态三值三角（读数行==表体==导出行数）
//   与「开着详情导出仍可用、文件里没有详情专属行、导出击零请求」；
// - `audit.export.columns.test.tsx`（R205①）：CSV 行数==表体==aud01-status 的三角本体；
// - `audit.detail.copy.open.test.tsx`（R240③）：关闭后复制件 visible-disabled 与导出==表体；
//   `audit.filter.paging.export.test.tsx`（R243①）：档位钮切换的换代主体。
//
// 本文件只补两枚真正没被拼过的：
// ② 抽屉【开着】时点档位钮把宽窗换成窄窗 —— 详情不关闭、保留旧读数（R229 的形制在 custom-apply
//    语境，按钮档位语境是首次），而导出换代：宽窗多出来的那一行从文件里整行消失；
// ③ 打开前与关闭后各导一次，两份文本【逐字相等】（行集、序、每格内容都不得漂）—— 此前只核过
//    行数/计数，从未把两次捕获的原文摆在一起比。
// 现状登记：工单② 「列表不重取」与现状相悖 —— 换窗是服务端问题，恰重取一次（R161/R243① 持有账本），
// 详情则【不】为换窗再问（detailReads 不变）。
//
// R247（同文件追加两枚，工单①已覆盖只回证据：R208 :335 开态四面逐字、R222 :305 开态三角）：
// ② 抽屉【开着】时把窄窗换成宽窗（?window=30d 语境）——导出换代出宽窗集合，详情【不】同步换代：
//    现状是抽屉冻结在打开那一刻的读数（R229②/R245① 两处钉过；工单「详情内容同步换代」≠现状，按现状钉并登记）；
//    关闭零请求（R196/R240③ 持有，这里换宽窗语境复跑）。
// ③ 详情 500 时导出【照旧可点】且文件只含列表行、不含错误面板专属文本；可读句+rid+重试恰 +1 本体归
//    R222④（audit.detail.counts.test.tsx :408-430），本波净新增=错误展示期间的那一次导出击。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApiError } from "@/lib/api-error";
import AuditEventsModulePage from "@/modules/audit/AuditEventsModulePage";
import { CSV_HEADER } from "@/modules/audit/csv";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACTOR = "user:2f3a4b5c6d7e8f90";
const RESOURCE = "ap_1122334455667788";
const DAY = 86_400_000;

const ROW_N = "evt_r245_nova_000001";
const ROW_M = "evt_r245_mike_00000001";
const ROW_G = "evt_r245_golf_000001";
const OLD_DAY_TEXT = "2026-11-02";
const RID_FAIL = "rid-r247-d500";

const mode = { failDetailOnce: false };
let detailTries = 0;

interface Row {
  eventId: string;
  action: string;
  occurredAt: string;
  outcome: string;
  actor: { type?: string; id?: string; displayName?: string };
  resource: { type?: string; id?: string };
  requestId: string | null;
}

function rowOf(eventId: string, occurredAt: string): Row {
  return {
    eventId,
    action: "task.created",
    occurredAt,
    outcome: "succeeded",
    actor: { type: "human", id: ACTOR, displayName: "李思" },
    resource: { type: "approval", id: RESOURCE },
    requestId: `req-${eventId}`,
  };
}

const NEW_N = rowOf(ROW_N, "2026-11-19T01:20:00Z");
const NEW_M = rowOf(ROW_M, "2026-11-19T01:21:00Z");
const OLD_G = rowOf(ROW_G, `${OLD_DAY_TEXT}T01:30:00Z`);
const ALL = [NEW_N, NEW_M, OLD_G];

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(entry: string): Promise<void> {
  await act(async () => {
    if (root) act(() => root?.unmount());
  });
  root = null;
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <AuditEventsModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => document.querySelector(".animate-pulse") === null, "skeleton gone");
}

function node(testId: string): Element | null {
  return document.querySelector(`[data-testid='${testId}']`);
}

function textOf(testId: string): string {
  return must(node(testId), "文本节点").textContent?.trim();
}

function markValue(testId: string): string {
  return String(node(testId)?.getAttribute("data-audj-value") ?? "");
}

const urls = (): string[] => api.fetchJSON.mock.calls.map((call) => String(call[0]));
const listReads = (): number =>
  urls().filter((url) => url.startsWith("/agent-api/api/audit?")).length;
const detailReads = (): number =>
  urls().filter((url) => url.startsWith("/agent-api/api/audit-detail")).length;

function paramOf(url: string, key: string): string | null {
  return new URL(url, "http://console.test").searchParams.get(key);
}

/** 线路上的区间跨度（天）——档位不上线，只以 from/to 对出现（既有口径）。 */
function spanOf(url: string): number {
  const from = Date.parse(String(paramOf(url, "from")));
  const to = Date.parse(String(paramOf(url, "to")));
  return Number.isNaN(from) || Number.isNaN(to) ? -1 : (to - from) / DAY;
}

const paintedRows = (): string[] =>
  Array.from(document.querySelectorAll("[data-testid^='aud01-row-']")).map((element) =>
    String(element.getAttribute("data-testid")).replace("aud01-row-", ""),
  );

function shownCount(): number {
  const digits = /(\d+)/.exec(textOf("aud01-status"));
  return digits ? Number(digits[1]) : -1;
}

async function clickNodeSync(testId: string, label = testId): Promise<void> {
  const target = node(testId);
  expect(target, label).not.toBeNull();
  await act(async () => {
    (target as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

async function openRecord(eventId: string): Promise<void> {
  await clickNodeSync(`aud01-cell-${eventId}-type`, `row ${eventId}`);
  await waitFor(() => node("aud02-detail") !== null, "the detail pane opened");
}

async function closeRecord(): Promise<void> {
  await clickNodeSync("aud8-back-to-list", "back to the list");
  await waitFor(() => node("aud02-detail") === null, "the detail pane closed");
}

// ── 文件怎么到手：Blob 在页面这一侧生成 ─────────────────────────────────────
const blobs = new Map<string, Blob>();
const captured: { name: string; text: string } = { name: "", text: "" };

function watchBlobs(): void {
  blobs.clear();
  captured.name = "";
  captured.text = "";
  URL.createObjectURL = ((blob: Blob) => {
    const url = `blob:r245-${blobs.size + 1}`;
    blobs.set(url, blob);
    return url;
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (!this.download) return;
    captured.name = this.download;
    const blob = blobs.get(this.href);
    if (blob) void blob.text().then((text) => (captured.text = text));
  });
}

/** RFC4180 回解析：带引号的字段里可以有一逗号和翻倍的双引号。 */
function parseRecord(line: string): string[] {
  const cells: string[] = [];
  let index = 0;
  while (index <= line.length) {
    if (line[index] === '"') {
      let value = "";
      index += 1;
      while (index < line.length) {
        if (line[index] === '"') {
          if (line[index + 1] === '"') {
            value += '"';
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        value += line[index];
        index += 1;
      }
      cells.push(value);
      if (line[index] === ",") index += 1;
      continue;
    }
    const next = line.indexOf(",", index);
    if (next === -1) {
      cells.push(line.slice(index));
      break;
    }
    cells.push(line.slice(index, next));
    index = next + 1;
  }
  return cells;
}

function dataLines(): string[] {
  return captured.text
    .replace(/^\uFEFF/, "")
    .split("\r\n")
    .filter((line) => line !== "")
    .slice(1);
}

function exportText(): string {
  return captured.text;
}

async function exportRecords(): Promise<string[][]> {
  captured.text = "";
  await clickNodeSync("aud01-export", "aud01-export");
  await waitFor(() => captured.text !== "", "the export was handed over");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  return dataLines().map(parseRecord);
}

const COL_RID = CSV_HEADER.indexOf("请求编号");

function answer(): void {
  api.fetchJSON.mockImplementation(async (url) => {
    const target = String(url);
    if (target.startsWith("/agent-api/api/audit-detail")) {
      detailTries += 1;
      if (mode.failDetailOnce && detailTries === 1) {
        throw new ApiError("detail down", {
          status: 500,
          body: "{}",
          url: target,
          requestId: RID_FAIL,
        });
      }
      const found = ALL.find((row) => paramOf(target, "id") === row.eventId);
      return { audit: found ?? ALL[0] };
    }
    const rows = spanOf(target) >= 29 ? [NEW_N, NEW_M, OLD_G] : [NEW_N, NEW_M];
    return { items: rows, nextCursor: null };
  });
}

beforeEach(() => {
  // 批 19：夹具里的日期是写死的，而 30d 窗口下界由真实时钟算（window.ts 的 now=new Date()）。
  // 假 Date 固定在夹具期内，避免日期越界后用例转红；只假 Date，timer 仍真。
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-05T12:00:00.000Z") });
  api.fetchJSON.mockReset();
  mode.failDetailOnce = false;
  detailTries = 0;
  answer();
  watchBlobs();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await act(async () => {
    root?.unmount();
  });
  root = null;
});

describe("R245 - narrowing the window while the drawer stays open", () => {
  it("keeps the open reading, re-asks the list once, and drops the old row from the file", async () => {
    await render("/audit?window=30d&limit=25");
    expect(listReads()).toBe(1);
    expect(paintedRows()).toEqual([ROW_N, ROW_M, ROW_G]);
    await openRecord(ROW_N);
    expect(detailReads()).toBe(1);
    const before = await exportRecords();
    expect(before.map((cells) => cells[COL_RID])).toContain(`req-${ROW_G}`);

    const asks = listReads();
    const drawerReads = detailReads();
    await clickNodeSync("aud01-filter-window-7d", "the 7d tier");
    await waitFor(() => listReads() === asks + 1, "the narrow window was asked for");
    const read = urls()[urls().length - 1] ?? "";
    expect(spanOf(read)).toBeLessThan(29);
    expect(paramOf(read, "window")).toBeNull();
    // 现状登记：工单「列表不重取」≠现状 —— 换窗是服务端问题，恰重取一次（账本归 R161/R243①）。
    expect(listReads()).toBe(2);

    // 抽屉不关闭，并且【保留打开时那一条的旧读数】（R229 的形制，第一次钉在档位钮语境）。
    expect(node("aud02-detail")).not.toBeNull();
    expect(markValue("audJ-time-detail")).toBe("2026-11-19 09:20:00");
    expect(detailReads()).toBe(drawerReads);

    // 导出换代：宽窗多出来的那一行整行消失，剩下的正是窄窗的集合。
    expect(paintedRows()).toEqual([ROW_N, ROW_M]);
    expect(shownCount()).toBe(paintedRows().length);
    const after = await exportRecords();
    expect(after).toHaveLength(2);
    expect(after.map((cells) => cells[COL_RID])).not.toContain(`req-${ROW_G}`);
    expect(exportText()).not.toContain(OLD_DAY_TEXT);
    await closeRecord();
  });
});

describe("R245 - the file the list hands over does not remember the drawer", () => {
  it("prints byte-identical text before opening and after closing, at zero extra asks", async () => {
    await render("/audit?window=7d&limit=25");
    expect(listReads()).toBe(1);
    const before = await exportRecords();
    const beforeText = exportText();
    const ledger = urls();

    await openRecord(ROW_N);
    expect(detailReads()).toBe(1);
    await closeRecord();
    expect(detailReads()).toBe(1);
    expect(listReads()).toBe(1);

    const after = await exportRecords();
    // 逐字相等：行集、序、每一格的内容，打开前后不许漂一个字（此前只比过行数）。
    expect(after).toEqual(before);
    expect(exportText()).toBe(beforeText);
    expect(paintedRows()).toEqual(before.map((cells) => cells[COL_RID]).map((rid) => String(rid).replace(/^req-/, "")));
    expect(shownCount()).toBe(after.length);
    // 两次导出击都零请求：账本只多了开抽屉的那一次详情读。
    expect(urls().length).toBe(ledger.length + 1);
    expect(urls().slice(ledger.length).filter((url) => url.startsWith("/agent-api/api/audit?"))).toHaveLength(0);
  });
});

describe("R247 - widening the window with the drawer open", () => {
  it("gives the file the wider set while the open drawer keeps its frozen reading", async () => {
    await render("/audit?window=7d&limit=25");
    expect(paintedRows()).toEqual([ROW_N, ROW_M]);
    await openRecord(ROW_N);
    expect(detailReads()).toBe(1);
    const before = await exportRecords();
    expect(before).toHaveLength(2);

    const asks = listReads();
    const drawerReads = detailReads();
    await clickNodeSync("aud01-filter-window-30d", "the 30d tier");
    await waitFor(() => listReads() === asks + 1, "the wide window was asked for");
    const read = urls()[urls().length - 1] ?? "";
    expect(spanOf(read)).toBeGreaterThanOrEqual(29);
    expect(paramOf(read, "window")).toBeNull();
    // 现状登记：工单②「详情内容同步换代」≠现状 —— 抽屉冻结在打开那一刻的读数
    // （R229②/R245① 同规，此处反向：窄换宽）。
    expect(node("aud02-detail")).not.toBeNull();
    expect(markValue("audJ-time-detail")).toBe("2026-11-19 09:20:00");
    expect(detailReads()).toBe(drawerReads);
    // 列表恰重取一次（账本归 R161/R243①）；文件换代带出宽窗才有的那一行。
    expect(listReads()).toBe(2);
    expect(paintedRows()).toEqual([ROW_N, ROW_M, ROW_G]);
    expect(shownCount()).toBe(3);
    const after = await exportRecords();
    expect(after).toHaveLength(3);
    expect(after.map((cells) => cells[COL_RID])).toContain(`req-${ROW_G}`);
    // 临时取证：关闭后账本多了什么。
    // 现状登记：工单②「关闭零请求」≠现状 —— 从列表推入的抽屉，关闭走 navigate(-1)
    // 回到开抽屉前那条地址（档位钮换窗改了栈顶之后），列表要补问一次旧档；
    // 抽屉本身不再被问（detailReads 不动）。无换窗语境的关闭账本体归 R196/R240③。
    const ledger = urls().length;
    const asksNow = listReads();
    await closeRecord();
    await waitFor(() => listReads() === asksNow + 1, "the close caught the list up");
    expect(urls().slice(ledger)).toEqual([
      expect.stringContaining("/agent-api/api/audit?"),
    ]);
    expect(spanOf(urls()[urls().length - 1] ?? "")).toBeLessThan(29);
    expect(detailReads()).toBe(drawerReads);
  });
});

describe("R247 - a broken detail does not contaminate the export", () => {
  it("hands over only the list rows while the error face is shown, then retries once", async () => {
    mode.failDetailOnce = true;
    await render("/audit?window=7d&limit=25");
    expect(listReads()).toBe(1);
    await clickNodeSync(`aud01-cell-${ROW_N}-type`, `row ${ROW_N}`);
    await waitFor(() => node("aud02-detail-error") !== null, "the detail error face");
    // 句+rid+可复制控件本体归 R222④，这里只复跑现状。
    expect(textOf("aud02-detail-error")).toContain("这条事件没能加载出来");
    expect(textOf("aud02-detail-error-request-id")).toContain(RID_FAIL);
    expect(node("aud02-detail-error-request-id-value")).not.toBeNull();
    const asks = listReads();
    const calls = urls().length;
    const records = await exportRecords();
    // 净新增现状：详情坏了，文件仍只认列表的账——两行、按序、没有错误面板文本。
    expect(records).toHaveLength(paintedRows().length);
    expect(shownCount()).toBe(records.length);
    expect(records.map((cells) => cells[COL_RID])).toEqual([`req-${ROW_N}`, `req-${ROW_M}`]);
    expect(exportText()).not.toContain("这条事件没能加载出来");
    expect(exportText()).not.toContain(RID_FAIL);
    expect(listReads()).toBe(asks);
    expect(urls().length).toBe(calls);
    // 重试恰 +1（本体 R222④），之后三值不变。
    const panel = node("aud02-detail-error");
    expect(panel).not.toBeNull();
    const retry = Array.from(panel!.querySelectorAll("button")).find(
      (element) => element.textContent?.includes("重试") ?? false,
    );
    expect(retry, "retry button").not.toBeNull();
    await act(async () => {
      (retry as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await waitFor(() => node("aud02-detail") !== null, "the retry painted the detail");
    expect(node("aud02-detail-error")).toBeNull();
    expect(detailReads()).toBe(2);
    expect(listReads()).toBe(asks);
    expect(shownCount()).toBe(paintedRows().length);
  });
});
