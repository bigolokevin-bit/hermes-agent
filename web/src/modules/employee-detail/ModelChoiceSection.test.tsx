// @vitest-environment jsdom
// 覆盖规格 Scenario: 保存后的生效范围
/**
 * 员工详情「模型与提示词」里的「用哪个模型」：按员工写 profile 的 config.yaml。
 *
 * 契约（每条都能单独证伪）：
 * 1) 清单读不到 → 不渲染任何选择器，明说「模型清单没有读出来」并禁保存（不给空下拉）；
 * 2) 保存成功 → 文案写明「下一次对话开始时生效」，本块不出现「立即生效」；
 * 3) 保存失败 → 上游 code · message 与请求编号原样上屏，零成功字样；
 * 4) profile 形制：两条读口的 URL 与写口第二参数都必须是该员工的 `emp-<8位>`；
 * 5) 当前配置读不到 → 「平台没有返回这位员工当前的模型」+ 原因，不预填一个默认模型；
 * 6) SOUL 与模型互不干扰：模型保存不碰 soul，soul 保存不碰模型，两条状态各自独立。
 */
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setModelAssignment: vi.fn(),
  fetchJSON: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: { setModelAssignment: mocks.setModelAssignment },
  fetchJSON: mocks.fetchJSON,
}));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { ApiError } from "@/lib/api-error";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import EmployeeDetailModulePage from "@/modules/employee-detail/EmployeeDetailModulePage";
import { ModelChoiceSection } from "@/modules/employee-detail/ModelChoiceSection";
import { MODEL_SAVED_TEXT } from "@/modules/employee-detail/modelChoice";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";
const SLUG = "emp-a3f1b2c4";
const SELECTED = "deepseek/deepseek-chat";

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
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

async function settle() {
  for (let i = 0; i < 5; i += 1) await act(async () => {});
}

function optionsBody() {
  return {
    providers: [
      {
        slug: "openrouter",
        name: "OpenRouter",
        models: ["anthropic/claude-sonnet-4", SELECTED],
      },
      { slug: "ollama-local", name: "本地 Ollama", models: [] },
    ],
  };
}

/** 两条读口按 URL 分发；未覆盖的 URL 一律 502。 */
function serveReads(read: (url: string) => unknown) {
  mocks.fetchJSON.mockImplementation((url: string) => {
    const u = String(url);
    if (u.startsWith("/api/model/options") || u.startsWith("/api/model/info")) {
      const hit = read(u);
      return hit instanceof Error ? Promise.reject(hit) : Promise.resolve(hit);
    }
    return Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url: u }));
  });
}

function reads(hit: { options?: unknown; info?: unknown }) {
  serveReads((url) =>
    url.startsWith("/api/model/options")
      ? (hit.options ?? {})
      : (hit.info ?? {}),
  );
}

async function renderSection() {
  await act(async () => {
    root.render(<ModelChoiceSection empId={EMP} />);
  });
  await settle();
}

function node(testid: string): HTMLElement {
  return must(container.querySelector<HTMLElement>(`[data-testid='${testid}']`), testid);
}

async function click(testid: string) {
  const el = node(testid);
  await act(async () => {
    el.click();
  });
  await settle();
}

/** ConsoleSelect：先点开触发器，再点面板里该值的选项。 */
async function choose(testid: string, value: string) {
  await click(testid);
  const option = must(
    document.querySelector<HTMLElement>(`[role='option'][data-value='${value}']`),
    `${testid} 选项 ${value}`,
  );
  await act(async () => {
    option.click();
  });
  await settle();
}

