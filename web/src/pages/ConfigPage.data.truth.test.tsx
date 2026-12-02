// @vitest-environment jsdom
/**
 * 配置页失败可见（审计 2026-12-01 D-01）：五个读口原先各自 `.catch(() => {})`，
 * 失败后表单以空值渲染，与「本就没有配置」不可区分，config 为 null 时还会停在
 * 永久的加载圈里。这里钉住：失败写一行「读取失败：<原因>」并可重试。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getConfig: vi.fn(),
  getSchema: vi.fn(),
  getDefaults: vi.fn(),
  getConfigRaw: vi.fn(),
  getStatus: vi.fn(),
  saveConfig: vi.fn(),
  saveConfigRaw: vi.fn(),
  resetConfig: vi.fn(),
  resetConfigScope: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import ConfigPage from "@/pages/ConfigPage";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import { ApiError } from "@/lib/api-error";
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

async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/config"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <ConfigPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
}

beforeEach(() => {
  api.getConfig.mockReset();
  api.getSchema.mockReset().mockResolvedValue({ fields: {}, category_order: [] });
  api.getDefaults.mockReset().mockResolvedValue({});
  api.getConfigRaw.mockReset().mockResolvedValue({ path: "/tmp/config.yaml", yaml: "" });
  api.getStatus.mockReset().mockResolvedValue({ config_path: "/tmp/config.yaml" });
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("配置页读口失败可见（D-01）", () => {
  it("配置读失败：写「读取失败：<原因>」并给重试，不再挂着加载圈/空表", async () => {
    api.getConfig.mockRejectedValue(new Error("配置读口 503"));
    await render();
    await waitFor(() => !!document.querySelector('[data-testid="cfg-load-error"]'), "error banner");
    expect(mustText("cfg-load-error")).toContain("读取失败");
    expect(mustText("cfg-load-error")).toContain("配置读口 503");
    const retry = Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "重试",
    );
    expect(retry, "重试按钮").toBeTruthy();
    // 与「尚未配置」区分：错误态明说这不是空配置。
    expect(document.body.textContent ?? "").toContain("不是「尚未配置」");
  });

  it("点重试会重新问一次配置读口，成功后退出错误态", async () => {
    api.getConfig.mockRejectedValueOnce(new Error("配置读口 503"));
    api.getConfig.mockResolvedValue({ model: { name: "x" } });
    await render();
    await waitFor(() => !!document.querySelector('[data-testid="cfg-load-error"]'), "error banner");
    const retry = must(
      Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").trim() === "重试"),
      "重试按钮",
    ) as HTMLButtonElement;
    await act(async () => {
      retry.click();
    });
    await waitFor(() => !document.querySelector('[data-testid="cfg-load-error"]'), "error cleared");
    expect(api.getConfig).toHaveBeenCalledTimes(2);
  });
});

describe("配置表单保存以回读为准（P0-3）", () => {
  const schema = { "model.name": { type: "string", category: "model" } };

  function saveButton(): HTMLButtonElement {
    return must(
      Array.from(document.querySelectorAll("button")).find(
        (button) => (button.textContent ?? "").trim().toLowerCase() === "save",
      ),
      "保存按钮",
    ) as HTMLButtonElement;
  }

  function inputWithValue(value: string): HTMLInputElement | null {
    return (
      Array.from(document.querySelectorAll("input")).find(
        (input) => (input as HTMLInputElement).value === value,
      ) as HTMLInputElement | undefined
    ) ?? null;
  }

  beforeEach(() => {
    api.getSchema.mockResolvedValue({ fields: schema, category_order: ["model"] });
    api.getDefaults.mockResolvedValue({ model: { name: "old" } });
  });

  it("写成功但回读失败：显示失败与请求编号，不说「已保存并回读」", async () => {
    api.getConfig
      .mockResolvedValueOnce({ model: { name: "old" } })
      .mockRejectedValueOnce(
        new ApiError("read boom", {
          status: 500,
          body: "",
          url: "/api/config",
          requestId: "req-cfg-1",
        }),
      );
    api.saveConfig.mockResolvedValue({ ok: true });
    await render();
    await waitFor(() => !!inputWithValue("old"), "config form");

    await act(async () => {
      saveButton().click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");

    const message = must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
    expect(message).toContain("回读失败");
    expect(message).toContain("req-cfg-1");
    expect(message).not.toContain("已保存并回读");
  });

  it("回读值与前值不同：表单换成服务端回读值，不保留本地草稿", async () => {
    api.getConfig
      .mockResolvedValueOnce({ model: { name: "old" } })
      .mockResolvedValueOnce({ model: { name: "from-server" } });
    api.saveConfig.mockResolvedValue({ ok: true });
    await render();
    await waitFor(() => !!inputWithValue("old"), "config form");

    await act(async () => {
      saveButton().click();
    });
    await waitFor(() => !!inputWithValue("from-server"), "readback value on screen");
    expect(inputWithValue("old")).toBeNull();
    expect(mustText("cfg-effect-note")).toContain("重启网关后生效");
  });
});
