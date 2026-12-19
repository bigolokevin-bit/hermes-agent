// @vitest-environment jsdom
/**
 * 环境变量保存的「回读为准」（审计 2026-12-02 P0-1）：
 * 写请求成功只说明 .env 落盘；屏上的 is_set 与脱敏预览必须来自一次真回读，
 * 前端不再自己拼「前 4 + ... + 后 4」。回读失败要显示失败（带请求编号），
 * 且不许在这时说「已写入」，也不许清掉用户还没确认落地的输入。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getEnvVars: vi.fn(),
  setEnvVar: vi.fn(),
  deleteEnvVar: vi.fn(),
  revealEnvVar: vi.fn(),
  getOAuthProviders: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));

import EnvPage from "@/pages/EnvPage";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import { ApiError } from "@/lib/api-error";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

const INITIAL = {
  ANTHROPIC_API_KEY: {
    is_set: true,
    redacted_value: "old...0000",
    description: "Anthropic API key",
    url: null,
    category: "provider",
    is_password: true,
    tools: [],
    advanced: false,
  },
};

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
      <MemoryRouter initialEntries={["/env"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <EnvPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.querySelector('[data-testid="env-effect-note"]'), "env page");
}

function click(node: Element | null | undefined, what: string): void {
  (must(node, what) as HTMLElement).click();
}

function typeInto(input: Element | null | undefined, value: string): void {
  const field = must(input, "env value input") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

async function openEditor(key: string): Promise<void> {
  const group = Array.from(document.querySelectorAll("button")).find(
    (node) => (node.textContent ?? "").includes("Anthropic"),
  );
  click(group, "provider group");
  await act(async () => {});
  click(document.querySelector(`[data-testid='env-edit-${key}']`), "edit button");
  await act(async () => {});
}

beforeEach(() => {
  api.getEnvVars.mockReset();
  api.setEnvVar.mockReset().mockResolvedValue({ ok: true });
  api.deleteEnvVar.mockReset();
  api.revealEnvVar.mockReset();
  api.getOAuthProviders.mockReset().mockResolvedValue({ providers: [] });
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("环境变量保存以回读为准（P0-1）", () => {
  it("写成功但回读失败：显示失败与请求编号，不说成功，也不清空输入", async () => {
    api.getEnvVars
      .mockResolvedValueOnce(INITIAL)
      .mockRejectedValueOnce(
        new ApiError("upstream boom", {
          status: 500,
          body: "",
          url: "/api/env",
          requestId: "req-env-1",
        }),
      );
    await render();
    await openEditor("ANTHROPIC_API_KEY");

    typeInto(document.querySelector(`[data-testid='env-row-ANTHROPIC_API_KEY'] input`), "sk-NEW-SECRET");
    click(document.querySelector(`[data-testid='env-save-ANTHROPIC_API_KEY']`), "save button");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");

    const message = must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
    expect(message).toContain("回读失败");
    expect(message).toContain("req-env-1");
    expect(message).not.toContain("已写入并回读");
    const input = must(
      document.querySelector(`[data-testid='env-row-ANTHROPIC_API_KEY'] input`),
      "still-open editor input",
    ) as HTMLInputElement;
    expect(input.value).toBe("sk-NEW-SECRET");
  });

  it("回读值与前端推算不同：界面只认回读的 is_set 与脱敏值", async () => {
    api.getEnvVars.mockResolvedValueOnce(INITIAL).mockResolvedValueOnce({
      ANTHROPIC_API_KEY: {
        ...INITIAL.ANTHROPIC_API_KEY,
        is_set: true,
        redacted_value: "se...erver",
      },
    });
    await render();
    await openEditor("ANTHROPIC_API_KEY");

    typeInto(document.querySelector(`[data-testid='env-row-ANTHROPIC_API_KEY'] input`), "sk-NEW-SECRET");
    click(document.querySelector(`[data-testid='env-save-ANTHROPIC_API_KEY']`), "save button");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");

    const toast = document.querySelector('[role="status"]');
    expect(must(toast, "toast").textContent ?? "").toContain("已写入并回读（se...erver）");
    const row = mustText("env-row-ANTHROPIC_API_KEY");
    expect(row).toContain("se...erver");
    expect(row).not.toContain("sk-N...CRET");
  });
});

describe("环境变量删除以回读为准（P2-3）", () => {
  async function openClearDialog(): Promise<void> {
    // 分组默认折叠，先展开（与 openEditor 同一路子）。
    const group = Array.from(document.querySelectorAll("button")).find(
      (node) => (node.textContent ?? "").includes("Anthropic"),
    );
    click(group, "provider group");
    await act(async () => {});
    const row = must(document.querySelector("[data-testid='env-row-ANTHROPIC_API_KEY']"), "env row");
    const clearBtn = Array.from(row.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "Clear",
    );
    click(clearBtn, "clear button");
    await waitFor(() => !!document.querySelector('[role="alertdialog"]'), "confirm dialog");
    const confirm = Array.from(document.querySelectorAll('[role="alertdialog"] button')).find(
      (b) => /^(Delete|删除)$/.test((b.textContent ?? "").trim()),
    );
    click(confirm, "confirm delete");
  }
  it("DELETE 回 200 但回读仍是已设置：报「没落地」，不说已移除，行数据以回读为准", async () => {
    // 服务端现值：键仍在（写请求被 BFF 吞掉的场景）。
    api.getEnvVars.mockResolvedValueOnce(INITIAL).mockResolvedValueOnce(INITIAL);
    api.deleteEnvVar.mockResolvedValue({ ok: true });
    await render();
    await openClearDialog();
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).toContain("ANTHROPIC_API_KEY");
    expect(message).not.toContain("已删除");
    // 旧代码本地删行：这行会整条消失（mustText 抛错即红）。
    const row = mustText("env-row-ANTHROPIC_API_KEY");
    expect(row).toContain("old...0000");
  });
  it("删除并读回消失：成功话术带生效条件「重启网关后生效」", async () => {
    api.getEnvVars
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce({ ANTHROPIC_API_KEY: { ...INITIAL.ANTHROPIC_API_KEY, is_set: false, redacted_value: null } });
    api.deleteEnvVar.mockResolvedValue({ ok: true });
    await render();
    await openClearDialog();
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
    expect(message).toContain("已删除并读回");
    expect(message).toContain("重启网关后生效");
  });
  it("回读失败：报「回读失败」带请求编号，不当成功", async () => {
    api.getEnvVars
      .mockResolvedValueOnce(INITIAL)
      .mockRejectedValueOnce(
        new ApiError("upstream boom", { status: 500, body: "", url: "/api/env", requestId: "req-del-1" }),
      );
    api.deleteEnvVar.mockResolvedValue({ ok: true });
    await render();
    await openClearDialog();
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
    expect(message).toContain("回读失败");
    expect(message).toContain("req-del-1");
    expect(message).not.toContain("已删除并读回");
  });
});
