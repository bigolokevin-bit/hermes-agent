// 0.1 四读口契约取证：在同源已登录浏览器里逐个打候选读口，记 http 状态 + 回包骨架。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";

const PATHS = [
  "/agent-api/api/knowledge/spaces?limit=20",
  "/agent-api/api/documents?limit=5",
  "/agent-api/api/knowledge/documents?limit=5",
  "/agent-api/api/knowledge/sources?limit=5",
  "/agent-api/api/knowledge/citations?limit=5",
  "/agent-api/api/knowledge/ingest-status",
  "/agent-api/api/knowledge/grants",
  "/agent-api/api/memory/entries",
  "/agent-api/api/memories",
];

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/knowledge`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);

const out = [];
for (const p of PATHS) {
  const r = await page.evaluate(async (url) => {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      const text = await res.text();
      let code = null, keys = null, itemCount = null, msg = null;
      try {
        const j = JSON.parse(text);
        code = j?.code ?? null;
        msg = j?.message ?? j?.detail ?? null;
        if (j && typeof j === "object") keys = Object.keys(j).slice(0, 12);
        const arr = j?.items ?? j?.spaces ?? j?.documents ?? j?.data;
        if (Array.isArray(arr)) itemCount = arr.length;
      } catch { /* non-json */ }
      return { status: res.status, contentType: res.headers.get("content-type"), code, msg, keys, itemCount, head: text.slice(0, 240) };
    } catch (e) { return { status: 0, error: String(e) }; }
  }, p);
  out.push({ path: p, ...r });
}

writeFileSync(resolve(HERE, "readout-0-1-ports.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, out }, null, 2));
for (const r of out) console.log(r.status, r.path, "| code=", r.code, "| keys=", r.keys, "| items=", r.itemCount, "|", (r.msg || "").slice(0, 60));
await browser.close();
