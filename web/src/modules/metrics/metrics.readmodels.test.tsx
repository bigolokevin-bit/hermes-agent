// @vitest-environment jsdom
/**
 * S5 尾项 — 成本/指标前台接线行为契约（ModelPrice + cost-summary 读口）。
 *
 * ① 价目直读 `/agent-api/api/model-prices`（ModelPrice 读口），不再读旧
 *    `/api/model-prices`；每行分别标「输入」「输出」；未知单价显式「未知」，
 *    不再把整列藏掉/禁用。
 * ② 环比窗口与数据窗对齐：cmp 表的当前/上一周期按同一组 UTC 自然日窗口取数，
 *    成本取 `/agent-api/api/employees/cost-summary?window=1d|7d|30d` 的 totals。
 * ③ 成本明细的当前窗口优先取 cost-summary 的 items/totals。
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api-error';

const api = vi.hoisted(() => ({ fetchJsonStrict: vi.fn() }));
const clip = vi.hoisted(() => ({ copyTextToClipboard: vi.fn() }));
vi.mock('@/lib/fetchJson', () => ({ fetchJsonStrict: api.fetchJsonStrict }));
vi.mock('@/lib/clipboard', () => ({ copyTextToClipboard: clip.copyTextToClipboard }));

import { MetricsModulePage } from './MetricsModulePage';
import { alignedCostWindow, formatPricePart, priceCellText, readCostSummary, readPricing } from './metrics';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FROZEN = '2026-11-19T12:00:00.000Z';
const FROZEN_MS = Date.parse(FROZEN);

let root: Root | null = null;

function q(id: string): Element | null {
  return document.querySelector(`[data-testid="${id}"]`);
}

function text(id: string): string {
  return q(id)?.textContent?.trim() ?? '';
}

async function waitFor(cond: () => boolean, label = 'condition'): Promise<void> {
  for (let tick = 0; tick < 600; tick += 1) {
    if (cond()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
  throw new Error(`waitFor: ${label} never became true`);
}

const ACTIVITY = { cells: [], max: null, from: '2026-11-12T16:00:00Z', to: '2026-11-19T15:59:59Z', tz: 'Asia/Shanghai' };
const STATS = {
  from: '2026-11-18T16:00:00.000Z',
  to: '2026-11-19T15:59:59.000Z',
  bucket: 'hour',
  buckets: [],
  totals: { runs: 3, succeeded: 2, failed: 1, running: 0, sampleCount: 2, successRate: 0.66 },
};
const EMPLOYEES = { items: [{ employeeId: 'emp_aaaa1111bbbb2222', name: '小鲤' }], nextCursor: null };
const LEDGER = { items: [], missingEmployeeIds: [] };
const HERMES_USAGE = {
  by_model: [{ model: 'alpha', input_tokens: 1000, output_tokens: 200, api_calls: 9 }],
  asOf: FROZEN,
};

const MODEL_PRICES = {
  configured: true,
  currency: 'USD',
  unit: 'USD_per_million_tokens',
  items: [
    {
      provider: 'acme',
      model: 'alpha',
      unit: 'USD_per_million_tokens',
      effectiveFrom: '2026-11-01T00:00:00.000Z',
      inputPerMillion: 15,
      outputPerMillion: 60,
      source: 'configured',
    },
    {
      provider: 'acme',
      model: 'beta',
      unit: 'USD_per_million_tokens',
      effectiveFrom: null,
      inputPerMillion: null,
      outputPerMillion: null,
      source: 'configured',
    },
  ],
  providerRates: [],
  fallback: null,
  reason: null,
};

const COST_BY_WINDOW: Record<string, unknown> = {
  '1d': {
    window: '1d',
    from: '2026-11-19',
    to: '2026-11-19',
    items: [
      {
        employeeId: 'emp_aaaa1111bbbb2222',
        name: '小鲤',
        costUsd: 2.5,
        tokensUsed: 1000,
        lastUpdatedAt: '2026-11-19T03:00:00.000Z',
      },
    ],
    totals: { costUsd: 2.5, tokensUsed: 1000, coveredEmployees: 1, totalEmployees: 1 },
  },
  '7d': {
    window: '7d',
    from: '2026-11-13',
    to: '2026-11-19',
    items: [],
    totals: { costUsd: 7.5, tokensUsed: 3000, coveredEmployees: 1, totalEmployees: 1 },
  },
  '30d': {
    window: '30d',
    from: '2026-10-21',
    to: '2026-11-19',
    items: [],
    totals: { costUsd: 30.5, tokensUsed: 9000, coveredEmployees: 1, totalEmployees: 1 },
  },
};

function router(overrides: { prices?: () => Promise<unknown>; costSummary?: (w: string) => Promise<unknown> } = {}) {
  return (url: string): Promise<unknown> => {
    const at = new URL(url, 'http://localhost');
    if (at.pathname.endsWith('/api/run-activity')) return Promise.resolve(ACTIVITY);
    if (at.pathname.endsWith('/api/run-stats')) return Promise.resolve(STATS);
    if (at.pathname.endsWith('/api/employees')) return Promise.resolve(EMPLOYEES);
    if (at.pathname.endsWith('/api/employees/cost-summary')) {
      const w = at.searchParams.get('window') ?? '';
      return overrides.costSummary ? overrides.costSummary(w) : Promise.resolve(COST_BY_WINDOW[w] ?? { items: [] });
    }
    if (at.pathname.endsWith('/api/model-prices')) {
      return overrides.prices ? overrides.prices() : Promise.resolve(MODEL_PRICES);
    }
    if (at.pathname.endsWith('/api/hermes-usage')) return Promise.resolve(HERMES_USAGE);
    if (at.pathname.endsWith('/api/budget-usage')) return Promise.resolve(LEDGER);
    return Promise.resolve({});
  };
}

async function mount(handler: (url: string) => Promise<unknown>, entry = '/metrics'): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  api.fetchJsonStrict.mockReset();
  api.fetchJsonStrict.mockImplementation(handler);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <MetricsModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => document.querySelector('.met5-skeleton') === null, 'state settled');
}

function urls(): string[] {
  return api.fetchJsonStrict.mock.calls.map((call) => String(call[0]));
}

function detailRow(name: string): Element | null {
  return (
    [...document.querySelectorAll('[data-testid^="met6-row-"]')].find(
      (row) => row.querySelector('.met6-rowname')?.textContent === name,
    ) ?? null
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(FROZEN));
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('S5 尾项 — ModelPrice 读口解析', () => {
  it('parses ModelPrice items (model/provider/input/output/effectiveFrom) and keeps nulls unknown', () => {
    const parsed = readPricing(MODEL_PRICES);
    expect(parsed.kind).toBe('ok');
    if (parsed.kind !== 'ok') return;
    expect(parsed.configured).toBe(true);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      modelId: 'alpha',
      provider: 'acme',
      inputPerMillion: 15,
      outputPerMillion: 60,
      currency: 'USD',
      asOf: '2026-11-01T00:00:00.000Z',
    });
    expect(parsed.rows[1].inputPerMillion).toBeNull();
    expect(parsed.rows[1].outputPerMillion).toBeNull();
  });

  it('reports unconfigured pricing explicitly instead of as an empty list', () => {
    const parsed = readPricing({
      configured: false,
      currency: 'USD',
      unit: 'USD_per_million_tokens',
      items: [],
      reason: 'pricing.config_not_configured',
    });
    expect(parsed.kind).toBe('ok');
    if (parsed.kind !== 'ok') return;
    expect(parsed.configured).toBe(false);
    expect(parsed.reason).toBe('pricing.config_not_configured');
  });

  it('formats unknown prices as 未知 and names input/output', () => {
    expect(formatPricePart(null, 'USD')).toBe('未知');
    expect(priceCellText(null)).toBe('未知');
    expect(priceCellText({ modelId: 'alpha', label: 'alpha', inputPerMillion: 15, outputPerMillion: null, currency: 'USD', asOf: null })).toBe(
      '输入 $15.00 / 百万 token · 输出 未知',
    );
  });
});

describe('S5 尾项 — 环比窗口与数据窗对齐', () => {
  it('aligns each preset to the same UTC natural-day window used by cost-summary', () => {
    const day = alignedCostWindow(new Date(FROZEN_MS), '24h');
    expect(day.window).toBe('1d');
    expect(day.keys).toEqual(['2026-11-19']);
    expect(day.prevKeys).toEqual(['2026-11-18']);
    expect(day.rangeFrom).toBe('2026-11-19T00:00:00.000Z');
    expect(day.rangeTo).toBe(FROZEN);
    expect(day.prevRangeFrom).toBe('2026-11-18T00:00:00.000Z');
    expect(day.prevRangeTo).toBe('2026-11-19T00:00:00.000Z');

    const week = alignedCostWindow(new Date(FROZEN_MS), '7d');
    expect(week.window).toBe('7d');
    expect(week.keys).toHaveLength(7);
    expect(week.keys[0]).toBe('2026-11-13');
    expect(week.keys[6]).toBe('2026-11-19');
    expect(week.prevKeys[0]).toBe('2026-11-06');
    expect(week.prevKeys[6]).toBe('2026-11-12');

    const month = alignedCostWindow(new Date(FROZEN_MS), '30d');
    expect(month.window).toBe('30d');
    expect(month.keys).toHaveLength(30);
    expect(month.keys[0]).toBe('2026-10-21');
    expect(month.keys[29]).toBe('2026-11-19');
  });

  it('parses cost-summary totals/items and rejects a payload without totals', () => {
    const parsed = readCostSummary(COST_BY_WINDOW['7d']);
    expect(parsed.kind).toBe('ok');
    if (parsed.kind === 'ok') {
      expect(parsed.value.window).toBe('7d');
      expect(parsed.value.totals.costUsd).toBe(7.5);
      expect(parsed.value.totals.coveredEmployees).toBe(1);
    }
    expect(readCostSummary({ items: [] }).kind).toBe('invalid');
  });
});

describe('S5 尾项 — 指标页接线', () => {
  it('reads /agent-api/api/model-prices, labels input/output per row and shows 未知 for null prices', async () => {
    await mount(router());
    await waitFor(() => q('met6-price-rows') !== null, 'price rows');
    const all = urls();
    expect(all.some((url) => url.includes('/agent-api/api/model-prices'))).toBe(true);
    expect(all.some((url) => url.includes('/api/models/pricing'))).toBe(false);
    const rows = [...document.querySelectorAll('[data-testid="met6-price-rows"] li')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('输入');
    expect(rows[0].textContent).toContain('$15.00 / 百万 token');
    expect(rows[0].textContent).toContain('输出');
    expect(rows[0].textContent).toContain('$60.00 / 百万 token');
    expect(rows[1].textContent).toContain('输入 未知');
    expect(rows[1].textContent).toContain('输出 未知');
    // 未知价不是「禁用」：价目卡上没有 disabled/aria-disabled 控件或禁用标记。
    const card = q('met6-price');
    expect(card?.querySelector('[disabled]')).toBeNull();
    expect(card?.querySelector('[aria-disabled="true"]')).toBeNull();
  });

  it('shows the 标价 column in model view even when price is unknown, with 未知 instead of hiding it', async () => {
    await mount(
      router({ prices: () => Promise.reject(new ApiError('down', { status: 503, body: '', url: 'model-prices' })) }),
      '/metrics?view=model',
    );
    await waitFor(() => detailRow('alpha') !== null, 'detail row');
    expect(text('metO-fmt-th-price')).toContain('标价');
    const alpha = detailRow('alpha');
    const cells = [...(alpha?.querySelectorAll('td') ?? [])];
    const priceCell = cells[4]?.textContent?.trim() ?? '';
    expect(priceCell).toBe('未知');
    expect(priceCell).not.toContain('禁用');
  });

  it('labels input/output in the model detail 标价 cell for a priced model', async () => {
    await mount(router(), '/metrics?view=model');
    await waitFor(() => detailRow('alpha') !== null, 'detail row');
    const alpha = detailRow('alpha');
    const cells = [...(alpha?.querySelectorAll('td') ?? [])];
    expect(cells[4]?.textContent?.trim()).toBe('输入 $15.00 / 百万 token · 输出 $60.00 / 百万 token');
  });

  it('uses cost-summary window=1d totals for the cost detail and alignment for the comparison table', async () => {
    await mount(router());
    await waitFor(() => q('met6-cmp-cost-24h') !== null, 'cmp cost');
    await waitFor(() => text('met6-cat-total') === '$2.50', 'cost total from cost-summary');
    const all = urls();
    expect(all.some((url) => url.includes('/agent-api/api/employees/cost-summary?window=1d'))).toBe(true);
    // cmp 24h cost comes from cost-summary totals, not from a ledger fan-out guess.
    expect(text('met6-cmp-cost-24h')).toBe('$2.50');
    expect(text('met6-cmp-cost-7d')).toBe('$7.50');
    expect(text('met6-cmp-cost-30d')).toBe('$30.50');
    // 当前窗口与上一周期 runs 共用同一组 UTC 自然日边界。
    const runsUrls = all.filter((url) => url.includes('/api/run-stats'));
    expect(
      runsUrls.some(
        (url) =>
          url.includes('from=2026-11-19T00%3A00%3A00.000Z') &&
          url.includes('to=2026-11-19T12%3A00%3A00.000Z'),
      ),
    ).toBe(true);
    expect(
      runsUrls.some(
        (url) =>
          url.includes('from=2026-11-18T00%3A00%3A00.000Z') &&
          url.includes('to=2026-11-19T00%3A00%3A00.000Z'),
      ),
    ).toBe(true);
    // 上一周期成本按同一组 UTC 自然日键取账本（24h 的前一窗口 = 2026-11-18）。
    expect(
      all.some(
        (url) =>
          url.includes('/api/budget-usage') &&
          url.includes('periodKind=day') &&
          url.includes('period=2026-11-18'),
      ),
    ).toBe(true);
    expect(text('met6-cmp-row-24h')).toContain('自然日');
    expect(text('met6-cmp-row-24h')).not.toContain('本月 vs 上月');
  });
});