describe("按员工选模型 — 写 profile 的 config.yaml", () => {
  it("清单读不到：不渲染空下拉，明说没有读出来并禁保存", async () => {
    serveReads((url) => {
      if (url.startsWith("/api/model/options")) {
        return new ApiError("The Hermes service is not ready yet. Try again in a moment.", {
          status: 503,
          body: '{"code":"model.options_unavailable"}',
          url,
        });
      }
      return { model: "", provider: "" };
    });

    await renderSection();

    const note = mustText("edcfg-model-assign-unreadable");
    expect(note).toContain("模型清单没有读出来");
    expect(note).toContain("503");
    expect(container.querySelector("[data-testid='edcfg-model-assign-provider']")).toBeNull();
    expect(container.querySelector("[data-testid='edcfg-model-assign-model']")).toBeNull();
    const save = must(
      container.querySelector<HTMLButtonElement>("[data-testid='edcfg-model-assign-save']"),
      "保存按钮",
    );
    expect(save.disabled).toBe(true);
    expect(mustText("edcfg-model-assign")).not.toContain("立即生效");
  });

  it("清单读口报告需要重启：上屏说人话，git 版本号只进 title", async () => {
    serveReads((url) => {
      if (url.startsWith("/api/model/options")) {
        return new ApiError(
          "Restart required: This process is running code from 4b13702a4e but the checkout on disk is now 2222e40551.",
          { status: 503, body: '{"code":"restart_required"}', url },
        );
      }
      return { model: "", provider: "" };
    });

    await renderSection();

    const noteEl = must(
      container.querySelector("[data-testid='edcfg-model-assign-unreadable']"),
      "清单读不出的那行",
    );
    const note = noteEl.textContent ?? "";
    expect(note).toContain("模型清单没有读出来");
    expect(note).toContain("服务端刚更新过代码，清单要等服务重启后才能读");
    expect(note).not.toContain("Restart required");
    expect(note).not.toContain("4b13702a4e");
    expect(noteEl.getAttribute("title")).toContain("4b13702a4e");
  });

  it("保存成功：文案写明下一次对话开始时生效，本块不出现立即生效", async () => {
    reads({
      options: optionsBody(),
      info: { model: "anthropic/claude-sonnet-4", provider: "openrouter" },
    });
    mocks.setModelAssignment.mockResolvedValue({
      ok: true,
      scope: "main",
      provider: "openrouter",
      model: SELECTED,
    });

    await renderSection();
    await choose("edcfg-model-assign-model", SELECTED);
    await click("edcfg-model-assign-save");

    const status = mustText("edcfg-model-assign-status");
    expect(status).toBe(MODEL_SAVED_TEXT);
    expect(status).toContain("下一次对话开始时生效");
    expect(status).toContain("当前对话不变");
    expect(mustText("edcfg-model-assign")).not.toContain("立即生效");
    // 失败节点不存在：成功态不许同时挂着错误行。
    expect(container.querySelector("[data-testid='edcfg-model-assign-error']")).toBeNull();
  });

  it("保存失败：上游 code / message / 请求编号原样上屏，零成功字样", async () => {
    reads({ options: optionsBody(), info: { model: "", provider: "" } });
    mocks.setModelAssignment.mockRejectedValue(
      new ApiError("Failed to save model assignment", {
        status: 500,
        body: '{"code":"model.set_failed","message":"上游拒绝写入"}',
        url: "/api/model/set",
        requestId: "req-model-1",
      }),
    );

    await renderSection();
    await choose("edcfg-model-assign-model", SELECTED);
    await click("edcfg-model-assign-save");

    const err = mustText("edcfg-model-assign-error");
    expect(err).toContain("model.set_failed");
    expect(err).toContain("Failed to save model assignment");
    expect(err).toContain("请求编号 req-model-1");
    expect(container.querySelector("[data-testid='edcfg-model-assign-status']")).toBeNull();
    expect(mustText("edcfg-model-assign")).not.toContain("已写入该员工的模型配置");
  });

  it("profile 形制：两条读口按员工档取，写口第二参数是该员工的 emp-<8位>", async () => {
    reads({ options: optionsBody(), info: { model: "", provider: "" } });
    mocks.setModelAssignment.mockResolvedValue({ ok: true, scope: "main" });

    await renderSection();
    await choose("edcfg-model-assign-model", SELECTED);
    await click("edcfg-model-assign-save");

    expect(employeeProfileName(EMP)).toBe(SLUG);
    const readUrls = mocks.fetchJSON.mock.calls
      .map(([url]) => String(url))
      .filter((u) => u.startsWith("/api/model/"));
    expect(readUrls.length).toBeGreaterThanOrEqual(2);
    for (const u of readUrls) {
      expect(u).toContain(`profile=${SLUG}`);
      expect(u).not.toContain("profile=default");
    }
    expect(mocks.setModelAssignment).toHaveBeenCalledTimes(1);
    const [body, profile] = mocks.setModelAssignment.mock.calls[0] as [
      Record<string, unknown>,
      string,
    ];
    expect(profile).toBe(SLUG);
    expect(profile).not.toBe("default");
    expect(body).toEqual({ scope: "main", provider: "openrouter", model: SELECTED });
  });

  it("当前配置读不到：如实写平台没有返回这位员工当前的模型，不预填默认模型", async () => {
    serveReads((url) => {
      if (url.startsWith("/api/model/options")) return optionsBody();
      return new ApiError("Profile 'emp-a3f1b2c4' does not exist.", {
        status: 404,
        body: '{"detail":"Profile \'emp-a3f1b2c4\' does not exist."}',
        url,
      });
    });

    await renderSection();

    const line = mustText("edcfg-model-assign-current");
    expect(line).toContain("平台没有返回这位员工当前的模型");
    expect(line).toContain("404");
    expect(line).toContain("不显示推断值");
    expect(node("edcfg-model-assign-model").getAttribute("data-value")).toBe("");
  });

  it("SOUL 与模型互不干扰：两条写口两条状态，各写各的", async () => {
    mocks.setModelAssignment.mockResolvedValue({ ok: true, scope: "main" });

    mocks.fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/model/options")) return Promise.resolve(optionsBody());
      if (u.startsWith("/api/model/info")) return Promise.resolve({ model: "", provider: "" });
      if (init?.method === "PUT" && u.endsWith("/soul")) return Promise.resolve({ ok: true });
      if (u.endsWith("/soul")) return Promise.resolve({ content: "旧人格正文", exists: true });
      if (u.startsWith("/api/profiles")) {
        return Promise.resolve({
          profiles: [
            {
              name: SLUG,
              model: "anthropic/claude-sonnet-4",
              provider: "openrouter",
              display_name: "数字员工",
              description: "控制台自动创建",
            },
          ],
        });
      }
      return Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url: u }));
    });

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/employees/${encodeURIComponent(EMP)}?zone=config`]}>
          <Routes>
            <Route
              path="/employees/:employeeId"
              element={<EmployeeDetailModulePage employeeId={EMP} />}
            />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();
    await click("edcfg-rail-item-model");

    // ① 存模型：只打 POST /api/model/set（走 api 封装），不碰 soul 的 PUT。
    await choose("edcfg-model-assign-model", SELECTED);
    await click("edcfg-model-assign-save");
    expect(mocks.setModelAssignment).toHaveBeenCalledTimes(1);
    const soulPuts = () =>
      mocks.fetchJSON.mock.calls.filter(
        ([url, init]) =>
          String(url).endsWith("/soul") && (init as RequestInit | undefined)?.method === "PUT",
      );
    expect(soulPuts()).toHaveLength(0);
    const modelStatus = mustText("edcfg-model-assign-status");
    expect(node("edcfg-model-assign-status").getAttribute("data-kind")).toBe("saved");

    // ② 存 SOUL：只打 PUT soul，模型状态与模型写口调用次数都不变。
    const area = must(
      container.querySelector<HTMLTextAreaElement>("[data-testid='edcfg-model-soul']"),
      "SOUL 正文",
    );
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(area, "新的人格正文");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("edcfg-model-save");

    expect(soulPuts()).toHaveLength(1);
    const [soulUrl, soulInit] = soulPuts()[0] as [string, RequestInit];
    expect(soulUrl).toContain(`/api/profiles/${SLUG}/soul`);
    expect(JSON.parse(String(soulInit.body))).toEqual({ content: "新的人格正文" });
    expect(mocks.setModelAssignment).toHaveBeenCalledTimes(1);
    expect(mustText("edcfg-model-assign-status")).toBe(modelStatus);
  });
});
