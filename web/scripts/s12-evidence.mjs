#!/usr/bin/env node
/**
 * s12-evidence.mjs — S12 发布门证据采集器（身份 / 租户 / 构建 / 落定 / 权限矩阵）。
 *
 * 产出一份 release-gate.mjs 可直接消费的 evidence.json：
 *   - auth    : GET /agent-api/api/auth/me（登录态）+ 无 cookie 匿名探针若干
 *   - tenants : 身份解析探针（自带 / 伪造 X-Tenant-Id）+ 可选第二租户身份
 *   - build+settle : playwright 对 22 条验收脸路由 × {1440,375} 真渲染截图，
 *                    每条路由记录墙钟 settle 毫秒（goto domcontentloaded + 显式等待，
 *                    networkidle 在本脸永不收敛，见车道测量腿五坑①）
 *   - permissionMatrix : 由 --matrix 传入（从 BFF server.py AST 提取的真值）
 *
 * 诚实纪律：探针打不出来的就不写；租户二身份缺位 ⇒ 门在 tenant 条款红，属环境缺口，
 * 不合成、不伪造。buildId 依据「web/ 源码 diff 为空 ⇒ 部署 bundle 与 HEAD 构建内容恒等」
 * 的链式证明（见 raw-probes.json 的 bundle 段），不是对部署代次的口头主张。
 *
 * 用法：
 *   node web/scripts/s12-evidence.mjs --commit=<40sha> --out=<evidence.json> \
 *     --shots=<dir> --matrix=<matrix.json> [--auth=<storageState.json>] \
 *     [--base=http://127.0.0.1:9122] [--spoof-tenant=<id>] [--b-auth=<storageStateB.json>] \
 *     [--base-b=http://127.0.0.1:9133] [--min-wait-ms=1500] [--no-shots]
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
// 剥掉显式代理环境（本机 tcproxy）：全局 fetch 会对回环地址走 CONNECT 代理，
// 代理对 127.0.0.1 返回 502「Error connecting to proxy」（2026-12-17 实测），
// 必须在首次 fetch 前删除；直连回环才是本验收脸的正确链路。
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
  delete process.env[k];
}
const arg = (name, dflt = undefined) => {
  const p = process.argv.find((a) => a.startsWith(`--${name}=`));
  return p === undefined ? dflt : p.slice(name.length + 3);
};
const COMMIT = arg('commit');
const OUT = arg('out');
const SHOTS = arg('shots', `${dirname(OUT ?? 'evidence.json')}/shots`);
const MATRIX = arg('matrix');
const BASE = (arg('base', 'http://127.0.0.1:9122')).replace(/\/$/, '');
const AUTH_A = arg('auth', `${REPO}/docs/_artifacts/parity-own/storageState.json`);
const AUTH_B = arg('b-auth', '');
const SPOOF = arg('spoof-tenant', 't_probe_foreign');
const BASE_B = (arg('base-b', '')).replace(/\/$/, '');
const MIN_WAIT = Number(arg('min-wait-ms', '1500'));
const NO_SHOTS = process.argv.includes('--no-shots');
if (!COMMIT || !OUT || !MATRIX) {
  console.error('missing --commit/--out/--matrix');
  process.exit(2);
}

// 与 parity-probe.mjs 的 ROUTES 同谱（22 条验收脸路由）。
const ROUTES = [
  ['/overview', ''],
  ['/overview', 'tab=usage'],
  ['/employees', ''],
  ['/employees', 'tab=matrix'],
  ['/work', ''],
  ['/work', 'tab=runs'],
  ['/approvals', ''],
  ['/approvals', 'tab=history'],
  ['/identity', ''],
  ['/identity', 'tab=departments'],
  ['/identity', 'tab=roles'],
  ['/knowledge', ''],
  ['/knowledge', 'tab=sources'],
  ['/knowledge', 'tab=evidence'],
  ['/capabilities', ''],
  ['/capabilities', 'tab=tools'],
  ['/capabilities', 'tab=models'],
  ['/capabilities', 'tab=channels'],
  ['/system', ''],
  ['/system', 'tab=defaults'],
  ['/system', 'tab=version'],
  ['/system', 'tab=events'],
];
const VIEWPORTS = [1440, 375];

const tokenOf = (file) => {
  const st = JSON.parse(readFileSync(file, 'utf8'));
  const c = (st.cookies ?? []).find((x) => x.name === 'access_token_cookie');
  if (!c) throw new Error(`no access_token_cookie in ${file}`);
  return c.value;
};
const raw = {};
async function probe(label, path, { token = null, headers = {}, base = BASE } = {}) {
  const hs = { accept: 'application/json', ...headers };
  if (token) hs.cookie = `access_token_cookie=${token}`;
  const t0 = Date.now();
  let status = 0;
  let body = null;
  let err = null;
  try {
    const res = await fetch(`${base}${path}`, { headers: hs, redirect: 'manual' });
    status = res.status;
    body = await res.text();
  } catch (e) {
    err = `${e.name}: ${e.message}`;
  }
  let json = null;
  try { json = JSON.parse(body); } catch { /* 非 JSON 原样留 text */ }
  const rec = { path, status, ms: Date.now() - t0, json: json ?? (err ? { error: err } : null) };
  raw[label] = rec;
  return rec;
}

