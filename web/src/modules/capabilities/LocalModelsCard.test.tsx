// @vitest-environment jsdom
//
// 「本机模型」只读卡的行为闸。
// 背景：这一族读口 2026-12-04 之前被台账记成「服务端缺席」（当时只打了裸路径
// `/api/local-models/` 拿 404）。实测 status/hardware/catalog 全部 200，卡就建在
// 这三条腿上。闸要钉住三件事：真读数原样上屏（不补 0、不估算）、一条腿坏了只坏那一行、
// 三条腿全没接时卡片仍然在（未接话术点名三条缺口，写口那条一直点名）。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalModelsCard } from "./LocalModelsCard";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown };
function reply(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json" }),
  } as unknown as Response;
}

const routes = new Map<string, Reply>();
function stub(entries: Record<string, Reply>) {
  routes.clear();
  for (const [url, value] of Object.entries(entries)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://x").pathname;
      const hit = routes.get(String(input)) ?? routes.get(path);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body);
    }),
  );
}

const STATUS = { configured_tag: "b11671", enabled: false, runtime_installed: false, server_running: false, tag: "b11671" };
const HARDWARE = { uma: true, vram_label: "36.0 GB", vram_total_bytes: 38654705664, vram_usable_bytes: 10224585932 };
function catalog() {
  return {
    models: [
      { id: "qwen3.8-27b", display_name: "Qwen3.8 27B", size_label: "17.3 GB", fits: true, downloaded: false },
      { id: "qwen3.8-9b", display_name: "Qwen3.8 9B", size_label: "6.1 GB", fits: true, downloaded: true },
      { id: "qwen3.8-72b", display_name: "Qwen3.8 72B", size_label: "44.0 GB", fits: false, downloaded: false },
      { id: "qwen3.8-4b", display_name: "Qwen3.8 4B", size_label: "2.7 GB", fits: true, downloaded: false },
      { id: "qwen3.8-32b", display_name: "Qwen3.8 32B", size_label: "20.1 GB", fits: false, downloaded: false },
    ],
  };
}
const LIVE: Record<string, Reply> = {
  "/api/local-models/status": { status: 200, body: STATUS },
  "/api/local-models/hardware": { status: 200, body: HARDWARE },
  "/api/local-models/catalog": { status: 200, body: catalog() },
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/capabilities"]}>
        <LocalModelsCard />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

const text = () => container.textContent ?? "";
const rows = () => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="cap-local-row"]'));
const rowText = (label: string) => (rows().find((row) => (row.textContent ?? "").includes(label))?.textContent ?? "");

describe("本机模型只读卡", () => {
  it("三条腿都读到：四行照实上屏，引擎 tag 只进货卡底注", async () => {
    stub(LIVE);
    await mount();
    expect(rows()).toHaveLength(4);
    expect(rowText("运行时")).toContain("未安装");
    expect(rowText("推理服务")).toContain("未启动");
    expect(rowText("可用显存")).toContain("9.5 / 36.0 GB");
    expect(rowText("候选目录")).toContain("5 个候选 · 3 个放得下 · 1 个已下载");
    expect(text()).toContain("引擎 b11671");
    expect(text()).not.toContain("没有接入");
  });

  it("status 少一段：两行说清是平台返回缺段，不崩也不编「未安装」", async () => {
    stub({ ...LIVE, "/api/local-models/status": { status: 200, body: { runtime_installed: false } } });
    await mount();
    expect(text()).toContain("平台返回里没有");
    expect(text()).not.toContain("未启动");
    // 另两条腿不受牵连：显存与目录照常读到。
    expect(rowText("可用显存")).toContain("9.5 / 36.0 GB");
    expect(rowText("候选目录")).toContain("5 个候选");
  });

  it("目录空数组是已确认没有：写「目录为空（已确认没有）」，不算错误", async () => {
    stub({ ...LIVE, "/api/local-models/catalog": { status: 200, body: { models: [] } } });
    await mount();
    expect(rowText("候选目录")).toContain("目录为空（已确认没有）");
    expect(rowText("候选目录")).not.toContain("没有接入");
  });

  it("三条腿全没接：卡片仍在，缺口逐条点名，写口那条一直点名", async () => {
    stub({});
    await mount();
    expect(text()).toContain("本机模型");
    expect(text()).toContain("运行时状态");
    expect(text()).toContain("显存预算");
    expect(text()).toContain("本机模型目录");
    expect(text()).toContain("暂不能操作，本卡只读");
    const details = container.querySelector("[data-availability-count]");
    expect(details?.getAttribute("data-availability-count")).toBe("4");
  });
});
