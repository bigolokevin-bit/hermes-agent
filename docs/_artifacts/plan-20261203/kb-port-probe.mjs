// 知识模块读口存在性探针（只读，逐条打 9122，交原始读数）。
// 用法: node docs/_artifacts/plan-20261203/kb-port-probe.mjs [--base=http://127.0.0.1:9122]
import { readFileSync } from "node:fs";

const base = (process.argv.find((a) => a.startsWith("--base=")) || "--base=http://127.0.0.1:9122").split("=")[1];
const statePath = `${process.env.HOME}/.local/state/sekoi-ops/ui-qa-auth-state.json`;
const state = JSON.parse(readFileSync(statePath, "utf8"));
const cookie = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");

const paths = [
  "/agent-api/api/knowledge/spaces",
  "/agent-api/api/knowledge/documents?limit=20",
  "/agent-api/api/documents?limit=20",
  "/agent-api/api/knowledge/citations?limit=20",
  "/agent-api/api/knowledge/sources?limit=20",
  "/agent-api/api/knowledge/ingest?limit=20",
  "/agent-api/api/knowledge/ingest-status?limit=20",
  "/agent-api/api/knowledge/tasks?limit=20",
  "/agent-api/api/knowledge/search?q=%E5%91%98%E5%B7%A5&limit=5",
  "/agent-api/api/knowledge/files?knowledgeId=1",
  "/agent-api/api/knowledge/auth-state",
  "/agent-api/api/knowledge/space-tree?knowledgeId=1",
  "/agent-api/api/knowledge/chunks?fileId=1",
  "/agent-api/api/connectors",
  "/agent-api/api/employees?limit=1",
];

async function hit(p) {
  const t0 = Date.now();
  try {
    const r = await fetch(base + p, { headers: { Cookie: cookie }, redirect: "manual" });
    const text = await r.text();
    const body = text.replace(/\s+/g, " ").slice(0, 240);
    let code = "";
    try { code = JSON.parse(text)?.code ?? ""; } catch {}
    return { p, status: r.status, code, ms: Date.now() - t0, body };
  } catch (e) {
    return { p, status: 0, code: "", ms: Date.now() - t0, body: String(e).slice(0, 160) };
  }
}

const rows = [];
for (const p of paths) rows.push(await hit(p));
for (const r of rows) {
  console.log(`${String(r.status).padEnd(4)} ${(r.code || "-").padEnd(26)} ${String(r.ms).padStart(5)}ms ${r.p}`);
  console.log(`     ${r.body}`);
}
const ok = rows.filter((r) => r.status >= 200 && r.status < 300 && !/not_wired|read_not_wired/.test(r.body));
console.log(`\n2xx且非not_wired: ${ok.length}/${rows.length}`);
