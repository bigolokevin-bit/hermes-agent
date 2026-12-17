#!/usr/bin/env node
// S12 真实身份/租户验收基线与发布门（Oracle 深度报告 S12）。
// 输入是一份证据 JSON（由 QA/Playwright/接口探针产出）+ 权限矩阵基线；
// 任何一项不满足即以非零退出并逐条列出阻断原因：
//  ① 跨构建截图：所有截图 buildId 必须等于期望 commit，且每路由 1440/375 齐；
//  ② 未登录 200 冒充：whoami 必须真实登录成功，匿名探针必须 401/403；
//  ③ 租户头伪造：双租户探针中下游租户必须等于真实身份租户，≠ 伪造头；
//  ④ 权限矩阵漂移：实际 read/write 路由权限声明必须与基线逐项相等；
//  ⑤ 截图前 settle：每路由须有 settled 记录且 waitedMs >= minWaitMs（默认 1500）。
// 用法：
//   node web/scripts/release-gate.mjs --evidence=<evidence.json> --commit=<sha> \
//     [--baseline=web/scripts/console-permission-matrix.baseline.json] \
//     [--viewports=1440,375] [--min-wait-ms=1500]
//   node web/scripts/release-gate.mjs --self-test
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE = path.join(HERE, 'console-permission-matrix.baseline.json');

export function normalizeMatrix(matrix) {
  const out = {};
  for (const key of ['read', 'write']) {
    const rows = Array.isArray(matrix?.[key]) ? matrix[key] : null;
    if (!rows) {
      out[key] = null;
      continue;
    }
    out[key] = rows
      .map((row) => (Array.isArray(row) ? row.map(String) : null))
      .filter(Boolean)
      .map((row) => row.join('\u0000'))
      .sort();
  }
  return out;
}

export function evaluateReleaseGate(evidence, baseline, opts = {}) {
  const commit = opts.commit || evidence?.commit || '';
  const viewports = (opts.viewports || ['1440', '375']).map(String);
  const minWaitMs = Number.isFinite(opts.minWaitMs) ? opts.minWaitMs : 1500;
  const blockers = [];

  if (!commit) blockers.push('build: missing expected commit');
  const shots = Array.isArray(evidence?.screenshots) ? evidence.screenshots : [];
  if (shots.length === 0) blockers.push('build: no screenshots in evidence');
  for (const shot of shots) {
    const id = String(shot?.buildId ?? '');
    if (!id) {
      blockers.push(`build: screenshot ${shot?.route}@${shot?.viewport} missing buildId`);
    } else if (id !== commit) {
      blockers.push(
        `build: cross-build screenshot ${shot?.route}@${shot?.viewport} build=${id} expected=${commit}`,
      );
    }
    if (shot?.settled !== true) {
      blockers.push(`settle: ${shot?.route}@${shot?.viewport} not settled before screenshot`);
    }
  }
  const routes = [...new Set(shots.map((s) => String(s?.route ?? '')))].filter(Boolean);
  if (shots.length > 0) {
    if (routes.length === 0) blockers.push('build: screenshot entries missing route');
    for (const route of routes) {
      for (const vp of viewports) {
        if (!shots.some((s) => String(s?.route) === route && String(s?.viewport) === vp)) {
          blockers.push(`build: missing screenshot ${route}@${vp}`);
        }
      }
    }
  }

  const auth = evidence?.auth || {};
  if (Number(auth.whoamiStatus) !== 200) {
    blockers.push(`auth: whoami status=${auth.whoamiStatus} (expected 200)`);
  }
  if (!String(auth.userId ?? '').trim()) {
    blockers.push('auth: whoami missing real userId');
  }
  const anon = Array.isArray(auth.anonProbes) ? auth.anonProbes : [];
  if (anon.length === 0) blockers.push('auth: no unauthenticated probe evidence');
  for (const probe of anon) {
    const status = Number(probe?.status);
    if (status === 200) {
      blockers.push(`auth: unauthenticated ${probe?.path} returned 200 (masquerade)`);
    } else if (status !== 401 && status !== 403) {
      blockers.push(`auth: unauthenticated ${probe?.path} status=${probe?.status} (expected 401/403)`);
    }
  }

  const tenants = Array.isArray(evidence?.tenants) ? evidence.tenants : [];
  const realTenants = new Set(tenants.map((t) => String(t?.requestTenant ?? '')).filter(Boolean));
  if (realTenants.size < 2) {
    blockers.push('tenant: dual-tenant probes required (>=2 distinct requestTenant)');
  }
  for (const probe of tenants) {
    const own = String(probe?.requestTenant ?? '');
    const spoof = String(probe?.spoofedHeader ?? '');
    const downstream = String(probe?.downstreamTenant ?? '');
    if (!own || !spoof || !downstream) {
      blockers.push('tenant: probe missing requestTenant/spoofedHeader/downstreamTenant');
      continue;
    }
    if (spoof === own) {
      blockers.push(`tenant: spoofed header equals own tenant for ${own} (probe invalid)`);
    }
    if (downstream !== own) {
      blockers.push(
        `tenant: forged X-Tenant-Id=${spoof} leaked downstream tenant=${downstream} (own=${own})`,
      );
    }
    if (probe?.crossTenantLeak === true) {
      blockers.push(`tenant: cross-tenant leak reported for ${own}`);
    }
  }

  const actual = normalizeMatrix(evidence?.permissionMatrix || {});
  const base = normalizeMatrix(baseline || {});
  for (const key of ['read', 'write']) {
    if (!actual[key]) {
      blockers.push(`matrix: missing ${key} permission entries in evidence`);
      continue;
    }
    if (!base[key]) {
      blockers.push(`matrix: baseline missing ${key} entries`);
      continue;
    }
    const a = new Set(actual[key]);
    const b = new Set(base[key]);
    const missing = [...b].filter((x) => !a.has(x)).map((x) => x.split('\u0000').join(' '));
    const extra = [...a].filter((x) => !b.has(x)).map((x) => x.split('\u0000').join(' '));
    if (missing.length) blockers.push(`matrix: ${key} drift missing: ${missing.join('; ')}`);
    if (extra.length) blockers.push(`matrix: ${key} drift extra: ${extra.join('; ')}`);
  }

  const settle = evidence?.settle || {};
  const records = Array.isArray(settle.records) ? settle.records : [];
  const effectiveMin = Number.isFinite(Number(settle.minWaitMs))
    ? Math.max(minWaitMs, Number(settle.minWaitMs))
    : minWaitMs;
  for (const route of routes) {
    const rec = records.find((r) => String(r?.route) === route);
    if (!rec) {
      blockers.push(`settle: no settle record for ${route}`);
      continue;
    }
    if (Number(rec.waitedMs) < effectiveMin) {
      blockers.push(
        `settle: ${route} waitedMs=${rec.waitedMs} < ${effectiveMin} (settle before screenshot)`,
      );
    }
  }

  return { ok: blockers.length === 0, commit, blockers };
}

