// @vitest-environment jsdom
/**
 * console-capabilities-gates 6.1（行为用例）：默认设置三块在无读口时保留位置与声明，
 * 不出现 kv 占位、不出现 0 行计数冒充空表；有读口时检查点表保留固定列头。
 *
 * 行为面：用户看到的三个块与它们的文案。实现面（哪个组件、什么 testid）只作断言锚点。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => fetchJSON(...args) }));
vi.mock("@/lib/api-error", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, init: { status: number }) {
      super(message);
      this.status = init.status;
    }
  },
}));
vi.mock("@nous-research/ui", () => ({
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  Switch: ({ checked, disabled, ...rest }: { checked?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button role="switch" aria-checked={checked} disabled={disabled} {...rest} />
  ),
  Select: ({ children, value, disabled }: { children?: React.ReactNode; value?: string; disabled?: boolean }) => (
    <button type="button" role="combobox" disabled={disabled} data-value={value}>{value}{children}</button>
  ),
  SelectOption: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

import { SettingsPage } from "./SettingsPage";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  fetchJSON.mockReset();
  window.history.replaceState({}, "", "/system?tab=defaults");
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

async function render() {
  await act(async () => {
    root.render(<SettingsPage />);
  });
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// kv 占位形制：老实现是逐行 <dl> 只读对（label + 值），标签与检查点表的行名重叠，
// 故不能拿词表当判据，判形制：块内不许再有 kv 对，也不许再有 set5-kv 容器。

describe("6.1 默认设置三块：无读口时保留声明、不留 kv 占位", () => {
  it("配置读口不可用时三块各自声明，且页面上没有任何 kv 占位行与 0 行计数", async () => {
    fetchJSON.mockImplementation((url: string) => {
      if (url.includes("/api/config")) return Promise.reject(new Error("boom"));
      return Promise.resolve({});
    });
    await render();

    for (const id of ["keystore", "rotation", "snapshots"]) {
      const gap = q(`set5-gap-${id}`);
      expect(gap, `块 ${id} 必须仍在页面上`).not.toBeNull();
      expect(gap?.getAttribute("data-state")).toBe("failed");
      const detail = text(`set5-gap-detail-${id}`);
      expect(detail, `块 ${id} 必须写出失败原因`).toContain("读取失败");
      expect(detail, `块 ${id} 必须说明不当作没有`).toContain("不当作「没有」");
    }
    // 工程路径与「需要什么字段」不上屏（改由人话说明），三块仍各自声明失败。
    for (const id of ["keystore", "rotation", "snapshots"]) {
      expect(q(`set5-gap-port-${id}`)).toBeNull();
      expect(q(`set5-gap-needs-${id}`)).toBeNull();
    }
    // 三块都没有可读数据时：不出表、不出 kv 对、不用「0 行」冒充空表
    expect(container.querySelector(".set5-kv")).toBeNull();
    expect(container.querySelectorAll('[data-testid^="set5-kv"]').length).toBe(0);
    expect(container.querySelectorAll("table").length).toBe(0);
    expect(container.querySelectorAll("dl").length).toBe(0);
    expect(container.textContent ?? "").not.toMatch(/0\s*行/);
  });

  it("配置读口给出检查点策略时保留固定列头，行数与策略项一致", async () => {
    fetchJSON.mockImplementation((url: string) => {
      if (url.includes("/api/config")) {
        return Promise.resolve({
          checkpoints: {
            enabled: true,
            max_snapshots: 20,
            retention_days: 7,
            min_interval_hours: 24,
            max_total_size_mb: 500,
            max_file_size_mb: 10,
            auto_prune: true,
          },
        });
      }
      return Promise.resolve({});
    });
    await render();

    const heads = Array.from(container.querySelectorAll('[data-testid="set5-checkpoint-table"] th')).map(
      (node) => (node.textContent ?? "").trim(),
    );
    expect(heads).toEqual(["项", "值", "来源字段"]);
    expect(container.querySelectorAll('[data-testid^="set5-checkpoint-row-checkpoints."]').length).toBe(7);
  });
});
