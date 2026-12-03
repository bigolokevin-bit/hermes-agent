import { writeFileSync } from 'node:fs';
const REPO = '/Users/kevin_studio/Projects/forks/hermes-agent';
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({
  storageState: `${REPO}/docs/_artifacts/parity-own/storageState.json`,
  viewport: { width: 1440, height: 1800 },
});
const page = await ctx.newPage();
const reqs = [];
page.on('response', (r) => {
  const u = new URL(r.url());
  if (u.pathname.includes('model') || u.pathname.includes('credential')) reqs.push(`${r.status()} ${u.pathname}${u.search}`);
});
await page.goto('http://127.0.0.1:9122/models', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(2500);
const testids = await page.$$eval('[data-testid]', (els) => els.map((e) => e.getAttribute('data-testid')));
const cards = await page.$$eval('[data-slot="card-title"], [class*="card-title"], h2, h3', (els) => els.map((e) => e.textContent.trim()).filter(Boolean));
const text = await page.evaluate(() => document.body.innerText);
const height = await page.evaluate(() => document.documentElement.scrollHeight);
writeFileSync(`${REPO}/docs/_artifacts/models-catalog-beat/models-dom-1440.json`,
  JSON.stringify({ url: page.url(), height, testids, cards, reqs, text }, null, 2));
console.log('height', height);
console.log('cards', JSON.stringify(cards));
console.log('model testids', JSON.stringify(testids.filter((t) => /mdl|model|catalog/.test(t))));
console.log('reqs', JSON.stringify(reqs));
await browser.close();
