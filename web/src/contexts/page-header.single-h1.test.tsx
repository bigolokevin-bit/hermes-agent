// @vitest-environment jsdom
// 双 h1 消除（路由与面包屑专项 · 2026-12-01）：判据是「顶栏有没有出这一页的
// 标题」。顶栏在两类位置出标题——路由表命中（含补上的 compat-module）与账上的
// 表外外壳页（/runs、/tasks/<id>、/collab、占位页、/chat）；这两种情形页头
// 不得再渲染 <h1>。上游原生页与插件 tab 页的标题权仍在页头，必须照旧出。
// 变异证明：去掉 `|| isConsoleOffshellPage(...)` 或从 SHELL_KINDS 删
// "compat-module"，对应腿变红。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageHeaderProvider } from "./PageHeaderProvider";

vi.mock("@/i18n", () => ({
  useI18n: () => ({ t: { common: { cancel: "取消", delete: "删除" } } }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function h1s(): string[] {
  return Array.from(container.querySelectorAll("h1")).map((h) =>
    (h.textContent ?? "").trim(),
  );
}

async function renderAt(
  path: string,
  pluginTabs: { path: string; label: string }[] = [],
) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <PageHeaderProvider pluginTabs={pluginTabs}>
          <Routes>
            <Route
              path="*"
              element={<div data-testid="page-body">正文</div>}
            />
          </Routes>
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await act(async () => {});
}

describe("PageHeaderProvider 单源 h1", () => {
  it("表命中页（含 compat-module）：页头不出 h1", async () => {
    for (const path of ["/employees", "/overview", "/metrics", "/audit", "/sessions", "/access"]) {
      await renderAt(path);
      expect(h1s(), `路径 ${path} 的页头 h1`).toEqual([]);
    }
  });
  it("账上的表外外壳页：页头不出 h1（顶栏兜底分支已出标题）", async () => {
    for (const path of ["/runs", "/runs/", "/tasks/tsk_001", "/collab", "/collaboration", "/calendar", "/integrations", "/forms", "/chat"]) {
      await renderAt(path);
      expect(h1s(), `路径 ${path} 的页头 h1`).toEqual([]);
    }
  });
  it("上游原生页保留页头标题：不删 legacy 页标题", async () => {
    for (const path of ["/files", "/logs", "/config", "/env", "/docs"]) {
      await renderAt(path);
      expect(h1s().length, `路径 ${path} 的页头 h1`).toBe(1);
    }
  });
  it("插件 tab 页不在两侧账上：标题仍由页头出", async () => {
    await renderAt("/kanban", [{ path: "/kanban", label: "看板" }]);
    expect(h1s()).toEqual(["看板"]);
  });
  it("壳页 body 始终渲染（隐藏的是 h1，不是页面）", async () => {
    await renderAt("/runs");
    expect(container.querySelector('[data-testid="page-body"]')).toBeTruthy();
  });
});
