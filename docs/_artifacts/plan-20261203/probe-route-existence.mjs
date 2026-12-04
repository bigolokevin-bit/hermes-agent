// 读口存在性探针（原始清单版）：把 web/src 里引用的每个 /api|/agent-api/api 路径在 9122 上真打一遍 GET，
// 只输出「每条路径的实测状态」，不做读写归类断言。
//
// 为什么不做自动归类：前端同一路径常在「读 helper + 写调用」之间复用（如 /api/pairing），
// 按窗口文本判读写会把 95% 路径扔进「未分类」，得出的「读口 404 = 0」是假绿。宁可交原始读数。
// 判读口径（人工）：
//   · 404 + code=console.unknown_route  → BFF 不认识该路由（可能是写路由、也可能前端只用作前缀）
//   · 404 + detail=No such API endpoint → 已到 hermes，但该路径 GET 不存在（写路由在 GET 下必然如此）
//   · 400 + code=console.missing_param  → 路由存在，只是缺必填参数（活路由的正向证据）
// 结论要用「前端对这条路径的实际调用方式」复核，别只看 GET 状态。
//
// 用法： node docs/_artifacts/plan-20261203/probe-route-existence.mjs [--base=http://127.0.0.1:9122]
// 依赖： docs/_artifacts/parity-own/storageState.json（唯一 cookie access_token_cookie）
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = "/Users/kevin_studio/Projects/forks/hermes-agent";
const base = (process.argv.find((a) => a.startsWith("--base=")) || "--base=http://127.0.0.1:9122").split("=")[1];

const state = JSON.parse(readFileSync(`${root}/docs/_artifacts/parity-own/storageState.json`, "utf8"));
const cookie = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = `${dir}/${name}`;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const pathRe = /"(\/(?:agent-api\/)?api\/[a-zA-Z0-9_./${}-]*)"/g;
const found = new Map(); // path -> first file:line 引用处
for (const f of walk(`${root}/web/src`)) {
  const rel = f.replace(root + "/", "");
  readFileSync(f, "utf8").split("\n").forEach((line, i) => {
    for (const m of line.matchAll(pathRe)) {
      const p = m[1].replace(/^\/agent-api/, "").replace(/\/\/+/g, "/").replace(/\/$/, "");
      if (p.includes("${")) continue;
      if (!found.has(p)) found.set(p, `${rel}:${i + 1}`);
    }
  });
}

const rows = [];
for (const [p, where] of [...found].sort((a, b) => a[0].localeCompare(b[0]))) {
  let status = 0, snippet = "", ms = 0;
  const t0 = Date.now();
  try {
    const r = await fetch(base + p, { headers: { Cookie: cookie }, redirect: "manual" });
    status = r.status;
    snippet = (await r.text()).replace(/\s+/g, " ").slice(0, 110);
    ms = Date.now() - t0;
  } catch (e) { snippet = String(e).slice(0, 100); }
  rows.push({ p, where, status, ms, snippet });
}

const ok = (s) => s >= 200 && s < 300;
const bad = rows.filter((r) => !ok(r.status));
console.log(`GET 探测 ${rows.length} 条路径 · 2xx ${rows.length - bad.length} · 非 2xx ${bad.length}（写路由在 GET 下 404 属正常，须按实际调用方式复核）`);
for (const r of bad) console.log(`${String(r.status).padEnd(4)} ${r.p.padEnd(48)} ${String(r.ms).padStart(4)}ms  ${r.where.padEnd(52)} ${r.snippet.slice(0, 70)}`);
