// 2.6 反例验收：两条都必须真跑、带 before/after 读数与截图（不是只有单测）。
// ① 未过检查执行上线 ⇒ 服务端 409 拒绝，且对客状态不变（before == after）。
// ② 配置回滚失败 ⇒ 界面不得出现「已回滚」字样或成功态；必须明确「当前生效值未变」。
// 用法：node docs/_artifacts/release-surface/_probe-2-6-counterexamples.mjs
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const DRAFT = "emp_217A91BA995044DFBB3E2E940B";   // 草稿：无工位，上线必被拒
const LIVE = "emp_86A81CE8FF6F42E187BCF2B540";     // 在岗：有版本历史，可做配置回滚反例

const KNOWN_SHELL_404 = [
  "/api/shared-metrics/consent",
  "/api/status",
  "/dashboard-plugins/hermes-achievements/dist/",
  "/dashboard-plugins/kanban/dist/",
];

const fails = [];
const push = (cond, msg) => { if (!cond) fails.push(msg); };

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const nonOk = [];
page.on("response", (r) => {
  const u = new URL(r.url());
  if (u.pathname.startsWith("/agent-api/") || u.pathname.startsWith("/api/")) {
    // 腿 A 的 transitions、腿 B 被拦成 409 的 PATCH 都是故意制造的反例，不算「意外非 2xx」
    const deliberate = u.pathname === "/agent-api/api/employee-transitions"
      || (u.pathname === "/agent-api/api/employee" && r.request().method() === "PATCH");
    if (r.status() >= 400 && !deliberate && !KNOWN_SHELL_404.some((p) => u.pathname.startsWith(p))) nonOk.push(`${r.status()} ${u.pathname}${u.search}`);
  }
});

// ── 腿 A：未过检查执行上线 ⇒ 409 + 状态不变 ──────────────────────────────
await page.goto(`${BASE}/approvals?tab=pending&view=release&employeeId=${DRAFT}&action=lifecycle`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-release-precheck"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(2000);
const precheckVerdict = (await page.locator('[data-testid="apr5-release-precheck-verdict"]').textContent())?.trim() ?? "";
const readChecks = () => page.evaluate(() => {
  const keys = ["lifecycle", "version", "workstation", "identity", "approval"];
  return Object.fromEntries(keys.map((k) => {
    const el = document.querySelector(`[data-testid="apr5-release-check-${k}"]`);
    return [k, { state: el?.getAttribute("data-check") ?? null, blocks: el?.getAttribute("data-blocks") ?? null }];
  }));
});
const draftCheck = await readChecks();
await page.screenshot({ path: resolve(HERE, "release-2-6-a-before.png") });

const gate = await page.evaluate(async (emp) => {
  const csrf = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("console_csrf="))?.split("=")[1] ?? "";
  const read = async () => (await (await fetch(`/agent-api/api/employee?id=${encodeURIComponent(emp)}`, { credentials: "include" })).json());
  const before = await read();
  const res = await fetch("/agent-api/api/employee-transitions", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-Console-Write": "1", "X-Console-CSRF": csrf, "Idempotency-Key": `probe-2-6-a-${Date.now()}` },
    body: JSON.stringify({ employeeId: emp, to: "onboarding", reason: "2.6 反例：前置未过仍尝试上线（预期被服务端拒绝）" }),
  });
  const body = await res.json().catch(() => ({}));
  const after = await read();
  const now = new Date();
  const from = new Date(now.getTime() - 7 * 86400_000).toISOString();
  const audit = await (await fetch(
    `/agent-api/api/audit?action=employee.lifecycle.transitioned&resourceId=${encodeURIComponent(emp)}&from=${from}&to=${now.toISOString()}&limit=5`,
    { credentials: "include" },
  )).json();
  return {
    before: before?.lifecycleState ?? null,
    after: after?.lifecycleState ?? null,
    status: res.status,
    code: body?.code ?? body?.detail?.code ?? null,
    message: body?.message ?? body?.detail?.message ?? null,
    auditEvents: Array.isArray(audit?.events) ? audit.events.length : null,
  };
}, DRAFT);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-release-precheck"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1500);
const afterCheck = await readChecks();
await page.screenshot({ path: resolve(HERE, "release-2-6-a-after.png") });

