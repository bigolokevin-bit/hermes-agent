// 3.2：不一致分支与两个读取时刻。live 腿走真读口；synthetic 腿用 route 造
// 两种不一致（明细多出平台 / 目录虚报 connected），只证渲染，不改成品数据。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const fails = [];
const out = { ok: false, fails, viewports: {}, legs: {} };

function read(page) {
  return page.evaluate(() => {
    const t = (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "").trim();
    const a = (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-authority") ?? null;
    const attr = (id, name) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute(name) ?? null;
    const doc = document.documentElement;
    return {
      authority: a("cap-channel-source"),
      conflicts: attr("cap-channel-source", "data-conflicts"),
      gatewayOnly: attr("cap-channel-source", "data-gateway-only"),
      authorityLine: t("cap-channel-source-authority"),
      gatewayAt: t("cap-channel-source-gateway-at"),
      catalogAt: t("cap-channel-source-catalog-at"),
      conflictIds: [...document.querySelectorAll('[data-testid^="cap-channel-conflict-"]')].map((el) => el.getAttribute("data-testid")),
      conflictText: t(document.querySelector('[data-testid^="cap-channel-conflict-"]')?.getAttribute("data-testid") ?? ""),
      notInCatalog: [...document.querySelectorAll('[data-testid^="cap-channel-notincatalog-"]')].map((el) => el.getAttribute("data-testid")),
      connectableCount: t("cap-channel-connectable-count"),
      mergedUnknown: /状态未知/.test(t("cap-channel-conflicts")),
      docScrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
}

const browser = await chromium.launch({ channel: "chrome" });

// —— live 腿（真读口）
{
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:9122/capabilities?tab=channels", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-channel-source"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(2500);
  out.legs.live = await read(page);
  await page.screenshot({ path: resolve(HERE, "cg-channels-3-2-live.png") });
  if (out.legs.live.authority !== "gateway") fails.push("live：判定权未标 gateway");
  if (!out.legs.live.authorityLine.includes("以连接明细为准")) fails.push("live：缺「以连接明细为准」");
  if (!/0\d\/\d{2} \d{2}:\d{2}|上游未提供采集时刻/.test(out.legs.live.gatewayAt)) fails.push(`live：明细时刻异常 ${out.legs.live.gatewayAt}`);
  if (!out.legs.live.catalogAt.includes("读取时刻，不是上游生成时刻")) fails.push("live：目录缺「读取时刻」标注");
  if (out.legs.live.docScrollWidth > out.legs.live.innerWidth + 1) fails.push("live：横向溢出");
  await ctx.close();
}

// —— synthetic 腿（造两种不一致）
{
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.route("**/agent-api/api/hermes-summary**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ gateway: { updated_at: "2026-12-01T02:30:00Z", platforms: { feishu: { state: "connected" }, slack_probe: { state: "connected" } } } }) }),
  );
  await page.route("**/api/hermes-summary**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ gateway: { updated_at: "2026-12-01T02:30:00Z", platforms: { feishu: { state: "connected" }, slack_probe: { state: "connected" } } } }) }),
  );
  await page.route("**/agent-api/api/messaging/platforms**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ platforms: [{ id: "feishu", name: "飞书", state: "connected" }, { id: "telegram", name: "Telegram", state: "connected" }] }) }),
  );
  await page.route("**/api/messaging/platforms**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ platforms: [{ id: "feishu", name: "飞书", state: "connected" }, { id: "telegram", name: "Telegram", state: "connected" }] }) }),
  );
  await page.goto("http://127.0.0.1:9122/capabilities?tab=channels", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-channel-source"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(2500);
  out.legs.synthetic = await read(page);
  await page.evaluate(() => document.querySelector('[data-testid="cap-channel-source"]')?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(HERE, "cg-channels-3-2-conflict.png") });
  const s = out.legs.synthetic;
  if (s.conflicts !== "1") fails.push(`synthetic：冲突数应为 1，实为 ${s.conflicts}`);
  if (s.gatewayOnly !== "1") fails.push(`synthetic：目录未收录数应为 1，实为 ${s.gatewayOnly}`);
  if (!s.conflictText.includes("目录说 connected，明细未上报连接")) fails.push("synthetic：缺目录虚报的专属文案");
  if (!s.conflictText.includes("以明细为准")) fails.push("synthetic：冲突文案未写「以明细为准」");
  if (s.notInCatalog.length !== 1) fails.push(`synthetic：目录未收录标注数应为 1，实为 ${s.notInCatalog.length}`);
  if (s.mergedUnknown) fails.push("synthetic：冲突块出现合并文案「状态未知」");
  if (s.docScrollWidth > s.innerWidth + 1) fails.push("synthetic：横向溢出");
  await ctx.close();
}

await browser.close();
out.ok = fails.length === 0;
console.log(JSON.stringify(out, null, 2));
