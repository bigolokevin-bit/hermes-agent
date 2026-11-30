// 只读勘查：Bisheng GET /api/v1/knowledge/file_list/{id} 的真实回包形状。
// 不写、不改数据；只带当前登录态 cookie 直打 7860。
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { writeFileSync } from "node:fs";

const STATE = `${homedir()}/.local/state/sekoi-ops/v4-auth-state.json`;
const token = JSON.parse(readFileSync(STATE, "utf8")).cookies.find((c) => c.name === "access_token_cookie")?.value ?? "";
const BASE = "http://127.0.0.1:7860";

async function hit(path, { withCookie = true } = {}) {
  const res = await fetch(BASE + path, {
    headers: withCookie ? { Cookie: `access_token_cookie=${token}` } : {},
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 200); }
  return { path, status: res.status, contentType: res.headers.get("content-type"), body };
}

const paths = [
  "/api/v1/knowledge/file_list/1?page=1&page_size=20",
  "/api/v1/knowledge/file_list/3?page=1&page_size=20",
  "/api/v1/knowledge/file_list/4?page=1&page_size=20",
  "/api/v1/knowledge/file_list/4?page=2&page_size=1",
  "/api/v1/knowledge/file_list/4?page=1&page_size=0",
  "/api/v1/knowledge/file_list/4",
  "/api/v1/knowledge/file_list/999?page=1&page_size=20",
  "/api/v1/knowledge/file_list/abc?page=1&page_size=20",
  "/api/v1/knowledge/space/4/info",
];

const rows = [];
for (const p of paths) rows.push(await hit(p));
rows.push(await hit("/api/v1/knowledge/file_list/4?page=1&page_size=20", { withCookie: false }));

const out = { at: new Date().toISOString(), base: BASE, rows };
writeFileSync(new URL("./readout-filelist-survey.json", import.meta.url), JSON.stringify(out, null, 2));
for (const r of rows) {
  const b = r.body;
  const sc = b && typeof b === "object" && "status_code" in b ? b.status_code : null;
  console.log(`${r.status} sc=${sc} ${r.path}`);
  if (b && typeof b === "object" && b.data) {
    const d = b.data;
    console.log("  data keys:", Object.keys(d).join(","), "| total:", d.total, "| writeable:", d.writeable, "| rows:", Array.isArray(d.data) ? d.data.length : typeof d.data);
    const first = Array.isArray(d.data) ? d.data[0] : null;
    if (first) console.log("  row keys:", Object.keys(first).join(","), "| sample:", JSON.stringify(first).slice(0, 400));
  } else {
    console.log("  body:", JSON.stringify(b).slice(0, 300));
  }
}
