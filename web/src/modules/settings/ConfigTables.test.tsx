// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => fetchJSON(...args) }));
import { CheckpointTable, readCheckpointRows } from "./ConfigTables";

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

async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
  await act(async () => {});
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => must(q(id), id).textContent?.trim() ?? "";

const LIVE = {
  providers: {},
  checkpoints: {
    enabled: false,
    max_snapshots: 20,
    max_total_size_mb: 500,
    max_file_size_mb: 10,
    auto_prune: true,
    retention_days: 7,
    min_interval_hours: 24,
  },
};

describe("检查点策略表 + 最近轮换声明 2.2", () => {
  it("检查点表读真值：值 + 来源字段逐列，false 写否而不是空", async () => {
    fetchJSON.mockResolvedValue(LIVE);
    await render(<CheckpointTable />);
    expect(q("set5-checkpoint")?.getAttribute("data-phase")).toBe("ready");
    expect(text("set5-checkpoint-value-checkpoints.max_snapshots")).toBe("20");
    expect(text("set5-checkpoint-value-checkpoints.enabled")).toBe("否");
    expect(text("set5-checkpoint-value-checkpoints.retention_days")).toBe("7");
    expect(text("set5-checkpoint-value-checkpoints.auto_prune")).toBe("是");
    expect(text("set5-checkpoint-field-checkpoints.max_snapshots")).toBe("checkpoints.max_snapshots");
    expect(text("set5-checkpoint-label-checkpoints.max_snapshots")).toBe("保留数量上限");
    expect(container.querySelectorAll('[data-testid^="set5-checkpoint-row-"]')).toHaveLength(7);
  });

  it("缺 checkpoints 段写平台未提供并点名，不写成没有策略", async () => {
    fetchJSON.mockResolvedValue({ providers: {} });
    await render(<CheckpointTable />);
    expect(q("set5-checkpoint")?.getAttribute("data-phase")).toBe("absent");
    expect(text("set5-checkpoint-absent")).toContain("平台未提供");
    expect(text("set5-checkpoint-absent")).toContain("/api/config");
    expect(text("set5-checkpoint-absent")).toContain("不是「没有检查点策略」");
    expect(q("set5-checkpoint-table")).toBeNull();
  });

  it("读口失败写原因，不写无检查点、不补 0", async () => {
    fetchJSON.mockRejectedValue(new Error("配置数据源 503"));
    await render(<CheckpointTable />);
    expect(q("set5-checkpoint")?.getAttribute("data-phase")).toBe("failed");
    expect(text("set5-checkpoint-failed")).toContain("配置数据源 503");
    expect(text("set5-checkpoint-failed")).toContain("不写「无检查点」");
    expect(q("set5-checkpoint-table")).toBeNull();
  });

  it("字段缺值时单元格写「上游无此字段」，不写 0 也不留空", async () => {
    fetchJSON.mockResolvedValue({ checkpoints: { max_snapshots: 20 } });
    await render(<CheckpointTable />);
    expect(text("set5-checkpoint-value-checkpoints.enabled")).toBe("平台无此字段");
    expect(text("set5-checkpoint-value-checkpoints.retention_days")).toBe("平台无此字段");
  });


  it("解析层：缺 checkpoints 返回 absent，形状不认识返回 null", () => {
    expect(readCheckpointRows({})).toBe("absent");
    expect(readCheckpointRows({ checkpoints: [] })).toBe("absent");
    expect(readCheckpointRows(null)).toBeNull();
    expect(readCheckpointRows("x")).toBeNull();
  });
});
