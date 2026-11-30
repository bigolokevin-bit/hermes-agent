// 3.3 发送门 / 熔断 / 最近拦截：live（真读口，三段都不存在）+ synthetic（给 send_gate
// 看声明是否让位）。两档视口，记录三块 data-state、声明文案、恒为 0 计数是否上屏、宽度。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = "http://127.0.0.1:9122";
const URL_ = `${BASE}/capabilities?tab=channels`;

const fails = [];
const push = (ok, msg) => { if (!ok) fails.push(msg); };

async function read(page) {
  return page.evaluate(() => {
    const grab = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (grab(id)?.textContent ?? "").trim();
    const gateIds = ["cap-send-gate", "cap-breaker", "cap-recent-blocks"];
    const blocks = {};
    for (const id of gateIds) {
      const el = grab(id);
      blocks[id] = el ? { state: el.getAttribute("data-state"), tag: txt(`${id}-tag`), detail: txt(`${id}-detail`), port: txt(`${id}-port`), needs: txt(`${id}-needs`) } : null;
    }
    return {
      blocks,
      tableState: document.querySelector('[data-testid="cap-blocks-table"]')?.getAttribute("data-state") ?? null,
      sendGateRows: document.querySelectorAll('[data-testid^="cap-send-gate-row-"]').length,
      blockRows: document.querySelectorAll('[data-testid^="cap-block-row-"]').length,
      zeroCountShown: /拦截\s*0\s*次/.test(document.body.textContent || ""),
      promiseWords: ["即将支持", "后续版本"].filter((w) => (document.body.textContent || "").includes(w)),
      docW: document.documentElement.scrollWidth,
      docH: document.documentElement.scrollHeight,
      innerW: window.innerWidth,
      oob: [...document.querySelectorAll('[data-testid^="cap-send-gate"], [data-testid^="cap-breaker"], [data-testid^="cap-recent-blocks"]')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length,
    };
  });
}

const browser = await chromium.launch({ channel: "chrome" });
const out = { url: URL_, legs: {} };

for (const [name, vp] of [["live-1440x900", { width: 1440, height: 900 }], ["live-375x812", { width: 375, height: 812 }]]) {
  const ctx = await browser.newContext({ storageState: STATE, viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 500, isMobile: vp.width < 500 });
  const page = await ctx.newPage();
  await page.goto(URL_, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-send-gate"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(4000);
  const r = await read(page);
  await page.screenshot({ path: `docs/_artifacts/capabilities-gates/cg-gates-${name}.png` });
  out.legs[name] = r;
  for (const id of ["cap-send-gate", "cap-breaker", "cap-recent-blocks"]) {
    push(r.blocks[id]?.state === "missing", `${name} ${id} state=${r.blocks[id]?.state}`);
    push((r.blocks[id]?.port ?? "").includes("/api/"), `${name} ${id} 缺读口未点名`);
    push((r.blocks[id]?.needs ?? "").length > 10, `${name} ${id} 缺字段形状`);
  }
  push(r.zeroCountShown === false, `${name} 屏上出现恒为 0 的拦截计数`);
  push(r.promiseWords.length === 0, `${name} 出现承诺词 ${r.promiseWords}`);
  push(r.docW <= r.innerW + 1, `${name} 横向溢出 ${r.docW}/${r.innerW}`);
  push(r.oob === 0, `${name} 视口外元素 ${r.oob}`);
  await ctx.close();
}

// synthetic：给 send_gate 真值，发送门声明必须让位；另两块仍在。
{
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.route("**/api/hermes-summary", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.gateway = { ...(body.gateway ?? {}), send_gate: { passed: 42, blocked: 3, timeout_fallback: 1, admin_override_enabled: false } };
    await route.fulfill({ response: res, body: JSON.stringify(body) });
  });
  await page.goto(URL_, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-send-gate-table"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2000);
  const r = await read(page);
  await page.screenshot({ path: "docs/_artifacts/capabilities-gates/cg-gates-synthetic.png" });
  out.legs["synthetic-send-gate"] = r;
  push(r.blocks["cap-send-gate"]?.state === "provided" && (r.blocks["cap-send-gate"]?.port ?? "") === "", "synthetic 发送门声明未让位");
  push(r.sendGateRows >= 3, `synthetic 发送门真值行 ${r.sendGateRows}`);
  push(r.blocks["cap-breaker"]?.state === "missing", "synthetic 熔断声明被牵连");
  push(r.blocks["cap-recent-blocks"]?.state === "missing", "synthetic 拦截台账声明被牵连");
  await ctx.close();
}

await browser.close();
out.ok = fails.length === 0;
out.fails = fails;
console.log(JSON.stringify(out, null, 2));
