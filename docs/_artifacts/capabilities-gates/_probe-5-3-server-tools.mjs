// 5.3 服务器行可展开工具清单：live 真零 + synthetic 三形状（3 工具 / tools: [] / 无 tools 字段）。
// 只读腿：不触发任何服务器写口；synthetic 仅 route 合成 GET 回包。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const out = { base: BASE, legs: {}, fails: [] };
const browser = await chromium.launch({ channel: "chrome" });

async function read(page) {
  return page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (q(id)?.textContent ?? "").trim();
    const toggles = [...document.querySelectorAll('[data-testid^="cap-server-toggle-"]')].map((el) => ({
      id: el.getAttribute("data-testid"),
      expanded: el.getAttribute("aria-expanded"),
    }));
    // 只认列表项 cap-server-tool-<key>-<序号>；同前缀还挂着 -list- / -tools- 容器，不能用 startsWith 概判。
    const toolItems = [...document.querySelectorAll('[data-testid^="cap-server-tool-"]')]
      .filter((el) => el.tagName === "LI" && /^cap-server-tool-.+-\d+$/.test(el.getAttribute("data-testid") ?? ""))
      .map((el) => el.textContent?.trim() ?? "");
    const rows = document.querySelectorAll('[data-testid="cap-server-row"]').length;
    return {
      rows,
      toggles,
      none: txt("cap-server-tools-none"),
      exists: (id) => Boolean(q(id)),
      emptyNote: (document.querySelector('[data-testid^="cap-server-tools-empty-"]')?.textContent ?? "").trim(),
      allNote: (document.querySelector('[data-testid^="cap-server-tools-all-"]')?.textContent ?? "").trim(),
      absentNote: (document.querySelector('[data-testid^="cap-server-tools-absent-"]')?.textContent ?? "").trim(),
      listCount: document.querySelectorAll('ul[data-testid^="cap-server-tool-list-"]').length,
      toolItems,
      docW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

async function leg(name, setup, action) {
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const writes = [];
  page.on("request", (req) => {
    if (req.method() !== "GET") writes.push(`${req.method()} ${req.url()}`);
  });
  if (setup) await setup(page);
  await page.goto(`${BASE}/capabilities?tab=tools`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-server-add"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2200);
  const before = await read(page);
  if (action) await action(page);
  const after = await read(page);
  await page.screenshot({ path: resolve(HERE, `cg-server-tools-${name}.png`), fullPage: false });
  out.legs[name] = { before, after, writes: [...writes] };
  await ctx.close();
}

await leg("live", null, null);

const threeTools = {
  servers: [
    { name: "notion-mcp", transport: "stdio", state: "connected", tools: [
      { name: "search_pages", description: "在 Notion 里搜页面" },
      { name: "read_page" },
      { name: "append_block", description: "" },
    ] },
  ],
};

async function routeJson(page, body) {
  await page.route("**/api/mcp/servers", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));
}

await leg(
  "three",
  (page) => routeJson(page, threeTools),
  async (page) => {
    await page.locator('[data-testid^="cap-server-toggle-"]').first().click();
    await page.waitForTimeout(300);
  },
);

await leg(
  "empty",
  (page) => routeJson(page, { servers: [{ name: "no-tools-mcp", transport: "http", state: "connected", tools: [] }] }),
  async (page) => {
    await page.locator('[data-testid^="cap-server-toggle-"]').first().click();
    await page.waitForTimeout(300);
  },
);

await leg(
  "absent",
  (page) => routeJson(page, { servers: [{ name: "bare-mcp", transport: "http", state: "connected" }] }),
  async (page) => {
    await page.locator('[data-testid^="cap-server-toggle-"]').first().click();
    await page.waitForTimeout(300);
  },
);

await browser.close();

// ---- 判据 ----
const live = out.legs.live;
if (live.before.rows !== 0) out.fails.push("live 应 0 台服务器");
if (!live.before.none.includes("没有服务器，就没有可展开的工具清单")) out.fails.push(`live 真零文案缺：${live.before.none}`);
if (live.before.toggles.length !== 0) out.fails.push("live 不应有展开按钮");
if (live.writes.length !== 0) out.fails.push(`live 出现写请求：${live.writes.join(",")}`);
if (live.before.docW !== live.before.innerW) out.fails.push("live 页面横向溢出");

const three = out.legs.three.after;
if (three.listCount !== 1) out.fails.push("three：应 1 个工具清单");
if (three.toolItems.length !== 3) out.fails.push(`three：应 3 行工具，实得 ${three.toolItems.length}`);
for (const name of ["search_pages", "read_page", "append_block"]) {
  if (!three.toolItems.join(" ").includes(name)) out.fails.push(`three：缺工具 ${name}`);
}
if (!three.toolItems.join(" ").includes("上游未提供描述")) out.fails.push("three：缺描述兑底句");
if (out.legs.three.writes.length !== 0) out.fails.push("three：展开出现写请求");

const empty = out.legs.empty.after;
if (!empty.emptyNote.includes("没有注册任何工具（真 0）")) out.fails.push(`empty：真 0 文案缺：${empty.emptyNote}`);
if (empty.absentNote !== "" || empty.allNote !== "") out.fails.push("empty：不应同时出未接入/未限制文案");

const absent = out.legs.absent.after;
if (!absent.absentNote.includes("未接入") || !absent.absentNote.includes("/api/mcp/servers")) {
  out.fails.push(`absent：未接入文案缺或不点名读口：${absent.absentNote}`);
}
if (absent.emptyNote !== "" || absent.allNote !== "") out.fails.push("absent：不应同时出真 0/未限制文案");

out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
