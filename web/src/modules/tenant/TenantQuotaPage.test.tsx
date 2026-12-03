// @vitest-environment jsdom
// ten4 — tenant & quota. The page must not invent tenant data or quota limits:
// profile and per-resource limits come from the platform façade, employee and
// run counts are read separately, a missing number stays —, and the platform's
// -1 unlimited / 0 disabled semantics are shown as words, never as 0.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api-error';

const api = vi.hoisted(() => ({ fetchJsonStrict: vi.fn() }));
vi.mock('@/modules/models/fetchJson', () => ({ fetchJsonStrict: api.fetchJsonStrict }));
vi.mock('@/lib/clipboard', () => ({ copyTextToClipboard: () => Promise.resolve(true) }));

import { TenantQuotaPage } from './TenantQuotaPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = 'condition'): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(entry: string, page: ReactNode): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
}

const text = (): string => document.body.textContent ?? '';
const urls = (): string[] => api.fetchJsonStrict.mock.calls.map((call) => String(call[0]));
const settled = (): boolean => document.querySelector('.ten4-skeleton') === null;

const EMPLOYEE_OK = { byLifecycle: { active: 2, paused: 1, offboarding: 0 }, asOf: '2026-11-19T05:30:00Z' };
const RUNS_OK = { totals: { runs: 12 }, asOf: '2026-11-19T05:31:00Z' };
const QUOTA_OK = {
  tenant: { id: 1, name: 'Default Tenant', code: 'default', status: 'active', lastAccessAt: null },
  quotas: [
    { resourceType: 'knowledge_space', roleQuota: -1, tenantQuota: -1, tenantUsed: 3, userUsed: 0, effective: -1 },
    { resourceType: 'workflow', roleQuota: 5, tenantQuota: 20, tenantUsed: 4, userUsed: 2, effective: 5 },
    {
      resourceType: 'knowledge_space_file',
      roleQuota: -1,
      tenantQuota: -1,
      tenantUsed: 5.00120222568512e-07,
      userUsed: 0,
      effective: -1,
    },
  ],
  asOf: '2026-12-04T02:00:00Z',
  asOfSource: 'bff-read-time',
};

function ok(url: string): Promise<unknown> {
  if (url.includes('employee-stats')) return Promise.resolve(EMPLOYEE_OK);
  if (url.includes('run-stats')) return Promise.resolve(RUNS_OK);
  return Promise.resolve(QUOTA_OK);
}

