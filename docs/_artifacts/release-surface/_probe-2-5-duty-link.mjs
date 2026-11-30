// 2.5 探针：值班台「去上线」链节 → 发布面定位到该员工
// 用法：node docs/_artifacts/release-surface/_probe-2-5-duty-link.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const require = createRequire(resolve(REPO, "web/package.json"));
const { chromium } = require("playwright");

const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const KNOWN_SHELL_404 = [
  "/api/shared-metrics/consent",
  "/api/status",
  "/dashboard-plugins/hermes-achievements/dist/",
  "/dashboard-plugins/kanban/dist/",
];

const fails = [];
const push = (cond, msg) => { if (!cond) fails.push(msg); };

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  storageState: STATE,
});
const page = await ctx.newPage();
const nonOk = [];
page.on("response", (res) => {
  const s = res.status();
  const u = new URL(res.url());
  if (s < 400) return;
  if (KNOWN_SHELL_404.some((k) => u.pathname.startsWith(k))) return;
  nonOk.push({ url: u.pathname + u.search, status: s });
});

await page.goto(`${BASE}/overview`, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForSelector('[data-testid="ov6-kpi-employees"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(2500);

const link = page.locator('[data-testid="ov5-chain-release"]');
const none = page.locator('[data-testid="ov5-chain-release-go"]');
const hasLink = (await link.count()) > 0;
const hasNone = (await none.count()) > 0;
const linkBox = hasLink
  ? await link.first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: (el.textContent ?? "").trim(),
        href: el.getAttribute("href") ?? "",
        employeeId: el.getAttribute("data-employee-id") ?? "",
        title: el.getAttribute("title") ?? "",
        visible: Boolean(el.offsetParent) && r.width > 0,
      };
    })
  : null;

push(hasLink, "值班台发布块没有链节");

if (hasLink && linkBox) {
  push(linkBox.text.includes("去上线") || linkBox.title.includes("去上线"), `链节缺动作词「去上线」，实测 text=${linkBox.text} title=${linkBox.title}`);
  push(!linkBox.text.includes("查看发布"), "链节文案仍含含糊词「查看发布」");
  push(/employeeId=[^&]+/.test(linkBox.href), "链节 href 未携带 employeeId");
  push(/action=lifecycle/.test(linkBox.href), "链节 href 未携带 action=lifecycle");
  push(linkBox.employeeId.startsWith("emp_"), "data-employee-id 不是员工 id");

  await page.screenshot({ path: resolve(HERE, "release-2-5-duty.png"), fullPage: false });

  await link.first().click();
  await page.waitForSelector('[data-testid="apr5-release-surface"]', { timeout: 20000 });
  await page.waitForTimeout(1500);

  const after = await page.evaluate(() => ({
    url: location.pathname + location.search,
    title: document.querySelector('[data-testid="apr5-release-title"]')?.textContent?.trim() ?? "",
    pickedLifecycle: document
      .querySelector('[data-testid="apr5-release-action-lifecycle"]')
      ?.getAttribute("data-picked") ?? null,
    pickedAccess:
      document.querySelector('[data-testid="apr5-release-action-access"]')
        ?.getAttribute("data-picked") ?? null,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));

  push(after.url.includes("view=release"), `跳转后不是发布面：${after.url}`);
  push(after.url.includes(`employeeId=${linkBox.employeeId}`), `跳转后丢失员工上下文：${after.url}`);
  push(after.url.includes("action=lifecycle"), `跳转后丢失动作上下文：${after.url}`);
  push(after.title.includes(" · "), `标题未带员工：${after.title}`);
  push(after.pickedLifecycle === "1", "lifecycle 动作未标记 data-picked");
  push(after.pickedAccess === null, "access 动作不应被标记 data-picked");
  push(after.scrollW <= after.innerW + 1, `页面横向溢出 ${after.scrollW}/${after.innerW}`);
  await page.screenshot({ path: resolve(HERE, "release-2-5-after.png"), fullPage: false });

  const out = {
    ok: fails.length === 0,
    fails,
    duty: { hasLink, hasNone, link: linkBox },
    after,
    nonOk,
  };
  writeFileSync(resolve(HERE, "readout-2-5.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} else {
  const out = { ok: fails.length === 0, fails, duty: { hasLink, hasNone, link: null }, nonOk };
  writeFileSync(resolve(HERE, "readout-2-5.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

await browser.close();
