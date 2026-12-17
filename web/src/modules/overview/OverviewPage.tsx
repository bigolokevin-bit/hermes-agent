import { failureCopy } from '@/components/console/failureCopy';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@nous-research/ui/ui/components/button';
import { Card, CardContent } from '@nous-research/ui/ui/components/card';

import { buildReadiness } from '../duty/aggregate';
import { fetchMatrix, load } from '../duty/api';
import { readTodayRunStatsBody } from '../duty/sharedReads';
import { dashed, usd } from '../duty/format';
import { useDutyData, type DutyData, type DutyLegKey } from '../duty/useDutyData';
import { DUTY_RANGES, DEFAULT_DUTY_RANGE, dutyRange, parseDutyRange, type DutyRangeId } from '../duty/dutyRange';
import { num } from '../duty/types';
import type { Loadable, MatrixBody, RunStatsBody } from '../duty/types';
import {
  buildKpis,
  overviewSummaryText,
  sourceStamp,
  OVERVIEW_GAP,
  type OverviewSummaryRow,
} from './overview';
import {
  fetchHealthSources,
  fetchHermesSummary,
  fetchOverviewSummary,
  fetchTodayRuns,
  fetchTrendRuns,
  type HealthSourcesBody,
  type HermesSummaryBody,
  type OverviewSummaryBody,
} from './api';
import { COST_CALIBER_TEXT } from '../metrics/costCaliberNote';
import {
  AsofLine,
  Freshness,
  HEALTH_LABEL,
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconCopy,
  IconDownload,
  IconRefresh,
  IconSearch,
  IconServer,
  IssueRows,
  PageStampContext,
  RequestId,
  sumCost,
} from './OverviewPage_parts';
import {
  Blockers,
  GATE_HUMAN,
  HourActivity,
  KpiStrip,
  PendingCard,
  RecentActivity,
  Trend,
  WeekTable,
} from './OverviewPage_sections';
import './overview.css';

export type OverviewSource =
  | keyof DutyData
  | 'matrix'
  | 'probe'
  | 'health'
  | 'summary'
  | 'trend'
  | 'dayStats'
  | 'todayHours';

function keepReady<T>(prev: Loadable<T>): Loadable<T> {
  return prev.k === 'ready' ? prev : { k: 'loading' };
}

type Forced = 'loading' | 'empty' | 'error';

