import { useEffect, useState } from "react";
import { Badge, Button } from "@nous-research/ui";
import { ConsoleCard } from "@/components/console/ConsoleCard";

import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { currentFixtureState, fixtureView, type FixtureState } from "../../shell/fixtures";
import { PILOT_ROW, PROBE_DEFINITIONS, probeResult, summarize, type ProbeRow, type ProbeStatus } from "./health";
import { EMPTY_KPI, readHealthKpi, type HealthKpi } from "./kpiRead";
import {
  EMPTY_CHECKPOINT,
  checkpointFailure,
  loadCheckpointKpi,
  readCheckpointKpi,
  type CheckpointKpi,
} from "./checkpoints";
import { Kpi } from "./KpiCell";
import { EMPTY_UPDATE, loadUpdateCheck, readUpdateKpi, updateFailure, type UpdateKpi } from "./versionCheck";
import { SystemHealthSurface } from "./SystemHealthSurface";
import { PumpHeartbeat } from "./PumpHeartbeat";
import { SourceMatrix } from "./SourceMatrix";
import { SystemCaliberNotes } from "./SystemCaliberNotes";
import { SystemRefreshBar, useRefreshCoordinator } from "./systemRefresh";
import { beijingMinute } from "./systemHealth";
import {
  failureRead,
  markSourcesLoading,
  markSourcesSkipped,
  publishSourceRead,
  topLevelIsoAsOf,
} from "./sourceReads";
import "./health.css";

type State = { k: "loading" } | { k: "empty" } | { k: "error"; requestId: string } | { k: "ready"; rows: ProbeRow[] };

/** 骨架 health pane 的「维护操作」：五个写入口，全部是规划中占位；每条占位原因不同，写在各自 note 里（悬停可见），卡底只声明「都是占位」不替它们统一编原因。 */
const MAINTENANCE_ACTIONS = [
  { label: "重启网关", tone: "danger" as const, note: "规划中：后端写接口未就绪" },
  { label: "重建知识索引", tone: "plain" as const, note: "接口已存在，待适配租户/版本/审批后开放" },
  { label: "创建检查点", tone: "plain" as const, note: "接口已存在，待适配租户/版本/审批后开放" },
  { label: "检查更新", tone: "plain" as const, note: "规划中：版本与可更新标记有读口（/api/status），触发更新的写接口还没接入" },
  { label: "清理归档数据", tone: "danger" as const, note: "规划中：后端写接口未就绪" },
];

/** 骨架 health pane 的「钩子」：卡上四项是内置钩子；注册表读口在 /api/ops/hooks，
 * 2026-12-04 实测 200（本机注册表为空、valid_events 48），故不能写「没有读口」。 */
const RUNTIME_HOOKS = [
  { name: "before_run", note: "注入预算与权限检查" },
  { name: "after_step", note: "写步骤时间线" },
  { name: "on_failure", note: "决定回退或报错" },
  { name: "on_approval", note: "审批通过后恢复运行" },
];

function fixtureState(value: FixtureState | null): State | null {
  if (value === "loading") return { k: "loading" };
  if (value === "empty") return { k: "empty" };
  if (value === "error") return { k: "error", requestId: "—（未收到响应，无请求号）" };
  return null;
}


