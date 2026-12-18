import { Link } from 'react-router';
import { Card, CardContent } from '@nous-research/ui/ui/components/card';

import type { DutyData } from '../duty/useDutyData';
import { ageText, IconArrowRight, IconCheck, IconInbox } from './OverviewPage_parts';
import { GATE_HUMAN } from './OverviewPage_sections';

/**
 * 工作台首屏「需要我处理」队列：只用工作台已经读到的四路数据
 * （待审批 / 失败运行 / 阻塞任务 / 可服务员工），不新开读口。
 * 队列只列有真实读数的类别；读失败的类别不请假行，交给「技术详情」里的重试。
 */
export type QueueRow = {
  key: 'approvals' | 'failedRuns' | 'blockedTasks' | 'readiness';
  count: number;
  title: string;
  reason: string;
  href: string;
  cta: string;
};

export type QueueReadiness = {
  confirmed: number | null;
  decidableDenom: number | null;
  failing: number | null;
  narrowestName: string | null;
} | null;

export function buildQueue(data: DutyData, readiness: QueueReadiness): QueueRow[] {
  const rows: QueueRow[] = [];
  const approvals = data.approvals.k === 'ready' ? data.approvals : null;
  const failed = data.failedRuns.k === 'ready' ? data.failedRuns : null;
  const blocked = data.blockedTasks.k === 'ready' ? data.blockedTasks : null;

  if (approvals && approvals.data.length > 0) {
    rows.push({
      key: 'approvals',
      count: approvals.data.length,
      title: `${approvals.data.length} 项审批等你处理`,
      reason: approvals.data[0]?.title ? `最早一项：${approvals.data[0].title}` : '确认或驳回后才能继续',
      href: '/approvals',
      cta: '去审批',
    });
  }
  if (failed && failed.data.length > 0) {
    rows.push({
      key: 'failedRuns',
      count: failed.data.length,
      title: `${failed.data.length} 次运行失败`,
      reason: '失败原因在运行记录里，需要有人看一次',
      href: '/work?tab=runs',
      cta: '看运行',
    });
  }
  if (blocked && blocked.data.length > 0) {
    rows.push({
      key: 'blockedTasks',
      count: blocked.data.length,
      title: `${blocked.data.length} 个任务被阻塞`,
      reason: blocked.data[0]?.title ? `其一：${blocked.data[0].title}` : '处理阻塞或重新指派',
      href: '/work?tab=board',
      cta: '去处理',
    });
  }
  if (readiness && readiness.confirmed === 0 && (readiness.decidableDenom ?? 0) > 0) {
    const gate = readiness.narrowestName ? GATE_HUMAN[readiness.narrowestName] ?? readiness.narrowestName : null;
    rows.push({
      key: 'readiness',
      count: 1,
      title: '现在没有可上岗的数字员工',
      reason: gate
        ? `${readiness.decidableDenom} 人里 0 人过关，主要卡在${gate}`
        : `${readiness.decidableDenom} 人里 0 人过关`,
      href: '/employees?tab=matrix',
      cta: '看能力验收',
    });
  } else if (readiness && readiness.confirmed === null && (readiness.failing ?? 0) > 0) {
    // 分母判不出时不写「0 / N」，但已证明未达的人数仍照实上屏。
    const gate = readiness.narrowestName ? GATE_HUMAN[readiness.narrowestName] ?? readiness.narrowestName : null;
    rows.push({
      key: 'readiness',
      count: readiness.failing as number,
      title: `${readiness.failing} 名员工暂不可上岗`,
      reason: gate ? `证据不全，先把${gate}补齐` : '证据不全，暂不能判定可服务总数',
      href: '/employees?tab=matrix',
      cta: '看能力验收',
    });
  }
  return rows;
}

