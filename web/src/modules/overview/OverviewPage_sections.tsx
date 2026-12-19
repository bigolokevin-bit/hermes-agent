/**
 * OverviewPage 的页内区块卡：KPI 三卡 / 链条 / 趋势 / 24 小时 / 阻塞 / 待我处理 /
 * 近 7 天明细 / 最近运行——自 OverviewPage.tsx 原样拆出（P7a），零行为变化。
 */
import { failureCopy } from '@/components/console/failureCopy';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge } from '@nous-research/ui/ui/components/badge';
import { Button } from '@nous-research/ui/ui/components/button';
import { Card, CardContent } from '@nous-research/ui/ui/components/card';

import { buildReadiness } from '../duty/aggregate';
import { DENOMINATOR_STATES, v1Verdict, v2Verdict, v3Verdict, v6Verdict } from '../duty/readiness';
import { beijing, beijingDayWindow, usd } from '../duty/format';
import type { DutyData } from '../duty/useDutyData';
import { num } from '../duty/types';
import type { EmployeeRow, Loadable, MatrixBody, RunStatsBody } from '../duty/types';
import {
  buildKpis,
  blockerRows,
  miniDays,
  monthQuota,
  provenZeroFill,
  todayHourly,
  trendWindow,
  OVERVIEW_GAP,
  type MiniDay,
} from './overview';
import { TrendCurve } from '@/components/charts/TrendCurve';
import type { HealthSourcesBody } from './api';
import {
  ageText,
  BlockFoot,
  Freshness,
  IconActivity,
  IconAlert,
  IconArrowRight,
  IconChart,
  IconCoins,
  IconGauge,
  IconInbox,
  IconPulse,
  IconShield,
  IconTrendUp,
  IconUsers,
  IssueRows,
  RequestId,
  runCode,
  shortDuration,
  Source,
  type KpiIssue,
} from './OverviewPage_parts';

/** 趋势曲线画布高（IN 的容器 208–288 档）与其内边距；
 *  内边距与 overview.css 的 .ov5-bars 覆盖层（30/10/24/20）逐像素对齐。 */
const TREND_CURVE_H = 208;
const TREND_CURVE_PAD = { l: 30, r: 10, t: 24, b: 20 } as const;


/* ============================================================================
 * 首排三卡（2026-11-25 用户口径 v2）：仍是三张并排卡（卡高 180–210px、三卡等高、
 * 卡间 12px），每张卡内部固定五带：11px 标签行 / 大号等宽主数字 / 2×2 读数格 /
 * 4px 细条 / 卡底 11px 一行。三卡同序同基线，格内只放真读数；缺读口的格子写
 * 「—」，全带只在带底声明一次（不每格写原因）。
 * ========================================================================== */

/** 四门固定序：卡面紧凑行与浮层逐门明细都用这一序，三卡才对得上基线。 */
const GATE_ORDER = ['V1', 'V2', 'V3', 'V6'] as const;
/** 门的人话名（屏上不出现裸工程码）：KpiStrip 与页头摘要共用同一份，禁止再造第二套词汇。 */
export const GATE_HUMAN: Record<string, string> = {
  '群@': '群内触发',
  ReBAC: '访问授权',
  '引用': '引用要求',
  '审批': '审批',
};

/** 主数字位的未知态：16px 弱色破折号（不写「待核实」三字）。 */
function UnknownValue() {
  return <span className="ov5-kpi-unknown">—</span>;
}

/* ============================================================================
 * 三卡共用的堆叠条：宽度=真实占比；0 计数段留中性导轨痕迹；
 * 读数没回时整条画 unknown，不拿空槽冒充 0。
 * ========================================================================== */
type StackSeg = { key: 'ok' | 'bad' | 'unknown'; w: number };

function StackBar({ label, segments, fullUnknown }: {
  label: string;
  segments: StackSeg[];
  fullUnknown: boolean;
}) {
  const placed = segments.map((seg, i) => ({
    ...seg,
    x: segments.slice(0, i).reduce((acc, prev) => acc + prev.w, 0),
  }));
  return (
    <svg
      className="ov5-stack-svg"
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <rect className="track" x={0} y={0} width={100} height={10} rx={3} />
      {fullUnknown ? (
        <rect className="unknown" x={0} y={0} width={100} height={10} />
      ) : (
        <>
          {/* 色块：宽度=真实计数；图上按段连续铺，不叠不省。 */}
          {placed
            .filter((seg) => seg.w > 0)
            .map((seg) => (
              <rect key={seg.key} className={seg.key} x={seg.x} y={0} width={seg.w} height={10} />
            ))}
          {/* 0 段的导轨痕迹：不画色块，但留一段中性描边导轨，整条仍读得出分段。 */}
          {placed
            .filter((seg) => seg.w === 0)
            .map((seg) => (
              <rect
                key={`rail-${seg.key}`}
                className="rail"
                x={Math.min(seg.x, 98)}
                y={0.5}
                width={2}
                height={9}
                rx={1}
              />
            ))}
        </>
      )}
    </svg>
  );
}

/* ============================================================================
 * 三段条的紧凑图例（pass2 P2-02）：0/2 这类整条红时没有图例读不出哪段是受限。
 * 只摆数据里真有的语义：分母证明不了（buckets=null）时整条是 unknown，图例只写
 * 「未知 —」；三段都有真计数时三枚全摆（0 也是真读数，不编造也不省略）。
 * ========================================================================== */
type StackBuckets = { confirmed: number; failing: number; pending: number };

function StackLegend({ buckets }: { buckets: StackBuckets | null }) {
  if (buckets === null) {
    return (
      <div
        className="ov5-seg-legend"
        data-testid="ov6-kpi-employees-legend"
        role="img"
        aria-label="可上岗 / 受限 / 未知占比：分母证明不了，整段未知"
      >
        <span title="分母证明不了（目录缺行、单页触顶或统计对不上账），三段都不算">
          <i className="unknown" />
          未知 —
        </span>
      </div>
    );
  }
  return (
    <div className="ov5-seg-legend" data-testid="ov6-kpi-employees-legend">
      <span title="可判定门全部通过的人数">
        <i className="ok" />
        可上岗 {buckets.confirmed}
      </span>
      <span title="至少一门可判定门未过的人数">
        <i className="bad" />
        受限 {buckets.failing}
      </span>
      <span title="本轮没判出（待核实）的人数">
        <i className="unknown" />
        未知 {buckets.pending}
      </span>
    </div>
  );
}

/* ============================================================================
 * 卡内浮层（2026-11-25 用户口径）：卡体只留主数字 + 两行关键副读数 + 一条细条；
 * 更细的读数收进 hover / focus 浮层。一行 = 11px 标签 + 12px 等宽右对齐数值，
 * 缺读口的行写「—」，缺哪个读口只在该行 title 里说一次。
 * ========================================================================== */
type PopRow = {
  key: string;
  label: string;
  value: ReactNode;
  title?: string;
  tone?: 'ok' | 'bad' | 'unknown';
};

type PopSection = { key: string; title?: string; rows: PopRow[] };