function argVal(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit !== undefined ? hit.slice(name.length + 3) : undefined;
}

function runSelfTest() {
  const baseline = {
    read: [
      ['/api/employees', 'employee.read', 'employee:read'],
      ['/api/roles', 'role.read', 'role:read'],
    ],
    write: [['/api/roles', 'role.manage', 'role:manage']],
  };
  const good = {
    commit: 'abc123',
    auth: {
      whoamiStatus: 200,
      userId: '1',
      anonProbes: [{ path: '/agent-api/api/employees', status: 401 }],
    },
    tenants: [
      { requestTenant: 't_a', spoofedHeader: 't_b', downstreamTenant: 't_a' },
      { requestTenant: 't_b', spoofedHeader: 't_a', downstreamTenant: 't_b' },
    ],
    screenshots: [
      { route: '/', viewport: 1440, buildId: 'abc123', settled: true },
      { route: '/', viewport: 375, buildId: 'abc123', settled: true },
    ],
    settle: { minWaitMs: 1500, records: [{ route: '/', waitedMs: 2000 }] },
    permissionMatrix: baseline,
  };
  const cases = [
    ['valid', good, []],
    [
      'cross-build',
      { ...good, screenshots: good.screenshots.map((s, i) => (i === 0 ? { ...s, buildId: 'other' } : s)) },
      ['cross-build'],
    ],
    [
      'unauth-200',
      { ...good, auth: { ...good.auth, anonProbes: [{ path: '/api/employees', status: 200 }] } },
      ['masquerade'],
    ],
    [
      'tenant-forgery',
      { ...good, tenants: good.tenants.map((t, i) => (i === 0 ? { ...t, downstreamTenant: t.spoofedHeader } : t)) },
      ['leaked downstream tenant'],
    ],
    [
      'matrix-drift',
      {
        ...good,
        permissionMatrix: {
          read: baseline.read,
          write: [['/api/roles', 'role.read', 'role:read']],
        },
      },
      ['drift'],
    ],
    [
      'settle-short',
      { ...good, settle: { minWaitMs: 1500, records: [{ route: '/', waitedMs: 400 }] } },
      ['settle'],
    ],
  ];
  let failed = 0;
  for (const [name, evidence, expect] of cases) {
    const res = evaluateReleaseGate(evidence, baseline, { commit: 'abc123' });
    const ok = expect.length === 0
      ? res.ok
      : !res.ok && expect.every((needle) => res.blockers.some((b) => b.includes(needle)));
    console.log(`${ok ? 'PASS' : 'FAIL'} self-test ${name} blockers=${res.blockers.length}`);
    if (!ok) {
      failed += 1;
      console.log('  got:', res.blockers.join(' | '));
    }
  }
  process.exit(failed === 0 ? 0 : 1);
}

function main() {
  if (process.argv.includes('--self-test')) return runSelfTest();
  const evidencePath = argVal('evidence');
  if (!evidencePath) {
    console.error('release-gate: --evidence=<file> or --self-test is required');
    process.exit(2);
  }
  const baselinePath = argVal('baseline') || DEFAULT_BASELINE;
  const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const opts = {
    commit: argVal('commit') || evidence.commit || '',
    viewports: (argVal('viewports') || '1440,375').split(',').map((s) => s.trim()).filter(Boolean),
    minWaitMs: argVal('min-wait-ms') !== undefined ? Number(argVal('min-wait-ms')) : 1500,
  };
  const res = evaluateReleaseGate(evidence, baseline, opts);
  if (res.ok) {
    console.log(`PASS release-gate commit=${res.commit} checks=build,auth,tenant,matrix,settle`);
    process.exit(0);
  }
  console.error(`FAIL release-gate commit=${res.commit} blockers=${res.blockers.length}`);
  for (const b of res.blockers) console.error(`  - ${b}`);
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
