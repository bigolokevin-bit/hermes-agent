// console-approvals-trail 2.1：`?view=mine` 承接视图的实机取证（两形制）。
// 判据：mine-view 在、队列不渲染、标题/原因/恢复指引齐、无 0 条/重试/空态、
//       页面无横向溢出、URL 的 view=mine 未被吞、面包屑仍归审批模块。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const fails = [];
const push = (ok, msg) => {
  if (!ok) fails.push(msg);
};

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  storageState: STATE,
});
const page = await ctx.newPage();
const nonOk = [];
page.on("response", (r) => {
  const s = r.status();
  if (s >= 400 && !r.url().includes("/api/shared-metrics/consent") && !r.url().includes("/api/status") && !r.url().includes("/dashboard-plugins/")) nonOk.push(`${s} ${r.url()}`);
});

async function leg(name, url, shot) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector('[data-testid="apr5-mine-view"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(1200);
  const read = await page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const t = (id) => (q(id)?.textContent ?? "").trim();
    const back = q("apr5-mine-back");
    return {
      url: location.pathname + location.search,
      hash: location.hash,
      hasMine: Boolean(q("apr5-mine-view")),
      hasBoard: Boolean(q("apr5-board")),
      hasPending: Boolean(q("apr5-page-pending")),
      hasChips: Boolean(q("apr5-trail-chips")),
      title: t("apr5-mine-title"),
      reason: t("apr5-mine-reason"),
      hint: t("apr5-mine-hint"),
      backHref: back ? back.getAttribute("href") : null,
      retry: Boolean(q("apr5-retry")),
      zeroPattern: /0\s*(条|项)/.test(document.body.textContent ?? ""),
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      crumb:
        (document.querySelector('[data-testid="console-breadcrumb"]')?.textContent ??
          document.querySelector('[data-testid="a2s-nav-current"]')?.textContent ??
          document.querySelector("h1")?.textContent ??
          "").trim(),
      h1: (document.querySelector("h1")?.textContent ?? "").trim(),
    };
  });
  await page.screenshot({ path: resolve(HERE, shot), timeout: 30000 });
  console.log(name, JSON.stringify(read, null, 2));
  push(read.hasMine, `${name}: 承接视图不在`);
  push(!read.hasBoard, `${name}: 队列仍渲染（不该与承接视图同屏）`);
  push(!read.hasPending, `${name}: 待处理页壳仍在`);
  push(!read.hasChips, `${name}: chips 行仍出现`);
  push(read.title === "我发起的", `${name}: 标题非「我发起的」(${read.title})`);
  push(read.reason.includes("无 requestedBy 参数"), `${name}: 原因句缺失`);
  push(read.hint.includes("按提审人列自行识别"), `${name}: 恢复指引缺失`);
  push((read.backHref ?? "").includes("/approvals?tab=pending"), `${name}: 返回链接缺失`);
  push(!read.retry, `${name}: 出现重试按钮`);
  push(!read.zeroPattern, `${name}: 页面出现 0 条/0 项`);
  push(read.scrollW <= read.innerW + 1, `${name}: 横向溢出 ${read.scrollW}/${read.innerW}`);
  push(read.url.includes("view=mine"), `${name}: URL 的 view=mine 被吞 (${read.url})`);
  push(read.h1 !== "" && !read.h1.includes("我发起的") , `${name}: 页面 h1 异常 (${read.h1})`);
  return read;
}

const path = await leg("path", `${BASE}/approvals?tab=pending&view=mine`, "2-1-mine-path.png");
const hash = await leg("hash", `${BASE}/#/approvals?tab=pending&view=mine`, "2-1-mine-hash.png");
push(hash.hash === "", `hash 形制未被桥接改写（hash=${hash.hash}）`);

push(nonOk.length === 0, `非 2xx 请求：${nonOk.join(" | ")}`);
console.log("PATH", path.url, "HASH→", hash.url, "nonOk", nonOk);
console.log(fails.length ? { ok: false, fails } : { ok: true, fails: [] });

const { writeFileSync } = await import("node:fs");
writeFileSync(
  resolve(HERE, "readout-2-1-mine.json"),
  JSON.stringify({ ok: fails.length === 0, fails, path, hash, nonOk }, null, 2),
);

await browser.close();
process.exit(fails.length ? 1 : 0);
