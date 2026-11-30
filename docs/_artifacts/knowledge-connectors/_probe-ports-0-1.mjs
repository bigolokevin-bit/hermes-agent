// knowledge-connectors 0.1 读口/写口契约取证：经 9122 → BFF，看每个候选口是否在场。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
// 判断口径：404 + code=console.unknown_route => 路由根本不存在；404 + 其它 code => 路由在场但 fail-closed。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";

const PATHS = [
  ["connector-list", "/agent-api/api/knowledge/sources?limit=5"],
  ["connector-list-alt", "/agent-api/api/connectors?limit=5"],
  ["connector-list-alt2", "/agent-api/api/knowledge/connectors?limit=5"],
  ["ingest-tasks", "/agent-api/api/knowledge/ingest-status?limit=5"],
  ["ingest-tasks-alt", "/agent-api/api/knowledge/ingest/tasks?limit=5"],
  ["probe-leg", "/agent-api/api/connectors/c1/probe"],
  ["probe-leg-alt", "/agent-api/api/knowledge/sources/c1/probe"],
  ["sync-leg", "/agent-api/api/connectors/c1/sync"],
  ["sync-leg-alt", "/agent-api/api/knowledge/sources/c1/sync"],
  ["write-disable", "/agent-api/api/connectors/c1/disable"],
  ["write-reauth", "/agent-api/api/connectors/c1/reauthorize"],
];

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto(`${BASE}/knowledge`, { waitUntil: "domcontentloaded" });
const rows = [];
for (const [alias, path] of PATHS) {
  const res = await page.evaluate(async (p) => {
    const r = await fetch(p, { credentials: "include", headers: { accept: "application/json" } });
    const text = await r.text();
    let code = null;
    try {
      const body = JSON.parse(text);
      code = body.code ?? body.error?.code ?? null;
    } catch {
      code = "non-json";
    }
    return { status: r.status, code, snippet: text.slice(0, 180) };
  }, path);
  rows.push({
    alias,
    path,
    status: res.status,
    code: res.code,
    routeExists: !(res.status === 404 && res.code === "console.unknown_route"),
    snippet: res.snippet,
  });
  console.log(`${alias.padEnd(20)} ${String(res.status).padEnd(4)} ${String(res.code).padEnd(26)} ${path}`);
}
writeFileSync(resolve(HERE, "readout-0-1-ports.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, rows }, null, 2));
await browser.close();
