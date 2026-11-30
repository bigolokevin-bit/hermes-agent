// 4.2 逐块点入验收：从摘要轨每个入口/四门 chips 真点击，落到对应分区，
// 并核对被移除的 13 类块在分区页确有承载。
// 用法：node docs/_artifacts/workbench-ia/_walk-4-2.mjs
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASE = "http://127.0.0.1:9122";
const EMP = "emp_86A81CE8FF6F42E187BCF2B540";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const entries = [
  { key: "card-id", kind: "card", id: "id", label: "去配置 →", expectZone: "capability", anchor: '[data-testid="edcfg-cap"]' },
  { key: "card-budget", kind: "card", id: "budget", label: "成本 →", expectZone: "usage", anchor: '[data-testid="ed5-zone-runs-wrap"]' },
  { key: "card-cap", kind: "card", id: "cap", label: "能力 →", expectZone: "capability", anchor: '[data-testid="edcfg-cap"]' },
  { key: "card-recentRuns", kind: "card", id: "recentRuns", label: "看全部 →", expectZone: "runs", anchor: '[data-testid="ed5-zone-runs-wrap"]' },
  { key: "gate-V1", kind: "gate", id: "V1", expectZone: "permission", anchor: '[data-testid="edcfg-perm"]' },
  { key: "gate-V2", kind: "gate", id: "V2", expectZone: "permission", anchor: '[data-testid="edcfg-perm"]' },
  { key: "gate-V3", kind: "gate", id: "V3", expectZone: "permission", anchor: '[data-testid="edcfg-perm"]' },
  { key: "gate-V6", kind: "gate", id: "V6", expectZone: "approvals", anchor: '[data-testid="ed5-approvals"],[data-testid="ed5-approvals-empty"]' },
];

// 被移除的 13 类块 → 应在哪个分区找到什么
const removed = [
  { block: "facts", where: "config/identity", url: `?zone=config`, anchors: ['[data-testid="edcfg-rail"]', '[data-testid="edcfg-id"]'] },
  { block: "comms", where: "config/permission（通信授予 + 权限清单）", url: `?zone=permission`, anchors: ['[data-testid="edcfg-perm"]'] },
  { block: "skills", where: "config/capability", url: `?zone=capability`, anchors: ['[data-testid="edcfg-cap"]'] },
  { block: "tools", where: "config/tools（左栏逐节点入）", url: `?zone=config`, anchors: ['[data-testid="edcfg-tools"]'], nav: "工具与 MCP", navAnchor: '[data-testid="edcfg-tools"]' },
  // 这一节的承载是「本员工可访问的知识范围」卡（edcfg-knowledge-scopes）；
  // 平台知识分区/文档两块实测落 denied 态（edcfg-spaces-denied / edcfg-docs-denied），一并记录。
  { block: "knowledge", where: "config/knowledge（左栏逐节点入）", url: `?zone=config`, anchors: ['[data-testid="edcfg-knowledge-scopes"]'], nav: "知识与范围", navAnchor: '[data-testid="edcfg-knowledge-scopes"]' },
  { block: "access", where: "config/permission（授予 + 三限）", url: `?zone=permission`, anchors: ['[data-testid="edcfg-perm"]'] },
  { block: "approval", where: "evidence/approvals", url: `?zone=approvals`, anchors: ['[data-testid="ed5-approvals"],[data-testid="ed5-approvals-empty"]'] },
  { block: "versions", where: "config/versions（左栏逐节点入）", url: `?zone=config`, anchors: ['[data-testid="edcfg-vers"]'], nav: "历史版本与对比", navAnchor: '[data-testid="edcfg-vers"]' },
  { block: "changes", where: "evidence/audit", url: `?zone=audit`, anchors: ['[data-testid="ed5-audit"]'] },
  { block: "tasks", where: "tasks 分区", url: `?zone=tasks`, anchors: ['[data-testid="ed5-zone-tasks-loading"],[data-testid="ed5-zone-tasks-error"],[data-testid="ed5-zone-tasks-denied"],[data-testid="ed5-zone-tasks-empty"]'], anyText: ["派给", "任务"] },
  { block: "runs", where: "runs 分区", url: `?zone=runs`, anchors: ['[data-testid="ed5-zone-runs-wrap"]'] },
  // steps：运行分区只到行列表；点一行会 SPA 落到全局 /runs?run=<ref>，步骤/事件时间线在那里
  { block: "steps", where: "runs 分区行 → 全局运行详情 /runs?run=<ref>", url: `?zone=runs`, anchors: ['[data-testid="ed5-zone-runs-row"]'], drill: "runRow" },
  // events：事件类内容归审计列表行；run 详情另有事件时间线（上一条已覆盖）
  { block: "events", where: "evidence/audit（审计列表行）", url: `?zone=audit`, anchors: ['[data-testid="ed5-zone-audit-row"]'] },
];

const fails = [];
const fail = (m) => fails.push(m);

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  storageState: STATE,
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
const consoleErrors = [];
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });

async function waitWorkbench() {
  await page.goto(`${BASE}/employees/${EMP}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector('[data-testid="ed5-workbench-stats"]', { timeout: 30000 });
  await page.waitForSelector('[data-testid="ed5-workbench-rail"]', { timeout: 30000 });
  await page.waitForTimeout(1200);
}

const clicks = [];
for (const e of entries) {
  await waitWorkbench();
  let sel, href = null, labelText = null;
  if (e.kind === "card") {
    const card = page.locator(`[data-testid="edr-card-${e.id}"]`);
    await card.waitFor({ timeout: 15000 });
    // 桌面 default 全展开：卡体里应有链接
    const body = page.locator(`[data-testid="edr-body-${e.id}"]`);
    if (!(await body.count())) {
      await page.locator(`[data-testid="edr-toggle-${e.id}"]`).click();
      await page.waitForTimeout(250);
    }
    const a = card.locator("a").first();
    href = await a.getAttribute("href");
    labelText = ((await a.textContent()) || "").trim();
    sel = a;
  } else {
    sel = page.locator(`[data-testid="ed5-gate-${e.id}"]`);
    await sel.waitFor({ timeout: 15000 });
    href = await sel.getAttribute("href");
    labelText = ((await sel.textContent()) || "").trim();
  }
  await sel.scrollIntoViewIfNeeded();
  await sel.click({ timeout: 15000 });
  await page.waitForTimeout(900);
  const url = page.url();
  let anchorOk = true;
  try {
    await page.waitForSelector(e.anchor, { timeout: 20000 });
  } catch {
    anchorOk = false;
  }
  const zoneOk = url.includes(`zone=${e.expectZone}`);
  if (!zoneOk) fail(`${e.key}: 落点 zone 不符 → ${url}`);
  if (!anchorOk) fail(`${e.key}: 未出现分区锚 ${e.anchor}`);
  clicks.push({ key: e.key, label: labelText, href, url: url.replace(BASE, ""), zoneOk, anchorOk });
}

const seen = [];
for (const r of removed) {
  await page.goto(`${BASE}/employees/${EMP}${r.url}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(1600);
  const url = page.url().replace(BASE, "");
  const hits = {};
  for (const a of r.anchors) {
    hits[a] = (await page.locator(a).count()) > 0;
  }
  const matched = Object.entries(hits).filter(([, v]) => v).map(([k]) => k);
  let direct = Object.values(hits).some(Boolean);
  let viaNav = null;
  if (!direct && r.nav) {
    // 配置区左栏逐节：点 nav 项再核锚
    const btn = page.getByRole("button", { name: r.nav }).first();
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(900);
      viaNav = (await page.locator(r.navAnchor).count()) > 0;
    }
  }
  let drill = null;
  if (r.drill === "runRow" && direct) {
    // 点第二条运行行（首条可能仍在运行、详情字段较少）
    const rows = page.locator('[data-testid="ed5-zone-runs-row"]');
    const n = await rows.count();
    if (n === 0) {
      drill = { ok: false, reason: "无运行行可点" };
    } else {
      await rows.nth(Math.min(1, n - 1)).click();
      await page.waitForTimeout(2200);
      const u = page.url();
      const body = await page.locator("body").innerText();
      drill = {
        url: u.replace(BASE, ""),
        runsDetail: u.includes("/runs?run="),
        hasTimeline: body.includes("事件时间线"),
        hasSteps: body.includes("步骤"),
      };
      drill.ok = drill.runsDetail && drill.hasTimeline && drill.hasSteps;
      if (!drill.ok) fail(`removed steps: 点运行行未到 /runs?run= 或详情无事件时间线/步骤（${JSON.stringify(drill)}）`);
    }
  }
  if (r.block === "knowledge") {
    // 记录平台分区/文档两块的态（denied 是上游没接，不是本页缺块）
    drill = {
      spacesDenied: (await page.locator('[data-testid="edcfg-spaces-denied"]').count()) > 0,
      docsDenied: (await page.locator('[data-testid="edcfg-docs-denied"]').count()) > 0,
      scopesText: (await page.locator("body").innerText()).includes("本员工可访问的知识范围"),
    };
    drill.ok = drill.scopesText;
    if (!drill.ok) fail("removed knowledge: 未出现「本员工可访问的知识范围」卡");
  }
  const ok = (direct || viaNav === true) && (!r.drill || drill?.ok === true);
  if (!ok && !r.drill) fail(`removed ${r.block}: ${r.where} 未找到（直接锚 ${JSON.stringify(hits)} viaNav=${viaNav}）`);
  seen.push({ block: r.block, where: r.where, url, directAnchors: hits, matched, viaNav, drill, ok });
}

const readout = {
  generatedAt: new Date().toISOString(),
  emp: EMP,
  shots: { clicks: clicks.length, removed: seen.length },
  clicks,
  removed: seen,
  consoleErrors,
  fails,
  ok: fails.length === 0,
};
writeFileSync(resolve(HERE, "readout-4-2.json"), JSON.stringify(readout, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: readout.ok, fails, clicks: clicks.map((c) => `${c.key}:${c.url}`), removed: seen.map((s) => `${s.block}:${s.ok}`) }, null, 2));