push(precheckVerdict.includes("会被服务端拒绝"), `A: 上线前检查结论未指出会被拒绝，实测「${precheckVerdict}」`);
push(draftCheck.workstation?.state === "fail", `A: 草稿员工工位项应为 fail，实测 ${JSON.stringify(draftCheck.workstation)}`);
push(gate.status === 409, `A: 未过检查的上线必须以 409 被拒，实测 ${gate.status}`);
push(gate.code === "employee.transition_guard_failed", `A: 拒绝码应为 employee.transition_guard_failed，实测 ${gate.code}`);
push(gate.before === "draft" && gate.after === "draft", `A: 对客状态必须不变，实测 ${gate.before} → ${gate.after}`);
push(gate.auditEvents === 0, `A: 被拒不应落审计，实测 ${gate.auditEvents} 条`);
push(JSON.stringify(afterCheck) === JSON.stringify(draftCheck), `A: 被拒后检查项不应变化，实测 ${JSON.stringify(afterCheck)}`);

// ── 腿 B：配置回滚失败 ⇒ 不得出现「已回滚」或成功态 ──────────────────────
await page.goto(`${BASE}/approvals?tab=pending&view=release&employeeId=${LIVE}`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-release-rollback-config"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(2500);
// 拦掉实时配置写口，模拟回滚失败
await page.route("**/agent-api/api/employee?id=**", async (route) => {
  if (route.request().method() === "PATCH") {
    await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ detail: { code: "employee.precondition_failed", message: "版本前置条件不满足" } }) });
    return;
  }
  await route.continue();
});
// 选一个有历史的字段并点第一条历史值的「回退」按钮
const applyBtns = await page.locator('[data-testid^="apr5-release-rb-apply-"]').all();
let applied = false;
let appliedId = "";
for (const btn of applyBtns) {
  if (await btn.isDisabled()) continue;
  appliedId = (await btn.getAttribute("data-testid")) ?? "";
  await btn.click({ force: true });
  applied = true;
  await page.waitForTimeout(2500);
  break;
}
const rb = await page.evaluate((id) => {
  const txt = (sel) => document.querySelector(sel)?.textContent?.trim() ?? null;
  const body = document.body.textContent ?? "";
  const result = document.querySelector('[data-testid="apr5-release-rb-result"]');
  const fail = document.querySelector('[data-testid="apr5-release-rb-fail"]');
  const failClass = fail?.className ?? "";
  return {
    applied: true,
    appliedId: id,
    hasResultRow: result !== null,
    resultText: txt('[data-testid="apr5-release-rb-result"]'),
    failText: txt('[data-testid="apr5-release-rb-fail"]'),
    failClass,
    failTone: fail?.getAttribute("data-tone") ?? null,
    mentionsRolledBack: /已回滚/.test(body),
    mentionsReverted: /已回退/.test(body),
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  };
}, appliedId);
await page.screenshot({ path: resolve(HERE, "release-2-6-b-rollback-failed.png") });

push(applied, "B: 没有可点的历史值回退按钮，无法做反例");
push(rb.hasResultRow === false, "B: 回滚失败后仍渲染了结果行（看起来像成功了）");
push((rb.failText ?? "").includes("当前生效值未变"), `B: 失败文案未声明「当前生效值未变」，实测「${rb.failText}」`);
push(rb.mentionsRolledBack === false, "B: 页面出现「已回滚」字样，等于谎称回滚成功");
push(!/success|green|emerald/.test(rb.failClass), `B: 失败态挂了成功类名，实测 ${rb.failClass}`);
push(rb.scrollW <= rb.innerW + 1, `B: 页面横向溢出 ${rb.scrollW}/${rb.innerW}`);

const readout = {
  ok: fails.length === 0,
  fails,
  blocked: { precheckVerdict, draft: draftCheck, gate, afterCheck },
  rollbackFailure: rb,
  nonOk,
};
writeFileSync(resolve(HERE, "readout-2-6.json"), JSON.stringify(readout, null, 2));
console.log(JSON.stringify(readout, null, 2));
await browser.close();
process.exit(fails.length === 0 ? 0 : 1);
