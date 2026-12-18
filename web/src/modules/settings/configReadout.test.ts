import { describe, expect, it } from "vitest";
import {
  CARD_CANDIDATES,
  filledField,
  formatValue,
  readCardConfig,
  readPath,
  type ConfigProbe,
} from "./configReadout";

const CONFIG = {
  model: "qwen3.8-flash",
  fallback_providers: [],
  max_live_sessions: 16,
  max_concurrent_sessions: null,
  agent: { gateway_timeout: 1800, run_budget_seconds: null, api_max_retries: 3 },
  cron: { catch_up_missed: true, script_timeout_seconds: 3600, max_parallel_jobs: null },
  auxiliary: { transient_retries: 2, vision: { model: "" }, compression: { model: "" } },
  model_context_length: 0,
  display: { compact: false, timestamps: false },
  checkpoints: { max_total_size_mb: 500, max_file_size_mb: 10, enabled: false },
  approvals: { mode: "smart", timeout: 300, approvers: ["*"] },
  command_allowlist: [],
  proxy: { enabled: false, tunnel_port: 9090 },
  security: { website_blocklist: { enabled: false } },
  network: { force_ipv4: false },
  hooks: {},
};

const ready = (data: Record<string, unknown>): ConfigProbe => ({ phase: "ready", data, error: null });

describe("readPath", () => {
  it("distinguishes an absent key from a key whose value is null", () => {
    expect(readPath(CONFIG, "max_concurrent_sessions")).toEqual({ found: true, value: null });
    expect(readPath(CONFIG, "no_such_key")).toEqual({ found: false, value: undefined });
    expect(readPath(CONFIG, "agent.run_budget_seconds")).toEqual({ found: true, value: null });
  });

  it("reads nested values without inventing intermediate objects", () => {
    expect(readPath(CONFIG, "checkpoints.max_total_size_mb").value).toBe(500);
    expect(readPath(CONFIG, "checkpoints.nope.deeper").found).toBe(false);
  });
});

describe("formatValue", () => {
  it("keeps real zeros as zeros and calls empty collections empty", () => {
    expect(formatValue(0)).toBe("0");
    expect(formatValue(false)).toBe("否");
    expect(formatValue([])).toBe("0 条（空）");
    expect(formatValue({})).toBe("0 个键（空）");
    expect(formatValue(null)).toBe("键在，值为空");
    expect(formatValue("  ")).toBe("键在，值为空串");
  });
});

describe("readCardConfig", () => {
  it("reports provided when at least one candidate key carries a value", () => {
    const readout = readCardConfig("schedule", ready(CONFIG));
    expect(readout.state).toBe("provided");
    expect(readout.detail).toContain("平台返回了");
    expect(readout.detail).toContain("字段名与配置键不完全对应");
    const concurrency = readout.rows.find((row) => row.path === "max_live_sessions");
    expect(concurrency?.display).toBe("16");
    const emptySlot = readout.rows.find((row) => row.path === "max_concurrent_sessions");
    expect(emptySlot?.state).toBe("nullish");
  });

  it("reports absent (not failed, not zero) for a card with no config segment", () => {
    const readout = readCardConfig("retrieval", ready(CONFIG));
    expect(readout.state).toBe("absent");
    expect(readout.rows).toEqual([]);
    expect(readout.detail).toContain("平台没有提供检索默认值");
  });

  it("reports a failed read with the reason and never writes「无」", () => {
    const readout = readCardConfig("models", { phase: "failed", data: null, error: "连接被拒绝" });
    expect(readout.state).toBe("failed");
    expect(readout.detail).toContain("连接被拒绝");
    expect(readout.detail).toContain("不当作「没有」");
  });

  it("stays loading while the probe is pending", () => {
    expect(readCardConfig("hooks", { phase: "loading", data: null, error: null }).state).toBe("loading");
  });

  it("shows the config-level hooks table as a real empty, not an unreadable port", () => {
    const readout = readCardConfig("hooks", ready(CONFIG));
    expect(readout.state).toBe("provided");
    expect(readout.rows[0]?.display).toBe("0 个键（空）");
  });
});

describe("filledField", () => {
  it("fills only keys whose semantics match the skeleton field", () => {
    expect(filledField("model-text", ready(CONFIG))).toEqual({ value: "qwen3.8-flash", path: "model" });
    expect(filledField("model-fallback", ready(CONFIG))).toEqual({
      value: "未配置（0 条）",
      path: "fallback_providers",
    });
    expect(filledField("notify-density", ready(CONFIG))).toEqual({ value: "舒适", path: "display.compact" });
    expect(filledField("st-limit", ready(CONFIG))).toEqual({ value: "500 MB", path: "checkpoints.max_total_size_mb" });
  });

  it("refuses to fill the ambiguous concurrency field from a same-sounding key", () => {
    expect(CARD_CANDIDATES.schedule?.some((spec) => spec.path === "max_live_sessions")).toBe(true);
    expect(filledField("sched-concurrency", ready(CONFIG))).toBeNull();
  });

  it("returns null while loading or failed, so the field keeps「未读到」", () => {
    expect(filledField("model-text", { phase: "loading", data: null, error: null })).toBeNull();
    expect(filledField("model-text", { phase: "failed", data: null, error: "x" })).toBeNull();
  });
});
