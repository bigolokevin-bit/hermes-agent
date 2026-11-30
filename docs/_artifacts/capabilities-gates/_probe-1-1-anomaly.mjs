import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// console-capabilities-gates 1.1 实机腿：
// 1) 打开 /audit?anomaly=1&window=7d，读计数条与明细表；
// 2) 在同一个浏览器会话里直取同一窗口的审计回包，**独立重算**分母/分子，
//    与屏上数字逐项对照（口径 4：一次真窗口读数，条数与计数对得上）；
// 3) 1440 与 375 各一张截图；查文档宽 = 视口宽（375 不许横向溢出）。

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const OUT = resolve(HERE, "readout-1-1-anomaly.json");

const fails = [];
const push = (ok, msg) => {
  if (!ok) fails.push(msg);
};

const now = new Date();
const from = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
const to = now.toISOString();

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
try {
  for (const [label, viewport] of [
    ["1440x900", { width: 1440, height: 900 }],
    ["375x812", { width: 375, height: 812 }],
  ]) {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      storageState: STATE,
      hasTouch: viewport.width < 500,
      isMobile: viewport.width < 500,
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/audit?anomaly=1&window=7d`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="cg1-anomaly"] , [data-testid="cg1-counts"] , [data-testid="cg1-fail"] , [data-testid="cg1-denied"]', { state: "attached", timeout: 20000 });
    await page.waitForTimeout(1800);

    const dom = await page.evaluate(() => {
      const t = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
      const attr = (id, name) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute(name) ?? null;
      const rows = Array.from(document.querySelectorAll('[data-testid^="cg1-row-"]')).map((node) => ({
        at: node.querySelector('[data-testid$="-at-0"], td:nth-child(1)')?.textContent?.trim() ?? "",
        employee: node.querySelector("td:nth-child(2)")?.textContent?.trim() ?? "",
        action: node.querySelector("td:nth-child(3)")?.textContent?.trim() ?? "",
        outcome: node.querySelector("td:nth-child(4)")?.textContent?.trim() ?? "",
        reason: node.querySelector("td:nth-child(5)")?.textContent?.trim() ?? "",
      }));
      const table = document.querySelector('[data-testid="cg1-table"]');
      const scroll = document.querySelector('[data-testid="cg1-table-scroll"]');
      return {
        title: t("cg1-title"),
        declaration: t("cg1-declaration"),
        classification: attr("cg1-classification", "data-classification"),
        evidenceFields: t("cg1-evidence-fields"),
        evidenceUnavailable: t("cg1-evidence-unavailable"),
        denominator: t("cg1-count-denominator"),
        anomalies: t("cg1-count-anomalies"),
        denied: t("cg1-count-denied"),
        failure: t("cg1-count-failure"),
        rate: t("cg1-count-rate"),
        skipped: t("cg1-count-skipped"),
        scope: t("cg1-count-scope"),
        listNote: t("cg1-list-note"),
        empty: t("cg1-empty"),
        recentMissing: t("cg1-recent-missing"),
        fail: t("cg1-fail"),
        deniedPanel: t("cg1-denied"),
        rows,
        rowCount: rows.length,
        hasTable: table !== null,
        tableW: table ? Math.round(table.getBoundingClientRect().width) : 0,
        scrollBoxW: scroll ? Math.round(scroll.clientWidth) : 0,
        scrollW: scroll ? scroll.scrollWidth : 0,
        scrollOverflowX: scroll ? getComputedStyle(scroll).overflowX : null,
        // 时间列必须单行（曾折 3 行）：行高不超过两倍行高即视为一行。
        atCells: Array.from(document.querySelectorAll('[data-testid^="cg1-at-"]')).map((node) => {
          const el = node;
          const lh = parseFloat(getComputedStyle(el).lineHeight || "0") || 16;
          return { text: el.textContent.trim(), h: Math.round(el.getBoundingClientRect().height), lh: Math.round(lh) };
        }),
        docWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        bodyWidth: document.body.scrollWidth,
      };
    });

    // 独立重算：同一会话直取同一窗口
    const raw = await page.evaluate(async (url) => {
      const res = await fetch(url, { credentials: "include" });
      const body = await res.json().catch(() => null);
      return { status: res.status, body };
    }, `/agent-api/api/audit?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=200`);

    let recomputed = null;
    if (raw.status === 200 && raw.body && Array.isArray(raw.body.events)) {
      const known = new Set(["success", "denied", "failure"]);
      const events = raw.body.events;
      let denied = 0;
      let failure = 0;
      let inDen = 0;
      let skipped = 0;
      for (const e of events) {
        const o = String(e?.outcome ?? "").trim().toLowerCase();
        if (o === "") { skipped += 1; continue; }
        if (!known.has(o)) { skipped += 1; continue; }
        inDen += 1;
        if (o === "denied") denied += 1;
        if (o === "failure") failure += 1;
      }
      recomputed = { read: events.length, inDenominator: inDen, denied, failure, anomalies: denied + failure, skipped };
    }

    // 判据
    push(dom.title === "异常", `${label} 标题不是「异常」：${dom.title}`);
    // 1.3 起声明是块级结论：本环境没有分类字段时写死那句，并带三行可核对证据。
    push(dom.classification === "missing", `${label} 分类块状态：${dom.classification}`);
    push(String(dom.declaration ?? "") === "本环境没有异常分类能力", `${label} 缺块级声明：${dom.declaration}`);
    push(String(dom.evidenceFields ?? "").includes("outcome") && String(dom.evidenceFields ?? "").includes("没有 category / severity"), `${label} 分类证据行不完整`);
    push(String(dom.evidenceUnavailable ?? "").includes("整块不提供"), `${label} 缺「整块不提供」`);
    push(String(dom.recentMissing ?? "").includes("缺读口"), `${label} 最近拦截块没写缺读口`);
    push(dom.fail === null && dom.deniedPanel === null, `${label} 读失败/未开放：${dom.fail ?? dom.deniedPanel}`);
    push(dom.denominator !== null, `${label} 没有计数条`);
    push(String(dom.listNote ?? "").includes("能力"), `${label} 缺「能力」列不画的说明`);
    push(dom.docWidth <= dom.innerWidth + 1, `${label} 横向溢出：${dom.docWidth} > ${dom.innerWidth}`);

    if (recomputed !== null && dom.denominator !== null) {
      const screenDen = Number((/(\d+)\s*条/.exec(dom.denominator) ?? [])[1] ?? Number.NaN);
      const screenAnom = Number((/(\d+)\s*条/.exec(dom.anomalies ?? "") ?? [])[1] ?? Number.NaN);
      push(screenDen === recomputed.inDenominator, `${label} 分母不一致：屏 ${screenDen} ≠ 重算 ${recomputed.inDenominator}`);
      push(screenAnom === recomputed.anomalies, `${label} 分子不一致：屏 ${screenAnom} ≠ 重算 ${recomputed.anomalies}`);
      push(dom.rowCount === recomputed.anomalies, `${label} 明细行数 ${dom.rowCount} ≠ 重算异常 ${recomputed.anomalies}`);
      push(String(dom.skipped ?? "").includes(String(recomputed.skipped)), `${label} 未计入条数与重算不符`);
    } else if (dom.denominator !== null) {
      push(false, `${label} 计数条在屏但重算没有回包（status ${raw.status}）`);
    }

    // 时间列单行
    const multi = (dom.atCells ?? []).filter((c) => c.h > c.lh * 1.8);
    push(multi.length === 0, `${label} 时间列折行 ${multi.length} 行：${multi.slice(0, 2).map((c) => c.text).join(" / ")}`);
    const atComplete = (dom.atCells ?? []).every((c) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(c.text));
    push(atComplete || (dom.atCells ?? []).length === 0, `${label} 时间文本不完整：${(dom.atCells ?? []).map((c) => c.text).join(" | ")}`);

    // 375：表格比容器宽时必须容器内可滚
    if (label === "375x812" && dom.hasTable) {
      const scrollable = dom.scrollW > dom.scrollBoxW;
      push(!scrollable || dom.scrollOverflowX === "auto" || dom.scrollOverflowX === "scroll", `${label} 表比容器宽却不可滚：${dom.scrollW}/${dom.scrollBoxW} ${dom.scrollOverflowX}`);
    }

    await page.screenshot({ path: resolve(HERE, `cg-anomaly-${label}.png`), fullPage: false });
    reads[label] = { ...dom, recomputed, rawStatus: raw.status };
    await context.close();
  }
} finally {
  await browser.close();
}

mkdirSync(HERE, { recursive: true });
const out = { ok: fails.length === 0, fails, window: { from, to }, reads };
writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exitCode = fails.length === 0 ? 0 : 1;