async function mount(handler: (url: string) => Promise<unknown>, entry = '/tenant-quota'): Promise<void> {
  api.fetchJsonStrict.mockReset();
  api.fetchJsonStrict.mockImplementation(handler);
  await render(entry, <TenantQuotaPage />);
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe('TenantQuotaPage', () => {
  it('reads the platform profile and per-resource quotas alongside live usage', async () => {
    await mount(ok);
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    expect(urls()[0]).toContain('/agent-api/api/employee-stats');
    expect(urls()[1]).toContain('/agent-api/api/run-stats?');
    expect(urls()[1]).toContain('bucket=day');
    expect(urls()[2]).toContain('/agent-api/api/tenant-quota');

    expect(text()).toContain('租户与配额');
    expect(text()).toContain('Default Tenant');
    expect(text()).toContain('使用中');
    expect(text()).toContain('平台实时');
    expect(document.querySelector('[data-testid="ten4-profile-source"]')?.textContent).toContain(
      '来源：租户资料 · 数据截至 2026-12-04 10:00',
    );

    const space = document.querySelector('[data-testid="ten4-platform-knowledge_space"]');
    expect(space?.textContent).toContain('知识空间');
    expect(space?.textContent).toContain('上限 不限');
    expect(space?.textContent).toContain('本人已用 0 个 · 租户已用 3 个');
    expect(document.querySelector('[data-testid="ten4-platform-left-knowledge_space"]')?.textContent).toContain(
      '剩余 不限',
    );

    const workflow = document.querySelector('[data-testid="ten4-platform-workflow"]');
    expect(workflow?.textContent).toContain('上限 5 个');
    expect(workflow?.textContent).toContain('本人已用 2 个 · 租户已用 4 个');
    expect(document.querySelector('[data-testid="ten4-platform-left-workflow"]')?.textContent).toContain('剩余 3');

    const stored = document.querySelector('[data-testid="ten4-platform-knowledge_space_file"]');
    expect(stored?.textContent).toContain('本人已用 0 GB · 租户已用 <0.01 GB');
    expect(stored?.textContent).not.toContain('5.0012');

    expect(text()).toContain('员工数');
    expect(text()).toContain('3 人');
    expect(text()).toContain('运行数（近 7 天）');
    expect(text()).toContain('12 次');
    expect(text()).toContain('来源：员工统计 · 数据截至 2026-11-19 13:30');
    expect(text()).toContain('来源：运行统计 · 数据截至 2026-11-19 13:31');
    expect(text()).not.toContain('GAP-TEN-01');
    expect(document.querySelector('[data-testid="ten4-profile"]')?.textContent).not.toContain('接口未接入');
    expect(document.querySelector('[data-testid="ten4-platform-quota"]')?.textContent).not.toContain('接口未接入');
    // Storage is already a real quota row above; the old combined "storage & token 未接入"
    // row was false. Token has no tenant-scoped read, and that is said plainly.
    expect(text()).toContain('模型 token 用量');
    expect(document.querySelector('[data-testid="ten4-source-storage"]')?.textContent).toContain(
      '平台未提供租户级读数',
    );
    expect(text()).not.toContain('存储与 token 用量');
    expect(document.querySelector('[data-testid="ten4-quota-storage"]')?.textContent).not.toContain('未接入');
  });

  it('shows a disabled resource as 禁用 and never renders -1 as a number', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve({
            tenant: QUOTA_OK.tenant,
            quotas: [
              { resourceType: 'assistant', roleQuota: 0, tenantQuota: 0, tenantUsed: 0, userUsed: 0, effective: 0 },
              { resourceType: 'tool', roleQuota: -1, tenantQuota: -1, tenantUsed: 1, userUsed: 0, effective: -1 },
            ],
            asOf: '2026-12-04T02:00:00Z',
          })
        : ok(url),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-platform-assistant"]') !== null, 'assistant');
    const assistant = document.querySelector('[data-testid="ten4-platform-assistant"]');
    expect(assistant?.textContent).toContain('上限 禁用');
    expect(assistant?.textContent).not.toContain('上限 0');
    expect(document.querySelector('[data-testid="ten4-platform-left-assistant"]')?.textContent).toContain('剩余 禁用');
    const tool = document.querySelector('[data-testid="ten4-platform-tool"]');
    expect(tool?.textContent).toContain('上限 不限');
    expect(tool?.textContent).not.toContain('-1');
  });

  it('reports an overrun instead of clamping the remainder to zero', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve({
            tenant: QUOTA_OK.tenant,
            quotas: [
              { resourceType: 'workflow', roleQuota: 2, tenantQuota: 2, tenantUsed: 9, userUsed: 5, effective: 2 },
            ],
            asOf: '2026-12-04T02:00:00Z',
          })
        : ok(url),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-platform-left-workflow"]') !== null, 'workflow');
    expect(document.querySelector('[data-testid="ten4-platform-left-workflow"]')?.textContent).toContain('已超出 3');
  });

  it('shows a true zero as 0 with its unit instead of converting it to empty', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve(QUOTA_OK)
        : Promise.resolve(
            url.includes('employee-stats')
              ? { byLifecycle: { active: 0, paused: 0, offboarding: 0 }, asOf: '2026-11-19T05:30:00Z' }
              : { totals: { runs: 0 }, asOf: '2026-11-19T05:31:00Z' },
          ),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    expect(document.querySelector('[data-testid="ten4-quota-employees"]')?.textContent).toContain('0 人');
    expect(document.querySelector('[data-testid="ten4-quota-runs"]')?.textContent).toContain('0 次');
    expect(document.querySelector('[data-testid="ten4-empty"]')).toBeNull();
  });

  it('renders a real empty state when neither live usage carries a usable total', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve(QUOTA_OK)
        : Promise.resolve(url.includes('employee-stats') ? { byLifecycle: {} } : { totals: {} }),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-empty"]') !== null, 'empty');
    expect(text()).toContain('当前还没有可展示的用量');
    expect(text()).toContain('缺失的额度不用 0 代替');
    expect(document.querySelector('[data-testid="ten4-quotas"]')).toBeNull();
    expect(text()).toContain('Default Tenant');
  });

  it('never substitutes the browser clock when a payload has no source timestamp', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve({ tenant: QUOTA_OK.tenant, quotas: QUOTA_OK.quotas })
        : Promise.resolve(url.includes('employee-stats') ? { total: 4 } : { totals: { runs: 9 } }),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    expect(text()).toContain('数据截至 时间未知');
    expect(document.querySelector('[data-testid="ten4-asof-employees"]')?.textContent).toContain('不能用浏览器时间代替');
    expect(document.querySelector('[data-testid="ten4-asof-runs"]')?.textContent).toContain('不能用浏览器时间代替');
    expect(document.querySelector('[data-testid="ten4-profile-asof"]')?.textContent).toContain('不能用浏览器时间代替');
    expect(text()).not.toMatch(/数据截至 20\d\d-\d\d-\d\d/);
  });

  it('turns three failed reads into human copy, a request id and retry', async () => {
    await mount(() =>
      Promise.reject(
        new ApiError('这个数据接口还没有接入。', {
          status: 404,
          body: '',
          url: '/agent-api/api/tenant-quota',
          requestId: 'req-ten-missing',
        }),
      ),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-error"]') !== null, 'error');
    expect(text()).toContain('这次没能读取租户用量');
    expect(text()).toContain('这块数据还没有接入');
    expect(text()).toContain('请求编号');
    expect(text()).toContain('req-ten-missing');
    expect(text()).not.toContain('404');
    expect(text()).not.toContain('HTTP');
    expect(document.querySelector('[data-testid="ten4-error"] button')).not.toBeNull();
  });

  it('keeps the successful usage rows when only one read fails', async () => {
    await mount((url) => {
      if (url.includes('employee-stats')) {
        return Promise.reject(
          new ApiError('没有查看这项数据的权限；请联系管理员开通。', {
            status: 403,
            body: '',
            url,
            requestId: 'req-ten-403',
          }),
        );
      }
      return ok(url);
    });
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    const employeeRow = document.querySelector('[data-testid="ten4-quota-employees"]');
    const runRow = document.querySelector('[data-testid="ten4-quota-runs"]');
    expect(employeeRow?.textContent).toContain('—');
    expect(employeeRow?.textContent).toContain('权限');
    expect(employeeRow?.textContent).toContain('req-ten-403');
    expect(runRow?.textContent).toContain('12');
    expect(text()).toContain('Default Tenant');
  });

  it('keeps employee and run usage when the quota read itself fails', async () => {
    await mount((url) => {
      if (url.includes('tenant-quota')) {
        return Promise.reject(
          new ApiError('数据服务暂时没有响应。', { status: 503, body: '', url, requestId: 'req-quota-503' }),
        );
      }
      return ok(url);
    });
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    const platform = document.querySelector('[data-testid="ten4-platform-quota"]');
    expect(platform?.textContent).toContain('平台配额暂不可读');
    expect(platform?.textContent).toContain('req-quota-503');
    expect(document.querySelector('[data-testid="ten4-quota-employees"]')?.textContent).toContain('3 人');
    expect(document.querySelector('[data-testid="ten4-quota-runs"]')?.textContent).toContain('12 次');
  });

  it('says a half of the platform read is unavailable instead of inventing its rows', async () => {
    await mount((url) =>
      url.includes('tenant-quota')
        ? Promise.resolve({ quotas: [], quotaError: 'unauthorized' })
        : ok(url),
    );
    await waitFor(settled, 'settled');
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    expect(text()).toContain('待核实');
    expect(text()).toContain('平台登录态已失效');
    expect(document.querySelector('[data-testid="ten4-platform-knowledge_space"]')).toBeNull();
  });

  it('serves zero-fetch preview states', async () => {
    await mount(() => Promise.resolve(EMPLOYEE_OK), '/tenant-quota?state=error');
    await waitFor(() => document.querySelector('[data-testid="ten4-error"]') !== null, 'forced error');
    expect(api.fetchJsonStrict).not.toHaveBeenCalled();
    expect(text()).toContain('预览状态');
  });

  it('does not leak engineering names into the page body', async () => {
    await mount(ok);
    await waitFor(() => document.querySelector('[data-testid="ten4-quotas"]') !== null, 'quotas');
    const body = text();
    for (const token of [
      '/api',
      'employee-stats',
      'run-stats',
      'tenant-quota',
      'HTTP',
      'tenant_id',
      'asOf',
      'byLifecycle',
      'totals',
      'knowledge_space',
      'resourceType',
    ]) {
      expect(body).not.toContain(token);
    }
  });

  it('keeps the quota grid inside the page at narrow widths', async () => {
    const css = await import('node:fs').then((fs) =>
      fs.readFileSync(`${process.cwd()}/src/modules/tenant/tenant.css`, 'utf8'),
    );
    expect(css).toContain('@media (max-width: 720px)');
    expect(css).toContain('grid-template-columns: 1fr');
    expect(css).toContain('overflow-wrap: anywhere');
  });
});
