#!/usr/bin/env node
/**
 * matrix3 取证：1440 / 375 两张视口图 + 列/行/门读数。
 * 只读验收脸 http://127.0.0.1:9122/employees?tab=matrix。
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../..');
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);

const BASE = 'http://127.0.0.1:9122';
const AUTH = `${REPO}/docs/_artifacts/parity-own/storageState.json`;
mkdirSync(HERE, { recursive: true });
const state = JSON.parse(readFileSync(AUTH, 'utf8'));

const browser = await chromium.launch({ channel: 'chrome' });
for (const [w, h] of [[1440, 1000], [375, 812]]) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/employees?tab=matrix`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);
  const read = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid^="mtx-row-emp_"]')];
    const head = [...document.querySelectorAll('.mtx-table--people thead th')].map((th) => th.textContent.trim());
    const gates = rows.map((row) => [...row.querySelectorAll('[data-gate]')].map((c) => c.textContent.trim()).join('|'));
    const gap = rows.map((row) => [...row.querySelectorAll('td')].map((td) => td.textContent.trim()).find((t) => /^\d+ \/ \d+/.test(t)) ?? '');
    const pin = document.querySelector('.mtx-th-who');
    const ava = document.querySelector('.mtx-ava');
    return {
      head,
      rowCount: rows.length,
      gates,
      gap,
      tabs: document.querySelectorAll('[role="tablist"]').length,
      h1: document.querySelectorAll('h1').length,
      dash: (document.body.innerText.match(/—/g) || []).length,
      ox: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      scrollOx: (() => { const s = document.querySelector('.mtx5-scroll'); return s ? Math.max(0, s.scrollWidth - s.clientWidth) : null; })(),
      pinWidth: pin ? Math.round(pin.getBoundingClientRect().width) : null,
      ava: ava ? Math.round(ava.getBoundingClientRect().width) : null,
      rowH: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : null,
      deptOptions: [...document.querySelectorAll('[data-testid="mtx-dept"] option')].map((o) => o.textContent.trim()),
      availability: document.querySelector('[data-testid="mtx-availability"]')?.textContent.trim() ?? null,
    };
  });
  const shot = `${HERE}/matrix3-${w}.png`;
  await page.screenshot({ path: shot });
  console.log(JSON.stringify({ w, shot, ...read }, null, 1));
  await ctx.close();
}
await browser.close();