export function WorkbenchQueue({
  data,
  readiness,
}: {
  data: DutyData;
  readiness: QueueReadiness;
}) {
  const queue = buildQueue(data, readiness);
  const loading =
    data.approvals.k === 'loading' && data.failedRuns.k === 'loading' && data.blockedTasks.k === 'loading';
  const partial = [data.approvals, data.failedRuns, data.blockedTasks].some((leg) => leg.k === 'error');
  const total = queue.reduce((n, row) => n + row.count, 0);

  return (
    <Card className="ov5-block ov5-queue" data-testid="ov6-queue">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconInbox className="ov5-i ov5-i-16" />
            需要我处理
          </h2>
          {loading ? null : <span className="ov5-hd-note">{total === 0 ? '没有待办' : `${total} 项`}</span>}
        </div>
        {loading ? (
          <div className="ov5-skeleton" aria-busy="true" aria-label="待办读取中">
            <span />
            <span />
            <span />
          </div>
        ) : queue.length === 0 ? (
          <div className="ov5-empty-line" data-testid="ov6-queue-empty">
            <IconCheck className="ov5-i ov5-i-16" />
            <span>{partial ? '已读到的来源里没有待办（有一项没读出来）。' : '现在没有需要你处理的事。'}</span>
          </div>
        ) : (
          <ul className="ov5-queue-list">
            {queue.map((row) => (
              <li className="ov5-queue-row" data-testid={`ov6-queue-${row.key}`} key={row.key}>
                <span className="ov5-queue-main">
                  <span className="ov5-queue-title">{row.title}</span>
                  <span className="ov5-queue-why">{row.reason}</span>
                </span>
                <Link className="ov5-queue-cta" to={row.href}>
                  {row.cta}
                  <IconArrowRight className="ov5-i ov5-i-14" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {queue.length === 0 ? (
          <div className="ov5-queue-next">
            <span>下一步可以先看：</span>
            <Link to="/work?tab=runs">运行记录</Link>
            <Link to="/employees?tab=matrix">验收案例</Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * 「继续上次工作」「最近验收」两张小卡：只消费已有 recentRuns / approvals，
 * 没有键就写没有，不做二次读口。
 */
export function ContinueAndAccept({
  data,
}: {
  data: DutyData;
}) {
  const runs = data.recentRuns.k === 'ready' ? data.recentRuns.data : null;
  const lastRun = runs && runs[0] ? runs[0] : null;
  const blocked = data.blockedTasks.k === 'ready' ? data.blockedTasks.data[0] : null;
  const approvals = data.approvals.k === 'ready' ? data.approvals.data : null;
  const decided = (approvals ?? []).filter((row) => row.status && row.status !== 'pending').slice(0, 2);

  return (
    <div className="ov5-homegrid r2" data-testid="ov6-continue">
      <Card className="ov5-block">
        <CardContent className="ov5-block-bd">
          <div className="ov5-block-hd">
            <h2>继续上次工作</h2>
            <Link to="/work?tab=runs">全部运行</Link>
          </div>
          {data.recentRuns.k === 'loading' ? (
            <div className="ov5-skeleton" aria-busy="true" aria-label="最近工作读取中"><span /></div>
          ) : lastRun ? (
            <div className="ov5-hlist">
              <div className="ov5-hrow">
                <span className="ov5-ht" title={lastRun.employeeId ?? lastRun.runId}>
                  {lastRun.employeeId ? `${lastRun.employeeId} 的最近一次运行` : `运行 ${lastRun.runId}`}
                </span>
                <span className="ov5-hm">{ageText(lastRun.startedAt)}</span>
              </div>
            </div>
          ) : blocked ? (
            <div className="ov5-hlist">
              <div className="ov5-hrow">
                <span className="ov5-ht" title={blocked.title ?? blocked.taskId}>{blocked.title ?? '未命名任务'}</span>
                <Link className="ov5-hgo" to="/work?tab=board">接着处理<IconArrowRight className="ov5-i ov5-i-14" /></Link>
              </div>
            </div>
          ) : (
            <div className="ov5-empty-line">
              <span>{data.recentRuns.k === 'error' ? '运行记录没读出来。' : '还没有运行记录。'}</span>
              {data.recentRuns.k === 'error' ? null : <Link to="/work?tab=board">从任务台账开始</Link>}
            </div>
          )}
        </CardContent>
      </Card>
      <Card className="ov5-block">
        <CardContent className="ov5-block-bd">
          <div className="ov5-block-hd">
            <h2>最近验收</h2>
            <Link to="/approvals?tab=history">全部决策</Link>
          </div>
          {data.approvals.k === 'loading' ? (
            <div className="ov5-skeleton" aria-busy="true" aria-label="最近验收读取中"><span /></div>
          ) : decided.length > 0 ? (
            <div className="ov5-hlist">
              {decided.map((row) => (
                <div className="ov5-hrow" key={row.approvalId}>
                  <span className="ov5-ht" title={row.title ?? row.approvalId}>{row.title ?? '未命名审批'}</span>
                  <span className="ov5-hm">{approvalStatusText(row.status)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="ov5-empty-line">
              <span>{data.approvals.k === 'error' ? '审批记录没读出来。' : '还没有已办结的验收。'}</span>
              {data.approvals.k === 'error' ? null : <Link to="/employees?tab=matrix">查看验收案例</Link>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function approvalStatusText(status?: string): string {
  switch (status) {
    case 'approved':
    case 'pass':
      return '已通过';
    case 'rejected':
    case 'denied':
      return '已驳回';
    case 'executed':
      return '已执行';
    case 'expired':
      return '已过期';
    default:
      return status ?? '—';
  }
}
