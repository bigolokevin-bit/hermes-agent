import { describe, expect, it } from "vitest";
import { MISSING_BUILD_LABEL, readBuildIdentity } from "./build-identity";

describe("构建标识（页脚 / 关于 / 版本页同一来源）", () => {
  it("注入成功：短提交号与北京时间同组产出，可直接对照 git rev-parse --short HEAD", () => {
    const build = readBuildIdentity({
      VITE_BUILD_COMMIT: "0123456789abcdef",
      VITE_BUILD_TIME: "2026-11-18T16:30:00Z",
      VITE_BUILD_REF: "lane/hermes-console",
      VITE_BUILD_IDENTITY: "0123456789abcdef",
    });
    expect(build.commit).toBe("01234567");
    expect(build.builtAt).toBe("2026-11-19 00:30");
    expect(build.injected).toBe(true);
    expect(build.label).toBe("01234567 · 2026-11-19 00:30");
  });

  it("未注入：显式写「未注入构建标识」，不返回空串或编造的提交号", () => {
    const build = readBuildIdentity({});
    expect(build.commit).toBeNull();
    expect(build.builtAt).toBeNull();
    expect(build.injected).toBe(false);
    expect(build.label).toBe(MISSING_BUILD_LABEL);
  });

  it("只注入了提交号、没有构建时间：整组按未注入处理（二者缺一不可）", () => {
    const build = readBuildIdentity({ VITE_BUILD_COMMIT: "0123456789abcdef" });
    expect(build.injected).toBe(false);
    expect(build.label).toBe(MISSING_BUILD_LABEL);
  });
});
