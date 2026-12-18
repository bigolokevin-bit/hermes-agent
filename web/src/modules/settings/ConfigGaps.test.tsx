// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { must } from "@/test/must";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => fetchJSON(...args) }));

import { ConfigGapNotes, keystoreGap, rotationGap, snapshotGap } from "./ConfigGaps";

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

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

async function flush(times = 8) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function render(ui: React.ReactElement) {
  await act(async () => {
    root.render(ui);
  });
  await flush();
}

describe("ConfigGaps 解析层（2.3）", () => {
  it("providers 为空对象 = 已确认没有；checkpoints 无 snapshots 字段 = 平台未提供，两者不共用一句话", () => {
    const config = { providers: {}, checkpoints: { max_snapshots: 20, enabled: false } };
    const key = keystoreGap(config);
    expect(key.state).toBe("zero");
    expect(key.detail).toContain("这不是读取失败");
    expect(key.needs).toContain("key_alg");
    const rot = rotationGap(config);
    expect(rot.state).toBe("zero");
    expect(rot.detail).toContain("不等于「轮换过但没有记录」");
    const snap = snapshotGap(config);
    expect(snap.state).toBe("missing");
    expect(snap.detail).toContain("但没有快照清单");
    expect(snap.needs).toContain("size_mb");
  });

  it("字段出现即判 provided，并带真值行", () => {
    const config = {
      providers: {
        deepseek: { key_alg: "AES-256", key_created_at: "2026-11-01", last_rotated_at: "2026-11-20", rotation_period_days: 90 },
      },
      checkpoints: { snapshots: [{ id: "snap-1", created_at: "2026-12-01 03:00", size_mb: 12.5 }] },
    };
    const key = keystoreGap(config);
    expect(key.state).toBe("provided");
    expect(key.rows[0].value).toContain("AES-256");
    const rot = rotationGap(config);
    expect(rot.state).toBe("provided");
    expect(rot.rows[0].value).toContain("90 天");
    const snap = snapshotGap(config);
    expect(snap.state).toBe("provided");
    expect(snap.rows[0].value).toContain("12.5 MB");
  });

  it("段缺失判 missing（不是已确认没有）", () => {
    expect(keystoreGap({}).state).toBe("missing");
    expect(rotationGap({}).state).toBe("missing");
    expect(snapshotGap({}).state).toBe("missing");
  });
});

describe("ConfigGapNotes 上屏（2.3）", () => {
  it("密钥库与轮换各出一块，写明平台未提供的原因与需要的字段，且零 table", async () => {
    fetchJSON.mockResolvedValue({ providers: {}, checkpoints: { max_snapshots: 20 } });
    await render(<ConfigGapNotes scope="keys" />);
    expect(q("set5-gap-keystore")?.getAttribute("data-state")).toBe("zero");
    expect(q("set5-gap-rotation")?.getAttribute("data-state")).toBe("zero");
    expect(text("set5-gap-tag-keystore")).toBe("已确认没有");
    expect(text("set5-gap-detail-rotation")).toContain("没有配置任何服务商");
    // 工程路径与「需要什么字段」不上屏，只在数据层保留。
    expect(q("set5-gap-port-rotation")).toBeNull();
    expect(q("set5-gap-needs-rotation")).toBeNull();
    expect(container.querySelector("table")).toBeNull();
  });

  it("检查点快照清单：字段缺失写平台未提供，平台返回带 snapshots 时空数组写已确认没有", async () => {
    fetchJSON.mockResolvedValue({ checkpoints: { max_snapshots: 20 } });
    await render(<ConfigGapNotes scope="checkpoints" />);
    expect(q("set5-gap-snapshots")?.getAttribute("data-state")).toBe("missing");
    expect(text("set5-gap-detail-snapshots")).toContain("快照");
    expect(q("set5-gap-needs-snapshots")).toBeNull();

    // 换一份平台返回必须重建组件（组件只在挂载时取一次配置）。
    act(() => root.unmount());
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchJSON.mockResolvedValue({ checkpoints: { snapshots: [] } });
    await render(<ConfigGapNotes scope="checkpoints" />);
    expect(q("set5-gap-snapshots")?.getAttribute("data-state")).toBe("zero");
    expect(text("set5-gap-detail-snapshots")).toContain("平台确认当前没有快照");
  });

  it("平台返回出现字段时声明让位，改出真值", async () => {
    fetchJSON.mockResolvedValue({
      providers: { deepseek: { key_alg: "AES-256", last_rotated_at: "2026-11-20" } },
    });
    await render(<ConfigGapNotes scope="keys" />);
    expect(q("set5-gap-rotation")?.getAttribute("data-state")).toBe("provided");
    expect(q("set5-gap-port-rotation")).toBeNull();
    expect(q("set5-gap-needs-rotation")).toBeNull();
    expect(text("set5-gap-row-rotation-0")).toContain("2026-11-20");
    expect(text("set5-gap-row-keystore-0")).toContain("AES-256");
  });

  it("请求失败写原因，不写「无」也不补 0", async () => {
    fetchJSON.mockRejectedValue(new Error("配置服务不可达"));
    await render(<ConfigGapNotes scope="keys" />);
    expect(q("set5-gap-keystore")?.getAttribute("data-state")).toBe("failed");
    expect(text("set5-gap-detail-keystore")).toContain("配置服务不可达");
    expect(text("set5-gap-detail-keystore")).toContain("不当作「没有」");
    expect(q("set5-gap-rows-keystore")).toBeNull();
  });
});
