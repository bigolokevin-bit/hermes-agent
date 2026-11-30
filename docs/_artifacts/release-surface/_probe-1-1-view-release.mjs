// console-release-surface 1.1：深链 `?view=release` 的实机读数（1440×900）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const OUT = resolve(HERE);

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  storageState: state,
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
// 外壳级既知 404（workbench-ia 4.1 已登记，与本页无关）：不算本页非 2xx。
const KNOWN_SHELL_404 = new Set([
  "/api/shared-metrics/consent",
  "/api/status",
  "/dashboard-plugins/hermes-achievements/dist/style.css",
  "/dashboard-plugins/hermes-achievements/dist/index.js",
  "/dashboard-plugins/kanban/dist/style.css",
  "/dashboard-plugins/kanban/dist/index.js",
]);
const bad = [];
const known = [];
page.on("response", (r) => {
  if (r.status() < 400) return;
  const path = new URL(r.url()).pathname;
  (KNOWN_SHELL_404.has(path) ? known : bad).push(`${r.status()} ${path}`);
});

await page.goto(`${BASE}/approvals?tab=pending&view=release`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-release-surface"]', { timeout: 30000, state: "attached" });
await page.waitForTimeout(1200);
await page.evaluate(() => {
  document.querySelector('[data-testid="apr5-release-surface"]')?.scrollIntoView({ block: "start" });
});
await page.waitForTimeout(300);

const read = await page.evaluate(() => {
  const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
  const txt = (id) => (pick(id)?.textContent || "").trim();
  const actions = ["lifecycle", "access", "live-config", "decision"].map((k) => ({
    key: k,
    href: pick(`apr5-release-action-${k}`)?.querySelector("a")?.getAttribute("href") ?? null,
    port: txt(`apr5-release-port-${k}`),
    visible: !!pick(`apr5-release-action-${k}`)?.getBoundingClientRect().height,
  }));
  const gaps = ["history", "rollback", "channel"].map((k) => ({ key: k, text: txt(`apr5-release-gap-${k}`) }));
  return {
    title: txt("apr5-release-title"),
    sub: txt("apr5-release-sub"),
    back: pick("apr5-release-back")?.getAttribute("href") ?? null,
    hasPending: !!pick("apr5-page-pending"),
    hasRelease: !!pick("apr5-release-surface"),
    actions,
    gaps,
    noFixtures: txt("apr5-release-no-fixtures"),
    gateCard: { present: !!pick("apr5-release-card"), foot: txt("apr5-release-missing") },
    page: {
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      bodyH: document.body.scrollHeight,
    },
  };
});

await page.screenshot({ path: resolve(OUT, "release-1440-view-release.png") });

const fails = [];
if (!read.hasRelease) fails.push("上线面不在");
if (read.hasPending) fails.push("深链仍渲染待处理队列");
if (read.title !== "对外上线") fails.push(`标题是「${read.title}」`);
if (!read.sub.includes("不是待处理队列")) fails.push("副行没有与队列区分");
if (read.back !== "/approvals?tab=pending") fails.push(`返回链接是 ${read.back}`);
for (const a of read.actions) {
  if (!a.href) fails.push(`动作 ${a.key} 没有链接`);
  if (!a.port.includes("写口已实测")) fails.push(`动作 ${a.key} 没标写口已实测`);
  if (!a.visible) fails.push(`动作 ${a.key} 不可见`);
}
const gapText = read.gaps.map((g) => g.text);
if (!gapText[0].includes("缺读口")) fails.push("上线记录未点名缺读口");
if (!gapText[1].includes("缺写口")) fails.push("回滚未点名缺写口");
if (!gapText[2].includes("缺读口也缺写口")) fails.push("通道绑定未点名双缺");
if (!read.gateCard.present || !read.gateCard.foot.includes("缺读口")) fails.push("配置发布审批卡未声明缺读口");
if (read.page.scrollW > read.page.innerW + 1) fails.push(`页面横向溢出 ${read.page.scrollW}`);
if (bad.length) fails.push(`页面非 2xx：${bad.join(" , ")}`);

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, read, non2xx: bad, knownShell404: known };
writeFileSync(resolve(OUT, "readout-1-1.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, title: read.title, back: read.back, hasPending: read.hasPending, actions: read.actions.map((a) => a.key), page: read.page, non2xx: bad }, null, 2));
