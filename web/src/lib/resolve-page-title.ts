/**
 * Top-bar page title resolution.
 *
 * Design lane ③（「删顶栏英文模块名，统一中文面包屑」）:
 *   * Console-shell paths — every location whose pathname matches a visible
 *     tab / detail / view / compat-tab row of shell/routes.ts ROUTE_TABLE —
 *     already render their own Chinese breadcrumb in `shell/console.tsx`
 *     (`{meta.group} · 控制台` + `<h1>{meta.label}</h1>`). The global header
 *     must not repeat an English/duplicate title there; `isConsoleShellPath`
 *     lets `PageHeaderProvider` drop that <h1> while keeping the bar, its
 *     actions and layout intact. routes.ts is imported read-only (no edits).
 *   * Everything else (Hermes-native pages) truly consumes the passed `t`
 *     (`app.nav.*`), falls back to the historical English literal when the
 *     active dictionary lacks the key, and finally to the pre-existing
 *     capitalized-segment fallback.
 */
import type { Translations } from "@/i18n/types";
import { findRoute, resolveRedirect, type RouteKind } from "@/shell/routes";

const BUILTIN: Record<string, keyof Translations["app"]["nav"]> = {
  "/chat": "chat",
  "/sessions": "sessions",
  "/analytics": "analytics",
  "/models": "models",
  "/logs": "logs",
  "/cron": "cron",
  "/skills": "skills",
  "/plugins": "plugins",
  "/profiles": "profiles",
  "/config": "config",
  "/env": "keys",
  "/docs": "documentation",
  // Former BUILTIN_LITERAL (English hard-coded, t unused): every one of
  // these paths has an app.nav key in the dictionaries, so titles now resolve
  // through t; BUILTIN_EN below keeps the old literals as the miss fallback.
  "/files": "files",
  "/mcp": "mcp",
  "/channels": "channels",
  "/webhooks": "webhooks",
  "/pairing": "pairing",
  "/system": "system",
  // Native-ish pages that previously fell through to the capitalized
  // segment fallback and showed English inside the zh console.
  "/runs": "runs",
  "/tasks": "tasks",
  "/collab": "collaboration",
  "/collaboration": "collaboration",
};

/** Historical English labels — used only when the dictionary has no value. */
const BUILTIN_EN: Partial<Record<keyof Translations["app"]["nav"], string>> = {
  files: "Files",
  mcp: "MCP",
  channels: "Channels",
  webhooks: "Webhooks",
  pairing: "Pairing",
  system: "System",
};

/**
 * Design lane ③ registered residuals: console-adjacent routes that are NOT
 * ROUTE_TABLE shell rows and have no app.nav key, so they used to hit the
 * capitalize fallback ("Metrics", "Audit", "Calendar", ...). Chinese labels
 * below match each page's own in-body heading (MetricsModulePage 「运行分析」,
 * routes.ts #51 「审计事件」, App.tsx NotWiredPage labels).
 */
const RESIDUAL_ZH: Record<string, string> = {
  "/metrics": "运行分析",
  "/audit": "审计事件",
  "/calendar": "日历",
  "/integrations": "集成",
  "/forms": "表单",
  "/workflows": "工作流",
  "/learning": "学习",
};

/**
 * 这一页自己的中文名字（页内读数同值），只在「路径直挂、不在壳导航 tab 表里」
 * 的账上取到值。外壳顶栏与面包屑要拿它当**页面本名**，而不是拿分组名或模块名
 * 顶掉——实测缺陷：/metrics 顶栏写「运营总览」，页内写「运行分析」，同一页两个
 * 说法。取不到（null）时调用方回落到模块名，绝不回落到分组名。
 */
export function residualTitle(pathname: string): string | null {
  const normalized = pathname.replace(/\/$/, "") || "/";
  return RESIDUAL_ZH[normalized] ?? null;
}

/** Row kinds served inside the console shell: its TopBar renders the page's
 * one <h1> from the table label for all of them — compat-module included
 * (2026-12-01 双 h1 修复：漏这一类时 /metrics /audit /sessions 在顶栏标题
 * 之外又渲染了一枚页头 h1)。 */