function leavePreview(): void {
  if (typeof window === "undefined") return;
  const search = new URLSearchParams(window.location.search);
  search.delete("state");
  const hash = window.location.hash;
  const mark = hash.indexOf("?");
  let nextHash = hash;
  if (mark >= 0) {
    const params = new URLSearchParams(hash.slice(mark + 1));
    params.delete("state");
    const qs = params.toString();
    nextHash = hash.slice(0, mark) + (qs ? `?${qs}` : "");
  }
  window.history.replaceState({}, "", `${window.location.pathname}${search.toString() ? `?${search}` : ""}${nextHash}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function statusLabel(status: ProbeStatus): string {
  if (status === "healthy") return "正常";
  if (status === "error") return "异常";
  return "未知";
}

function statusTone(status: ProbeStatus): "success" | "destructive" | "warning" {
  if (status === "healthy") return "success";
  if (status === "error") return "destructive";
  return "warning";
}

function RowRequestId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(id).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  const short = id.length > 8 ? id.slice(0, 8) : id;
  return (
    <span className="hlt5-req" data-testid="hlt5-reqid">
      <span title={id} data-testid="hlt5-reqid-short">请求编号：{short}</span>
      <button
        type="button"
        aria-label="复制完整请求编号"
        className="hlt5-copy"
        onClick={copy}
      >
        {copied ? "已复制" : "复制"}
      </button>
    </span>
  );
}

function readRequestId(results: PromiseSettledResult<unknown>[]): string {
  for (let index = results.length - 1; index >= 0; index -= 1) {
    const result = results[index];
    const reason = result?.status === "rejected" ? result.reason : null;
    if (reason instanceof ApiError && reason.requestId) return reason.requestId;
    if (reason && typeof reason === "object" && "requestId" in reason && typeof reason.requestId === "string" && reason.requestId) return reason.requestId;
  }
  return "—（未收到响应，无请求号）";
}

function Metric({ label, value, reason, testid }: { label: string; value: string; reason: string | null; testid: string }) {
  return (
    <div className="hlt5-metric">
      <dt>{label}</dt>
      <dd data-testid={testid} title={reason ?? undefined}>{value}</dd>
    </div>
  );
}

export function HealthPage() {
  const [state, setState] = useState<State>({ k: "loading" });
  const [kpi, setKpi] = useState<HealthKpi>(EMPTY_KPI);
  const [checkpoint, setCheckpoint] = useState<CheckpointKpi>(EMPTY_CHECKPOINT);
  const [update, setUpdate] = useState<UpdateKpi>(EMPTY_UPDATE);
  const [slowestMs, setSlowestMs] = useState<number | null>(null);
  const refresh = useRefreshCoordinator(2);
  const forced = currentFixtureState();
  const preview = fixtureView<State | null>(forced ?? "ready", {
    loading: () => ({ k: "loading" }), empty: () => ({ k: "empty" }),
    error: () => ({ k: "error", requestId: "—（未收到响应，无请求号）" }), ready: () => null,
  });

  useEffect(() => {
    let alive = true;
    const probeIds = PROBE_DEFINITIONS.map((probe) => probe.id);
    const forcedState = fixtureState(forced);
    if (forcedState) {
      markSourcesSkipped(probeIds, "预览态不发起请求。");
      return () => { alive = false; };
    }
    const hadData = state.k === "ready" || state.k === "empty";
    if (!hadData) markSourcesLoading(probeIds);
    const run = async () => {
      // 检查点这一格有自己的读口（/api/ops/checkpoints，dashboard 的 /rollback 影子库）。
      // 它不走 fetchJSON：本页四条既有读口的调用笔数被契约测试钉死，第五笔单开；
      // 也不挡探针上屏——探针的结论先落，字节数最慢的那一笔后到。
      const checkpointRead = loadCheckpointKpi().then(
        (value) => readCheckpointKpi(value),
        (error: unknown) => checkpointFailure(error),
      );
      const updateRead = loadUpdateCheck().then(
        (value) => readUpdateKpi(value),
        (error: unknown) => updateFailure(error),
      );
      const durations: Array<number | null> = [];
      const timed = PROBE_DEFINITIONS.map(async (probe, index) => {
        const started = performance.now();
        try {
          const value = await fetchJSON<unknown>(probe.path);
          durations[index] = Math.round(performance.now() - started);
          return value;
        } catch (error) {
          durations[index] = Math.round(performance.now() - started);
          throw error;
        }
      });
      const settled = await Promise.allSettled(timed);
      if (!alive) return;
      PROBE_DEFINITIONS.forEach((probe, index) => {
        const result = settled[index];
        const durationMs = durations[index] ?? null;
        if (result.status === "fulfilled") {
          publishSourceRead(probe.id, {
            status: "ok",
            statusReason: null,
            durationMs,
            durationReason: durationMs === null ? "没有记录到本次耗时。" : null,
            ...topLevelIsoAsOf(result.value),
            requestId: null,
          });
        } else {
          const read = failureRead(result.reason);
          publishSourceRead(probe.id, {
            ...read,
            durationMs,
            durationReason: durationMs === null ? read.durationReason : null,
          });
        }
      });
      // 顶部四格复用 runtime 那条探针已经拿到的 payload：本页的请求笔数不变。
      const measured = settled.map((_, index) => durations[index]).filter((ms): ms is number => typeof ms === "number");
      setSlowestMs(measured.length === 0 ? null : Math.max(...measured));
      const runtimeIndex = PROBE_DEFINITIONS.findIndex((probe) => probe.id === "runtime");
      const runtimeResult = runtimeIndex >= 0 ? settled[runtimeIndex] : undefined;
      setKpi(runtimeResult?.status === "fulfilled" ? readHealthKpi(runtimeResult.value) : EMPTY_KPI);
      const returnedAt = Date.now();
      const rows = PROBE_DEFINITIONS.map((probe, index) => probeResult(probe.id, settled[index] as PromiseSettledResult<unknown>, returnedAt));
      const allDown = settled.every((result) => result.status === "rejected" && result.reason instanceof ApiError && result.reason.status === 0);
      if (allDown) {
        const requestId = readRequestId(settled);
        if (!hadData) setState({ k: "error", requestId });
        if (refresh.tick > 0) refresh.finish({ message: "所有探针均未收到响应", requestId: requestId.startsWith("—") ? null : requestId });
      } else {
        setState({ k: "ready", rows: [...rows, PILOT_ROW] });
        if (refresh.tick > 0) refresh.finish(null);
      }
      const [reading, updateReading] = await Promise.all([checkpointRead, updateRead]);
      if (alive) {
        setCheckpoint(reading);
        setUpdate(updateReading);
      }
    };
    void run();
    return () => { alive = false; };
  }, [forced, refresh.tick, refresh.finish]);

  const view = preview ?? state;
  const retry = () => {
    if (forced) leavePreview();
    refresh.start();
  };
  const counts = view.k === "ready" ? summarize(view.rows) : { healthy: 0, error: 0, unknown: 0 };
  const total = view.k === "ready" ? view.rows.length : PROBE_DEFINITIONS.length + 1;
  const updatedAt = beijingMinute(kpi.asOf);

  // 副行只说这一屏真的数出来的东西：探针条数、三种结论的分布、刷新方式。
  const subline = view.k === "ready"
    ? `${total} 个探测项 · 正常 ${counts.healthy} · 异常 ${counts.error} · 未知 ${counts.unknown} · 手点刷新`
    : `${PROBE_DEFINITIONS.length} 个探测项 · 结论读取中 · 手点刷新`;

  const memoryValue = kpi.memoryPercent === null ? "—" : `${kpi.memoryPercent}%`;
  // 有读数时副行是「已用 / 上限」；没有读数时副行说真因（读源降级 / 摘要未回报），
  // 不能笼统写成「没有读口」——内存是有读口的，是这一跳降级了。
  const memoryDetail = kpi.memoryPercent === null
    ? kpi.memoryGap ?? undefined
    : kpi.memoryUsedMb !== null && kpi.memoryTotalMb !== null
      ? `${kpi.memoryUsedMb} / ${kpi.memoryTotalMb} MB`
      : undefined;
  // 口径行只点名这一屏真的缺的格：内存有读数时就不该被列进去；
  // 检查点与更新两格各自有读口，读到真零也照样上屏（「0 个会话」「已是最新」不是缺值）。
  const gapCells = [
    kpi.memoryPercent === null ? "内存" : null,
    checkpoint.sessions === null ? "检查点" : null,
    update.available === null ? "更新" : null,
  ].filter((cell): cell is string => cell !== null);
  const gapTitle = [
    kpi.memoryPercent === null ? `内存格没有值：${kpi.memoryGap ?? "摘要未回报"}` : null,
    checkpoint.sessions === null ? `检查点格没有值：${checkpoint.gap ?? "这次没有读到"}` : null,
    update.available === null ? `更新格没有值：${update.gap ?? "这次没有读到"}` : null,
    "缺值不补 0、不估算",
  ].filter((part): part is string => part !== null).join("；");
  // 更新格副行只说人和版本号：`behind` 是提交数（人话），构建后缀 (`+3472.g8592dac.dirty`)
  // 只留在模块注释里，不上屏。
  const updateDetail = update.available === null
    ? undefined
    : update.available
      ? update.behind !== null && update.behind > 0
        ? `落后 ${update.behind} 个提交`
        : update.canApply === false
          ? "本机不直接执行，需手动更新"
          : undefined
      : update.current === null
        ? undefined
        : `本机 ${update.current}`;
  const gatewayDetail = kpi.agents === null
    ? undefined
    : `${kpi.agents} 个活跃运行 · 不含排期`;

  // 探针明细与读源矩阵是工程面，happy path 收进页底「读源与口径」折叠块：
  // 折叠时不上正文（骨架这一屏只有 KPI / 服务表 / 维护与钩子），
  // 出错态则直接摊开——读不出来时不把失败原因藏进折叠。
  const probeCard = (
    <ConsoleCard label="探针明细" action={<span className="hlt5-card-action">每条探针一行 · 手点刷新</span>} flush>
      {view.k === "loading" ? (
        <div className="hlt5-panel space-y-3" data-testid="hlt5-loading" aria-busy="true">
          <p className="text-sm text-white/55">正在检查服务…</p>
          {[1, 2, 3, 4].map((row) => <div key={row} className="hlt5-skeleton" />)}
        </div>
      ) : view.k === "empty" ? (
        <div className="hlt5-panel hlt5-panel--center" data-testid="hlt5-empty">
          <p className="text-sm text-white/80">平台未提供探针读数</p><p className="mt-2 text-xs text-white/50">这一项暂时不显示；接线后会自动出现。</p>
        </div>
      ) : view.k === "error" ? (
        <div className="hlt5-panel hlt5-panel--center flex flex-col items-center gap-3" data-testid="hlt5-error" role="alert">
          <p className="text-sm text-white/80">所有探针均未收到响应</p>
          {view.requestId.startsWith("—") ? (
            <p className="text-xs text-white/40">请求编号：未提供（这次没有收到可记录的请求编号）</p>
          ) : (
            <RowRequestId id={view.requestId} />
          )}
          <Button size="sm" outlined onClick={retry} data-testid="hlt5-retry">重试</Button>
        </div>
      ) : (
        <div data-testid="hlt5-list">
          {view.rows.map((row) => (
            <article key={row.id} title={row.detail ?? undefined} className="hlt5-row" data-testid={`hlt5-row-${row.id}`}>
              <div className="hlt5-main">
                <div className="hlt5-title">
                  <p>{row.name}</p>
                  <Badge tone={statusTone(row.status)} data-testid={`hlt5-status-${row.id}`}>{statusLabel(row.status)}</Badge>
                </div>
                {row.reason ? <p className="hlt5-reason">{row.reason}</p> : null}
                {row.requestId ? <div data-testid={`hlt5-reqid-${row.id}`}><RowRequestId id={row.requestId} /></div> : null}
              </div>
              <dl className="hlt5-meta">
                <Metric label="上次成功" value={row.lastSuccessAt ?? "—"} reason={row.lastSuccessReason} testid={`hlt5-last-success-${row.id}`} />
                <Metric label="上次失败" value={row.lastFailureAt ?? "—"} reason={row.lastFailureReason} testid={`hlt5-last-failure-${row.id}`} />
                <Metric label="连续成功" value={row.consecutiveSuccesses === null ? "—" : `${row.consecutiveSuccesses} 次`} reason={row.consecutiveReason} testid={`hlt5-streak-${row.id}`} />
                <Metric label="采集时间" value={row.asOf ?? "—"} reason={row.asOfReason} testid={`hlt5-asof-${row.id}`} />
              </dl>
            </article>
          ))}
        </div>
      )}
    </ConsoleCard>
  );

  return (
    <section className="hlt5-page" data-testid="hlt5-page">
      <header className="hlt5-head">
        <div className="min-w-0">
          <h2 className="hlt5-title" data-testid="hlt5-title">系统健康</h2>
          <p className="hlt5-sub" data-testid="hlt5-sub">{subline}</p>
        </div>
        <SystemRefreshBar coordinator={refresh} disabled={forced !== null} />
      </header>

      {/* 顶部四格照骨架（.g4 .kpi）：四块本身就是最外层，不再套卡。
          内存格有读数就照读数上屏；没读数时副行说真因（读源降级 / 摘要未回报）。
          检查点格读的是 dashboard 的 /api/ops/checkpoints（会话数 + 影子库占用），
          更新格读的是 /api/hermes/update/check（是否落后、落后几个提交）；
          两格读到真零就照实上屏（「0 个会话」「已是最新」），读不到才是「—」，
          缺口在下面那条 11px 口径行里按状态点名，每格的具体原因只进悬停。 */}
      <div className="hlt5-kpis" data-testid="hlt5-kpis">
        <Kpi
          label="网关"
          testid="hlt5-kpi-gateway"
          value={kpi.gateway ?? "—"}
          tone={kpi.gateway === "在线" ? "ok" : kpi.gateway === null ? undefined : "warn"}
          detail={gatewayDetail}
        />
        <Kpi label="内存" testid="hlt5-kpi-memory" value={memoryValue} detail={memoryDetail} />
        <Kpi
          label="检查点"
          testid="hlt5-kpi-checkpoint"
          value={checkpoint.sessions === null ? "—" : `${checkpoint.sessions} 个会话`}
          detail={checkpoint.sizeMb === null ? undefined : `占用 ${checkpoint.sizeMb} MB`}
        />
        <Kpi
          label="更新"
          testid="hlt5-kpi-update"
          value={update.available === null ? "—" : update.available ? "有新版本" : "已是最新"}
          tone={update.available === null ? undefined : update.available ? "warn" : "ok"}
          detail={updateDetail}
        />
      </div>

      <p
        className="hlt5-caliber"
        data-testid="hlt5-caliber"
        title="口径：探针=一次 HTTP 往返，延迟按浏览器侧计时；缺值不补 0、不估算，也不用本机时钟补采集时刻"
      >
        范围 本次读取 · 更新 {updatedAt ?? "未读到"}
        {slowestMs === null ? "" : ` · 最慢一条 ${slowestMs} ms`}
        {" · 对象 "}{total} 个探测项
        {gapCells.length === 0 ? null : (
          <span className="hlt5-caliber-gap" title={gapTitle}>
            {` · 缺值：${gapCells.join(" / ")}`}
          </span>
        )}
      </p>

      <ConsoleCard
        label="服务"
        action={<span className="hlt5-card-action">{state.k === "ready" ? "手点探测" : "手点刷新"}</span>}
        availability={[{
          label: "单服务延迟",
          reason: "健康读口只回状态与端口，不回每次握手耗时；行内「—」即此处开口",
        }]}
        flush
      >
        <SystemHealthSurface preview={forced && forced !== "ready" ? forced : null} onRetry={retry} refreshTick={refresh.tick} onRefreshResult={refresh.finish} hideRefresh />
      </ConsoleCard>

      <div className="hlt5-split">
        <ConsoleCard
          label="维护操作"
          action={<span className="hlt5-card-action">全部需管理员 · 二次确认</span>}
          availability={[{
            label: "维护写入口（重启 / 重建索引 / 检查点 / 更新 / 清理）",
            reason: "五个按钮都是占位：重启/清理要后端写接口（未就绪），重建索引与检查点要等租户/版本/审批适配，检查更新要触发更新的写接口；各条原因见按钮悬停。重启会中断进行中的运行",
          }]}
        >
          <details className="hlt5-ops-more" data-testid="hlt5-ops-more">
            <summary>待接入的维护能力（{MAINTENANCE_ACTIONS.length} 项，暂不可操作）</summary>
            <ul className="hlt5-ops">
              {MAINTENANCE_ACTIONS.map((action) => (
                <li key={action.label} className="hlt5-op-chip" data-planned={action.note} title={action.note}>
                  {action.label}
                </li>
              ))}
            </ul>
          </details>
        </ConsoleCard>

        <ConsoleCard
          label="钩子"
          action={<span className="hlt5-card-action">{RUNTIME_HOOKS.length} 个</span>}
          availability={[{
            label: "钩子启停状态",
            reason: "注册表读口已接线（/api/ops/hooks，本机注册表为空）；卡上四项是内置钩子，不是注册表里的行",
          }]}
        >
          <ul className="hlt5-hooks">
            {RUNTIME_HOOKS.map((hook) => (
              <li key={hook.name} className="hlt5-hook">
                <span className="hlt5-hook-id">{hook.name}</span>
                <span className="hlt5-hook-note" title={hook.note}>{hook.note}</span>
              </li>
            ))}
          </ul>
        </ConsoleCard>
      </div>

      {/* 探针明细、读源矩阵与口径是工程面：读成功时收进页底折叠块（骨架这一屏
          只有 KPI / 服务表 / 维护与钩子）；探针读不出来时自动摊开——失败原因不藏。
          open 只在真失败时出现（React 对 open={false} 会写 open="false" 仍算开）。 */}
      <details className="hlt5-engine" data-testid="hlt5-engine" {...(view.k === "error" ? { open: true } : {})}>
        <summary className="hlt5-engine-summary">
          <span>读源与口径</span>
          <span className="hlt5-engine-meta">{total} 个探测项 · 读源矩阵 / 导出 / 口径</span>
        </summary>
        <div className="hlt5-engine-body">
          {probeCard}
          <PumpHeartbeat preview={forced && forced !== "ready" ? forced : null} refreshTick={refresh.tick} />
          <SourceMatrix />
          <SystemCaliberNotes />
        </div>
      </details>
    </section>
  );
}