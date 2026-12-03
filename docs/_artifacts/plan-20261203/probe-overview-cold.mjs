// 概览页冷启动实测：每次新起 browser context（无 cache、无 service worker），
// 量三个里程碑 —— 首屏 DOM、KPI 条落定（data-busy 消失）、asof 采集时刻上屏。
// 用法：node docs/_artifacts/plan-20261203/probe-overview-cold.mjs [runs] [base]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/kevin_studio/Projects/forks/hermes-agent';
const require = createRequire(path.join(ROOT, 'web/'));
const { chromium } = require('playwright');

const RUNS = Number(process.argv[2] || 3);
const BASE = process.argv[3] || 'http://127.0.0.1:9122';
const AUTH = path.join(ROOT, 'docs/_artifacts/parity-own/storageState.json');

const browser = await chromium.launch({ channel: 'chrome' });
const out = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({
    storageState: AUTH,
    viewport: { width: 1440, height: 900 },
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text().slice(0, 160));
  });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`.slice(0, 160)));

  const t0 = Date.now();
  await page.goto(`${BASE}/overview`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const tDom = Date.now() - t0;
  const h1 = await page.locator('h1').first().innerText().catch(() => '');

  // KPI 条落定：存在且没有 data-busy="1"
  let tKpi = null;
  let tAsof = null;
  try {
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="ov6-kpi-strip"]');
        return !!el && el.getAttribute('data-busy') !== '1';
      },
      null,
      { timeout: 30000 },
    );
    tKpi = Date.now() - t0;
  } catch {}
  try {
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="ov6-asof"]');
        return !!el && (el.textContent || '').trim().length > 0;
      },
      null,
      { timeout: 30000 },
    );
    tAsof = Date.now() - t0;
  } catch {}

  const kpis = await page
    .locator('[data-testid="ov6-kpi-strip"]')
    .innerText()
    .catch(() => '');
  const asof = await page
    .locator('[data-testid="ov6-asof"]')
    .first()
    .innerText()
    .catch(() => '');
  const body = (await page.locator('main').innerText().catch(() => '')).slice(0, 4000);
  out.push({
    run: i + 1,
    h1,
    tDom,
    tKpi,
    tAsof,
    asof: asof.trim(),
    kpis: kpis.replace(/\n+/g, ' | ').slice(0, 400),
    hyphens: (body.match(/—/g) || []).length,
    errs: errs.slice(0, 5),
  });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