const SHELL_KINDS: readonly RouteKind[] = ["tab", "detail-zone", "view", "compat-tab", "compat-module"];

/**
 * 顶栏出标题的 off-table 页面：不在 ROUTE_TABLE 里、却由外壳路由直接挂载的分叉页
 * （运行页 /runs、任务详情 /tasks/<id>、协作委托、未接入占位、聊天）。它们的标题
 * 走 TopBar 的 off-shell 兜底分支（resolvePageTitle），顶栏已经出出来了，页头不得
 * 再重复一枚 h1。上游原生页（files/logs/plugins/mcp/pairing/webhooks/profiles/
 * config/env/docs/analytics）不在账上：它们保留各自的上游标题条。判据是
 * 「顶栏有没有出这一页的标题」，不是路径白名单堆砌——这份账与 App.tsx 外壳路由块
 * 一一对应，加页先加路由。
 */
const CONSOLE_PAGE_PATHS: readonly string[] = [
  "/runs", // ConsoleRunsAdapter → RunsModulePage
  "/tasks", // TasksBoardConsolePage（/tasks/<id> 详情形制）
  "/collab", // CollabDelegationsModulePage
  "/collaboration", // 同页别名
  "/calendar", // NotWiredPage
  "/integrations", // NotWiredPage
  "/forms", // NotWiredPage
  "/chat", // 常驻聊天宿主（上游面，标题由顶栏出）
  // /cron 在路由表里是 redirect-only 行，`isConsoleShellPath` 按设计把它算 false
  // （源址由 App 改写、可能挂原生页）；但控制台实际直挂 CronConsolePage，顶栏
  // 已用表内 meta 出标题，于是页头又补一枚「Cron」——文档级 h1 变 3。
  // 记进这张「表外外壳页」账：标题权归顶栏，页头不出第二枚。
  "/cron", // CronConsolePage（App.tsx 直挂）
  "/workflows", // WorkflowsModulePage（App.tsx 直挂，标题由顶栏出）
  "/learning", // LearningModulePage（App.tsx 直挂，标题由顶栏出，同 /workflows 形制）
];

/** True when the shell top bar owns this page's title outside the route table. */
export function isConsoleOffshellPage(pathname: string): boolean {
  const normalized = pathname.replace(/\/$/, "") || "/";
  return CONSOLE_PAGE_PATHS.some(
    (base) => normalized === base || normalized.startsWith(`${base}/`),
  );
}

/**
 * True for console-shell locations per shell/routes.ts: a ROUTE_TABLE hit of
 * shell kind whose pathname is not a redirect-only (appendix A.2) form —
 * redirect sources may still mount native/gov pages under App's authority
 * (e.g. /cron renders the gov CronModulePage, /sessions stays upstream).
 */
export function isConsoleShellPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/$/, "") || "/";
  if (resolveRedirect(normalized) !== null) return false;
  const hit = findRoute(normalized);
  return hit !== null && SHELL_KINDS.includes(hit.entry.kind);
}

function navText(t: Translations | undefined, key: keyof Translations["app"]["nav"]): string {
  const value = t?.app?.nav?.[key];
  return typeof value === "string" && value.length > 0 ? value : "";
}

export function resolvePageTitle(
  pathname: string,
  t: Translations,
  pluginTabs: { path: string; label: string }[],
): string {
  const normalized = pathname.replace(/\/$/, "") || "/";
  if (normalized === "/") {
    return navText(t, "sessions") || "Sessions";
  }
  const plugin = pluginTabs.find((p) => p.path === normalized);
  if (plugin) {
    return plugin.label;
  }
  const key = BUILTIN[normalized];
  if (key) {
    const text = navText(t, key);
    if (text) return text;
    const literal = BUILTIN_EN[key];
    if (literal) return literal;
  }
  const residual = RESIDUAL_ZH[normalized];
  if (residual) {
    return residual;
  }
  // Derive title from pathname: "/profiles" → "Profiles"
  const segment = normalized.slice(1);
  if (segment) {
    return segment.charAt(0).toUpperCase() + segment.slice(1);
  }
  return t.app.webUi;
}
