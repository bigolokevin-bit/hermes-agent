import { describe, expect, it } from "vitest";

import { DARK_THEME_NAME, LIGHT_THEME_NAME, themeModeOf } from "./mode";
import { BUILTIN_THEMES } from "./presets";

/**
 * Oracle P1-1 配套（2026-12-17）：昼/夜映射的真值源。
 * 浅色令牌块（styles/tokens.css 的 [data-console-theme="light"]）只认这个映射：
 * 两个镜像写入点（themes/context.tsx applyTheme 与 shell/ThemeToggle）都从这里取。
 */
describe("themes/mode — 控制台昼/夜映射单一真值源", () => {
  it("只有 nous-blue 是 light；其余内置主题一律 dark", () => {
    expect(LIGHT_THEME_NAME).toBe("nous-blue");
    expect(DARK_THEME_NAME).toBe("default");
    expect(themeModeOf(LIGHT_THEME_NAME)).toBe("light");
    for (const name of Object.keys(BUILTIN_THEMES)) {
      if (name === LIGHT_THEME_NAME) continue;
      expect(themeModeOf(name)).toBe("dark");
    }
  });

  it("用户自定义主题（不在内置清单里）读作 dark，永不进浅色令牌块", () => {
    expect(themeModeOf("my-custom-yaml-theme")).toBe("dark");
    expect(themeModeOf("")).toBe("dark");
  });
});