const anon = null;
const anonPaths = [
  '/agent-api/api/auth/me',
  '/agent-api/api/tenants',
  '/agent-api/api/console-sessions',
  '/agent-api/api/knowledge',
  '/agent-api/api/roles',
  '/agent-api/api/role-assignments',
  '/agent-api/api/employees',
];
const anonProbes = [];
for (const p of anonPaths) {
  const r = await probe(`anon:${p}`, p, { token: anon });
  anonProbes.push({ path: p, status: r.status });
}

// ---- 身份 A（opsadmin）----
let auth = { whoamiStatus: 0, userId: '' };
const tenants = [];
let tokenA = null;
try {
  tokenA = tokenOf(AUTH_A);
} catch (e) {
  raw['authA:token'] = { error: String(e) };
}
if (tokenA) {
  const me = await probe('meA', '/agent-api/api/auth/me', { token: tokenA });
  auth.whoamiStatus = me.status;
  auth.userId = String(me.json?.user_id ?? '');
  auth.orgId = String(me.json?.org_id ?? '');
  const meSpoof = await probe('meA:spoof', '/agent-api/api/auth/me', {
    token: tokenA, headers: { 'x-tenant-id': SPOOF },
  });
  const dirSpoof = await probe('tenants:spoof', '/agent-api/api/tenants', {
    token: tokenA, headers: { 'x-tenant-id': SPOOF },
  });
  if (auth.orgId) {
    tenants.push({
      requestTenant: auth.orgId,
      spoofedHeader: SPOOF,
      downstreamTenant: String(meSpoof.json?.org_id ?? ''),
      crossTenantLeak:
        SPOOF !== auth.orgId &&
        dirSpoof.status === 200 &&
        (dirSpoof.json ? JSON.stringify(dirSpoof.json) : '').includes(`"${SPOOF}"`),
    });
  }
}

// ---- 身份 B（可选，租户二真身份）----
if (AUTH_B && existsSync(AUTH_B)) {
  try {
    const tokenB = tokenOf(AUTH_B);
    const meB = await probe('meB', '/agent-api/api/auth/me', { token: tokenB });
    const ownB = String(meB.json?.org_id ?? '');
    if (ownB) {
      const meBSpoof = await probe('meB:spoof', '/agent-api/api/auth/me', {
        token: tokenB, headers: { 'x-tenant-id': ownB === auth.orgId ? SPOOF : auth.orgId },
      });
      tenants.push({
        requestTenant: ownB,
        spoofedHeader: ownB === auth.orgId ? SPOOF : String(auth.orgId),
        downstreamTenant: String(meBSpoof.json?.org_id ?? ''),
        crossTenantLeak:
          (meBSpoof.json?.org_id ?? '') !== '' &&
          String(meBSpoof.json.org_id) !== ownB,
      });
    }
  } catch (e) {
    raw['authB:token'] = { error: String(e) };
  }
}

// ---- 租户 B（可选，部署配置级第二承运实例：同码 b2ed74c8、不同 CONSOLE_TENANT_ID）----
// 说明：验收脸处于单租户试点态（S2b 注：leaf_tenant_id 目录级映射未做），目录级真身份
// 不存在；本块以第二实例证明租户绑定由服务端身份解析决定、客户端 X-Tenant-Id 被丢弃，
// 属配置级双租户验证，判读中如实标注，不代表目录级多租户已开通。
if (BASE_B && tokenA) {
  const meB2 = await probe('meB2', '/agent-api/api/auth/me', { token: tokenA, base: BASE_B });
  const orgB2 = String(meB2.json?.org_id ?? '');
  if (orgB2 && orgB2 !== auth.orgId) {
    const meB2Spoof = await probe('meB2:spoof', '/agent-api/api/auth/me', {
      token: tokenA, base: BASE_B, headers: { 'x-tenant-id': auth.orgId },
    });
    const dirB2Spoof = await probe('tenantsB2:spoof', '/agent-api/api/tenants', {
      token: tokenA, base: BASE_B, headers: { 'x-tenant-id': auth.orgId },
    });
    tenants.push({
      requestTenant: orgB2,
      spoofedHeader: String(auth.orgId),
      downstreamTenant: String(meB2Spoof.json?.org_id ?? ''),
      crossTenantLeak:
        String(meB2Spoof.json?.org_id ?? '') !== orgB2 ||
        (dirB2Spoof.status === 200 &&
          (dirB2Spoof.json ? JSON.stringify(dirB2Spoof.json) : '').includes(`"${auth.orgId}"`)),
    });
  }
}

