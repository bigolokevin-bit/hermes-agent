// console-capabilities-gates 6.4：四页 × 两档实机截图与 DOM 读数。
// 只读探针：不点批准/驳回、不提交任何表单。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const OUT = HERE;
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const VIEWPORTS = [
  { key: "1440x900", width: 1440, height: 900, touch: false },
  { key: "375x812", width: 375, height: 812, touch: true },
];

const PAGES = [
  {
    key: "events",
    path: "/audit?anomaly=1",
    anchor: '[data-testid="cg1-classification"]',
    read: () => {
      const t = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";
      return {
        classification: document.querySelector('[data-testid="cg1-classification"]')?.getAttribute("data-classification") ?? null,
        declaration: t("cg1-declaration"),
        denominator: t("cg1-count-denominator"),
        anomalies: t("cg1-count-anomalies"),
        rows: document.querySelectorAll('[data-testid^="cg1-row-"]').length,
      };
    },
  },
  {
    key: "defaults",
    path: "/system?tab=defaults",
    anchor: '[data-testid="set5-provkeys"]',
    read: () => {
      const has = (id) => document.querySelector(`[data-testid="${id}"]`) !== null;
      const state = (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-state") ?? null;
      return {
        provkeysState: document.querySelector('[data-testid="set5-provkeys"]')?.getAttribute("data-phase") ?? null,
        checkpointPhase: document.querySelector('[data-testid="set5-checkpoint"]')?.getAttribute("data-phase") ?? null,
        gaps: ["keystore", "rotation", "snapshots"].map((id) => ({ id, present: has(`set5-gap-${id}`), state: state(`set5-gap-${id}`) })),
        tables: document.querySelectorAll("table").length,
      };
    },
  },
  {
    key: "channels",
    path: "/capabilities?tab=channels",
    anchor: '[data-testid="cap-channel-source"]',
    read: () => {
      const t = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";
      const state = (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-state") ?? null;
      return {
        authority: document.querySelector('[data-testid="cap-channel-source"]')?.getAttribute("data-authority") ?? null,
        conflicts: document.querySelector('[data-testid="cap-channel-source"]')?.getAttribute("data-conflicts") ?? null,
        connectableCount: t("cap-channel-connectable-count"),
        sendGate: state("cap-send-gate"),
        breaker: state("cap-breaker"),
        recentBlocks: state("cap-recent-blocks"),
      };
    },
  },
  {
    key: "tools",
    path: "/capabilities?tab=tools",
    anchor: '[data-testid="cap-server-add"]',
    read: () => {
      const add = document.querySelector('[data-testid="cap-server-add"]');
      const name = document.querySelector('[data-testid="cap-server-add-name"]');
      return {
        addBlockPresent: add !== null,
        nameInputPresent: name !== null,
        submitDisabled: document.querySelector('[data-testid="cap-server-add-submit"]')?.hasAttribute("disabled") ?? null,
        rows: document.querySelectorAll('[data-testid="cap-server-row"]').length,
        toolsNone: document.querySelector('[data-testid="cap-server-tools-none"]')?.textContent?.trim() ?? null,
      };
    },
  },
];

const browser = await chromium.launch({ channel: "chrome", headless: true });
const reads = [];
const fails = [];

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    storageState: STATE,
  });
  for (const page of PAGES) {
    const tab = await context.newPage();
    await tab.goto(`${BASE}${page.path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await tab.waitForSelector(page.anchor, { state: "attached", timeout: 30000 });
    await tab.waitForTimeout(2500);
    const metrics = await tab.evaluate(() => ({
      docWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
      docHeight: document.documentElement.scrollHeight,
    }));
    const detail = await tab.evaluate(page.read);
    const file = `cg-6-4-${page.key}-${vp.key}.png`;
    await tab.screenshot({ path: resolve(OUT, file), fullPage: false });
    const missingAnchor = (await tab.locator(page.anchor).count()) === 0;
    if (missingAnchor) fails.push(`${file}: 目标锚点缺失`);
    if (metrics.docWidth > metrics.innerWidth + 1) fails.push(`${file}: 文档宽 ${metrics.docWidth} > 视口 ${metrics.innerWidth}`);
    if (metrics.bodyWidth > metrics.innerWidth + 1) fails.push(`${file}: body 宽 ${metrics.bodyWidth} > 视口 ${metrics.innerWidth}`);
    reads.push({ page: page.key, viewport: vp.key, file, ...metrics, detail });
    await tab.close();
  }
  await context.close();
}

await browser.close();
const out = { ok: fails.length === 0, fails, reads };
writeFileSync(resolve(OUT, "readout-6-4-shots.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify({ ok: out.ok, fails, count: reads.length }));
