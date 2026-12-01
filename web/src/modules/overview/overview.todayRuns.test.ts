// 今日 24 小时的读口：日界按 Asia/Shanghai，且必须跟着 nextCursor 翻页。
// 单页 200 条只是下限：游标没取尽时返回 truncated=true，页面据此改口径；
// 页数触顶（5 页 / 1000 条）也必须停下并标 truncated，不能无限翻。
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchJSON }));

import {
  TODAY_RUNS_LIMIT,
  TODAY_RUNS_MAX_PAGES,
  fetchTodayRuns,
  shanghaiDayStart,
} from './api';

beforeEach(() => {
  fetchJSON.mockReset();
});

describe('shanghaiDayStart：北京日界与浏览器本机时区无关', () => {
  it('北京 00:00 的边界两侧分别落在前一日/当日', () => {
    // UTC 15:59 = 北京 23:59（前一日）；UTC 16:00 = 北京次日 00:00。
    expect(shanghaiDayStart(new Date('2026-12-01T15:59:00Z')).toISOString()).toBe(
      '2026-11-30T16:00:00.000Z',
    );
    expect(shanghaiDayStart(new Date('2026-12-01T16:00:00Z')).toISOString()).toBe(
      '2026-12-01T16:00:00.000Z',
    );
    // UTC 20:00 = 北京次日 04:00，仍属于北京 12-01 这一个历日。
    expect(shanghaiDayStart(new Date('2026-12-01T20:00:00Z')).toISOString()).toBe(
      '2026-12-01T16:00:00.000Z',
    );
  });
});

describe('fetchTodayRuns：读 nextCursor 翻页', () => {
  it('两页拼接：第二页带第一页的游标，取尽后 truncated=false', async () => {
    fetchJSON
      .mockResolvedValueOnce({ items: [{ id: 'r1' }], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ items: [{ id: 'r2' }, { id: 'r3' }], nextCursor: null });
    const now = new Date('2026-12-02T01:00:00Z');
    const page = await fetchTodayRuns(now);
    expect(page.items.map((row) => (row as { id: string }).id)).toEqual(['r1', 'r2', 'r3']);
    expect(page.truncated).toBe(false);
    expect(fetchJSON).toHaveBeenCalledTimes(2);
    const firstUrl = new URL(fetchJSON.mock.calls[0][0] as string, 'http://x');
    const secondUrl = new URL(fetchJSON.mock.calls[1][0] as string, 'http://x');
    expect(firstUrl.searchParams.get('since')).toBe(shanghaiDayStart(now).toISOString());
    expect(firstUrl.searchParams.get('limit')).toBe(String(TODAY_RUNS_LIMIT));
    expect(firstUrl.searchParams.get('cursor')).toBeNull();
    expect(secondUrl.searchParams.get('cursor')).toBe('cursor-2');
    expect(secondUrl.searchParams.get('since')).toBe(shanghaiDayStart(now).toISOString());
  });

  it('游标始终不空：翻到页数上限就停，并标 truncated=true', async () => {
    fetchJSON.mockImplementation(async () => ({ items: [{ id: 'r' }], nextCursor: 'more' }));
    const page = await fetchTodayRuns(new Date('2026-12-02T01:00:00Z'));
    expect(fetchJSON).toHaveBeenCalledTimes(TODAY_RUNS_MAX_PAGES);
    expect(page.items).toHaveLength(TODAY_RUNS_MAX_PAGES);
    expect(page.truncated).toBe(true);
  });

  it('回包没有可读的 items 数组：抛错给失败态，不当成「今日零 run」', async () => {
    fetchJSON.mockResolvedValueOnce({ ok: true });
    await expect(fetchTodayRuns(new Date('2026-12-02T01:00:00Z'))).rejects.toThrow('items');
  });
});
