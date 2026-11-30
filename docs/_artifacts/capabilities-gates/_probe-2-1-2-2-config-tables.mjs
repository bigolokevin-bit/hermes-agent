// console-capabilities-gates 2.1 + 2.2 —— 设置页三块实机腿（Provider 密钥表 / 检查点策略表 / 最近轮换声明）。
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
    checkpoint: (() => {
      const node = q("set5-checkpoint");
      const scroll = q("set5-checkpoint-scroll");
      const rows = [...document.querySelectorAll('[data-testid^="set5-checkpoint-row-"]')].map((tr) => ({
        id: tr.getAttribute("data-testid"),
        label: tr.querySelector("td")?.textContent?.trim() ?? null,
        value: tr.querySelectorAll("td")[1]?.textContent?.trim() ?? null,
        field: tr.querySelectorAll("td")[2]?.textContent?.trim() ?? null,
      }));
      return {
        phase: node?.getAttribute("data-phase") ?? null,
        title: txt("set5-checkpoint-title"),
        absent: txt("set5-checkpoint-absent"),
        failed: txt("set5-checkpoint-failed"),
        rows,
        rowCount: rows.length,
        scroll: scroll ? { clientW: scroll.clientWidth, scrollW: scroll.scrollWidth, overflowX: getComputedStyle(scroll).overflowX } : null,
      };
    })(),
    rotation: (() => {
      const node = q("set5-rotation");
      return {
        state: node?.getAttribute("data-state") ?? null,
        declaration: txt("set5-rotation-declaration"),
        notice: txt("set5-rotation-notice"),
        tables: document.querySelectorAll('[data-testid="set5-rotation"] table').length,
      };
    })(),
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
// 2.2：检查点表读真值（本环境 checkpoints 有值）→ 七行且值/字段都非空；最近轮换只出声明、零表。
push(read.checkpoint.phase === "ready", `检查点表未就绪：${read.checkpoint.phase}`);
push(read.checkpoint.rowCount === 7, `检查点行数不是 7：${read.checkpoint.rowCount}`);
for (const row of read.checkpoint.rows) {
  push(!!row.value && row.value !== "", `${row.id} 值为空`);
  push(/^checkpoints\./.test(row.field ?? ""), `${row.id} 来源字段不是 checkpoints.*：${row.field}`);
}
push(read.rotation.state === "absent", `最近轮换块状态不是 absent：${read.rotation.state}`);
push(/上游没有密钥轮换记录读口/.test(read.rotation.declaration ?? ""), "最近轮换缺块级声明");
push(/因此本页不提供轮换历史/.test(read.rotation.notice ?? ""), "最近轮换缺「不提供轮换历史」句");
push(read.rotation.tables === 0, `最近轮换下出现了表：${read.rotation.tables}`);
push(read.docWidth <= read.innerWidth + 1, `页面横向溢出：doc ${read.docWidth} > ${read.innerWidth}`);
push(read.bodyWidth <= read.innerWidth + 1, `body 横向溢出：${read.bodyWidth} > ${read.innerWidth}`);

await page.screenshot({ path: resolve(HERE, "cg-settings-tables-1440x900.png"), fullPage: false });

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
    checkpoint: (() => {
      const node = q("set5-checkpoint");
      const scroll = q("set5-checkpoint-scroll");
      return {
        phase: node?.getAttribute("data-phase") ?? null,
        rowCount: document.querySelectorAll('[data-testid^="set5-checkpoint-row-"]').length,
        scroll: scroll ? { clientW: scroll.clientWidth, scrollW: scroll.scrollWidth, overflowX: getComputedStyle(scroll).overflowX } : null,
      };
    })(),
    rotationTables: document.querySelectorAll('[data-testid="set5-rotation"] table').length,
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
push(narrow.checkpoint.phase === "ready", `375 检查点表未就绪：${narrow.checkpoint.phase}`);
push(
  !!narrow.checkpoint.scroll && ["auto", "scroll"].includes(narrow.checkpoint.scroll.overflowX ?? ""),
  `375 检查点表容器不可横滚：${JSON.stringify(narrow.checkpoint.scroll)}`,
);
push(narrow.rotationTables === 0, `375 最近轮换下出现了表：${narrow.rotationTables}`);
await page375.screenshot({ path: resolve(HERE, "cg-settings-tables-375x812.png"), fullPage: false });

const out = { ok: fails.length === 0, fails, url: page.url(), read, narrow };
writeFileSync(resolve(HERE, "readout-2-1-provkeys.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