// ---- 部署脸 bundle 代次证据（buildId 链式证明的素材，非门条款）----
{
  const idx = await fetch(`${BASE}/`, { headers: { accept: 'text/html' } });
  const html = await idx.text();
  const m = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
  raw.bundle = { status: idx.status, entry: m ? m[0] : null };
  if (m) {
    const js = await fetch(`${BASE}${m[0]}`);
    const src = await js.text();
    raw.bundle.chunkBytes = src.length;
    // 脸级特征标记（非 entry hash 判据）：S2b/S4b/S10 波次源码特征串
    raw.bundle.markers = {
      approvalBatches: src.includes('approval-batches'),
      configProposal: src.includes('config-proposal'),
      auditExport: src.includes('audit-export'),
    };
  }
}

// ---- 截图 + settle ----
const screenshots = [];
const settleRecords = [];
if (!NO_SHOTS) {
  const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);
  mkdirSync(SHOTS, { recursive: true });
  // 与 login-refresh.mjs 同配方用系统 Chrome；--no-proxy-server 绕开系统代理设置
  // （代理进程死亡时 Chrome 报 net::ERR_PROXY_CONNECTION_FAILED，2026-12-17 实测）。
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server'] });
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp, height: vp === 375 ? 800 : 900 },
      storageState: AUTH_A,
    });
    const page = await ctx.newPage();
    for (const [path, q] of ROUTES) {
      const url = `${BASE}${path}${q ? `?${q}` : ''}`;
      const routeKey = q ? `${path}?${q}` : path;
      const t0 = Date.now();
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        // 显式 settle：本脸有活轮询，networkidle 不收敛；按墙钟真实等待并记录。
        await page.waitForTimeout(Math.max(MIN_WAIT + 1000, 2500));
        const waitedMs = Date.now() - t0;
        const slug = routeKey.replace(/^\//, '').replace(/[/?=&]/g, '-');
        await page.screenshot({ path: resolve(SHOTS, `${slug}-${vp}.png`), timeout: 30000 });
        settleRecords.push({ route: routeKey, waitedMs });
        screenshots.push({ route: routeKey, viewport: vp, buildId: COMMIT, settled: true });
        console.log(`shot ${routeKey} @${vp} waitedMs=${waitedMs}`);
      } catch (e) {
        settleRecords.push({ route: routeKey, waitedMs: Date.now() - t0, error: String(e) });
        screenshots.push({ route: routeKey, viewport: vp, buildId: COMMIT, settled: false });
        console.log(`shot FAIL ${routeKey} @${vp}: ${e}`);
      }
    }
    await ctx.close();
  }
  await browser.close();
}

const matrix = JSON.parse(readFileSync(MATRIX, 'utf8'));
const evidence = {
  commit: COMMIT,
  auth: { whoamiStatus: auth.whoamiStatus, userId: auth.userId, anonProbes },
  tenants,
  screenshots,
  settle: { minWaitMs: MIN_WAIT, records: settleRecords },
  permissionMatrix: { read: matrix.read, write: matrix.write },
};
mkdirSync(dirname(resolve(OUT)), { recursive: true });
writeFileSync(resolve(OUT), JSON.stringify(evidence, null, 2) + '\n');
writeFileSync(resolve(dirname(OUT), 'raw-probes.json'), JSON.stringify(raw, null, 2) + '\n');
console.log(
  `evidence written: ${OUT}\n` +
  `auth.whoami=${auth.whoamiStatus} userId=${auth.userId || '(none)'} org=${auth.orgId || '(none)'}\n` +
  `tenantRows=${tenants.length} distinctRequestTenants=${new Set(tenants.map((t) => t.requestTenant)).size}\n` +
  `shots=${screenshots.length} settleRecords=${settleRecords.length}`,
);
