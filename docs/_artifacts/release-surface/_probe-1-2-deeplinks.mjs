// console-release-surface 1.2：深链两种形制实机取证（hash `#/approvals?...` 与 pathname `/approvals?...`）。
// 判据（总控口径三条）：①上线面在 ②待处理卡不在 ③本页非 2xx 请求数为 0（外壳既知 404 单列白名单）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";

// 外壳自带、与本页无关的既知 404（workbench-ia 4.1 已登记）
const KNOWN_SHELL_404 = [
  "/api/shared-metrics/consent",
  "/api/status",
  "/dashboard-plugins/hermes-achievements/dist/",
  "/dashboard-plugins/kanban/dist/",
];

const FORMS = [
  { key: "path", label: "pathname 形制", url: `${BASE}/approvals?tab=pending&view=release`, shot: "release-1-2-path.png" },
  { key: "hash", label: "hash 形制", url: `${BASE}/#/approvals?tab=pending&view=release`, shot: "release-1-2-hash.png" },
];

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

for (const form of FORMS) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const non2xx = [];
  page.on("response", (res) => {
    const st = res.status();
    if (st < 400) return;
    const u = new URL(res.url());
    if (KNOWN_SHELL_404.some((p) => u.pathname.includes(p))) return;
    non2xx.push({ status: st, path: u.pathname });
  });

  await page.goto(form.url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="apr5-release-surface"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(1200);

  const read = await page.evaluate(() => {
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (pick(id)?.textContent || "").trim();
    return {
      release: !!pick("apr5-release-surface"),
      pending: !!pick("apr5-page-pending"),
      title: txt("apr5-release-title"),
      back: pick("apr5-release-back")?.getAttribute("href") ?? null,
      actions: ["lifecycle", "access", "live-config", "decision"].map((k) => ({
        key: k,
        present: !!pick(`apr5-release-action-${k}`),
        port: txt(`apr5-release-port-${k}`),
      })),
      gaps: ["history", "rollback", "channel"].map((k) => ({ key: k, text: txt(`apr5-release-gap-${k}`) })),
      noFixtures: txt("apr5-release-no-fixtures"),
      landed: `${location.pathname}${location.search}`,
      hash: location.hash,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });

  await page.screenshot({ path: resolve(HERE, form.shot) });
  await ctx.close();

  const f = [];
  if (!read.release) f.push(`${form.key}: 上线面不在`);
  if (read.pending) f.push(`${form.key}: 待处理卡与上线面同屏`);
  if (read.title !== "对外上线") f.push(`${form.key}: 标题=${read.title}`);
  for (const a of read.actions) {
    if (!a.present) f.push(`${form.key}: 动作 ${a.key} 不在`);
    if (!a.port.includes("写口已实测")) f.push(`${form.key}: 动作 ${a.key} 端口行未写「写口已实测」（${a.port}）`);
  }
  for (const g of read.gaps) if (g.text === "") f.push(`${form.key}: 缺口 ${g.key} 文案为空`);
  if (!read.noFixtures.includes("不写示例行")) f.push(`${form.key}: 未声明不写示例行`);
  if (non2xx.length > 0) f.push(`${form.key}: 本页非 2xx ${JSON.stringify(non2xx)}`);
  if (read.scrollW > read.innerW + 1) f.push(`${form.key}: 横向溢出 ${read.scrollW}>${read.innerW}`);
  // hash 形制必须被桥接改写成 pathname + search（不再留 fragment）
  if (form.key === "hash" && read.hash !== "") f.push(`hash: 未被桥接改写（hash=${read.hash}）`);
  if (form.key === "hash" && !read.landed.includes("view=release")) f.push(`hash: 落点未带 view=release（${read.landed}）`);

  for (const item of f) fails.push(item);
  reads[form.key] = { ...read, non2xx, url: form.url };
}

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, reads };
writeFileSync(resolve(HERE, "readout-1-2-deeplinks.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, landed: Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, v.landed])) }, null, 2));
