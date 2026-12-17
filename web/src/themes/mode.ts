/**
 * 控制台昼/夜模式映射 —— 单一真值源。
 *
 * 消费面：
 * - `themes/context.tsx` 的 `applyTheme` 末段把它镜像到
 *   `<html data-console-theme>`（styles/tokens.css 的
 *   `[data-console-theme="light"]` 浅色令牌块靠这个属性触发）；
 * - `shell/ThemeToggle.tsx` 用它渲染按钮态并继续做同一镜像
 *   （它先于 Provider 副作用挂载，保证首帧就有属性）。
 *
 * 映射口径：`nous-blue` 是唯一浅色预设；其余内置主题与用户 YAML
 * 自定义主题一律读作 dark —— 自定义主题因此永不进浅色令牌块，
 * 其自带配色原样生效。新增浅色预设时只改这一处。
 */
export const LIGHT_THEME_NAME = "nous-blue";
export const DARK_THEME_NAME = "default";
export type ConsoleThemeMode = "light" | "dark";

export function themeModeOf(themeName: string): ConsoleThemeMode {
  return themeName === LIGHT_THEME_NAME ? "light" : "dark";
}