export function OverviewView({
  data,
  matrix,
  probe,
  health,
  summary,
  trend,
  dayStats,
  todayHours,
  loading,
  onRetry,
  onRetryToday,
  rangeId = DEFAULT_DUTY_RANGE,
  onRange,
  rangeInvalid = null,
}: {
  data: DutyData;
  matrix: Loadable<MatrixBody>;
  /** OM-15：服务探针读数（hermes-summary）；缺席按读取中，不猜测。 */
  probe?: Loadable<HermesSummaryBody>;
  /** /health/sources：阻塞条的服务数。 */
  health?: Loadable<HealthSourcesBody>;
  /** /overview/summary：BFF 聚合的今日成本（运行统计口径）兜底主数字。 */
  summary?: Loadable<OverviewSummaryBody>;
  /** 趋势首选读口（本模块 run-stats 腿，带 totals）；空/失败回落 duty 的 stats14。 */
  trend?: Loadable<RunStatsBody>;
  /** 今日运行明细读口（/run-stats 北京日窗，带 succeeded/cancelled/p95/窗口）。 */
  dayStats?: Loadable<RunStatsBody>;
  /** 今日 24 小时读口（/runs?since=本机今日 00:00）；缺席按读取中。 */
  todayHours?: Loadable<unknown>;
  loading: boolean;
  onRetry: (source?: OverviewSource) => void;
  /** 今日逐时腿自己的重试（只重读这一条，不整批重读）。 */
  onRetryToday?: () => void;
  /** OM-04：?range= 四档窗口；onRange 缺席时（夹具直渲染）不画分段控件。 */
  rangeId?: DutyRangeId;
  onRange?: (id: DutyRangeId) => void;
  rangeInvalid?: string | null;
}) {
  const range = dutyRange(rangeId);
  const stats = data.stats.k === 'ready' ? data.stats.data : null;
  const budgetDay = data.budgetDay.k === 'ready' ? data.budgetDay.data : null;
  const budgetMonth = data.budgetMonth.k === 'ready' ? data.budgetMonth.data : null;
  const approvalStats = data.approvalStats.k === 'ready' ? data.approvalStats.data : null;
  const employees = data.employees.k === 'ready' ? data.employees.data.length : null;
  const kpis = buildKpis({
    stats,
    todayStats: data.todayStats.k === 'ready' ? data.todayStats.data : null,
    approvalStats,
    budgetDay,
    budgetMonth,
    totalEmployeesFallback: employees,
    matrix,
  });
  // 月实扣只认月账本自身；日账本没读到时整卡成本口径不上屏（不让月数字孤立显眼）。
  const monthActual =
    data.budgetDay.k === 'ready' && budgetMonth
      ? sumCost(budgetMonth.items as Array<{ costUsd?: number | null }> | undefined)
      : null;
  const liveCostUsd =
    summary?.k === 'ready' ? num(summary.data.todayCostUsd?.value) : null;
  // 单卡不再画无轴火花小图：14 天趋势只由下方的 Trend 块承担，避免「图坏了」的观感。
  // 在跑数：先认统计源的 totals.running；今日总运行数为 0 时，列表为空即可证明在跑=0。
  // 其它情况（今日有运行但统计没给 running）保持「—」，不拿前 3 行列表冒充全量。
  const runningFromEmptyList =
    data.todayRuns.k === 'ready' && kpis.runs === 0 ? 0 : null;
  const runningToday =
    data.todayStats.k === 'ready' ? data.todayStats.data?.totals?.running ?? runningFromEmptyList : null;
  const healthSources = [
    { label: '员工统计', state: data.employees },
    { label: '运行统计', state: data.stats },
    { label: '今日运行', state: data.todayStats },
    { label: '审批统计', state: data.approvalStats },
    { label: '成本账本', state: data.budgetDay },
    { label: '风险矩阵', state: matrix },
  ];
  const coreStates = [data.employees, data.stats, data.todayStats, data.approvalStats, data.budgetDay];
  const allError = coreStates.every((state) => state.k === 'error');
  const anyLoading = coreStates.some((state) => state.k === 'loading');
  // 首屏元数据等全部读口（含四门证据/探针/健康/聚合）落定再出数字：
  // 否则截图会停在半加载态，把「读取中」误读成占位词。
  const criticalWaiting =
    anyLoading ||
    (data.readiness !== undefined && data.readiness.k === 'loading') ||
    (probe !== undefined && probe.k === 'loading') ||
    (health !== undefined && health.k === 'loading') ||
    (summary !== undefined && summary.k === 'loading') ||
    (dayStats !== undefined && dayStats.k === 'loading');
  const firstError = coreStates.find((state) => state.k === 'error');

  // OM-15：健康卡两段式——服务探针真读数（gateway.status/updated_at），本页读数只做合成脚注。
  const probeState: Loadable<HermesSummaryBody> = probe ?? { k: 'loading' };
  const probeGateway = probeState.k === 'ready' ? probeState.data.gateway : null;
  const probeUpdatedAt =
    probeGateway && typeof probeGateway.updated_at === 'string' && probeGateway.updated_at
      ? probeGateway.updated_at
      : null;
  const probeStatus =
    probeGateway && typeof probeGateway.status === 'string' && probeGateway.status
      ? probeGateway.status
      : null;
  const probeForStamp: Loadable<unknown> =
    probeState.k === 'ready' ? { k: 'ready', data: { asOf: probeUpdatedAt } } : (probeState as Loadable<unknown>);
  const probeText = probeStatus
    ? HEALTH_LABEL[probeStatus] ?? probeStatus
    : probeState.k === 'error'
      ? probeState.notWired || probeState.status === 404 ? '未接' : failureCopy('label').headline
      : '—';
  const healthSynthesis = healthSources.every((s) => s.state.k === 'ready')
    ? '本页六路读数全部就绪'
    : healthSources
        .filter((s) => s.state.k !== 'ready')
        .map((s) => `${s.label}未就绪`)
        .join(' · ');

  // OM-13：摘要复制——纯函数拼文本，不新增请求、不做金额反推，缺值一律「—」。
  const asOfShown = (state: { k: string } | null | undefined): string | null =>
    state && state.k === 'ready' ? sourceStamp(state as Loadable<unknown>).shown : null;
  const summaryRows: OverviewSummaryRow[] = [
    {
      label: '员工',
      value: `在编 ${dashed(kpis.total)} · 在岗 ${dashed(kpis.active)} · 有风险 ${dashed(kpis.atRisk)}`,
      source: '员工统计 / 风险矩阵',
      stamp: [sourceStamp(data.stats).shown, sourceStamp(matrix).shown].filter(Boolean).sort().pop() ?? null,
    },
    {
      label: '今日运行',
      value: `今日 ${dashed(kpis.runs)} · 失败 ${dashed(kpis.failed)} · 失败率 ${kpis.failureRate === null ? '—' : `${kpis.failureRate}%`}`,
      source: '运行统计（今日）',
      stamp: sourceStamp(data.todayStats).shown,
    },
    { label: '待审批', value: dashed(kpis.pending), source: '审批统计', stamp: sourceStamp(data.approvalStats).shown },
    {
      label: '今日成本',
      value: kpis.costUsd === null ? '—' : usd(kpis.costUsd),
      source: '成本账本（日）',
      stamp: sourceStamp(data.budgetDay).shown,
    },
    { label: '健康检查（服务探针）', value: probeText, source: 'GET /api/hermes-summary', stamp: sourceStamp(probeForStamp).shown },
  ];
  const summaryAsOf =
    [
      asOfShown(data.stats), asOfShown(data.todayStats), asOfShown(data.approvalStats),
      asOfShown(data.budgetDay), asOfShown(probeForStamp),
    ]
      .filter((s): s is string => Boolean(s))
      .sort()
      .pop() ?? null;
  const summaryRowsKey = summaryRows.map((r) => `${r.label}|${r.value}|${r.source}|${r.stamp}`).join(';');
  const summaryText = useMemo(
    () => overviewSummaryText({ asOf: summaryAsOf, rows: summaryRows, costCaliber: COST_CALIBER_TEXT }),
    // rows 每次渲染重建，以序列化键比较避免无谓重算；不读浏览器时钟。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summaryAsOf, summaryRowsKey],
  );
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const fallbackRef = useRef<HTMLTextAreaElement | null>(null);
  const copySummary = useCallback(() => {
    const fail = () => {
      setCopyState('fail');
      try {
        fallbackRef.current?.focus();
        fallbackRef.current?.select();
      } catch {
        // jsdom 没有实现 select，忽略。
      }
    };
    if (typeof navigator.clipboard?.writeText === 'function') {
      navigator.clipboard.writeText(summaryText).then(
        () => setCopyState('ok'),
        fail,
      );
    } else {
      fail();
    }
  }, [summaryText]);

  const allReady = coreStates.every((state) => state.k === 'ready');
  const attentionParts: string[] = [];
  if (kpis.failed !== null && kpis.failed > 0) attentionParts.push(`${kpis.failed} 次运行失败`);
  if (kpis.pending !== null && kpis.pending > 0) attentionParts.push(`${kpis.pending} 项审批待处理`);
  if (kpis.atRisk !== null && kpis.atRisk > 0) attentionParts.push(`${kpis.atRisk} 名员工需关注`);
  // Oracle P1-13 / UI-02：页头摘要与 KPI 卡一「可服务员工」必须同一口径——直接复用
  // duty 的 buildReadiness，输入与 KpiStrip 逐字相同（员工目录 / 员工统计 / 四门证据），
  // 不自造第二套口径。证据不全或分母不可判时 confirmed/buckets 为 null：不假 0、不误报。
  const employeeRows = data.employees.k === 'ready' ? data.employees.data : null;
  const readinessEvidence = data.readiness && data.readiness.k === 'ready' ? data.readiness.data : null;
  const readiness = useMemo(
    () => buildReadiness(employeeRows, stats, readinessEvidence),
    [employeeRows, stats, readinessEvidence],
  );
  const limitedCount = readiness.buckets ? readiness.buckets.failing : null;
  // topGate 沿 KpiStrip 同一口径：拦下最多的可判定门（readiness.narrowest 即同一定义）。
  const topGate = readiness.narrowest;
  const gateWhy = topGate ? `，主要卡在${GATE_HUMAN[topGate.name] ?? topGate.name}` : '';
  if (readiness.confirmed === 0 && readiness.decidableDenom !== null && readiness.decidableDenom > 0) {
    attentionParts.push(
      limitedCount !== null && limitedCount > 0
        ? `可服务员工 0 / ${readiness.decidableDenom}（${limitedCount} 人受限${gateWhy}）`
        : `可服务员工 0 / ${readiness.decidableDenom}${gateWhy}`,
    );
  } else if (limitedCount !== null && limitedCount > 0) {
    attentionParts.push(`${limitedCount} 名员工受限，暂不可上岗${gateWhy}`);
  }
  const summaryHeadline = criticalWaiting
    ? '正在读取今日运营数据…'
    : attentionParts.length > 0
      ? `今日有 ${attentionParts.length} 类事项需要关注`
      : allReady
        ? '今日运营平稳，暂无待处理事项'
        : '部分数据尚未就绪，先展示已读到的内容';
  const summaryDetail = `今日运行 ${dashed(kpis.runs)} 次，失败 ${dashed(kpis.failed)} 次；待审批 ${dashed(kpis.pending)} 项；今日成本 ${kpis.costUsd === null ? '—' : usd(kpis.costUsd)}。`;
  const retrySource = (source: OverviewSource) => onRetry(source);
  if (allReady && kpis.total === 0 && kpis.runs === 0 && kpis.pending === 0) {
    return (
      <section className="ov5-page" data-testid="ov6-page">
        <Card className="ov5-empty-card" data-testid="ov6-empty"><CardContent>
          <h2>还没有可汇总的数据</h2>
          <p>员工、运行与审批都为空时，总览没有数字可展示。</p>
          <AsofLine states={coreStates} />
          <Link to="/employees">先看数字员工<IconArrowRight className="ov5-i ov5-i-14" /></Link>
        </CardContent></Card>
      </section>
    );
  }

  if (allError) {
    // 批 11：整页失败要分「读不到」与「没权限」。403/404 合并句（反枚举，不泄露资源是否存在）
    // 取自 failureCopy('forbidden')：重试 403 不会有第二个结果，所以这一支不给重试按钮。
    const denied = firstError?.status === 403 || firstError?.status === 404;
    return (
      <section className="ov5-page" data-testid="ov6-page">
        <Card className="ov5-error-card" data-testid="ov6-error" role="alert">
          <CardContent>
            <div className="ov5-inline-error">
              <IconAlert className="ov5-i ov5-i-20" />
              <b>{denied ? failureCopy('forbidden', { subject: '总览里的这组数据' }).headline : '总览没能读出来'}</b>
            </div>
            <p>{denied ? '重试不会改变这个结果：请换用有查看权限的账号，或让管理员补齐对应的读口。' : '这次聚合的所有来源都没有返回数据，页面没有编造任何数字。'}</p>
            <AsofLine states={coreStates} />
            <RequestId id={firstError?.requestId ?? null} />
            {denied ? null : (
              <Button size="sm" outlined onClick={() => onRetry()} prefix={<IconRefresh className="ov5-i ov5-i-14" />} data-testid="ov6-retry">重试</Button>
            )}
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <PageStampContext.Provider value={summaryAsOf}>
    <section className="ov5-page" data-testid="ov6-page">
      <header className="ov5-head">
        <div className="ov5-head-main">
          {/* 全站只有外壳 TopBar 一个 <h1>：模块内不再重复标题，页头只留一行元数据。 */}
          <div className="ov5-summary" data-testid="ov6-summary">
            <p className="ov5-summary-head" data-testid="ov6-summary-head">{summaryHeadline}</p>
            <p className="ov5-summary-line" data-testid="ov6-summary-line">{summaryDetail}</p>
            {attentionParts.length > 0 ? (
              <p className="ov5-summary-attn" data-testid="ov6-summary-attention">需要关注：{attentionParts.join('、')}</p>
            ) : null}
          </div>
          <div className="ov5-facts">
            {criticalWaiting ? (
              <AsofLine states={[]} waiting />
            ) : (
              <>
                <AsofLine states={[data.stats, data.todayStats, data.employees, data.approvalStats, data.budgetDay]} />
                <span className="ov5-fact"><b>{dashed(kpis.total)}</b> 名数字员工</span>
                <span className="ov5-fact">
                  {runningToday === null ? <>在跑 <b>—</b></> : <><b>{runningToday}</b> 个运行在跑</>}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="ov5-head-actions">
          {onRange ? (
            <label className="ov5-range-chip" title="时间范围">
              <span className="ov5-range-chip-k">时间</span>
              <select
                data-testid="ov6-range"
                aria-label="时间窗"
                value={rangeId}
                onChange={(event) => onRange(event.target.value as DutyRangeId)}
              >
                {DUTY_RANGES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {rangeInvalid ? (
            <span
              className="ov5-range-fallback"
              data-testid="ov6-range-fallback"
              title={`时间窗参数「${rangeInvalid}」不是可用档位，已按「${range.label}」读取`}
            >
              窗口参数无效，按{range.label}读取
            </span>
          ) : null}
          <Button
            size="sm"
            onClick={() => onRetry()}
            disabled={loading || anyLoading}
            aria-busy={loading || anyLoading}
            data-testid="ov6-refresh"
            prefix={<IconRefresh className={`ov5-i ov5-i-14 ${loading || anyLoading ? 'ov5-spin' : ''}`} />}
          >
            刷新
          </Button>
          <details className="ov5-more">
            <summary className="ov5-more-btn" data-testid="ov6-more">
              更多
            </summary>
            <div className="ov5-more-menu">
              <button type="button" className="ov5-more-item" data-testid="ov6-summary-copy" onClick={copySummary}>
                <IconCopy className="ov5-i ov5-i-13" />
                复制摘要
              </button>
              {copyState === 'ok' ? (
                <span className="ov5-more-state" role="status" data-testid="ov6-summary-copy-ok">
                  <IconCheck className="ov5-i ov5-i-13" />
                  已复制到剪贴板
                </span>
              ) : null}
              {copyState === 'fail' ? (
                <span className="ov5-more-state" role="status" data-testid="ov6-summary-copy-fail">
                  复制失败：已选中摘要文本，可手动复制。
                </span>
              ) : null}
              <button
                type="button"
                className="ov5-more-item"
                data-testid="ov6-search"
                disabled
                title="搜索读口未接入：⌘K 暂不可用"
              >
                <IconSearch className="ov5-i ov5-i-13" />
                搜索 ⌘K
              </button>
              <button
                type="button"
                className="ov5-more-item"
                data-testid="ov6-export"
                disabled
                title="导出接口未接入：日报导出暂不可用"
              >
                <IconDownload className="ov5-i ov5-i-13" />
                导出日报
              </button>
            </div>
          </details>
        </div>
      </header>

      {copyState === 'fail' ? (
        <textarea
          ref={fallbackRef}
          readOnly
          rows={6}
          aria-label="总览摘要文本"
          data-testid="ov6-summary-fallback"
          value={summaryText}
        />
      ) : null}

      {/* 运营汇总优先，略融合值班处置：先看今日概况与需要处理，再看趋势与最近动态；
          数据说明与诊断下沉折叠区，工程口径与缺读口不再占首屏。 */}
      <section className="ov5-band ov5-band-metrics">
        <h2 className="ov5-band-title">今日概况</h2>
        <KpiStrip
          data={data}
          matrix={matrix}
          kpis={kpis}
          monthActual={monthActual}
          liveCostUsd={liveCostUsd}
          dayStats={dayStats}
          trend={trend}
          busy={anyLoading}
          onRetry={onRetry}
          onRetrySource={retrySource}
        />
      </section>

      <section className="ov5-band ov5-band-action">
        <h2 className="ov5-band-title">需要处理</h2>
        <Blockers
          data={data}
          onRetry={onRetry}
          onRetrySource={retrySource}
          health={health}
          gateway={probeStatus}
          gatewayLoading={probeState.k === 'loading'}
          pending={approvalStats?.pending ?? null}
          queueLoading={data.approvalStats.k === 'loading'}
        />
        <PendingCard data={data} onRetry={onRetry} onRetrySource={retrySource} />
      </section>

      <section className="ov5-band ov5-band-trend">
        <h2 className="ov5-band-title">运行趋势</h2>
        <div className="ov5-homegrid r2">
          <Trend
            stats={data.stats14}
            trend={trend}
            label={range.label}
            days={range.days}
            onRetry={() => retrySource('trend')}
          />
          <HourActivity
            today={todayHours ?? { k: 'loading' }}
            onRetry={onRetryToday ?? (() => retrySource('todayHours'))}
          />
        </div>
      </section>

      <section className="ov5-band ov5-band-activity">
        <h2 className="ov5-band-title">最近动态</h2>
        <RecentActivity data={data} onRetry={onRetry} onRetrySource={retrySource} />
      </section>

      <details className="ov5-diagnostics" data-testid="ov6-diagnostics">
        <summary>数据说明与诊断</summary>
        <div className="ov5-diagnostics-body">
          <WeekTable trend={trend} />
        </div>
      </details>
      <footer className="ov5-pagefoot">
        <span>数据更新于 {summaryAsOf ?? '—'}（北京时间） · SEAKOI · 数字员工控制台</span>
        <div
          className="ov5-health"
          data-testid="ov6-kpi-health"
          data-duty-testid="duty-kpi-health"
          title={`GET /api/hermes-summary · ${healthSynthesis}（本页读数合成状态，不等于服务健康）`}
        >
          <IconServer className="ov5-i ov5-i-13" />
          服务探针 <span className="ov5-kpi-value">{probeText}</span>
          <span className="ov5-sr">
            GET /api/hermes-summary · {healthSynthesis}（本页读数合成状态，不等于服务健康）
            {probeState.k === 'ready' && !probeStatus ? ' · 服务探针未返回状态；不以本页读数冒充。' : ''}
          </span>
          <IssueRows
            issues={probeState.k === 'error' ? [{ label: '服务探针', state: probeState as Loadable<unknown>, gap: OVERVIEW_GAP.health, onRetry: () => retrySource('probe') }] : []}
            onRetry={onRetry}
            testid="ov6-kpi-health"
          />
          <Freshness items={[{ source: '服务探针', state: probeForStamp }]} testid="ov6-kpi-health-stamp" />
        </div>
      </footer>
    </section>
    </PageStampContext.Provider>
  );
}

function LiveOverview({ rangeId, onRange, rangeInvalid }: { rangeId: DutyRangeId; onRange: (id: DutyRangeId) => void; rangeInvalid: string | null }) {
  // 今日 24 小时：/runs 只能按 since 过滤，没有按日期的小时粒度。所以本卡单独
  // 读一条「本机今日 00:00 起」的原始 run 行，逐时落桶在前端纯函数里做。
  // duty 的 activity 腿（星期×小时矩阵）总览已不渲染，不再请求。
  const { data, loading, loadStats14, refreshState } = useDutyData(rangeId, { activity: false, stats14: false });
  const { retryLegs, refresh } = refreshState;
  const [matrix, setMatrix] = useState<Loadable<MatrixBody>>({ k: 'loading' });
  // OM-15：服务探针独立腿；取不到就显示未接，不拿本页读数冒充服务健康。
  const [probe, setProbe] = useState<Loadable<HermesSummaryBody>>({ k: 'loading' });
  // 阻塞条服务数 + 今日成本兜底：都走 BFF 现成端点，取不到就写未接入。
  const [health, setHealth] = useState<Loadable<HealthSourcesBody>>({ k: 'loading' });
  const [summary, setSummary] = useState<Loadable<OverviewSummaryBody>>({ k: 'loading' });
  // 趋势首选腿：run-stats 带 totals，缺日可做合计闭合证明；失败则回落 stats14。
  const [trend, setTrend] = useState<Loadable<RunStatsBody>>({ k: 'loading' });
  // 今日运行明细腿：/run-stats 北京日窗；今日运行卡浮层的成功/取消/P95/窗口都靠它。
  const [dayStats, setDayStats] = useState<Loadable<RunStatsBody>>({ k: 'loading' });
  // 今日逐时热力腿：/runs?since=北京今日 00:00（见 fetchTodayRuns）。
  const [todayHours, setTodayHours] = useState<Loadable<unknown>>({ k: 'loading' });

  const loadMatrix = useCallback(() => {
    setMatrix(keepReady);
    void load(fetchMatrix).then(setMatrix);
  }, []);

  const loadTrend = useCallback((reset = false) => {
    setTrend((prev) => (reset ? { k: 'loading' } : keepReady(prev)));
    void load(() => fetchTrendRuns(dutyRange(rangeId).days)).then(setTrend);
  }, [rangeId]);

  useEffect(() => {
    loadTrend(true);
  }, [loadTrend]);

  const loadDayStats = useCallback(() => {
    setDayStats(keepReady);
    // 与侧栏「今日成本」共用同一条北京日窗 run-stats（sharedReads），只取回一次。
    void load(readTodayRunStatsBody).then(setDayStats);
  }, []);

  const loadProbe = useCallback(() => {
    setProbe(keepReady);
    void load(fetchHermesSummary).then(setProbe);
  }, []);

  const loadHealth = useCallback(() => {
    setHealth(keepReady);
    void load(fetchHealthSources).then(setHealth);
  }, []);

  const loadSummary = useCallback(() => {
    setSummary(keepReady);
    void load(fetchOverviewSummary).then(setSummary);
  }, []);

  const loadTodayHours = useCallback(() => {
    setTodayHours(keepReady);
    void load(fetchTodayRuns).then(setTodayHours);
  }, []);

  useEffect(() => {
    loadMatrix();
    loadProbe();
    loadHealth();
    loadSummary();
    loadDayStats();
    loadTodayHours();
  }, [loadMatrix, loadProbe, loadHealth, loadSummary, loadDayStats, loadTodayHours]);

  // 趋势首选腿（run-stats，带 totals）落定后仍不可用（失败或没有桶）才点亮回落腿：
  // 两条腿读的是同一段日序列，首屏只发一条；口径不变——回落仍画同一张卡，只是
  // 失败时才有那一次补读。只有在首选腿已经不是 loading 时才动手，不等白等。
  const trendUsable = trend.k === 'ready' && (trend.data.buckets?.length ?? 0) > 0;
  useEffect(() => {
    if (trend.k === 'loading' || trendUsable) return;
    loadStats14();
  }, [trend, trendUsable, loadStats14]);

  const retry = useCallback(
    (source?: OverviewSource) => {
      if (!source) {
        loadMatrix();
        loadProbe();
        loadHealth();
        loadSummary();
        loadTrend();
        loadDayStats();
        loadTodayHours();
        refresh();
        return;
      }
      switch (source) {
        case 'matrix':
          loadMatrix();
          return;
        case 'probe':
          loadProbe();
          return;
        case 'health':
          loadHealth();
          return;
        case 'summary':
          loadSummary();
          return;
        case 'trend':
          loadTrend();
          return;
        case 'dayStats':
          loadDayStats();
          return;
        case 'todayHours':
          loadTodayHours();
          return;
        default:
          retryLegs([source as DutyLegKey]);
      }
    },
    [
      loadMatrix,
      loadProbe,
      loadHealth,
      loadSummary,
      loadTrend,
      loadDayStats,
      loadTodayHours,
      refresh,
      retryLegs,
    ],
  );

  return (
    <OverviewView
      data={data}
      matrix={matrix}
      probe={probe}
      health={health}
      summary={summary}
      trend={trend}
      dayStats={dayStats}
      todayHours={todayHours}
      loading={loading || refreshState.refreshing}
      onRetry={retry}
      onRetryToday={() => retry('todayHours')}
      rangeId={rangeId}
      onRange={onRange}
      rangeInvalid={rangeInvalid}
    />
  );
}

export function OverviewPage() {
  const [params, setParams] = useSearchParams();
  const forcedRaw = (params.get('state') ?? '').toLowerCase();
  const forced: Forced | null =
    forcedRaw === 'loading' || forcedRaw === 'empty' || forcedRaw === 'error'
      ? (forcedRaw as Forced)
      : null;

  // OM-04：?range= 深链四档（24h/7d/14d/30d，复用 duty 的 DUTY_RANGES 表，
  // 勿新建常量）。非法值回落默认档，并在页面顶部以 title 说明。
  const rangeRaw = params.get('range');
  const rangeId = parseDutyRange(rangeRaw);
  const rangeInvalid = rangeRaw !== null && rangeRaw !== rangeId ? rangeRaw : null;
  const setRange = (id: DutyRangeId) => {
    const next = new URLSearchParams(params);
    next.set('range', id);
    setParams(next, { replace: true });
  };

  const clearForced = () => {
    const next = new URLSearchParams(params);
    next.delete('state');
    setParams(next, { replace: true });
  };

  if (forced === 'loading') {
    return (
      <section className="ov5-page" data-testid="ov6-page">
        <div className="ov5-skeleton" aria-busy="true" aria-label="总览加载中" data-testid="ov6-loading"><span /><span /><span /></div>
      </section>
    );
  }
  if (forced === 'empty') {
    return (
      <section className="ov5-page" data-testid="ov6-page">
        <Card className="ov5-empty-card" data-testid="ov6-empty"><CardContent>
          <h2>还没有可汇总的数据</h2>
          <p>员工、运行与审批都为空时，总览没有数字可展示。</p>
          <AsofLine states={[]} />
          <Link to="/employees">先看数字员工<IconArrowRight className="ov5-i ov5-i-14" /></Link>
        </CardContent></Card>
      </section>
    );
  }
  if (forced === 'error') {
    return (
      <section className="ov5-page" data-testid="ov6-page">
        <Card className="ov5-error-card" data-testid="ov6-error" role="alert"><CardContent>
          <div className="ov5-inline-error"><IconAlert className="ov5-i ov5-i-20" /><b>总览没能读出来</b></div>
          <p>这次聚合的所有来源都没有返回数据，页面没有编造任何数字。</p>
          <AsofLine states={[]} />
          <RequestId id={null} />
          <Button size="sm" outlined onClick={clearForced} data-testid="ov6-retry">重试</Button>
        </CardContent></Card>
      </section>
    );
  }
  return <LiveOverview rangeId={rangeId} onRange={setRange} rangeInvalid={rangeInvalid} />;
}

export default OverviewPage;
