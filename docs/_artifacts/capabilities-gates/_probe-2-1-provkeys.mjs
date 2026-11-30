// console-capabilities-gates 2.1 —— Provider 密钥表实机腿。
// 真登录态 + 1440×900，打开 /system?tab=defaults 读表：列头、行、真零声明、
// 写按钮禁用态、页面宽度（表在容器内滚，不撑破视口）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const URL = `${BASE}/system?tab=defaults`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const fails = [];

await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForSelector('[data-testid="set5-provkeys"]', { state: "attached", timeout: 20000 });
await page.waitForFunction(() => {
  const n = document.querySelector('[data-testid="set5-provkeys"]');
  return n && n.getAttribute("data-phase") === "ready";
}, null, { timeout: 20000 });
await page.waitForTimeout(1200);

const read = await page.evaluate(() => {
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const txt = (id) => q(id)?.textContent?.trim() ?? null;
  const node = q("set5-provkeys");
  const heads = [...document.querySelectorAll('[data-testid="set5-provkeys-table"] thead th')].map((th) => th.textContent.trim());
  const rows = [...document.querySelectorAll('[data-testid^="set5-provkeys-row-"]')].map((tr) => ({
    id: tr.getAttribute("data-testid"),
    cells: [...tr.querySelectorAll("td")].map((td) => td.textContent.trim()),
  }));
  const buttons = [...document.querySelectorAll('[data-testid^="set5-provkey-"]')].map((b) => ({
    id: b.getAttribute("data-testid"),
    disabled: b.disabled === true,
    ariaDisabled: b.getAttribute("aria-disabled"),
    available: b.getAttribute("data-available"),
    title: b.getAttribute("title"),
  }));
  const scroll = q("set5-provkeys-scroll");
  return {
    phase: node?.getAttribute("data-phase") ?? null,
    title: txt("set5-provkeys-title"),
    source: txt("set5-provkeys-source"),
    zero: txt("set5-provkeys-zero"),
    failed: txt("set5-provkeys-failed"),
    heads,
    rows,
    rowCount: rows.length,
    buttons,
    buttonCount: buttons.length,
    foot: txt("set5-provkeys-foot"),
    scroll: scroll ? { clientW: scroll.clientWidth, scrollW: scroll.scrollWidth, overflowX: getComputedStyle(scroll).overflowX } : null,
    docWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyWidth: document.body.scrollWidth,
  };
});

const push = (ok, msg) => { if (!ok) fails.push(msg); };
push(read.phase === "ready", `表未就绪：${read.phase}`);
push(
  JSON.stringify(read.heads) === JSON.stringify(["供应商", "已配置", "当前默认", "末四位", "轮换", "操作"]),
  `列头不符：${JSON.stringify(read.heads)}`,
);
push(/本环境没有配置任何 provider/.test(read.zero ?? ""), "空对象没有写真零声明");
push(/不是读取失败/.test(read.zero ?? ""), "真零声明没有区分「不是读取失败」");
push(read.failed === null, "真零态却出现了未接入声明");
// 本环境 providers {} ⇒ 只有一行占位；任何真实行都必须有上游字段而不是编的尾号。
for (const row of read.rows) {
  if (row.id.endsWith("-empty")) continue;
  push(row.cells[3] === "上游不返回密钥尾号" || /^…[0-9A-Za-z]{4}$/.test(row.cells[3]), `行 ${row.id} 末四位既不是上游尾号也不是声明：${row.cells[3]}`);
}
for (const b of read.buttons) {
  push(b.disabled === true, `${b.id} 未禁用`);
  push(b.ariaDisabled === "true", `${b.id} 缺 aria-disabled`);
  push(b.available === "0", `${b.id} 缺 data-available=0`);
  push(/上游无密钥写口/.test(b.title ?? ""), `${b.id} title 未说明上游无写口`);
}
push(read.docWidth <= read.innerWidth + 1, `页面横向溢出：doc ${read.docWidth} > ${read.innerWidth}`);
push(read.bodyWidth <= read.innerWidth + 1, `body 横向溢出：${read.bodyWidth} > ${read.innerWidth}`);

await page.screenshot({ path: resolve(HERE, "cg-provkeys-1440x900.png"), fullPage: false });

// 375 档：同一页看表是否在容器内滚、页面不横向溢出。
const ctx375 = await browser.newContext({
  storageState: STATE,
  viewport: { width: 375, height: 812 },
  hasTouch: true,
  isMobile: true,
});
const page375 = await ctx375.newPage();
await page375.goto(URL, { waitUntil: "domcontentloaded", timeout: 45000 });
await page375.waitForSelector('[data-testid="set5-provkeys"]', { state: "attached", timeout: 20000 });
await page375.waitForFunction(() => {
  const n = document.querySelector('[data-testid="set5-provkeys"]');
  return n && n.getAttribute("data-phase") === "ready";
}, null, { timeout: 20000 });
await page375.waitForTimeout(1000);
const narrow = await page375.evaluate(() => {
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const scroll = q("set5-provkeys-scroll");
  const table = q("set5-provkeys-table");
  return {
    phase: q("set5-provkeys")?.getAttribute("data-phase") ?? null,
    zero: q("set5-provkeys-zero")?.textContent?.trim() ?? null,
    heads: [...document.querySelectorAll('[data-testid="set5-provkeys-table"] thead th')].map((th) => th.textContent.trim()),
    scroll: scroll ? { clientW: scroll.clientWidth, scrollW: scroll.scrollWidth, overflowX: getComputedStyle(scroll).overflowX } : null,
    tableW: table ? table.getBoundingClientRect().width : null,
    docWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyWidth: document.body.scrollWidth,
  };
});
push(narrow.phase === "ready", `375 表未就绪：${narrow.phase}`);
push(JSON.stringify(narrow.heads) === JSON.stringify(["供应商", "已配置", "当前默认", "末四位", "轮换", "操作"]), `375 列头不符：${JSON.stringify(narrow.heads)}`);
push(narrow.docWidth <= narrow.innerWidth + 1, `375 页面横向溢出：${narrow.docWidth} > ${narrow.innerWidth}`);
push(narrow.bodyWidth <= narrow.innerWidth + 1, `375 body 横向溢出：${narrow.bodyWidth} > ${narrow.innerWidth}`);
push(
  !!narrow.scroll && (narrow.scroll.overflowX === "auto" || narrow.scroll.overflowX === "scroll"),
  `375 表容器不可横滚：${JSON.stringify(narrow.scroll)}`,
);
await page375.screenshot({ path: resolve(HERE, "cg-provkeys-375x812.png"), fullPage: false });

const out = { ok: fails.length === 0, fails, url: page.url(), read, narrow };
writeFileSync(resolve(HERE, "readout-2-1-provkeys.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
