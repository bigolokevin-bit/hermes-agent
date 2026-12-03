import { describe, expect, it } from "vitest";
import { isConsoleOffshellPage, isConsoleShellPath, resolvePageTitle } from "./resolve-page-title";
import type { Translations } from "@/i18n/types";

// Minimal translations stub — only the fields resolvePageTitle touches.
// Nav values are intentionally non-English: proves the resolver consumes t
// instead of returning hard-coded English (design lane ③).
const t = {
  app: {
    webUi: "Web UI",
    nav: {
      analytics: "分析",
      chat: "对话",
      config: "配置",
      cron: "定时任务",
      documentation: "文档",
      keys: "密钥",
      logs: "日志",
      models: "模型",
      profiles: "多Agent配置",
      plugins: "插件管理",
      sessions: "会话",
      skills: "技能",
      files: "文件",
      mcp: "MCP",
      channels: "渠道",
      webhooks: "Webhook",
      pairing: "配对",
      system: "系统",
      runs: "运行",
      tasks: "任务",
      collaboration: "协作",
    },
  },
} as unknown as Translations;

describe("resolvePageTitle", () => {
  it("uses i18n nav keys for translated routes", () => {
    expect(resolvePageTitle("/sessions", t, [])).toBe("会话");
    expect(resolvePageTitle("/env", t, [])).toBe("密钥");
  });

  it("resolves former English-literal routes through t", () => {
    expect(resolvePageTitle("/files", t, [])).toBe("文件");
    expect(resolvePageTitle("/pairing", t, [])).toBe("配对");
    expect(resolvePageTitle("/system", t, [])).toBe("系统");
  });

  it("falls back to the historical English literal when t lacks the key", () => {
    const partial = {
      app: { webUi: "Web UI", nav: {} },
    } as unknown as Translations;
    expect(resolvePageTitle("/mcp", partial, [])).toBe("MCP");
    expect(resolvePageTitle("/channels", partial, [])).toBe("Channels");
  });

  it("maps registered non-console residuals to Chinese, not capitalize", () => {
    expect(resolvePageTitle("/metrics", t, [])).toBe("运行分析");
    expect(resolvePageTitle("/audit", t, [])).toBe("审计事件");
    expect(resolvePageTitle("/calendar", t, [])).toBe("日历");
  });

  it("prefers plugin tab labels", () => {
    expect(
      resolvePageTitle("/kanban", t, [{ path: "/kanban", label: "Kanban" }]),
    ).toBe("Kanban");
  });

  it("falls back to capitalized path segment for unknown routes", () => {
    expect(resolvePageTitle("/whatever", t, [])).toBe("Whatever");
  });

  it("treats root as sessions and trailing slashes as equivalent", () => {
    expect(resolvePageTitle("/", t, [])).toBe("会话");
    expect(resolvePageTitle("/mcp/", t, [])).toBe("MCP");
  });
});

describe("isConsoleShellPath (design lane ③ breadcrumb takeover)", () => {
  it("is true for the 8 console module roots and their detail/view forms", () => {
    for (const path of [
      "/overview",
      "/employees",
      "/work",
      "/approvals",
      "/identity",
      "/knowledge",
      "/capabilities",
      "/system",
      "/employees/emp_001",
      "/employees/emp_001/config",
    ]) {
      expect(isConsoleShellPath(path)).toBe(true);
    }
  });

  it("compat-module 行也算外壳标题权（2026-12-01 双 h1 修复）", () => {
    // 顶栏对表命中的行一律出 h1（表内 label）。此前 hideTitle 漏了
    // compat-module，/metrics /audit /sessions 在顶栏之外又出一枚页头 h1。
    for (const path of ["/metrics", "/audit", "/sessions", "/access"]) {
      expect(isConsoleShellPath(path)).toBe(true);
    }
  });
  it("is false for native and redirect-only surfaces that keep the bar title", () => {
    // 上游原生页保留自己的标题条；redirect-only 源址由 App 改写、不在表命中里。
    for (const path of [
      "/cron",
      "/models",
      "/channels",
      "/files",
      "/chat",
      "/whatever",
      "/",
    ]) {
      expect(isConsoleShellPath(path)).toBe(false);
    }
  });
});

describe("isConsoleOffshellPage（表外外壳页的标题权账）", () => {
  it("外壳路由块直挂、顶栏出走兜底标题的页面在账上", () => {
    for (const path of [
      "/runs",
      "/runs/",
      "/tasks/tsk_001",
      "/collab",
      "/collaboration",
      "/calendar",
      "/integrations",
      "/forms",
      "/chat",
      "/cron",
    ]) {
      expect(isConsoleOffshellPage(path)).toBe(true);
    }
  });
  it("上游原生页与未知路径不在账上（保留页头标题，不删 legacy 页标题）", () => {
    for (const path of [
      "/files",
      "/logs",
      "/plugins",
      "/mcp",
      "/pairing",
      "/webhooks",
      "/profiles",
      "/profiles/new",
      "/config",
      "/env",
      "/docs",
      "/analytics",
      "/whatever",
      "/",
    ]) {
      expect(isConsoleOffshellPage(path)).toBe(false);
    }
  });
});