function PopRows({ section, testid }: { section: PopSection; testid: string }) {
  return (
    <div className="ov5-pop-sec">
      {section.title ? <p className="ov5-pop-t">{section.title}</p> : null}
      <dl className="ov5-pop-dl">
        {section.rows.map((row) => (
          <div className="ov5-pop-row" key={row.key} data-tone={row.tone ?? 'plain'} title={row.title}>
            <dt className="ov5-pop-k">{row.label}</dt>
            <dd className="ov5-pop-v" data-testid={`${testid}-cell-${row.key}`}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ============================================================================
 * 近 7 天迷你日序列（卡 2 / 卡 3 卡底共用一种形制）：7 根 3px 竖条、间距 2px，
 * 轨道（每列的底色）始终可见；柱高按 7 日峰值归一，峰值 0 时给最小可见高度 2px。
 * 最右一根代表今天，用更亮的 --fg 标出来；缺读数的那一天不画柱（只留轨道）。
 * ========================================================================== */
function MiniBars({
  days,
  metric,
  testid,
  label,
}: {
  days: MiniDay[];
  metric: 'runs' | 'cost';
  testid: string;
  label: string;
}) {
  const values = days.map((day) => (metric === 'runs' ? day.runs : day.costUsd));
  const peak = values.reduce<number>((max, v) => (v !== null && v > max ? v : max), 0);
  return (
    <div className="ov5-mini" data-testid={testid} role="img" aria-label={label}>
      {days.map((day, i) => {
        const v = values[i];
        // 单格 0 与「峰值也是 0」都给最小可见高度：柱不许画成 0 高，否则读作没渲染。
        const h = v === null ? 0 : peak > 0 ? Math.max(2, Math.round((v / peak) * 11)) : 2;
        return (
          <span
            className="ov5-mini-col"
            key={`${day.label}-${i}`}
            data-today={day.today ? '1' : undefined}
            data-null={v === null ? '1' : undefined}
            title={`${day.label}${v === null ? '：这一天没有读数' : ''}`}
          >
            <i style={{ height: `${h}px` }} />
          </span>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 一张卡：外层是可聚焦的 hover/focus 宿主（tabIndex=0 + aria-describedby），
 * 卡体只见 11px 标签 / 大号主数字 / 两行副读数 / 4px 细条；浮层挂着全部细读数。
 * 打开方式：hover、键盘 focus、点卡片（375 无 hover）；Esc 与点卡外都关闭。
 * 浮层朝下开，卡贴近视口底部时翻到卡上方，永不溢出视口。
 * ========================================================================== */
function KpiCard({
  testid,
  duty,
  label,
  icon,
  value,
  unit,
  subs,
  status,
  plot,
  legend,
  popover,
  issues,
  onRetry,
}: {
  testid: string;
  duty: string;
  label: string;
  icon: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  subs: Array<{ text: string; title?: string; testid?: string }>;
  status: { tone: 'ok' | 'unknown' | 'bad'; title: string };
  /** 卡底绘图带：高度统一 12px（卡 1 三段条居中，卡 2/3 迷你日序列 + 11px 读数）。 */
  plot: ReactNode;
  /** 绘图带的紧凑图例：窄屏紧凑卡内可见，桌面仍由浮层承担明细。 */
  legend?: ReactNode;
  popover: { title: string; sections: PopSection[] };
  issues: KpiIssue[];
  onRetry: () => void;
}) {
  const popId = useId();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  // null=关；hover/focus/tap 记打开方式，保证「hover 开着时点一下」不会自己关自己。
  const [mode, setMode] = useState<'hover' | 'focus' | 'tap' | null>(null);
  const open = mode !== null;

  // 翻转方向直接写 DOM 属性（不 setState）：贴着视口底部时浮层改向上开。
  useLayoutEffect(() => {
    const host = hostRef.current;
    const pop = popRef.current;
    if (!host || !pop) return;
    if (!open) {
      pop.removeAttribute('data-flip');
      return;
    }
    const rect = host.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    if (spaceBelow < pop.offsetHeight && spaceAbove > spaceBelow) {
      pop.setAttribute('data-flip', '1');
    } else {
      pop.removeAttribute('data-flip');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: Event) => {
      const host = hostRef.current;
      if (host && !host.contains(e.target as Node)) setMode(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMode(null);
    };
    document.addEventListener('pointerdown', onDocDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      className="ov5-seg"
      data-testid={testid}
      data-duty-testid={duty}
      data-pop-open={open ? '1' : undefined}
      ref={hostRef}
      tabIndex={0}
      role="group"
      aria-describedby={popId}
      aria-label={`${label}：hover 或回车查看明细`}
      onMouseEnter={() => setMode((m) => (m === 'tap' ? m : 'hover'))}
      onMouseLeave={() => setMode((m) => (m === 'hover' ? null : m))}
      onFocus={() => setMode((m) => m ?? 'focus')}
      onBlur={() => setMode((m) => (m === 'focus' ? null : m))}
      onClick={() => setMode((m) => (m === 'tap' ? null : 'tap'))}
    >
      <Card className="ov5-seg-card">
        <CardContent className="ov5-seg-bd">
          <div className="ov5-seg-hd">
            <h2 className="ov5-seg-label">
              {icon}
              <span>{label}</span>
            </h2>
            <span
              className={`ov5-dot ${status.tone} ov5-card-status`}
              title={status.title}
              data-testid={`${testid}-status`}
            />
          </div>
          <div className="ov5-seg-main">
            <span className="ov5-kpi-value">{value}</span>
            {unit ? <em className="ov5-unit">{unit}</em> : null}
          </div>
          {subs.map((sub, i) => (
            <p
              className="ov5-kpi-foot ov5-seg-foot"
              key={sub.testid ?? `sub-${i}`}
              data-testid={sub.testid}
              title={sub.title ?? sub.text}
            >
              {sub.text}
            </p>
          ))}
          <div className="ov5-seg-plot">{plot}</div>
          {legend}
          <IssueRows issues={issues} onRetry={onRetry} testid={testid} />
        </CardContent>
      </Card>
      <div
        className="ov5-seg-pop"
        id={popId}
        ref={popRef}
        role="tooltip"
        data-open={open ? '1' : undefined}
      >
        <p className="ov5-pop-hd">{popover.title}</p>
        {popover.sections.map((section) => (
          <PopRows key={section.key} section={section} testid={testid} />
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
 * 首排 KPI 三卡：可上岗 / 今日运行 / 今日成本 并排（760 以下上下堆叠）。
 * 真读数优先：主数字只放真值，取不到写「—」；2×2 格逐格给真读数，缺读口的格
 * 写「—」并让该格 title 说清缺什么；全带只有一处缺读口声明（带底 11px 行）。
 * ========================================================================== */
export type OverviewRetrySource =
  | 'matrix'
  | 'employees'
  | 'todayStats'
  | 'approvalStats'
  | 'approvals'
  | 'budgetDay'
  | 'recentRuns'
  | 'failedRuns'
  | 'blockedTasks';

export function KpiStrip({
  data,
  matrix,
  kpis,
  monthActual,
  liveCostUsd,
  dayStats,
  trend,
  busy,
  onRetry,
  onRetrySource,
}: {
  data: DutyData;
  matrix: Loadable<MatrixBody>;
  kpis: ReturnType<typeof buildKpis>;
  monthActual: number | null;
  liveCostUsd: number | null;
  /** 近 14 天趋势腿：卡 2/卡 3 卡底取它最后 7 个日格做迷你日序列。 */
  trend?: Loadable<RunStatsBody>;
  /** 今日运行明细：/run-stats 北京日窗（比 duty 的 1d 聚合多 succeeded/p95/窗口）。 */
  dayStats?: Loadable<RunStatsBody>;
  busy: boolean;
  onRetry: () => void;
  onRetrySource?: (source: OverviewRetrySource) => void;
}) {
  const retryFrom = (source: OverviewRetrySource) => () =>
    onRetrySource ? onRetrySource(source) : onRetry();
  /* ---------- 卡一：可服务员工 ---------- */
  const employees = data.employees.k === 'ready' ? data.employees.data : null;
  const stats = data.stats.k === 'ready' ? data.stats.data : null;
  const evidence = data.readiness && data.readiness.k === 'ready' ? data.readiness.data : null;
  const readiness = useMemo(
    () => buildReadiness(employees as EmployeeRow[] | null, stats, evidence),
    [employees, stats, evidence],
  );
  const buckets = readiness.buckets;
  const total = readiness.total ?? kpis.total;
  const denom = total ?? (employees ? employees.length : null);
  const pct = (n: number | null | undefined) =>
    n === null || n === undefined || !denom ? null : Math.round((n / denom) * 1000) / 10;
  const confirmed = readiness.confirmed;
  const decidableDenom = readiness.decidableDenom;
  const failingGates = readiness.gates
    .filter((gate) => (gate.fail ?? 0) > 0 && gate.decidable !== false)
    .sort((a, b) => (b.fail ?? 0) - (a.fail ?? 0));
  const topGate = failingGates[0] ?? null;
  // 卡底只拼算得出的片段：交集判不出时「受限」也一并省略（0 人在此等于没判，不是没人受限）。
  const readyParts: string[] = [];
  if (confirmed !== null && buckets !== null) readyParts.push(`${buckets.failing} 人受限`);
  if (topGate) readyParts.push(`主要卡在${GATE_HUMAN[topGate.name] ?? topGate.name}`);
  const unknownGates = readiness.gates.filter((gate) => gate.state === 'unknown');
  const v3Excluded = (readiness.excludedGates ?? []).some((gate) => gate.key === 'V3');
  const coverageReady = [
    data.employees.k === 'ready',
    data.stats.k === 'ready',
    matrix.k === 'ready',
    data.readiness?.k === 'ready',
    !v3Excluded,
  ].filter(Boolean).length;
  const readyGapLabels = [
    ...(v3Excluded ? ['V3 强制引用策略'] : []),
    ...(kpis.atRisk === null ? ['风险口径'] : []),
  ];
  // 四门固定序（群@ / ReBAC / 引用 / 审批）：不按「最窄门置顶」，三卡各带才对得上。
  const gateOf = (key: (typeof GATE_ORDER)[number]) => readiness.gates.find((g) => g.key === key);
  // 门判定的「当前时刻」只在挂载时取一次（不每帧 Date.now，避免渲染不纯）。
  const [nowMs] = useState(() => Date.now());
  // 逐员工判定直接复用 duty 的四门判定函数（与 buildReadiness 同一口径），
  // 只读不写：用来回答「受限的那几个人分别被哪门挡下」。
  const blockedPeople = useMemo(() => {
    // 本 memo 自带门名/可判定查询，避免把每帧新建的函数当依赖（纯计算，无副作用）。
    const nameOf = (key: (typeof GATE_ORDER)[number]) => {
      const gate = readiness.gates.find((g) => g.key === key);
      return gate ? `${gate.name}门` : key;
    };
    const mayJudge = (key: (typeof GATE_ORDER)[number]) =>
      readiness.gates.find((g) => g.key === key)?.decidable !== false;
    const verdictOf = (key: (typeof GATE_ORDER)[number], employeeId: string) => {
      if (key === 'V3') {
        const leg = evidence?.knowledge;
        return leg && leg.k === 'ready' ? v3Verdict(leg.data) : null;
      }
      if (key === 'V1') {
        const leg = evidence?.stations[employeeId];
        return leg && leg.k === 'ready' ? v1Verdict(leg.data) : null;
      }
      if (key === 'V2') {
        const leg = evidence?.configs[employeeId];
        return leg && leg.k === 'ready' ? v2Verdict(leg.data, nowMs) : null;
      }
      const leg = evidence?.approvals;
      return leg && leg.k === 'ready' ? v6Verdict(leg.data, employeeId, nowMs) : null;
    };
    const denomEmployees = (employees ?? []).filter((e) =>
      DENOMINATOR_STATES.has(e.lifecycleState ?? 'active'),
    );
    return denomEmployees
      .map((emp) => {
        const fails = GATE_ORDER.filter(
          (key) => mayJudge(key) && verdictOf(key, emp.employeeId) === 'fail',
        ).map(nameOf);
        const unknowns = GATE_ORDER.filter(
          (key) => mayJudge(key) && verdictOf(key, emp.employeeId) === null,
        ).length;
        return { id: emp.employeeId, name: emp.name ?? emp.employeeId, fails, unknowns };
      })
      .filter((row) => row.fails.length > 0);
    // decidable / gateLabel 都是无状态纯函数，只依赖 readiness 与证据本身。
  }, [employees, evidence, readiness, nowMs]);
  const gateRows: PopRow[] = GATE_ORDER.map((key) => {
    const gate = gateOf(key);
    const name = `${gate?.name ?? key}门`;
    if (!gate) {
      return { key, label: name, value: '—', tone: 'unknown', title: '四门证据里没有这一门，本轮判不出' };
    }
    if (gate.decidable === false) {
      return {
        key,
        label: name,
        value: '平台未提供',
        tone: 'unknown',
        title: `${name} · 可判定=否 · 平台未提供：${gate.excludedReason ?? gate.whyNot ?? '平台没有这一门的数据源'}`,
      };
    }
    if (gate.state === 'unknown' || gate.pass === null) {
      return {
        key,
        label: name,
        value: '—',
        tone: 'unknown',
        title: `${name} · 可判定=是 · 本轮没有回答：${gate.whyNot ?? '部分员工的证据腿没有回答'}`,
      };
    }
    const fail = gate.fail ?? 0;
    return {
      key,
      label: name,
      tone: fail > 0 ? 'bad' : 'ok',
      value: `通过 ${gate.pass} / ${gate.pass + fail} · 未达 ${fail}`,
      title: `${name} · 可判定=是 · 依据 ${gate.source}`,
    };
  });
  const blockedRows: PopRow[] =
    buckets === null
      ? [
          {
            key: 'unknown',
            label: '受限人员',
            value: '—',
            tone: 'unknown',
            title: '分母证明不了（目录缺行、单页触顶或统计对不上账），逐人挡门明细本轮不算',
          },
        ]
      : blockedPeople.length === 0
        ? [{ key: 'none', label: '受限人员', value: '0 人', tone: 'ok', title: '没有员工作为未过可判定门的人' }]
        : [
            ...blockedPeople.slice(0, 6).map((row) => ({
              key: row.id,
              // 同名员工在目录里真实存在（本租户两名都叫这个名字），行尾带工号后四位才分得开。
              label: `${row.name} #${row.id.slice(-4)}`,
              value: row.fails.join(' · '),
              tone: 'bad' as const,
              title: `${row.name}（${row.id}）：${row.fails.join('、')}未过${
                row.unknowns > 0 ? ` · 另有 ${row.unknowns} 项可判定门没有回答` : ''
              }`,
            })),
            ...(blockedPeople.length > 6
              ? [
                  {
                    key: 'more',
                    label: `另有 ${blockedPeople.length - 6} 名受限`,
                    value: '未展开',
                    title: '浮层只展开前 6 名；受限总数按真读数计',
                  },
                ]
              : []),
          ];
  const paused = num(
    (stats as { byLifecycle?: Record<string, unknown> } | null)?.byLifecycle?.paused,
  );
  const readySub = readyParts.length > 0 ? readyParts.join(' · ') : '—';

  /* ---------- 卡二：今日运行 ---------- */
  // 明细优先取 /run-stats 北京日窗（有 succeeded / cancelled / p95 / from-to），
  // 该腿没回时退回 duty 的 1d 聚合（只有 runs / failed / costUsd）。
  const today =
    dayStats?.k === 'ready'
      ? dayStats.data
      : data.todayStats.k === 'ready'
        ? data.todayStats.data
        : null;
  const totals = today?.totals ?? null;
  // 今日总运行数为 0 且列表已空 ⇒ 在跑=0 是可证的；有运行但统计没给 running 才留空。
  const running = totals?.running ?? (data.todayRuns.k === 'ready' && kpis.runs === 0 ? 0 : null);
  const succeeded = totals?.succeeded ?? null;
  // P95 只在有样本时由统计读口回（单位毫秒）；今日 0 次就没有样本，如实写「—」。
  const p95 = num((totals as Record<string, unknown> | null)?.p95);
  const sampleCount = num((totals as Record<string, unknown> | null)?.sampleCount);
  // 成功率只在有分母（今日运行 > 0）时才算；今日 0 次是「没有分母」，不是 0% 成功。
  const successRate =
    kpis.runs !== null && kpis.runs > 0 && succeeded !== null
      ? Math.round((succeeded / kpis.runs) * 1000) / 10
      : null;
  const runRows: PopRow[] = [
    { key: 'runs', label: '今日总数', value: kpis.runs ?? '—', title: '运行统计 totals.runs（北京日窗）' },
    {
      key: 'running',
      label: '在跑',
      value: running ?? '—',
      title:
        running === null
          ? '运行统计没给在跑数，今日也没有运行可证明在跑为 0'
          : `运行统计 totals.running = ${running}`,
    },
    {
      key: 'failed',
      label: '失败',
      value: kpis.failed ?? '—',
      tone: (kpis.failed ?? 0) > 0 ? 'bad' : undefined,
      title:
        kpis.failed === null ? '运行统计没有回答，失败数取不到' : `今日运行里失败 ${kpis.failed} 次`,
    },
    { key: 'succeeded', label: '成功', value: succeeded ?? '—', title: '运行统计 totals.succeeded' },
    {
      key: 'cancelled',
      label: '取消 · 中断',
      value: `${totals?.cancelled ?? '—'} / ${totals?.interrupted ?? '—'}`,
      title: '运行统计 totals.cancelled / totals.interrupted',
    },
    {
      key: 'rate',
      label: '成功率',
      value: successRate === null ? '—' : `${successRate}%`,
      tone: successRate === null ? undefined : successRate >= 50 ? 'ok' : 'bad',
      title:
        successRate === null
          ? '今日运行 0 次，成功率没有分母——不写比率，也不拿 0% 冒充'
          : `成功 ${succeeded} / 运行 ${kpis.runs}`,
    },
    {
      key: 'people',
      label: '今日运行人数',
      value: '—',
      title:
        '按人聚合的今日运行没有数据源：运行统计只回合计、不按人拆分，运行明细单页上限 3 条不能当全量人数',
    },
    {
      key: 'p95',
      label: 'P95 时长',
      value: p95 === null ? '—' : `${p95} ms`,
      title:
        p95 === null
          ? '今日运行样本为 0，P95 没有样本可算（运行统计 totals.p95 只在有样本时回）'
          : `今日运行样本 ${sampleCount ?? '—'} 条，P95 时长 ${p95} 毫秒`,
    },
  ];
  const runWindowRows: PopRow[] = [
    {
      key: 'window',
      label: '时间窗',
      value: today?.from && today?.to ? `${beijing(today.from)} – ${beijing(today.to)}` : '—',
      title: '运行统计按北京日窗 bucket=day 读取，窗口随请求带 from/to',
    },
    {
      key: 'sample',
      label: '样本数',
      value: sampleCount ?? '—',
      title: '运行统计 totals.sampleCount（参与成功率的样本条数）',
    },
  ];
  const runSub1 = `在跑 ${running ?? '—'} · 失败 ${kpis.failed ?? '—'}`;
  const runSub2Parts = [
    succeeded !== null ? `成功 ${succeeded}` : null,
    typeof totals?.cancelled === 'number' ? `取消 ${totals.cancelled}` : null,
  ].filter((part): part is string => part !== null);
  const runSub2 = runSub2Parts.length > 0 ? runSub2Parts.join(' · ') : '—';

  /* ---------- 卡三：今日成本 ---------- */
  const quota = monthQuota(matrix);
  const displayCost = kpis.costUsd ?? liveCostUsd;
  // 账本覆盖率：日账本真行数 / 员工分母；缺员数取账本自报的 missingEmployeeIds。
  const dayBudget = data.budgetDay.k === 'ready' ? data.budgetDay.data : null;
  const coveredDay = Array.isArray(dayBudget?.items) ? (dayBudget?.items as unknown[]).length : null;
  const missingDay = dayBudget ? (dayBudget.missingEmployeeIds ?? []).length : null;
  // 本月占比 = 本月实扣 ÷ 月配额，两项都有真读数才给，缺一个就不写百分比。
  const monthPct =
    monthActual !== null && quota !== null && quota > 0
      ? Math.round((monthActual / quota) * 1000) / 10
      : null;
  // 月配额剩余：紧凑卡隐藏第二行副读数后，这笔账在浮层里保真（两项都有真读数才算）。
  const quotaLeft = quota !== null && monthActual !== null ? quota - monthActual : null;
  // 预估月底＝按北京时区本月已过天数线性外推（本月实扣 ÷ 已过天数 × 当月天数）。
  const [bjYear, bjMonth, bjDay] = beijingDayWindow().date.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(bjYear, bjMonth, 0)).getUTCDate();
  const forecast =
    monthActual !== null && bjDay > 0 && daysInMonth > 0
      ? Math.round((monthActual / bjDay) * daysInMonth * 100) / 100
      : null;
  const costRows: PopRow[] = [
    {
      key: 'today',
      label: '今日实扣',
      value: displayCost === null ? '—' : usd(displayCost),
      title:
        kpis.costUsd !== null
          ? '日账本按员工求和（全员覆盖才算）'
          : displayCost !== null
            ? '日账本没有覆盖全员，今日实扣改取 /overview/summary 的运行统计口径'
            : '今日实扣读不齐：日账本未覆盖全员，聚合数据源也没给数',
    },
    {
      key: 'daycap',
      label: '今日上限',
      value: '—',
      title: '美元日上限没有数据源：能力矩阵的预算只给每人每日 token 与单次金额上限，没有日金额上限',
    },
    {
      key: 'month',
      label: '本月实扣',
      value: monthActual === null ? '—' : usd(monthActual),
      title: '月账本 /api/budget-usage?periodKind=month 各行 costUsd 求和',
    },
    {
      key: 'quota',
      label: '月配额',
      value: quota === null ? '—' : usd(quota),
      title: '能力矩阵各员工 monthlyCostUsd 之和；任一人缺该字段就整项不算',
    },
    {
      key: 'left',
      label: '月配额剩余',
      value: quotaLeft === null ? '—' : usd(quotaLeft),
      tone: quotaLeft === null ? undefined : quotaLeft < 0 ? 'bad' : 'ok',
      title: '月配额剩余 = 月配额 − 本月实扣，两项都有真读数才算；紧凑卡隐去的第二行副读数在此保真',
    },
    {
      key: 'used',
      label: '已用',
      value: monthPct === null ? '—' : `${monthPct}%`,
      tone: monthPct === null ? undefined : monthPct > 90 ? 'bad' : 'ok',
      title:
        monthPct === null
          ? '本月实扣或月配额有一侧没有读数，占比不算'
          : `本月实扣 ${usd(monthActual)} ÷ 月配额 ${usd(quota)}`,
    },
    {
      key: 'forecast',
      label: '预估月底',
      value: forecast === null ? '—' : usd(forecast),
      title:
        forecast === null
          ? '本月实扣没有读数，无法外推月底金额'
          : `推算（非账本读数）：本月实扣 ÷ 已过 ${bjDay} 天 × ${daysInMonth} 天 = ${usd(forecast)}`,
    },
    {
      key: 'waste',
      label: '浪费',
      value: '—',
      title: '浪费金额没有数据源：运行成本没有按成功 / 失败分账，算不出失败运行烧掉的钱',
    },
    {
      key: 'coverage',
      label: '账本覆盖率',
      value: coveredDay === null ? '—' : `${coveredDay} / ${denom ?? '—'}`,
      title:
        missingDay !== null && missingDay > 0
          ? `日账本缺 ${missingDay} 名员工的记录：缺员时今日实扣不上屏，也不拿月数字顶位`
          : '日账本行数 / 员工分母',
    },
  ];
  const costSub1 =
    monthActual !== null && quota !== null
      ? `本月 ${usd(monthActual)} / ${usd(quota)}${monthPct !== null ? ` · ${monthPct}%` : ''}`
      : monthActual !== null
        ? `本月 ${usd(monthActual)}`
        : quota !== null
          ? `月配额 ${usd(quota)}`
          : '—';
  const costSub2 =
    quotaLeft !== null
      ? `月配额剩余 ${usd(quotaLeft)}`
      : monthPct !== null
        ? `月配额已用 ${monthPct}%`
        : '—';

  /* ---------- 卡底迷你日序列：近 7 天（卡 2 次数 / 卡 3 金额） ---------- */
  const trendBody = trend?.k === 'ready' ? trend.data : null;
  const mini = useMemo(() => miniDays(trendBody, 7), [trendBody]);
  // 7 格都要有读数才写精确合计；有一格缺读数就整条写「—」（不拿下限冒充合计）。
  const weekRuns =
    mini.days.length === 7 && mini.days.every((d) => d.runs !== null)
      ? mini.days.reduce((n, d) => n + (d.runs as number), 0)
      : null;
  const weekCost =
    mini.days.length === 7 && mini.days.every((d) => d.costUsd !== null)
      ? Math.round(mini.days.reduce((n, d) => n + (d.costUsd as number), 0) * 100) / 100
      : null;
  const miniSlots: MiniDay[] =
    mini.days.length === 7
      ? mini.days
      : Array.from({ length: 7 }, (_, i) => ({
          label: `—${i + 1}`,
          runs: null,
          costUsd: null,
          today: i === 6,
        }));
  const weekProof = mini.zeroProven
    ? '；未返回的日子按「各桶之和 = 合计」证明为 0'
    : '；没有返回的日格不补 0，只留轨道';

  /* ---------- 带底：全页唯一的缺读口声明 ---------- */
  const gapParts = [
    ...(displayCost === null ? ['今日实扣'] : []),
    '日上限',
    ...(quota === null ? ['月配额'] : []),
    ...(monthActual === null ? ['本月实扣'] : []),
    '浪费',
    '今日运行人数',
    ...(kpis.atRisk === null ? ['风险口径'] : []),
    ...(v3Excluded ? ['V3 强制引用策略'] : []),
  ];

  return (
    <div className="ov5-kpistrip" data-testid="ov6-kpi-strip" data-busy={busy ? '1' : undefined}>
      <div className="ov5-kpis-row">
        <KpiCard
          testid="ov6-kpi-employees"
          duty="duty-kpi-employees"
          label="可服务员工"
          icon={<IconUsers className="ov5-i ov5-i-13" />}
          value={
            confirmed === null || decidableDenom === null ? (
              <UnknownValue />
            ) : (
              `${confirmed} / ${decidableDenom}`
            )
          }
          subs={[
            { text: readySub, testid: 'ov6-kpi-employees-sub', title: `受限=可判定门未过的人数${topGate ? `；拦下最多的是「${topGate.name}」，${topGate.fail} 人` : ''}` },
          ]}
          popover={{
            title: '可上岗 · 四门逐门明细（引用门无数据源，不进分母）',
            sections: [
              { key: 'gates', title: '四门', rows: gateRows },
              {
                key: 'blocked',
                title: `受限 ${buckets === null ? '—' : buckets.failing} 人 · 被哪门挡下`,
                rows: blockedRows,
              },
              {
                key: 'buckets',
                title: '三段人数（分母 = 目录里在册的可判定员工）',
                rows: [
                  {
                    key: 'ready',
                    label: '可上岗',
                    value:
                      buckets === null ? '—' : `${buckets.confirmed} 人 · ${pct(buckets.confirmed) ?? '—'}%`,
                    tone: 'ok',
                    title: '可判定门全部通过的人数 / 分母',
                  },
                  {
                    key: 'limited',
                    label: '受限',
                    value:
                      buckets === null ? '—' : `${buckets.failing} 人 · ${pct(buckets.failing) ?? '—'}%`,
                    tone: 'bad',
                    title: '至少一门可判定门未过的人数 / 分母',
                  },
                  {
                    key: 'paused',
                    label: '停用',
                    value: paused === null ? '—' : `${paused} 人 · ${pct(paused) ?? '—'}%`,
                    title: '员工统计 byLifecycle.paused（当前停用，不进可上岗交集）',
                  },
                ],
              },
            ],
          }}
          status={{
            tone: readyGapLabels.length === 0 && unknownGates.length === 0 ? 'ok' : 'unknown',
            title: `数据源 ${coverageReady}/5${
              readyGapLabels.length > 0 ? ` · 缺：${readyGapLabels.join('、')}` : ''
            }`,
          }}
          plot={
            <StackBar
              label="可上岗 / 受限 / 未知占比"
              fullUnknown={buckets === null}
              segments={
                buckets === null
                  ? []
                  : [
                      { key: 'ok', w: pct(buckets.confirmed) ?? 0 },
                      { key: 'bad', w: pct(buckets.failing) ?? 0 },
                      { key: 'unknown', w: pct(buckets.pending) ?? 0 },
                    ]
              }
            />
          }
          legend={<StackLegend buckets={buckets} />}
          issues={[
            { label: '员工统计', state: data.employees, gap: OVERVIEW_GAP.employees, onRetry: retryFrom('employees') },
            ...(matrix.k === 'error'
              ? [{ label: '风险矩阵', state: matrix, gap: OVERVIEW_GAP.risk, onRetry: retryFrom('matrix') }]
              : []),
          ]}
          onRetry={onRetry}
        />
        <KpiCard
          testid="ov6-kpi-runs"
          duty="duty-kpi-runs"
          label="今日运行"
          icon={<IconGauge className="ov5-i ov5-i-13" />}
          value={kpis.runs === null ? <UnknownValue /> : kpis.runs}
          unit={kpis.runs === null ? undefined : '次'}
          subs={[
            { text: runSub1, testid: 'ov6-kpi-runs-sub', title: '在跑取 totals.running；今日 0 次且列表为空时可证明在跑为 0' },
            { text: runSub2, testid: 'ov6-kpi-runs-sub2', title: '成功 / 取消取运行统计 totals 的真读数；没有该字段时整段省略，不补 0' },
          ]}
          popover={{
            title: '今日运行 · 北京日窗明细',
            sections: [
              { key: 'runs', title: '运行读数', rows: runRows },
              { key: 'window', title: '窗口与样本', rows: runWindowRows },
            ],
          }}
          status={{
            tone: data.todayStats.k === 'ready' && data.todayRuns.k === 'ready' ? 'ok' : 'unknown',
            title: `数据源 ${
              [data.todayStats.k === 'ready', data.todayRuns.k === 'ready'].filter(Boolean).length
            }/2`,
          }}
          plot={
            <>
              <MiniBars
                days={miniSlots}
                metric="runs"
                testid="ov6-kpi-runs-mini"
                label="近 7 天每日运行次数"
              />
              <span
                className="ov5-mini-note"
                data-testid="ov6-kpi-runs-week"
                title={`近 7 天运行次数：/run-stats 北京日窗最后 7 个日格，柱高按 7 日峰值归一${weekProof}`}
              >
                {weekRuns === null ? '近 7 天 —' : `近 7 天 ${weekRuns} 次`}
              </span>
            </>
          }
          issues={[{ label: '运行统计', state: data.todayStats, gap: OVERVIEW_GAP.runs, onRetry: retryFrom('todayStats') }]}
          onRetry={onRetry}
        />
        <KpiCard
          testid="ov6-kpi-cost"
          duty="duty-kpi-cost"
          label="今日成本"
          icon={<IconCoins className="ov5-i ov5-i-13" />}
          value={displayCost === null ? <UnknownValue /> : usd(displayCost)}
          subs={[
            { text: costSub1, testid: 'ov6-kpi-cost-sub', title: '本月实扣 ÷ 月配额（月配额 = 能力矩阵各员工 monthlyCostUsd 之和）' },
            { text: costSub2, testid: 'ov6-kpi-cost-sub2', title: '月配额剩余 = 月配额 − 本月实扣，两项都有真读数才算' },
          ]}
          popover={{
            title: '今日成本 · 账本与配额明细',
            sections: [{ key: 'cost', title: '账本读数', rows: costRows }],
          }}
          status={{
            tone: displayCost !== null && monthPct !== null ? 'ok' : 'unknown',
            title: `数据源 ${
              [data.budgetDay.k === 'ready', data.budgetMonth.k === 'ready', quota !== null].filter(
                Boolean,
              ).length
            }/3`,
          }}
          plot={
            <>
              <MiniBars
                days={miniSlots}
                metric="cost"
                testid="ov6-kpi-cost-mini"
                label="近 7 天每日记账金额"
              />
              <span
                className="ov5-mini-note"
                data-testid="ov6-kpi-cost-week"
                title={`近 7 天记账金额：/run-stats 北京日窗最后 7 个日格的 costUsd 之和，柱高按 7 日峰值归一${weekProof}`}
              >
                {weekCost === null ? '近 7 天 —' : `近 7 天 ${usd(weekCost)}`}
              </span>
            </>
          }
          issues={[{ label: '成本账本', state: data.budgetDay, gap: OVERVIEW_GAP.cost, onRetry: retryFrom('budgetDay') }]}
          onRetry={onRetry}
        />
      </div>
      <div className="ov5-kpis-foot">
        <details className="ov5-kpi-diag">
          <summary>数据说明</summary>
        <span className="ov5-kpis-gaps" data-testid="ov6-kpi-gaps">
          {`缺数据源：${gapParts.join(' · ')}`}
        </span>
        </details>
        <Freshness
          items={[
            { source: '员工统计', state: data.stats },
            { source: '运行统计', state: data.todayStats },
            { source: '成本账本', state: data.budgetDay },
            { source: '月账本', state: data.budgetMonth },
            { source: '风险矩阵', state: matrix },
            { source: '四门证据', state: data.readiness ?? { k: 'loading' } },
          ]}
          testid="ov6-kpi-strip-stamp"
        />
      </div>
    </div>
  );
}

/* ============================================================================
 * 三条细长条：发布 / 出站 / 账本（骨架 chainstrip，高约 44px 单行）
 * 每条只放一个真主干：发布=待批数、出站=网关在线、账本=实扣额；
 * 细分字段进 title；完全没有主干时写「未接入」，不铺破折号。
 * ========================================================================== */
export function ChainStrip({
  kpis,
  matrix,
  covered,
  pending,
  pendingLoading,
  gateway,
  gatewayLoading,
  platformsOnline,
  platformsTotal,
  liveCostUsd,
  costLoading,
  employees,
}: {
  kpis: ReturnType<typeof buildKpis>;
  employees: Loadable<EmployeeRow[]>;
  matrix: Loadable<MatrixBody>;
  covered: number | null;
  pending: number | null;
  pendingLoading: boolean;
  gateway: string | null;
  gatewayLoading: boolean;
  platformsOnline: number | null;
  platformsTotal: number | null;
  liveCostUsd: number | null;
  costLoading: boolean;
}) {
  const quota = monthQuota(matrix);
  const actual = kpis.costUsd ?? liveCostUsd;
  // 2.5 值班台「发布」链节：带员工与动作上下文（不发请求，只用本页已有的员工台账）。
  // 发布状态本身没有读口（title 里如实写「发布链数据源未接入」）；「去上线」是一条可执行路径。
  const releaseCandidate =
    employees.k === 'ready'
      ? employees.data.find((e) => e.lifecycleState === 'draft' || e.lifecycleState === 'onboarding') ?? null
      : null;
  const releaseHref = releaseCandidate
    ? `/approvals?tab=pending&view=release&employeeId=${encodeURIComponent(releaseCandidate.employeeId)}&action=lifecycle`
    : '/approvals?tab=pending&view=release';
  const releaseEmpLabel = releaseCandidate
    ? releaseCandidate.name || releaseCandidate.employeeId
    : null;
  const gatewayTone =
    gateway === 'ok' ? 'ok' : gateway === 'degraded' ? 'warn' : gateway === 'down' ? 'bad' : 'unknown';
  const gatewayText =
    gateway === 'ok' ? '网关在线' : gateway === 'degraded' ? '网关降级' : gateway === 'down' ? '网关异常' : '平台未提供';
  return (
    <div className="ov5-chainstrip">
      <Link
        className="ov5-cs"
        to={releaseHref}
        data-testid="ov5-chain-release"
        data-employee-id={releaseCandidate?.employeeId ?? ''}
        data-release-action={releaseCandidate ? 'lifecycle' : ''}
        title={
          releaseCandidate
            ? `去上线：${releaseEmpLabel}（生命周期切换） · 待批 ${pending ?? '平台未提供'} · 草稿 / 校验失败 / 发布超时：平台未提供发布链数据源`
            : `待批 ${pending ?? '平台未提供'} · 草稿 / 校验失败 / 发布超时：平台未提供发布链数据源 · 花名册里没有草稿或入职中的员工`
        }
      >
        <span className="ov5-cs-k">发布</span>
        <span className="ov5-cs-v">
          {pending === null ? (
            <span className="ov5-cs-na">{pendingLoading ? '读取中' : '平台未提供'}</span>
          ) : (
            <>
              <b>{pending}</b> 待批
            </>
          )}
          <span className="ov5-cs-na"> · 草稿/校验失败/超时 平台未提供</span>
          {releaseCandidate ? (
            <span className="ov5-cs-na" data-testid="ov5-chain-release-go">
              {' '}· 去上线 {releaseEmpLabel}
            </span>
          ) : null}
        </span>
        <span className="ov5-cs-go">→</span>
      </Link>
      <Link
        className="ov5-cs"
        to="/capabilities?tab=channels"
        title={`${gatewayText} · 成功率 / 拒绝数 / 回执 P95：平台未提供出站链数据源 · 平台 ${platformsOnline ?? '—'}/${platformsTotal ?? '—'} 在线`}
      >
        <span className="ov5-cs-k">出站</span>
        <span className="ov5-cs-v">
          {gateway === null ? (
            <span className="ov5-cs-na">{gatewayLoading ? '读取中' : '平台未提供'}</span>
          ) : (
            <>
              <i className={`ov5-dot ${gatewayTone}`} />
              {gatewayText}
            </>
          )}
          <span className="ov5-cs-na">
            {' '}
            · 平台 {platformsOnline === null || platformsTotal === null ? '—' : `${platformsOnline}/${platformsTotal}`} 在线
          </span>
        </span>
        <span className="ov5-cs-go">→</span>
      </Link>
      <Link
        className="ov5-cs"
        to="/overview?tab=usage"
        title={`实扣 ${actual === null ? '平台未提供' : usd(actual)}（${kpis.costUsd !== null ? '成本账本' : '运行统计口径'}）· 覆盖 ${covered ?? '平台未提供'}/${kpis.total ?? '平台未提供'} 员工 · 月配额 ${quota === null ? '平台未提供' : usd(quota)} · 估算 / 对账平台未提供`}
      >
        <span className="ov5-cs-k">账本</span>
        <span className="ov5-cs-v">
          实扣{' '}
          {actual === null ? (
            <span className="ov5-cs-na">{costLoading ? '读取中' : '平台未提供'}</span>
          ) : (
            <b>{usd(actual)}</b>
          )}{' '}
          · 覆盖 <b>{covered === null ? '—' : `${covered}/${kpis.total ?? '—'}`}</b> · 月配额{' '}
          <b>{quota === null ? '—' : usd(quota)}</b>
        </span>
        <span className="ov5-cs-go">→</span>
      </Link>
    </div>
  );
}

/* ============================================================================
 * 近 14 天：大字（总次数 · 峰值）+ 200–240px 卡片内的柱图 + 峰值标注 + 脚注
 * ========================================================================== */
export function Trend({
  stats,
  trend,
  label = '近 14 天',
  days = 14,
  onRetry,
}: {
  stats: Loadable<RunStatsBody>;
  /** 首选读口（overview 自己的 run-stats 腿，带 totals，可做合计闭合证明）。 */
  trend?: Loadable<RunStatsBody>;
  label?: string;
  days?: number;
  onRetry: () => void;
}) {
  // 首选腿有桶才用；空/失败时回落到 duty 的 workbench timeseries（同形制）。
  const source: Loadable<RunStatsBody> =
    trend && trend.k === 'ready' && (trend.data.buckets?.length ?? 0) > 0 ? trend : stats;
  const rawPoints = source.k === 'ready' ? trendWindow(source.data, days) : [];
  const provenZero = source.k === 'ready' ? provenZeroFill(source.data, rawPoints) : 0;
  // 只有算术闭合证得出来的缺日才补 0；其余仍是 null（缺读数）。
  const points = provenZero > 0
    ? rawPoints.map((point) => (point.runs === null ? { ...point, runs: 0 } : point))
    : rawPoints;
  const allMissing = points.length > 0 && points.every((p) => p.runs === null);
  const allZero = points.length > 0 && points.every((p) => p.runs === 0);
  const max = Math.max(1, ...points.map((p) => p.runs ?? 0));
  const [hovered, setHovered] = useState<number | null>(null);
  // 峰值：首个等于最大读数的日（全零/全缺时没有峰值）。
  const peak = points.reduce<{ index: number; value: number } | null>((best, point, index) => {
    const runs = point.runs;
    if (runs === null || runs <= 0) return best;
    return best === null || runs > best.value ? { index, value: runs } : best;
  }, null);
  const lastWithRuns = points.reduce((best, p, i) => (p.runs !== null ? i : best), -1);
  const activeIndex = hovered !== null && hovered < points.length ? hovered : lastWithRuns;
  const active = activeIndex >= 0 ? points[activeIndex] : null;
  const known = points.filter((p) => p.runs !== null);
  const total = known.reduce((sum, p) => sum + (p.runs as number), 0);
  const missingDays = points.length - known.length;
  const avg = known.length > 0 ? Math.round((total / known.length) * 10) / 10 : null;
  const failedTotal = source.k === 'ready' ? num(source.data.totals?.failed) : null;
  // pass2 P2-02：loading / error / empty / missing 共用一个定高状态容器，
  // 脚注四态恒在——卡片高度不随读口状态跳，读不到也不画假数据。
  const stateKey =
    source.k === 'loading'
      ? 'loading'
      : source.k === 'error'
        ? 'error'
        : points.length === 0 || allZero
          ? 'empty'
          : allMissing
            ? 'missing'
            : 'ready';
  return (
    <Card className="ov5-block ov5-trend" data-testid="ov6-trend" data-duty-testid="duty-trend">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconChart className="ov5-i ov5-i-16" />
            {label}运行趋势
          </h2>
          <Source>运行统计</Source>
        </div>
        {stateKey === 'ready' ? null : (
          <div className="ov5-trend-state" data-trend-state={stateKey}>
            {source.k === 'loading' ? (
              <div className="ov5-skeleton" aria-busy="true" aria-label="趋势加载中"><span /><span /><span /><p className="ov5-skel-caption" data-testid="ov6-trend-loading-copy">正在读取近 14 天运行趋势…</p></div>
            ) : source.k === 'error' ? (
          <div className="ov5-inline-error" role="alert">
            <IconAlert className="ov5-i ov5-i-16" />
            <span>趋势数据没有读出来。</span>
            <RequestId id={source.requestId} />
            <Button size="sm" outlined onClick={onRetry} data-testid="ov6-trend-retry">重试</Button>
          </div>
        ) : points.length === 0 || allZero ? (
          <div className="ov5-empty-line">
            <IconInbox className="ov5-i ov5-i-16" />
            <span>{label}还没有运行记录，所以没有趋势可画。</span>
            <Link to="/work?tab=runs">去看运行记录<IconArrowRight className="ov5-i ov5-i-14" /></Link>
          </div>
            ) : (
              <div className="ov5-empty-line" data-testid="ov6-trend-missing">
                <IconAlert className="ov5-i ov5-i-16" />
                <span>{label}的运行数据没有返回，所以画不出趋势。</span>
              </div>
            )}
          </div>
        )}
        {stateKey === 'ready' ? (
          <>
            <div className="ov5-hnum">
              <span className="ov5-hnum-v">{total}</span>
              <em>次 · 峰值 {peak ? peak.value : '无'}</em>
            </div>
            <p className="ov5-hsay">
              日均 <b>{avg === null ? '待核实' : avg}</b> 次 · 失败 <b>{failedTotal === null ? '待核实' : failedTotal}</b> ·{' '}
              {missingDays > 0 ? (<>缺读数 <b>{missingDays}</b> 天</>) : (<span title="没有读数的日子按窗口合计闭合记为 0，不单列缺失。">补 0 <b>{provenZero}</b> 天</span>)}
              {peak ? (
                <span className="ov5-hsay-peak">
                  <IconTrendUp className="ov5-i ov5-i-13" />
                  峰值 {peak.value}
                </span>
              ) : null}
            </p>
            <div className="ov5-chart">
              <TrendCurve
                points={points.map((point) => ({ label: point.label, y: point.runs }))}
                height={TREND_CURVE_H}
                pad={TREND_CURVE_PAD}
                testId="ov6-trend-svg"
                ariaLabel={`${label}运行趋势：合计 ${total} 次，峰值 ${peak ? peak.value : '无'} 次，失败 ${failedTotal === null ? '待核实' : failedTotal} 次，缺读数 ${missingDays} 天`}
                peakLabel={(value) => `峰值 ${value}`}
              />
              <div className="ov5-bars">
                {points.map((point, i) => (
                  <div
                    className={point.runs === null ? 'ov5-bar is-missing' : 'ov5-bar'}
                    key={point.label}
                    title={
                      point.runs === null
                        ? `${point.label} · 当日运行数未返回，显示 —`
                        : `${point.label} · ${point.runs} 次运行 · 失败 ${point.failed ?? '—'}`
                    }
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <span className="ov5-bar-track">
                      {point.runs === null ? null : (
                        <i style={{ height: `${Math.max(4, Math.round((point.runs / max) * 100))}%` }} />
                      )}
                    </span>
                    <em>{point.label}</em>
                  </div>
                ))}
              </div>
              <div className="ov5-tip" data-testid="ov6-trend-tip" role="status" aria-live="polite">
                {hovered !== null && active ? (
                  <>
                    <span className="ov5-tip-k">{active.label}</span>
                    <span>运行 <b>{active.runs === null ? '—' : active.runs}</b> 次</span>
                    <span>失败 <b>{active.failed === null ? '—' : active.failed}</b></span>
                  </>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
        <BlockFoot items={[{ source: '运行统计', state: source }]} testid="ov6-trend-stamp">
          {provenZero > 0
            ? `曲线是每日运行次数；其中 ${provenZero} 天没有单独返回，按合计核对为 0；失败次数见悬停提示。`
            : '曲线是每日运行次数；失败次数见悬停提示；没有读到的日期留空，不按 0 计算。'}
        </BlockFoot>
      </CardContent>
    </Card>
  );
}

/* ============================================================================
 * 今日 24 小时：大字（今日峰值时段）+ 24 格逐时热力 + 图例 + 脚注
 * ========================================================================== */
export function HourActivity({ today, onRetry }: { today: Loadable<unknown>; onRetry: () => void }) {
  const view = today.k === 'ready' ? todayHourly(today.data) : null;
  const hourLabel = (hour: number) => (hour < 10 ? `0${hour}` : `${hour}`);
  // 今日零 run 时 24 格全是真 0（不是缺读数）：不画斜线，也不亮峰值大字。
  return (
    <Card className="ov5-block ov5-heat" data-testid="ov6-heat" data-duty-testid="duty-heat">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconActivity className="ov5-i ov5-i-16" />
            今日 24 小时
            <span className="ov5-hd-note">每格 1 小时 · 按北京时间</span>
          </h2>
          <Source>运行活跃</Source>
        </div>
        {today.k === 'loading' ? (
          <div className="ov5-skeleton" aria-busy="true" aria-label="今日 24 小时加载中"><span /><span /><span /><p className="ov5-skel-caption" data-testid="ov6-hours-loading-copy">正在读取今日 24 小时运行…</p></div>
        ) : today.k === 'error' ? (
          <div className="ov5-inline-error" role="alert">
            <IconAlert className="ov5-i ov5-i-16" />
            <span>今日 24 小时没有读出来。</span>
            <RequestId id={today.requestId} />
            <Button size="sm" outlined onClick={onRetry} data-testid="ov6-heat-retry">重试</Button>
          </div>
        ) : !view || !view.hasRead ? (
          <div className="ov5-empty-line">
            <IconInbox className="ov5-i ov5-i-16" />
            <span>今日运行没有可读的逐时记录，热力不画空格。</span>
            <Link to="/work?tab=runs">去看运行记录<IconArrowRight className="ov5-i ov5-i-14" /></Link>
          </div>
        ) : (
          <>
            {view.peak ? (
              <div className="ov5-hnum">
                <span className="ov5-hnum-v">{hourLabel(view.peak.hour)}:00</span>
                <em>今日峰值时段</em>
              </div>
            ) : null}
            <p className="ov5-hsay">
              {view.truncated ? (
                view.peak ? (
                  <>
                    峰值 <b>{view.peak.count}</b> 次/时 · 今日已加载前 <b>{view.windowTotal}</b> 条运行，还有更多未计入
                  </>
                ) : (
                  <>今日已加载的运行里暂无逐时记录，还有更多未计入</>
                )
              ) : view.peak ? (
                <>
                  峰值 <b>{view.peak.count}</b> 次/时 · 今日合计 <b>{view.windowTotal}</b> 次
                </>
              ) : (
                '今日暂无运行记录'
              )}
            </p>
            <div className="ov5-heat24">
              <svg
                className="ov5-heat-svg"
                viewBox="0 0 480 30"
                preserveAspectRatio="none"
                role="img"
                aria-label={
                  view.truncated
                    ? view.peak
                      ? `今日逐时运行次数，峰值 ${view.peak.count} 次/时，已加载前 ${view.windowTotal} 条运行，还有更多未计入`
                      : `今日逐时运行次数，已加载的运行里暂无记录，还有更多未计入`
                    : view.peak
                      ? `今日逐时运行次数，峰值 ${view.peak.count} 次/时，今日合计 ${view.windowTotal} 次`
                      : '今日逐时运行次数，今日暂无运行记录'
                }
              >
                <defs>
                  <pattern id="ov5-heat-na" patternUnits="userSpaceOnUse" width="5" height="5">
                    <rect className="ov5-heat-na-bg" x={0} y={0} width={5} height={5} />
                    <path className="ov5-heat-na-line" d="M0 5 L5 0" />
                  </pattern>
                </defs>
                {view.cells.map((cell) => (
                  <rect
                    key={cell.hour}
                    className={
                      cell.count === null
                        ? 'ov5-heat-cell is-void'
                        : `ov5-heat-cell ov5-heat-lv${cell.level}${view.peak && view.peak.hour === cell.hour ? ' is-peak' : ''}`
                    }
                    x={cell.hour * 20}
                    y={0}
                    width={19}
                    height={30}
                  >
                    <title>{`${hourLabel(cell.hour)}:00 · ${cell.count === null ? '未发生/无读数' : `${cell.count} 次`}`}</title>
                  </rect>
                ))}
              </svg>
              <div className="ov5-heat-axis" aria-hidden="true">
                <span>00</span>
                <span>06</span>
                <span>12</span>
                <span>18</span>
                <span>23</span>
              </div>
            </div>
            <div className="ov5-legend ov5-legend-heat">
              <span><i className="h0" />0</span>
              <span><i className="h1" />1–2</span>
              <span><i className="h2" />3–4</span>
              <span><i className="h3" />5+</span>
              <span className="ov5-legend-note">
                {view.truncated
                  ? '0 次＝该小时在已加载的运行里没有记录 · 峰值格描边'
                  : '0 次＝该小时今日确实没有运行 · 峰值格描边'}
              </span>
            </div>
            <BlockFoot items={[{ source: '运行活跃', state: today }]} testid="ov6-heat-stamp">
              每格 1 小时（北京时间）；从今天 00:00 起统计，没有读到的时段留空，不按 0 计算。
              {view.truncated
                ? ` 本次只读到前 ${view.windowTotal} 条运行（读取上限封顶），24 格与峰值只是已加载部分，不是全天合计。`
                : ''}
              {view.dropped > 0 ? ` ${view.dropped} 条运行缺开始时间，未计入本图。` : ''}
            </BlockFoot>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ============================================================================
 * 三张列表卡：阻塞 / 待我处理 / 最近运行（行高 36–40px，标题 12.5 / 副行 11）
 * ========================================================================== */
export function Blockers({
  data,
  onRetry,
  onRetrySource,
  health,
  gateway,
  gatewayLoading,
  pending,
  queueLoading,
}: {
  data: DutyData;
  onRetry: () => void;
  onRetrySource?: (source: OverviewRetrySource) => void;
  health?: Loadable<HealthSourcesBody>;
  gateway: string | null;
  gatewayLoading: boolean;
  pending: number | null;
  queueLoading: boolean;
}) {
  const failed = data.failedRuns.k === 'ready' ? data.failedRuns.data : null;
  const tasks = data.blockedTasks.k === 'ready' ? data.blockedTasks.data : null;
  const approvals = data.approvals.k === 'ready' ? data.approvals.data : null;
  const rows = data.recentRuns.k === 'loading' ? [] : blockerRows({ failedRuns: failed, blockedTasks: tasks, approvals });
  const blockSources = [
    { key: 'failedRuns' as const, source: '失败运行', state: data.failedRuns },
    { key: 'blockedTasks' as const, source: '阻塞任务', state: data.blockedTasks },
    { key: 'approvals' as const, source: '待审批', state: data.approvals },
  ];
  const unavailable = blockSources.some(({ state }) => state.k === 'error');
  const firstBlockError = blockSources.map(({ state }) => state).find((state) => state.k === 'error');
  const firstBlockKey = blockSources.find(({ state }) => state.k === 'error')?.key;
  const services =
    health?.k === 'ready' && Array.isArray(health.data.sources) && health.data.sources.length > 0
      ? health.data.sources.length
      : null;
  const gatewayTone =
    gateway === 'ok' ? 'ok' : gateway === 'degraded' ? 'warn' : gateway === 'down' ? 'bad' : 'unknown';
  const gatewayText =
    gateway === 'ok' ? '在线' : gateway === 'degraded' ? '降级' : gateway === 'down' ? '异常' : '平台未提供';
  return (
    <Card className="ov5-block" data-testid="ov6-blockers" data-duty-testid="duty-blockers">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconAlert className="ov5-i ov5-i-16" />
            需要关注
          </h2>
          {/* `tasks` 不是 work 的登记 tab 键（routes.ts #5-#6 只有 board|runs；
           * `?tab=tasks` 会让 findRoute 整体 miss、外壳面包屑丢失，落点等于
           * 无壳文本）。阻塞的是任务，落点就是任务板正身：`?tab=board`（#5，
           * 与 TasksBoardModulePage「返回任务板」同源）。 */}
          <Link to="/work?tab=board">查看全部 ({rows.length}) →</Link>
        </div>
        <div className="ov5-statusline" data-testid="ov6-blocker-status">
          <span className="ov5-stat">
            <i className={`ov5-dot ${gatewayTone}`} />
            网关 <b>{gatewayLoading ? '读取中' : gatewayText}</b>
          </span>
          <span className="ov5-stat">服务 <b>{health?.k === 'loading' ? '读取中' : services ?? '平台未提供'}</b></span>
          <span className="ov5-stat">待审批 <b>{queueLoading && pending === null ? '读取中' : pending ?? '平台未提供'}</b></span>
        </div>
        {rows.length === 0 ? (
          <div className="ov5-skelrow">
            <span className="ov5-skelbar" />
            <span className="ov5-skeltext">当前没有阻塞项</span>
          </div>
        ) : (
          <ul className="ov5-rows ov5-rows-blocker">
            {rows.map((row) => {
              // 骨架三态：失败 / 超时 / 滞后（审批未过期时写「待批」，不冒充超时）。
              const tag =
                row.responsibleModule === '运行'
                  ? '失败'
                  : row.responsibleModule === '审批'
                    ? row.overSLA
                      ? '超时'
                      : '待批'
                    : row.overSLA
                      ? '超时'
                      : '滞后';
              const impact =
                row.responsibleModule === '运行'
                  ? 'SLA'
                  : row.responsibleModule === '审批'
                    ? '上岗率'
                    : row.responsibleModule === '任务'
                      ? '派工'
                      : '引用门';
              return (
                <li key={`${row.responsibleModule}-${row.object}`} className="ov5-blkrow">
                  <Badge tone={tag === '失败' ? 'destructive' : 'warning'}>{tag}</Badge>
                  <span className="ov5-bmain">
                    {/* 骨架形制：主行 = 对象 · 阻塞原因；副行 11px = 责任 / 等待 / 影响。
                        不把 schema 字段名连写成「责任·任务·下一步」。 */}
                    <span className="ov5-bline1">
                      {row.object} · {row.reason}
                    </span>
                    <span className="ov5-bline2">
                      责任 {row.waitingOn ?? row.responsibleModule} · 等待{' '}
                      {row.waitingSince ? ageText(row.waitingSince) : '—'} · 影响 {impact}
                    </span>
                  </span>
                  {row.href ? <Link className="ov5-hgo" to={row.href}>去处理</Link> : null}
                </li>
              );
            })}
          </ul>
        )}
        {unavailable ? (
          <div className="ov5-block-error" role="alert">
            <span>{firstBlockError?.k === 'error' && (firstBlockError.notWired || firstBlockError.status === 404) ? '有一项阻塞数据平台未提供，以上是已读到的部分，不代表全部。' : `有一项阻塞数据${failureCopy('label').headline}，以上是已读到的部分，不代表全部。`}</span>
            <RequestId id={firstBlockError?.k === 'error' ? firstBlockError.requestId : null} />
            <Button size="sm" outlined onClick={() => (onRetrySource && firstBlockKey ? onRetrySource(firstBlockKey) : onRetry())} data-testid="ov6-blockers-retry">重试</Button>
          </div>
        ) : null}
        <BlockFoot items={blockSources} testid="ov6-blockers-stamp">
          仅展示已读取到的阻塞项；读取失败的数据不会当作没有阻塞。
        </BlockFoot>
      </CardContent>
    </Card>
  );
}

export function PendingCard({ data, onRetry, onRetrySource }: { data: DutyData; onRetry: () => void; onRetrySource?: (source: OverviewRetrySource) => void }) {
  const stats = data.approvalStats.k === 'ready' ? data.approvalStats.data : null;
  const pending = stats?.pending ?? null;
  const rows = data.approvals.k === 'ready' ? data.approvals.data.slice(0, 3) : [];
  const issue: KpiIssue[] = [{ label: '审批统计', state: data.approvalStats, gap: OVERVIEW_GAP.approvals, onRetry: () => (onRetrySource ? onRetrySource('approvalStats') : onRetry()) }];
  return (
    <Card className="ov5-block" data-testid="ov6-pending-card" data-duty-testid="duty-pending">
      <CardContent
        className="ov5-block-bd"
        data-testid="ov6-kpi-pending"
        data-duty-testid="duty-kpi-pending"
      >
        <div className="ov5-block-hd">
          <h2>
            <IconShield className="ov5-i ov5-i-16" />
            审批待办
            <span className="ov5-hd-note">待审批</span>
          </h2>
          {/* 卡头右侧只留计数（骨架形制）；不再另起「其中待批 / 最早」两行。 */}
          <Link to="/approvals" className="ov5-headcount">
            {pending === null ? '—' : pending} 待批
          </Link>
        </div>
        <div className="ov5-hlist">
          {rows.length === 0 ? (
            <div className="ov5-hrow ov5-emptyrow">
              <span className="ov5-ht">
                {data.approvals.k === 'error'
                  ? '审批列表没有读出来（见上方重试）'
                  : '今天没有待你处理的审批'}
              </span>
            </div>
          ) : (
            rows.map((row) => (
              <div className="ov5-hrow" key={row.approvalId}>
                <span className="ov5-ht" title={row.title ?? row.approvalId}>
                  {row.title ?? '未命名审批'}
                </span>
                <span className="ov5-hm">
                  {ageText(row.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
        <div className="ov5-pending-foot">
          <IssueRows issues={issue} onRetry={onRetry} testid="ov6-kpi-pending" />
          <Freshness items={[{ source: '审批统计', state: data.approvalStats }]} testid="ov6-kpi-pending-stamp" />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * 骨架有、我们此前缺的一块：近 7 天「运行 / 成本」明细表。
 * 与趋势图同一条腿（run-stats 桶），不新开读口；缺读数写「—」，不按 0 计。
 * 「单次均值」= 当日成本 ÷ 当日运行次数（两者都有真读数才算）。
 */
export function WeekTable({ trend }: { trend?: Loadable<RunStatsBody> }) {
  const body = trend && trend.k === 'ready' ? trend.data : null;
  const mini = useMemo(() => miniDays(body, 7), [body]);
  const rows = mini.days;
  const complete = rows.length > 0 && rows.every((d) => d.runs !== null && d.costUsd !== null);
  const sumRuns = complete ? rows.reduce((n, d) => n + (d.runs as number), 0) : null;
  const sumCost = complete ? Math.round(rows.reduce((n, d) => n + (d.costUsd as number), 0) * 100) / 100 : null;
  return (
    <Card className="ov5-block" data-testid="ov6-week-table">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconChart className="ov5-i ov5-i-16" />
            近 7 天运行 / 成本
          </h2>
          <Source>运行统计</Source>
        </div>
        {trend === undefined || trend.k === 'loading' ? (
          <div className="ov5-skeleton" aria-busy="true" aria-label="近 7 天明细加载中"><span /><span /><span /><p className="ov5-skel-caption" data-testid="ov6-week-loading-copy">正在读取近 7 天明细…</p></div>
        ) : rows.length === 0 ? (
          <div className="ov5-empty-line">
            <IconInbox className="ov5-i ov5-i-16" />
            <span>运行统计没有返回任何一天的桶，所以没有明细可列。</span>
          </div>
        ) : (
          <table className="ov5-wtable" data-testid="ov6-week-table-grid">
            <thead>
              <tr>
                <th scope="col">日期</th>
                <th scope="col" className="num">运行</th>
                <th scope="col" className="num">成本</th>
                <th scope="col" className="num">单次均值</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const avg = d.runs !== null && d.costUsd !== null && d.runs > 0 ? d.costUsd / d.runs : null;
                return (
                  <tr key={d.label} data-today={d.today ? '1' : undefined}>
                    <td>{d.today ? `${d.label} · 今天` : d.label}</td>
                    <td className="num">{d.runs === null ? '—' : d.runs}</td>
                    <td className="num">{d.costUsd === null ? '—' : usd(d.costUsd)}</td>
                    <td className="num">{avg === null ? '—' : usd(avg)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>合计</td>
                <td className="num">{sumRuns === null ? '—' : sumRuns}</td>
                <td className="num">{sumCost === null ? '—' : usd(sumCost)}</td>
                <td className="num">
                  {sumRuns && sumCost !== null && sumRuns > 0 ? usd(sumCost / sumRuns) : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
        <p className="ov5-wtable-note">
          缺读数写「—」，不按 0 计；合计只在七天都有读数时才给。
        </p>
      </CardContent>
    </Card>
  );
}

export function RecentActivity({ data, onRetry, onRetrySource }: { data: DutyData; onRetry: () => void; onRetrySource?: (source: OverviewRetrySource) => void }) {
  const runs = data.recentRuns;
  const names = new Map<string, string>();
  if (data.employees.k === 'ready') {
    for (const emp of data.employees.data) {
      if (emp.employeeId && emp.name) names.set(emp.employeeId, emp.name);
    }
  }
  return (
    <Card className="ov5-block" data-testid="ov6-activity" data-duty-testid="duty-activity">
      <CardContent className="ov5-block-bd">
        <div className="ov5-block-hd">
          <h2>
            <IconPulse className="ov5-i ov5-i-16" />
            最近运行
          </h2>
          {/* OM-07：卡数据腿固定近 7 天（fetchRuns limit=3 + w7.from），
              「全部运行」带 window=7d 与卡同窗。 */}
          <Link to="/runs?window=7d">全部运行<IconArrowRight className="ov5-i ov5-i-14" /></Link>
        </div>
        <Freshness items={[{ source: '运行记录', state: runs }]} testid="ov6-activity-stamp" />
        {runs.k === 'loading' ? (
          <div className="ov5-skeleton" aria-busy="true" aria-label="最近运行加载中"><span /><span /><span /></div>
        ) : runs.k === 'error' ? (
          <div className="ov5-inline-error" role="alert">
            <IconAlert className="ov5-i ov5-i-16" />
            <span>最近运行没有读出来。</span>
            <RequestId id={runs.requestId} />
            <Button size="sm" outlined onClick={() => (onRetrySource ? onRetrySource('recentRuns') : onRetry())} data-testid="ov6-activity-retry">重试</Button>
          </div>
        ) : runs.data.length === 0 ? (
          <div className="ov5-skelrow">
            <span className="ov5-skelbar" />
            <span className="ov5-skeltext">尚无运行记录</span>
            <Link className="ov5-skel-link" to="/employees">
              去看数字员工<IconArrowRight className="ov5-i ov5-i-13" />
            </Link>
          </div>
        ) : (
          <div className="ov5-hlist">
            {runs.data.slice(0, 3).map((run) => {
              const name = run.employeeId ? names.get(run.employeeId) : undefined;
              return (
                <div className="ov5-hrow" key={run.runId} data-testid="ov6-activity-row">
                  {/* 运行编号必须落进真页面：shell 只注册 `/runs`（App.tsx），路径形制
                   * `/runs/<id>` 穿到 `*` 兜底、整页空白。规范址是查询形制
                   * `/runs/?run=<id>`——RunsModulePage 行链同款（hrefOf，R29），
                   * 可刷新、直开即选中该条运行。 */}
                  <Link
                    className="ov5-ht"
                    to={`/runs/?run=${encodeURIComponent(run.runId)}`}
                    title={`${run.runId}${run.startedAt ? ` · 开始 ${beijing(run.startedAt)}（北京时间）` : ''}`}
                  >
                    {runCode(run.runId)}
                    {name ? ` · ${name}` : ''}
                  </Link>
                  <span
                    className={`ov5-runstate ${
                      run.status === 'failed'
                        ? 'failed'
                        : run.status === 'completed'
                          ? 'success'
                          : run.status === 'running'
                            ? 'running'
                            : 'unknown'
                    }`}
                    // OM-07 状态四词表封闭：成功/失败/运行中/—；未知原值不进徽标文本，落 title 供核对。
                    title={run.status && !['failed', 'completed', 'running'].includes(run.status) ? `平台状态：${run.status}` : undefined}
                  >
                    {run.status === 'failed' ? '失败' : run.status === 'completed' ? '成功' : run.status === 'running' ? '运行中' : '—'}
                  </span>
                  <span className="ov5-hm">{shortDuration(run.startedAt, run.endedAt)}</span>
                </div>
              );
            })}
          </div>
        )}
        最近 3 次运行 · 点击可查看详情。
      </CardContent>
    </Card>
  );
}
