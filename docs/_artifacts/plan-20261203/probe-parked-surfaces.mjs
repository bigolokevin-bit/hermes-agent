// 探针：/pairing /webhooks /ops 三个「路由可达但写口存疑」面的真实渲染读数。
// 判据只看：HTTP 落地、h1 文本、主区是否出现「缺少/失败/未接入」、console error 数。
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('/Users/kevin_studio/Projects/forks/hermes-agent/web/');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://127.0.0.1:9122';
const state = JSON.parse(readFileSync('docs/_artifacts/parity-own/storageState.json', 'utf8'));
const paths = ['/pairing', '/webhooks', '/ops'];

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 } });
for (const p of paths) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 160)));
  let status = 'n/a';
  try {
    const resp = await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 20000 });
    status = resp ? String(resp.status()) : 'no-resp';
  } catch (e) {
    status = 'goto-fail: ' + String(e).slice(0, 80);
  }
  await page.waitForTimeout(1800);
  const h1 = (await page.locator('h1').first().textContent().catch(() => null))?.trim().slice(0, 60) ?? null;
  const body = (await page.locator('main').first().innerText().catch(() => page.locator('body').innerText())).replace(/\s+/g, ' ').slice(0, 220);
  const bad = ['缺少', '读取失败', '未接入', '无法加载'].filter((w) => body.includes(w));
  console.log(JSON.stringify({ path: p, status, url: page.url(), h1, bad, consoleErrors: errors.length, sample: errors.slice(0, 2), body }));
  await page.close();
}
await browser.close();
