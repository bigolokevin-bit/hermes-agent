// @vitest-environment jsdom
/**
 * 读口失败三分法 + 真重试（技能 pane 的容器内断言）。
 *
 * 三类不许互相顶替：
 *   真平台未提供（404 / 明确 no-route）→ not_wired 话术，无重试；
 *   读取失败（5xx / 超时 / 断网）→ read_failed 话术 + 请求编号 + 重试；
 *   平台返回缺段（parse 返回 null）→ bad_shape 话术，无重试。
 *
 * 断言只落在 `[data-testid="cap-skills"]` 容器内，不扫整页；
 * 取不到节点一律走 must()，不用 `?? ""` 把缺失读成空串。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapSkillsPane } from "./SkillsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown; rid?: string };

function reply({ status, body, rid }: Reply): Response {
  const headers = new Headers({ "content-type": "application/json" });
  if (rid) headers.set("x-console-request-id", rid);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers,
  } as unknown as Response;
}

const EMPTY_PROPOSALS: Reply = { status: 200, body: { items: [], nextCursor: null } };

function urlOf(input: RequestInfo | URL): string {
  return new URL(String(input), "http://console.test").pathname;
}

function stub(handlers: Record<string, Reply | (() => Reply)>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      const hit = handlers[url];
      if (!hit) return reply({ status: 404, body: { code: "console.unknown_route" } });
      return reply(typeof hit === "function" ? hit() : hit);
    }),
  );
}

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
        <CapSkillsPane />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

function pane(): HTMLElement {
  return must(container.querySelector<HTMLElement>('[data-testid="cap-skills"]'), "cap-skills 容器");
}

function paneText(): string {
  return must(pane().textContent, "cap-skills 文本");
}

function retryButtons(): HTMLButtonElement[] {
  return [...pane().querySelectorAll<HTMLButtonElement>('[data-testid="cap-read-retry"]')];
}

function skillRows(): Element[] {
  return [...pane().querySelectorAll('[data-testid="cap-skill-row"]')];
}

function skillsCalls(): number {
  const mock = fetch as unknown as { mock: { calls: Array<[RequestInfo | URL]> } };
  return mock.mock.calls.filter(([input]) => urlOf(input) === "/api/skills").length;
}

describe("能力读口失败 · 三分法与真重试", () => {
  it("404 明确 no-route：渲染平台未提供话术，不给重试", async () => {
    stub({
      "/api/skills": { status: 404, body: { code: "console.unknown_route" } },
      "/api/skill-proposals": EMPTY_PROPOSALS,
    });
    await mount();

    expect(paneText()).toContain("平台未提供：技能台账这一项暂时不显示。");
    expect(paneText()).not.toContain("这次没能读取这项数据");
    expect(retryButtons()).toHaveLength(0);
    const gap = must(pane().querySelector<HTMLElement>('[data-testid="cap-read-gap"]'), "失败行");
    expect(gap.dataset.failure).toBe("not_wired");
  });

  it("5xx 读取失败：read_failed 话术 + 请求编号 + 重试钮", async () => {
    stub({
      "/api/skills": { status: 500, body: { detail: "boom" }, rid: "req-skills-500" },
      "/api/skill-proposals": EMPTY_PROPOSALS,
    });
    await mount();

    expect(paneText()).toContain("这次没能读取这项数据，请稍后重试。");
    expect(paneText()).toContain("请求编号 req-skills-500");
    const buttons = retryButtons();
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe("重试");
    const gap = must(pane().querySelector<HTMLElement>('[data-testid="cap-read-gap"]'), "失败行");
    expect(gap.dataset.failure).toBe("read_failed");
    expect(must(gap.textContent, "失败行文本")).not.toContain("平台未提供");
  });

  it("平台返回缺段：bad_shape 话术，不给重试（同一份平台返回重试无效）", async () => {
    stub({
      "/api/skills": { status: 200, body: { unexpected: true }, rid: "req-skills-shape" },
      "/api/skill-proposals": EMPTY_PROPOSALS,
    });
    await mount();

    expect(paneText()).toContain("平台返回里没有清单这一段，这一项读不到。");
    expect(paneText()).not.toContain("这次没能读取这项数据");
    expect(retryButtons()).toHaveLength(0);
    const gap = must(pane().querySelector<HTMLElement>('[data-testid="cap-read-gap"]'), "失败行");
    expect(gap.dataset.failure).toBe("bad_shape");
  });

  it("重试成功：点重试真的重读该 pane，第二次平台返回上屏、失败态消失", async () => {
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url === "/api/skills") {
          call += 1;
          return call === 1
            ? reply({ status: 500, body: { detail: "boom" }, rid: "req-1" })
            : reply({
                status: 200,
                body: { items: [{ skillId: "skl_1", name: "检索增强", version: "1.0.0" }] },
              });
        }
        return reply(EMPTY_PROPOSALS);
      }),
    );
    await mount();
    expect(retryButtons()).toHaveLength(1);

    await act(async () => {
      retryButtons()[0]!.click();
    });
    await act(async () => {});

    expect(skillsCalls()).toBe(2);
    expect(skillRows()).toHaveLength(1);
    expect(paneText()).toContain("检索增强");
    expect(paneText()).not.toContain("这次没能读取这项数据");
    expect(retryButtons()).toHaveLength(0);
  });

  it("重试再失败：失败态不被乐观清空，第二次仍是 read_failed 并保留重试钮", async () => {
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url === "/api/skills") {
          call += 1;
          return reply({ status: 500, body: { detail: "boom" }, rid: `req-${call}` });
        }
        return reply(EMPTY_PROPOSALS);
      }),
    );
    await mount();
    expect(paneText()).toContain("请求编号 req-1");

    await act(async () => {
      retryButtons()[0]!.click();
    });
    await act(async () => {});

    expect(skillsCalls()).toBe(2);
    expect(skillRows()).toHaveLength(0);
    expect(paneText()).toContain("这次没能读取这项数据，请稍后重试。");
    expect(paneText()).toContain("请求编号 req-2");
    expect(retryButtons()).toHaveLength(1);
  });

  it("重试期间：旧失败态保留、重试钮禁用并显示「重试中…」", async () => {
    let call = 0;
    let release: (() => void) | null = null;
    const pending = new Promise<Response>((resolve) => {
      release = () => resolve(reply({ status: 200, body: { items: [] } }));
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url === "/api/skills") {
          call += 1;
          if (call === 1) return reply({ status: 500, body: { detail: "boom" }, rid: "req-1" });
          return pending;
        }
        return reply(EMPTY_PROPOSALS);
      }),
    );
    await mount();

    await act(async () => {
      retryButtons()[0]!.click();
    });

    // 请求在飞：旧失败文案还在，钮被禁用，文案改成「重试中…」。
    expect(paneText()).toContain("这次没能读取这项数据，请稍后重试。");
    const during = retryButtons();
    expect(during).toHaveLength(1);
    expect(during[0]!.disabled).toBe(true);
    expect(during[0]!.textContent).toBe("重试中…");

    await act(async () => {
      must(release, "放行第二次请求")();
    });
    await act(async () => {});
    expect(retryButtons()).toHaveLength(0);
    expect(paneText()).toContain("技能台账里还没有技能（已确认没有，不是读取失败）");
  });
});
