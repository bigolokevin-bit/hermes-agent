// 3.1 显示格式实机取证：矩阵/运行两条读口喂「真回包形状的合成值」，验四列渲染格式。
// 注意：注入值是合成数（本租户近 7 天窗口真空集，拿不到 84/85 这种样本），
// 只用于验证**显示格式**；真读数取证见 readout-truth.json（FORCE=0 那一跑）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

// 先取第一行 employeeId（列表读口是真的），再用它拼注入值。
await page.goto(`${BASE}/employees`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid^="emp-model-"]', { timeout: 30000 });
const empId = await page.evaluate(
  () =>
    document
      .querySelector('[data-testid^="emp-model-"]')
      ?.getAttribute("data-testid")
      ?.replace("emp-model-", "") ?? "",
);

const runs = [
  ...Array.from({ length: 84 }, () => ({ employeeId: empId, status: "completed" })),
  { employeeId: empId, status: "failed" },
  { employeeId: empId, status: "completed", costUsd: 0.011498, startedAt: new Date().toISOString() },
];
await page.route("**/agent-api/api/matrix", (r) =>
  r.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      items: [
        {
          employeeId: empId,
          skillRefs: [],
          skillCount: 3,
          budget: { dailyTokens: 2000000, monthlyCostUsd: 100, perRunMaxUsd: 1 },
        },
      ],
      asOf: new Date().toISOString(),
      nextCursor: null,
    }),
  }),
);
await page.route("**/agent-api/api/runs?**", (r) =>
  r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: runs }) }),
);

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid^="emp-model-"]', { timeout: 30000 });
await page.waitForTimeout(2500);

const out = await page.evaluate((id) => {
  const t = (k) => {
    const el = document.querySelector(`[data-testid="${k}"]`);
    return el ? { text: (el.textContent || "").trim(), title: el.getAttribute("title") || "" } : null;
  };
  return {
    employeeId: id,
    skills: t(`emp-skills-${id}`),
    skillCount: t(`emp-skill-count-${id}`),
    cost: t(`emp-cost-${id}`),
    runs: t(`emp-runs-${id}`),
    rate: t(`emp-rate-${id}`),
  };
}, empId);

await page.screenshot({ path: resolve(HERE, "list-1440-truthformat.png") });
writeFileSync(resolve(HERE, "readout-truthformat.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
