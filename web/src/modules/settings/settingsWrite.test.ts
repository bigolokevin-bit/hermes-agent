/**
 * 写侧纯函数契约：partial config 的构造（只含改动字段、按点路径嵌套、
 * 密度写 boolean、上限写 number、回退链逗号解析、空文本显式清空）与前端校验。
 * 这里不碰网络；PUT 的 header / 回读流程在 SettingsPage.test.tsx 里驱动。
 */
import { describe, expect, it } from "vitest";
import {
  buildPartialConfig,
  parseFallbackList,
  validateModelText,
  validateStLimit,
} from "./settingsWrite";

describe("parseFallbackList", () => {
  it("splits on commas, trims items, drops empties; empty text is an empty list", () => {
    expect(parseFallbackList("a, b ,,c ")).toEqual(["a", "b", "c"]);
    expect(parseFallbackList("alpha,beta")).toEqual(["alpha", "beta"]);
    expect(parseFallbackList("")).toEqual([]);
    expect(parseFallbackList(" , ")).toEqual([]);
  });
});

describe("validateModelText", () => {
  it("requires a non-empty model name", () => {
    expect(validateModelText("qwen3.8-plus")).toEqual({ ok: true, value: "qwen3.8-plus" });
    expect(validateModelText("  spaced  ")).toEqual({ ok: true, value: "spaced" });
    expect(validateModelText("")).toEqual({ ok: false, error: "模型名不能为空" });
    expect(validateModelText("   ").ok).toBe(false);
  });
});

describe("validateStLimit", () => {
  it("accepts non-negative numbers only", () => {
    expect(validateStLimit("750")).toEqual({ ok: true, value: 750 });
    expect(validateStLimit("0")).toEqual({ ok: true, value: 0 });
    expect(validateStLimit("500.5")).toEqual({ ok: true, value: 500.5 });
    expect(validateStLimit("abc")).toEqual({ ok: false, error: "存储上限必须是数字" });
    expect(validateStLimit("-5")).toEqual({ ok: false, error: "存储上限不能是负数" });
    expect(validateStLimit("")).toEqual({ ok: false, error: "请填写存储上限（MB）" });
  });
});

describe("buildPartialConfig", () => {
  const baseline = {
    "model-text": "qwen3.8-flash",
    "model-fallback": "alpha,beta",
    "notify-density": "舒适",
    "st-limit": "500",
  };

  it("includes only changed fields, nested by dot path", () => {
    expect(buildPartialConfig(baseline, { "model-text": "qwen3.8-plus" })).toEqual({
      model: "qwen3.8-plus",
    });
    expect(buildPartialConfig(baseline, { "notify-density": "紧凑" })).toEqual({
      display: { compact: true },
    });
    expect(buildPartialConfig(baseline, { "notify-density": "舒适", "st-limit": "600" })).toEqual({
      // 密度没动（仍是舒适），只发上限。
      checkpoints: { max_total_size_mb: 600 },
    });
    expect(buildPartialConfig(baseline, { "st-limit": "750" })).toEqual({
      checkpoints: { max_total_size_mb: 750 },
    });
    expect(buildPartialConfig(baseline, { "model-fallback": "x, y" })).toEqual({
      fallback_providers: ["x", "y"],
    });
  });

  it("empty fallback text writes an explicit empty list", () => {
    const withChain = { ...baseline, "model-fallback": "alpha,beta" };
    expect(buildPartialConfig(withChain, { "model-fallback": "" })).toEqual({
      fallback_providers: [],
    });
  });

  it("merges multiple changed fields into one partial", () => {
    expect(
      buildPartialConfig(baseline, {
        "model-text": "m",
        "notify-density": "紧凑",
        "st-limit": "100",
      }),
    ).toEqual({
      model: "m",
      display: { compact: true },
      checkpoints: { max_total_size_mb: 100 },
    });
  });

  it("returns null when nothing changed or an edit reverts to the read value", () => {
    expect(buildPartialConfig(baseline, {})).toBeNull();
    expect(buildPartialConfig(baseline, { "model-text": "qwen3.8-flash" })).toBeNull();
    expect(buildPartialConfig(baseline, { "notify-density": "舒适" })).toBeNull();
  });

  it("returns null when any changed value is invalid (nothing is sent)", () => {
    expect(buildPartialConfig(baseline, { "st-limit": "abc" })).toBeNull();
    expect(buildPartialConfig(baseline, { "st-limit": "-1" })).toBeNull();
    expect(buildPartialConfig(baseline, { "model-text": "  " })).toBeNull();
    expect(buildPartialConfig(baseline, { "model-text": "ok", "st-limit": "bad" })).toBeNull();
  });
});