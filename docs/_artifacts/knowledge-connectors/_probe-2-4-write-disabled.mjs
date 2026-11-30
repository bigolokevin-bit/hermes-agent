// knowledge-connectors 2.4：写操作未接通 -> 按钮禁用 + 原因可见，点击不发请求。
// 两腿：live（不拦，读口 404 ⇒ 缺读口态）/ ready（route 合成一行连接器）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const OUT = resolve(HERE);
const LABELS = ["新建连接器", "测试连接", "同步"];

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

for (const mode of ["live", "ready"]) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  let writeRequests = 0;
  page.on("request", (req) => {
    const m = req.method();
    if (m !== "GET" && m !== "HEAD" && req.url().includes("/agent-api/")) writeRequests += 1;
  });
  if (mode === "ready") {
    await page.route("**/agent-api/api/knowledge/sources**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [{ sourceId: "src_probe", name: "工单系统接口", owner: "王芳", enabled: true, status: "active" }],
          asOf: new Date().toISOString(),
        }),
      }),
    );
    await page.route("**/agent-api/api/knowledge/ingest-status**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], asOf: new Date().toISOString() }) }),
    );
  }
  await page.goto(`${BASE}/knowledge?tab=ingest`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="knv-connector-actions"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(2000);

  const read = await page.evaluate((labels) => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const buttons = labels.map((label) => {
      const el = q(`knv-connector-action-${label}`);
      return {
        label,
        present: !!el,
        disabled: el ? el.hasAttribute("disabled") : null,
        ariaDisabled: el?.getAttribute("aria-disabled") ?? null,
        title: el?.getAttribute("title") ?? "",
        right: el ? Math.round(el.getBoundingClientRect().right) : 0,
      };
    });
    const note = q("knv-connector-actions-note");
    const opsCells = [...document.querySelectorAll('[data-testid$="-ops-src_probe"]')].map((el) => ({
      text: (el.textContent || "").trim(),
      buttons: el.querySelectorAll("button").length,
    }));
    const card = q("knw5-ingest-tasks");
    return {
      buttons,
      note: { present: !!note, text: (note?.textContent || "").trim() },
      opsCells,
      card: { state: card?.getAttribute("data-state") ?? null, len: card?.getAttribute("data-len") ?? null },
      page: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  }, LABELS);

  const beforeClicks = writeRequests;
  for (const label of LABELS) {
    const loc = page.getByTestId(`knv-connector-action-${label}`);
    if (await loc.count()) await loc.click({ force: true }).catch(() => {});
  }
  await page.waitForTimeout(400);
  read.writeRequests = writeRequests;
  read.writeRequestsBeforeClicks = beforeClicks;

  await page.locator('[data-testid="knv-sources-connectors"]').scrollIntoViewIfNeeded().catch(() => {});
  const box = await page.locator('[data-testid="knv-sources-connectors"]').boundingBox().catch(() => null);
  if (box) {
    await page.setViewportSize({ width: 1440, height: Math.min(2000, Math.round(box.height) + 600) });
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: resolve(OUT, `kn-connectors-2-4-${mode}.png`) });
  await page.setViewportSize({ width: 1440, height: 900 });

  const f = [];
  for (const b of read.buttons) {
    if (!b.present) f.push(`${mode}: 缺按钮 ${b.label}`);
    else {
      if (b.disabled !== true) f.push(`${mode}: ${b.label} 未禁用`);
      if (b.ariaDisabled !== "true") f.push(`${mode}: ${b.label} aria-disabled=${b.ariaDisabled}`);
      if (!b.title.includes("写操作未接通")) f.push(`${mode}: ${b.label} 缺原因 title`);
      if (b.right > 1440 + 1) f.push(`${mode}: ${b.label} 越界 ${b.right}`);
    }
  }
  if (!read.note.present || !read.note.text.includes("写操作未接通")) f.push(`${mode}: 缺「写操作未接通」说明`);
  if (read.writeRequests > 0) f.push(`${mode}: 点了禁用按钮仍发出 ${read.writeRequests} 个写请求`);
  if (read.page.scrollW > read.page.innerW + 1) f.push(`${mode}: 页面横向溢出`);
  if (mode === "ready") {
    if (read.opsCells.length !== 1) f.push(`ready: 操作列单元格数 ${read.opsCells.length}`);
    else if (read.opsCells[0].text !== "未接通") f.push(`ready: 操作列写「${read.opsCells[0].text}」`);
    if (read.opsCells[0]?.buttons) f.push("ready: 操作列仍有可点按钮");
  }
  for (const item of f) fails.push(item);
  reads[mode] = read;
  await ctx.close();
}

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, reads };
writeFileSync(resolve(OUT, "readout-2-4-write-disabled.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, brief: Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, { card: v.card, note: v.note.text.slice(0, 30), ops: v.opsCells, writes: v.writeRequests, page: v.page }])) }, null, 2));
