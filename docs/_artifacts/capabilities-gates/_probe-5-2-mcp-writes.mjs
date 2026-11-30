// 5.2 取证：MCP 服务器新增/删除的写口 UI。
// 规矩：不对真实环境做写探测 —— live 腿只看表单与只读状态，不点提交、不点确认；
// 写成功/失败两腿都用 page.route 合成回包（请求不出浏览器），只证前端行为与文案。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");

const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const VIEWPORT = { width: 1440, height: 900 };

const out = { base: BASE, fails: [], legs: {} };
const push = (cond, msg) => { if (!cond) out.fails.push(msg); };

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: STATE, viewport: VIEWPORT, deviceScaleFactor: 1 });
const page = await ctx.newPage();

const writes = [];
page.on("request", (req) => {
  const url = new URL(req.url());
  if (!url.pathname.startsWith("/api/")) return;
  if (req.method() !== "GET") writes.push(`${req.method()} ${url.pathname}`);
});

async function open() {
  await page.goto(`${BASE}/capabilities?tab=tools`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-server-add"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2500);
}

const readAdd = () =>
  page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const submit = q("cap-server-add-submit");
    const note = q("cap-server-add-note");
    return {
      hasForm: Boolean(q("cap-server-add")),
      hasName: Boolean(q("cap-server-add-name")),
      hasTransport: Boolean(q("cap-server-add-transport")),
      hasTarget: Boolean(q("cap-server-add-target")),
      submitDisabled: submit ? submit.hasAttribute("disabled") : null,
      submitAvailable: submit ? submit.getAttribute("data-available") : null,
      hint: (q("cap-server-add-hint")?.textContent ?? "").trim(),
      notePhase: note ? note.getAttribute("data-phase") : null,
      noteText: (note?.textContent ?? "").trim(),
      docW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });

/* ---------- 腿 A：live（只读，不提交） ---------- */
await open();
const live = await readAdd();
out.legs.live = { ...live, writes: [...writes] };
push(live.hasForm && live.hasName && live.hasTransport && live.hasTarget, "live：新增表单三项不齐");
push(live.submitDisabled === true, "live：空名称时提交按钮应禁用");
push(live.submitAvailable === "0", "live：空名称时 data-available 应为 0");
push(live.hint.includes("尚未") === false && live.hint.includes("将添加："), "live：按钮旁没有复述将写入什么");
push(live.docW <= live.innerW + 1, `live：页面横向溢出 ${live.docW} > ${live.innerW}`);
push(writes.length === 0, `live：只读腿不应有写请求，实际 ${writes.join(", ")}`);
await page.screenshot({ path: resolve(HERE, "cg-mcp-add-live-1440x900.png") });

/* ---------- 腿 B：synthetic 成功（POST 200，请求被拦，不出浏览器） ---------- */
await page.route("**/api/mcp/servers", async (route) => {
  const req = route.request();
  if (req.method() === "POST") {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ name: "probe-mcp", transport: "stdio", source: "config" }),
    });
  }
  return route.continue();
});
await open();
await page.fill('[data-testid="cap-server-add-name"]', "probe-mcp");
await page.fill('[data-testid="cap-server-add-target"]', "npx -y @scope/server");
const readyState = await readAdd();
out.legs.syntheticReady = { submitDisabled: readyState.submitDisabled, hint: readyState.hint };
push(readyState.submitDisabled === false, "synthetic：填齐后提交按钮应放开");
push(readyState.hint.includes("将添加：probe-mcp"), "synthetic：复述未含名称");
await page.click('[data-testid="cap-server-add-submit"]');
await page.waitForTimeout(800);
const okState = await readAdd();
out.legs.syntheticOk = { ...okState, writes: [...writes] };
push(okState.notePhase === "ok", `synthetic 成功腿：回执相位应为 ok，实际 ${okState.notePhase}`);
push(okState.noteText.includes("已添加：probe-mcp"), "synthetic 成功腿：回执未写「已添加」");
push(okState.noteText.includes("按服务端重读清单"), "synthetic 成功腿：未声明按服务端重读");
await page.screenshot({ path: resolve(HERE, "cg-mcp-writes-synthetic-1440x900.png") });
await page.unroute("**/api/mcp/servers");

