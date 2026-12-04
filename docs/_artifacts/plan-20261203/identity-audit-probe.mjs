// 身份页「最近管理员操作」卡实渲染探针（只读，Playwright + 登录态）。
// 用法: node docs/_artifacts/plan-20261203/identity-audit-probe.mjs [--base=http://127.0.0.1:9122]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire("/Users/kevin_studio/Projects/forks/hermes-agent/web/");
const { chromium } = require("playwright");

const base = (process.argv.find((a) => a.startsWith("--base=")) || "--base=http://127.0.0.1:9122").split("=")[1];
const statePath = `${process.env.HOME}/.local/state/sekoi-ops/ui-qa-auth-state.json`;
const state = JSON.parse(readFileSync(statePath, "utf8"));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 1000 } });

const who = await ctx.request.get(`${base}/agent-api/api/employees?limit=1`);
console.log(`whoami employees=${who.status()}`);

const page = await ctx.newPage();
const errs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errs.push(`pageerror: ${String(e).slice(0, 200)}`));

await page.goto(`${base}/#/identity`, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForTimeout(2500);

const card = page.locator('[data-testid="identity-people-audit-card"]');
const cardCount = await card.count();
let out = { cardCount };
if (cardCount) {
  const text = (await card.first().innerText()).replace(/\n{2,}/g, "\n");
  out.cardText = text.slice(0, 1200);
  out.hasDash = text.includes("—");
  const table = page.locator('[data-testid="identity-people-audit-table"]');
  out.tableCount = await table.count();
  if (out.tableCount) {
    out.headers = await table.first().locator("thead th").allInnerTexts();
    const rows = table.first().locator("tbody tr");
    out.rowCount = await rows.count();
    out.firstRow = out.rowCount ? (await rows.first().innerText()).replace(/\t/g, " | ") : null;
    const titles = await table.first().locator("tbody tr td:first-child").evaluateAll((els) => els.map((e) => e.getAttribute("title")));
    out.timeTitles = titles.slice(0, 3);
  }
  await card.first().screenshot({ path: "/tmp/identity-audit-card.png" }).catch(() => {});
}
out.consoleErrors = errs.slice(0, 8);
console.log(JSON.stringify(out, null, 2));
await browser.close();
