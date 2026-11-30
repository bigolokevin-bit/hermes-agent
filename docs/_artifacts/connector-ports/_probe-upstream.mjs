// console-connector-ports 上游勘查：Bisheng 7860 是否存在「连接器/数据源」族（清单 / 探测 / 停用 / 重新授权 / 同步 / 摄入任务）。
// 口径：带当前有效 Bisheng cookie 直打上游（不经 BFF），OpenAPI 728 条路径全量扫 + 定向路径实打。
// 前置：~/.local/state/sekoi-ops/v4-auth-state.json 里的 access_token_cookie（node web/scripts/login-refresh.mjs 刷新）。
// 输出：readout-upstream.json（命中与否 / 方法 / 回包形状），evidence 引用该文件。
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const AUTH = "/Users/kevin_studio/.local/state/sekoi-ops/v4-auth-state.json";
const UP = process.env.BISHENG_BASE || "http://127.0.0.1:7860";

const state = JSON.parse(readFileSync(AUTH, "utf8"));
const cookie = state.cookies.find((c) => c.name === "access_token_cookie");
if (!cookie) throw new Error("no access_token_cookie in auth state");
const headers = { Cookie: `access_token_cookie=${cookie.value}` };
const grabbed = new Date().toISOString();

const shape = (v, depth = 0) => {
  if (v === null) return "null";
  if (Array.isArray(v)) return v.length === 0 ? "[]" : [shape(v[0], depth + 1)];
  if (typeof v === "object") {
    if (depth >= 2) return "{…}";
    const out = {};
    for (const k of Object.keys(v).slice(0, 24)) out[k] = shape(v[k], depth + 1);
    return out;
  }
  return typeof v;
};

async function hit(method, path, body) {
  const res = await fetch(`${UP}${path}`, {
    method,
    headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return {
    method,
    path,
    http: res.status,
    contentType: res.headers.get("content-type") ?? "",
    statusCode: json?.status_code ?? null,
    statusMessage:
      typeof json?.status_message === "string"
        ? json.status_message.slice(0, 160)
        : Array.isArray(json?.status_message)
          ? json.status_message.map((m) => m.msg).join("; ").slice(0, 160)
          : null,
    detail: typeof json?.detail === "string" ? json.detail : null,
    keys: json && typeof json === "object" ? Object.keys(json).slice(0, 12) : [],
    shape: json ? shape(json) : text.slice(0, 160),
  };
}

// 1) OpenAPI 全量扫：bounded family 判定
const specRes = await fetch(`${UP}/openapi.json`, { headers });
const spec = await specRes.json();
const paths = Object.keys(spec.paths ?? {});
const families = {
  connectorPath: paths.filter((p) => /connector/i.test(p)),
  sourcePath: paths.filter((p) => /source/i.test(p)),
  probePath: paths.filter((p) => /probe/i.test(p)),
  syncPath: paths.filter((p) => /sync/i.test(p) && /knowledge|source|connector|channel/i.test(p)),
  reauthorizePath: paths.filter((p) => /reauthor|reauth|relink|reconnect/i.test(p)),
  disablePath: paths.filter((p) => /disable/i.test(p) && /knowledge|source|connector|channel/i.test(p)),
  ingestPath: paths.filter((p) => /ingest|process|status/i.test(p) && /knowledge|source|channel/i.test(p)),
};

// 2) 定向实打（存在的族 + 猜测的连接器族）
const targets = [
  ["GET", "/api/v1/knowledge/status"],
  ["GET", "/api/v1/knowledge/space/mine"],
  ["GET", "/api/v1/knowledge/space/1/info"],
  ["GET", "/api/v1/knowledge/file_list/4?page=1&page_size=1"],
  ["GET", "/api/v1/channel/manager/list_sources?business_type=website&page=1&page_size=5"],
  ["GET", "/api/v1/channel/manager/list_sources?business_type=wechat&page=1&page_size=5"],
  ["GET", "/api/v1/channel/manager/search_sources?keyword=test&page=1&page_size=5"],
  // 猜测的连接器族（预期 404：证明上游没有这族）
  ["GET", "/api/v1/connectors"],
  ["GET", "/api/v1/connector"],
  ["GET", "/api/v1/knowledge/sources"],
  ["GET", "/api/v1/knowledge/connectors"],
  ["GET", "/api/v1/knowledge/ingest-status"],
  ["POST", "/api/v1/connectors/c1/probe"],
  ["POST", "/api/v1/knowledge/sources/c1/probe"],
  ["POST", "/api/v1/connectors/c1/sync"],
  ["POST", "/api/v1/connectors/c1/disable"],
  ["POST", "/api/v1/connectors/c1/reauthorize"],
];
const probes = [];
for (const [m, p] of targets) probes.push(await hit(m, p));

const verdict = {
  connectorFamilyExistsUpstream:
    families.connectorPath.length > 0 ||
    probes.some((p) => p.path.includes("connector") && p.http !== 404),
  probeEndpointExists: families.probePath.length > 0,
  syncEndpointExists: families.syncPath.length > 0,
  disableEndpointExists: families.disablePath.length > 0,
  reauthorizeEndpointExists: families.reauthorizePath.length > 0,
  channelSourcesFamilyExists: families.sourcePath.some((p) => p.includes("/channel/manager/")),
};

const out = {
  at: grabbed,
  upstream: UP,
  openapi: { paths: paths.length, families },
  probes,
  verdict,
};
writeFileSync(resolve(HERE, "readout-upstream.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ counts: Object.fromEntries(Object.entries(families).map(([k, v]) => [k, v.length])), verdict, probes: probes.map((p) => `${p.method} ${p.path} -> ${p.http} ${p.statusCode ?? ""}`) }, null, 2));
