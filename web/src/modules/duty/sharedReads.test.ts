/**
 * 6 组重复读口的合并（2026-12-01，29→23 条）的行为契约：
 * - 同一条读数被两个消费面读到时只发一次请求（并发共享在飞 promise）；
 * - 多取不多显：今日 runs 一次读满 100 条，卡上仍只画 3 行；
 * - 失败保真：上游失败时每个消费面各自拿到同一次拒绝，不会被并成「无数据」；
 * - 落定后再读会重新发（单飞不是缓存，重试照原样重发）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchJSON }));

import { fetchBlockedTasks, fetchEmployees, fetchMatrix, fetchTodayRunRows } from './api';
import {
  readEmployeesPageBody,
  readMatrixPageBody,
  readTasksPageBody,
  readTodayRunStatsBody,
  readTodayRunsPage,
} from './sharedReads';

beforeEach(() => {
  fetchJSON.mockReset();
});

const urls = () => fetchJSON.mock.calls.map((call) => String(call[0]));

describe('A 今日 runs：逐时热力与「今日运行」卡共用一次翻页读', () => {
  it('两处并发取 ⇒ 只发一条 limit=100，卡只切前 3 行、计数按真响应', async () => {
    const items = Array.from({ length: 9 }, (_, i) => ({
      runId: `run_${i}`,
      status: 'completed',
      startedAt: '2026-12-02T01:00:00Z',
    }));
    fetchJSON.mockResolvedValueOnce({ items, nextCursor: null });
    const now = new Date('2026-12-02T01:00:00Z');
    const [page, card] = await Promise.all([readTodayRunsPage(now), fetchTodayRunRows(3, now)]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(urls()[0]).toContain('limit=100');
    // 数据多取：这次真读回 9 行；多显禁令：卡上只 3 行。
    expect(page.items).toHaveLength(9);
    expect(card.rows).toHaveLength(3);
    // 计数按这一份响应真带回的行，不按请求上限、也不按切片长度。
    expect(card.count.serverRows).toBe(9);
  });
});

describe('B 今日 run-stats：侧栏今日成本与总览今日明细共用一条 ISO 日窗', () => {
  it('两处并发取 ⇒ 只发一条，且是 bucket=day 的 ISO 窗', async () => {
    fetchJSON.mockResolvedValueOnce({ totals: { costUsd: 1.5, runs: 4 }, buckets: [] });
    const [first, second] = await Promise.all([readTodayRunStatsBody(), readTodayRunStatsBody()]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    const url = new URL(urls()[0], 'http://x');
    expect(url.pathname.endsWith('/run-stats')).toBe(true);
    expect(url.searchParams.get('bucket')).toBe('day');
    // ISO 窗（含 T），不是 date-only：日历日解析口径只有一条。
    expect(url.searchParams.get('from')).toContain('T');
    expect(url.searchParams.get('from')).toMatch(/Z$/);
  });
});

describe('D 员工目录：侧栏徽标与总览员工腿共用一条 limit=200', () => {
  it('两处并发取 ⇒ 只发一条 limit=200，消费行数一致', async () => {
    const items = [
      { employeeId: 'emp_1', name: '甲', lifecycleState: 'active' },
      { employeeId: 'emp_2', name: '乙', lifecycleState: 'active' },
      { employeeId: 'emp_3', name: '丙', lifecycleState: 'active' },
    ];
    fetchJSON.mockResolvedValueOnce({ items, nextCursor: null });
    const [body, page] = await Promise.all([readEmployeesPageBody(), fetchEmployees()]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(urls()[0]).toContain('/employees?limit=200');
    expect((body as { items: unknown[] }).items).toHaveLength(3);
    expect(page.rows).toHaveLength(3);
  });
});

describe('E 风险矩阵：侧栏本月配额与总览矩阵共用一条 limit=200', () => {
  it('两处并发取 ⇒ 只发一条 limit=200', async () => {
    fetchJSON.mockResolvedValueOnce({ items: [{ employeeId: 'emp_1', budget: { monthlyCostUsd: 3 } }] });
    const [body, matrix] = await Promise.all([readMatrixPageBody(), fetchMatrix()]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(urls()[0]).toContain('/matrix?limit=200');
    expect(body.items).toHaveLength(1);
    expect(matrix.items).toHaveLength(1);
  });
});

describe('F 任务：侧栏未完成数与总览阻塞卡共用一条 limit=200', () => {
  it('两处并发取 ⇒ 只发一条，阻塞卡前端筛出前 3 行', async () => {
    const items = [
      { taskId: 't1', status: 'blocked' },
      { taskId: 't2', status: 'done' },
      { taskId: 't3', status: 'blocked' },
      { taskId: 't4', status: 'blocked' },
      { taskId: 't5', status: 'blocked' },
    ];
    fetchJSON.mockResolvedValueOnce({ items, nextCursor: null });
    const [body, blocked] = await Promise.all([readTasksPageBody(), fetchBlockedTasks(3)]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(urls()[0]).toContain('/tasks?limit=200');
    expect((body as { items: unknown[] }).items).toHaveLength(5);
    expect(blocked.map((row) => row.taskId)).toEqual(['t1', 't3', 't4']);
  });

  it('保真：单页没取尽时退回服务端 blocked 筛选，不拿前端筛冒充前三行', async () => {
    fetchJSON
      .mockResolvedValueOnce({ items: [{ taskId: 't1', status: 'blocked' }], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce([
        { taskId: 'b1', status: 'blocked' },
        { taskId: 'b2', status: 'blocked' },
        { taskId: 'b3', status: 'blocked' },
      ]);
    const blocked = await fetchBlockedTasks(3);

    expect(fetchJSON).toHaveBeenCalledTimes(2);
    const fallback = new URL(urls()[1], 'http://x');
    expect(fallback.pathname.endsWith('/tasks')).toBe(true);
    expect(fallback.searchParams.get('status')).toBe('blocked');
    expect(fallback.searchParams.get('limit')).toBe('3');
    expect(blocked).toHaveLength(3);
  });
});

describe('失败保真与「单飞不是缓存」', () => {
  it('上游失败 ⇒ 两个并发消费各自拿到同一拒绝（只发一次）；落定后再读会重新发', async () => {
    fetchJSON.mockRejectedValueOnce(new Error('boom'));
    const [first, second] = await Promise.allSettled([readEmployeesPageBody(), readEmployeesPageBody()]);

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    expect(first.status).toBe('rejected');
    expect(second.status).toBe('rejected');

    fetchJSON.mockResolvedValueOnce({ items: [], nextCursor: null });
    const body = await readEmployeesPageBody();
    expect(fetchJSON).toHaveBeenCalledTimes(2);
    expect(body).toEqual({ items: [], nextCursor: null });
  });
});
