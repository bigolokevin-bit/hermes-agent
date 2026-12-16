// @vitest-environment node
// /access compat 接线（路由与面包屑专项 · 2026-12-01）：routes.ts #49 声明了
// `/access → #/identity?tab=roles`，但 App 此前没有这条 path——访问 /access
// 会穿到 `*` 兜底、静默落到运营总览（比 404 更坏）。修法二选一（接线/删行），
// 这里钉住「表行 + App path 接线 + hash bridge」三方一致，任何一侧回退都红。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findRoute } from "./routes";
import { isConsoleShellPath } from "@/lib/resolve-page-title";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = readFileSync(join(HERE, "../App.tsx"), "utf8");

describe("/access compat 接线", () => {
  it("路由表行仍是 compat-module，目标 hash 不变", () => {
    const hit = findRoute("/access");
    if (hit === null) throw new Error("routes.ts 的 /access 行被删了");
    expect(hit.entry.kind).toBe("compat-module");
    expect(hit.entry.to).toBe("#/identity?tab=roles");
  });
  it("App 以 path 形制接线到登记的目标（不再静默落 /overview）", () => {
    // App 整体无法在 jsdom 里挂载（全量 provider），这条源码闸把「接线」钉成
    // 契约；行为腿在 9122 真机复测（route-crumb-fix 证据）。
    const src = APP.replace(/\r/g, "");
    const route = /<Route\s+path="\/access"\s+element={<AccessRedirect\s*\/>}\s*\/>/.exec(src);
    if (route === null) throw new Error('App.tsx 缺 <Route path="/access"> → /identity?tab=roles 接线');
    // AccessRedirect 必须保留登记目标，并把已知 view 转发（admins 由
    // AdminsAwareIdentity 拦截接住；直写 Navigate 会丢 query）。
    const redirect = /function AccessRedirect\(\)[\s\S]*?\n\}/.exec(src);
    if (redirect === null) throw new Error("App.tsx 缺 AccessRedirect 组件");
    expect(redirect[0]).toContain('"/identity?tab=roles"');
    expect(redirect[0]).toContain("view === \"admins\"");
    expect(redirect[0]).toContain("&view=${view}");
  });
  it("接线后 /access 的标题权在顶栏（compat-module 已计入壳页，无双 h1）", () => {
    expect(isConsoleShellPath("/access")).toBe(true);
  });
});