/* ---------- 腿 C：synthetic 409（重名冲突） ---------- */
await page.route("**/api/mcp/servers", async (route) => {
  const req = route.request();
  if (req.method() === "POST") {
    return route.fulfill({
      status: 409,
      contentType: "application/json",
      headers: { "x-request-id": "rid-409-probe" },
      body: JSON.stringify({ detail: "Server 'probe-mcp' already exists" }),
    });
  }
  return route.continue();
});
await open();
await page.fill('[data-testid="cap-server-add-name"]', "probe-mcp");
await page.fill('[data-testid="cap-server-add-target"]', "https://host/mcp");
await page.selectOption('[data-testid="cap-server-add-transport"]', "url");
await page.click('[data-testid="cap-server-add-submit"]');
await page.waitForTimeout(800);
const failState = await readAdd();
const pageText = await page.evaluate(() => document.body.textContent ?? "");
const hasAddedWording = pageText.includes("已添加：");
out.legs.syntheticFail = { ...failState, writes: [...writes], hasAddedWording };
push(failState.notePhase === "fail", `409 腿：回执相位应为 fail，实际 ${failState.notePhase}`);
push(failState.noteText.includes("没有添加成功"), "409 腿：未写「没有添加成功」");
push(failState.noteText.includes("already exists"), "409 腿：未带服务端原因");
push(failState.noteText.includes("清单未变，不当作已添加"), "409 腿：未声明清单未变");
push(hasAddedWording === false, "409 腿：页面出现了「已添加：」");
await page.unroute("**/api/mcp/servers");

/* ---------- 腿 D：删除二次确认（synthetic 行，点确认后 DELETE 被拦） ---------- */
await page.route("**/api/mcp/servers", async (route) => {
  const req = route.request();
  if (req.method() === "DELETE") {
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ detail: "Server 'probe-srv' not found" }) });
  }
  if (req.method() === "GET") {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ servers: [{ id: "srv_probe", name: "probe-srv", transport: "stdio", tools: ["search"], state: "connected" }] }),
    });
  }
  return route.continue();
});
await open();
await page.click('[data-testid="cap-server-remove-srv_probe"]');
await page.waitForTimeout(300);
const confirmText = await page.evaluate(
  () => (document.querySelector('[data-testid="cap-server-confirm-text-srv_probe"]')?.textContent ?? "").trim(),
);
out.legs.confirm = { confirmText };
push(confirmText.includes("确认移除 probe-srv"), "确认腿：文案未带名称");
push(confirmText.includes("当前状态：已连接"), "确认腿：文案未带服务端当前状态");
await page.click('[data-testid="cap-server-confirm-yes-srv_probe"]');
await page.waitForTimeout(800);
const delState = await page.evaluate(() => {
  const note = document.querySelector('[data-testid="cap-server-result-note-srv_probe"]');
  return {
    phase: note ? note.getAttribute("data-phase") : null,
    text: (note?.textContent ?? "").trim(),
    rows: document.querySelectorAll('[data-testid="cap-server-row"]').length,
    pageText: (document.body.textContent ?? "").includes("已移除："),
  };
});
out.legs.deleteFail = { ...delState, writes: [...writes] };
push(delState.phase === "fail", `删除失败腿：相位应为 fail，实际 ${delState.phase}`);
push(delState.text.includes("没有移除成功") && delState.text.includes("not found"), "删除失败腿：未带服务端原因");
push(delState.pageText === false, "删除失败腿：页面出现「已移除：」");
push(delState.rows === 1, "删除失败腿：行数应保持 1");

await browser.close();
out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
process.exitCode = out.ok ? 0 : 1;
