// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => fetchJSON(...args) }));
vi.mock("@nous-research/ui", () => ({
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { outlined?: boolean; size?: string }) => {
    const { outlined, size, ...rest } = props;
    void outlined;
    void size;
    return <button {...rest}>{children}</button>;
  },
}));
import { ProviderKeyTable, readProviderRows } from "./ProviderKeyTable";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => {
    root.render(<ProviderKeyTable />);
  });
  await act(async () => {});
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => must(q(id), id).textContent?.trim() ?? "";

describe("Provider 密钥表 2.1", () => {
  it("providers 是空对象时写已确认没有，不写平台未提供（读成功但一个都没配）", async () => {
    fetchJSON.mockResolvedValue({ providers: {}, checkpoints: { enabled: false } });
    await render();
    expect(q("set5-provkeys")?.getAttribute("data-phase")).toBe("ready");
    expect(text("set5-provkeys-zero")).toContain("本环境没有配置任何 provider");
    expect(text("set5-provkeys-zero")).toContain("不是读取失败");
    expect(q("set5-provkeys-failed")).toBeNull();
    expect(q("set5-provkeys-row-empty")).not.toBeNull();
    expect(container.querySelectorAll('[data-testid^="set5-provkeys-row-"]')).toHaveLength(1);
  });

  it("读口失败写读取失败并点名 /api/config（不写成没有配置、也不写成平台未提供）", async () => {
    fetchJSON.mockRejectedValue(new Error("配置数据源超时"));
    await render();
    expect(q("set5-provkeys")?.getAttribute("data-phase")).toBe("failed");
    expect(text("set5-provkeys-failed")).toContain("读取失败");
    expect(text("set5-provkeys-failed")).toContain("/api/config");
    expect(text("set5-provkeys-failed")).toContain("配置数据源超时");
    expect(text("set5-provkeys-failed")).toContain("不是「没有配置任何 provider」");
    expect(q("set5-provkeys-zero")).toBeNull();
  });

  it("有 maskedKey 就显示尾号并撤掉「上游不返回密钥尾号」；没有则出现该句", async () => {
    fetchJSON.mockResolvedValue({
      providers: {
        openai: { configured: true, default: true, maskedKey: "sk-live-9f3c1a2b", lastRotatedAt: "2026-11-20T08:00:00Z" },
      },
    });
    await render();
    expect(text("set5-provkeys-last4-openai")).toBe("…1a2b");
    expect(container.textContent ?? "").not.toContain("平台不返回密钥尾号");
    expect(text("set5-provkeys-configured-openai")).toBe("已配置");
    expect(text("set5-provkeys-default-openai")).toBe("当前默认");
    expect(text("set5-provkeys-rotated-openai")).toBe("2026-11-20T08:00:00Z");
    // 原掩码串整串不上屏。
    expect(container.textContent ?? "").not.toContain("sk-live-9f3c1a2b");

    act(() => root.unmount());
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchJSON.mockReset();
    fetchJSON.mockResolvedValue({ providers: { anthropic: { configured: true } } });
    await render();
    expect(text("set5-provkeys-last4-anthropic")).toBe("平台不返回密钥尾号");
    expect(container.textContent ?? "").toContain("平台不返回密钥尾号");
  });

  it("只写上游真字段：缺字段写「上游无此字段」，轮换/删除禁用且点不动", async () => {
    fetchJSON.mockResolvedValue({ providers: { moonshot: {}, zhipu: { last4: "77bd" } } });
    await render();
    expect(text("set5-provkeys-configured-moonshot")).toBe("平台无此字段");
    expect(text("set5-provkeys-default-moonshot")).toBe("平台无此字段");
    expect(text("set5-provkeys-rotated-moonshot")).toBe("平台无此字段");
    expect(text("set5-provkeys-last4-zhipu")).toBe("…77bd");

    const rotate = q("set5-provkey-rotate-moonshot") as HTMLButtonElement;
    const remove = q("set5-provkey-remove-moonshot") as HTMLButtonElement;
    for (const button of [rotate, remove]) {
      expect(button.disabled).toBe(true);
      expect(button.getAttribute("aria-disabled")).toBe("true");
      expect(button.getAttribute("data-available")).toBe("0");
      expect(button.getAttribute("title")).toContain("平台未提供密钥写入口");
    }
    await act(async () => {
      rotate.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("input")).toHaveLength(0);
  });

  it("解析层：providers 不是对象时返回 null（交给视图写平台未提供），空对象返回空数组", () => {
    expect(readProviderRows({ providers: {} })).toEqual([]);
    expect(readProviderRows({ providers: [] })).toBeNull();
    expect(readProviderRows({ model: "x" })).toBeNull();
    expect(readProviderRows(null)).toBeNull();
    expect(readProviderRows({ providers: { a: { last4: "abcd" } } })?.[0].tail).toBe("…abcd");
  });
});
