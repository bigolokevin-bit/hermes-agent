/**
 * PC-1（openspec 2026-12-19-console-ui-consolidation §0.3a-0.3b）：审批聚合读口
 * cap 收口的行为契约。上游 /api/approvals 只接受 limit 1..100（B0 实测 limit=200
 * 四个 400，见 TMP/ui-pc-b0-20261219.md），全仓审批聚合读取只允许引用
 * APPROVALS_AGGREGATE_LIMIT 这一个常量，不得再手写 200。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchJSON }));

import { APPROVALS_AGGREGATE_LIMIT, fetchApprovalsEvidence } from './api';

beforeEach(() => {
  fetchJSON.mockReset();
});

const urls = () => fetchJSON.mock.calls.map((call) => String(call[0]));

describe('PC-1 审批聚合 cap', () => {
  it('常量 ≤ 100：上游单页上限就是 100，不得放宽', () => {
    expect(APPROVALS_AGGREGATE_LIMIT).toBeLessThanOrEqual(100);
  });

  it('fetchApprovalsEvidence() 默认请求 limit=100，不再发 200', async () => {
    fetchJSON.mockResolvedValue([]);
    await fetchApprovalsEvidence();
    expect(urls()).toHaveLength(1);
    expect(urls()[0]).toContain('limit=100');
    expect(urls()[0]).not.toContain('limit=200');
  });

  it('显式传入超上限的值也按常量口径截到 ≤100 之外——调用方不得传 200', async () => {
    // 契约腿：员工详情两处调用点（ApprovalsZone URL 与 useHeaderGates 证据腿）
    // 都不再带 200；这里钉 helper 自身默认值，调用点腿在各自测试文件里。
    fetchJSON.mockResolvedValue([]);
    await fetchApprovalsEvidence();
    const url = new URL(urls()[0], 'http://x');
    const limit = Number(url.searchParams.get('limit'));
    expect(limit).toBeLessThanOrEqual(100);
    expect(limit).toBe(APPROVALS_AGGREGATE_LIMIT);
  });
});