import { Fragment, useEffect, useRef, useState } from "react";
import { Badge, Button } from "@nous-research/ui";
import { fetchJSON } from "@/lib/api";
import { failureCopy } from "@/components/console/failureCopy";
import { copyTextToClipboard } from "@/lib/clipboard";
import { sysRowCopyText } from "./rowCopy";
import {
  SYS3_GAP,
  SYS3_PATH,
  readSystemHealth,
  sys3Failure,
  type SystemHealthRead,
  type SystemHealthRow,
  type Sys3State,
} from "./systemHealth";
import { failureRead, publishSourceRead, topLevelIsoAsOf } from "./sourceReads";
import { SERVICE_GAP, findService, readServiceParam, writeServiceParam } from "./serviceLink";
import { matchesServiceSearch, readServiceQuery, writeServiceQuery } from "./serviceSearch";
import { SystemStatePanel } from "./SystemStatePanel";
import type { RefreshFailure } from "./systemRefresh";

type Preview = "loading" | "empty" | "error" | null;
type CountKey = "normal" | "degraded" | "unreachable" | "unknown";

const COUNT_BUCKETS: Array<{ key: CountKey; state: Sys3State; label: string }> = [
  { key: "normal", state: "正常", label: "正常" },
  { key: "degraded", state: "降级", label: "降级" },
  { key: "unreachable", state: "不可达", label: "不可达" },
  { key: "unknown", state: "待核实", label: "待核实" },
];

type State =
  | { k: "loading" }
  | { k: "ready"; read: SystemHealthRead }
  | { k: "empty"; read: SystemHealthRead }
  | { k: "gap"; message: string; requestId: string | null }
  | { k: "error"; message: string; requestId: string | null }
  | { k: "login"; message: string };

function RowDetail({ row }: { row: SystemHealthRow }) {
  return (
    <div className="sys4-detail" data-testid={`sys4-detail-${row.key}`}>
      <dl className="sys4-grid">
        <div className="sys4-field">
          <dt>服务名</dt>
          <dd data-testid="sys4-service" title={row.nameReason ?? row.name ?? undefined}>
            <span className="sys15-full" data-testid="sys15-full-service">{row.name ?? "该字段未返回"}</span>
          </dd>
        </div>
        <div className="sys4-field">
          <dt>口径（数据源路径）</dt>
          <dd data-testid="sys4-endpoint" title={row.endpoint ?? undefined}>
            <span className="sys15-full" data-testid="sys15-full-endpoint">{row.endpoint ?? "该字段未返回"}</span>
          </dd>
        </div>
        <div className="sys4-field sys4-wide">
          <dt>状态依据</dt>
          <dd data-testid="sys4-basis">
            <ul>{row.basis.map((line) => <li key={line}>{line}</li>)}</ul>
          </dd>
        </div>
        <div className="sys4-field">
          <dt>最近检查时刻</dt>
          <dd data-testid="sys4-checked" title={row.checkedReason ?? undefined}>{row.checkedAt ?? "该字段未返回"}</dd>
        </div>
        <div className="sys4-field">
          <dt>响应耗时</dt>
          <dd data-testid="sys4-latency" title={row.latencyReason ?? undefined}>{row.latency ?? "该字段未返回"}</dd>
        </div>
        <div className="sys4-field sys4-wide">
          <dt>最近一次错误摘要</dt>
          <dd data-testid="sys4-error" title={row.lastErrorReason ?? undefined}>
            <span className="sys15-full" data-testid="sys15-full-error">{row.lastError ?? "该字段未返回"}</span>
            {row.lastErrorRedactions > 0 ? <span className="sys4-redacted" data-testid="sys4-redacted">已脱敏 {row.lastErrorRedactions} 处</span> : null}
            {row.lastErrorTruncated ? <span className="sys4-redacted">摘要已截断</span> : null}
          </dd>
        </div>
      </dl>
      <p className="sys4-note">这里没有「重试该服务检查」写入口；详情只读，缺失字段不补值。</p>
    </div>
  );
}

/** 版本标识从表格正文移到卡底：只列真有标识的行，其余折成一句汇总结论。 */
function VersionFoot({ rows }: { rows: SystemHealthRow[] }) {
  const known = rows.filter((row) => row.version !== null);
  const missing = rows.length - known.length;
  return (
    <div className="sys3-versions" data-testid="sys3-versions">
      <span className="sys3-versions-label">版本标识</span>
      {known.map((row) => (
        <span key={row.key} className="sys3-version-chip">
          <span className="sys3-version-name">{row.name ?? row.key}</span>
          <span
            data-testid="sys3-version"
            data-row-key={row.key}
            title={[row.version, row.versionReason].filter(Boolean).join(" · ") || undefined}
          >
            <span className="sys15-trunc" data-testid="sys15-trunc-version">{row.version}</span>
          </span>
        </span>
      ))}
      {missing > 0 ? (
        <span
          className="sys3-versions-gap"
          data-testid="sys3-version-count"
          title="健康清单没有给出服务版本标识；不编造版本号"
        >
          另有 {missing} 个服务没有版本标识（健康清单未回传版本号）
        </span>
      ) : null}
    </div>
  );
}

function tone(state: Sys3State): "success" | "warning" | "destructive" | "outline" {
  if (state === "正常") return "success";
  if (state === "降级") return "warning";
  if (state === "不可达") return "destructive";
  return "outline";
}

/** 回包形状不认识时的唯一句子：站内三处（state / 上报 / 台账）共用，不各写一版。 */
const HEALTH_SHAPE_COPY = failureCopy("bad_shape", { segment: "服务清单", field: "健康读数" }).headline;

export function SystemHealthSurface({ preview = null, onRetry, refreshTick = 0, onRefreshResult, hideRefresh = false }: { preview?: Preview; onRetry?: () => void; refreshTick?: number; onRefreshResult?: (failure: RefreshFailure | null) => void; hideRefresh?: boolean }) {
  const [state, setState] = useState<State>(() => {
    if (preview === "loading") return { k: "loading" };
    if (preview === "empty") return { k: "empty", read: { rows: [], asOf: null, asOfReason: "预览空态没有采集时刻。", asOfTitle: "平台没带采集时刻，不用本机时间顶替", overall: "待核实", overallReason: "预览空态没有整体状态。", sources: 0 } };
    if (preview === "error") return { k: "error", message: `预览：${failureCopy("read_failed").headline}`, requestId: null };
    return { k: "loading" };
  });
  const [reload, setReload] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<Sys3State | null>(null);
  // Last row-copy attempt: which rendered row, the exact text handed over, and
  // whether the clipboard refused. One node carries the announcement for the
  // whole table so screen readers hear a single 「已复制」 per click.
  const [rowCopy, setRowCopy] = useState<{ index: number; text: string; failed: boolean } | null>(null);
  const [q, setQ] = useState(() => readServiceQuery(window.location.search, window.location.hash));
  const [svc, setSvc] = useState<string | null>(() => readServiceParam(window.location.search, window.location.hash));
  const [targetKey, setTargetKey] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const hasDataRef = useRef(false);
  const onResultRef = useRef(onRefreshResult);
  useEffect(() => { onResultRef.current = onRefreshResult; }, [onRefreshResult]);

  const dropService = () => {
    setSvc(null);
    setTargetKey(null);
    writeServiceParam(null);
  };

  const clearService = () => {
    setOpenKey(null);
    dropService();
  };

  useEffect(() => {
    const sync = () => setSvc(readServiceParam(window.location.search, window.location.hash));
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    const sync = () => setQ(readServiceQuery(window.location.search, window.location.hash));
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  const linkedRow = state.k === "ready" ? findService(state.read.rows, svc) : null;

  useEffect(() => {
    if (!svc || state.k !== "ready") {
      setTargetKey(null);
      return;
    }
    const match = findService(state.read.rows, svc);
    if (!match) {
      setTargetKey(null);
      setOpenKey(null);
      return;
    }
    setTargetKey(match.key);
    setOpenKey(match.key);
    setFilter(null);
  }, [svc, state]);

  useEffect(() => {
    if (!targetKey) return;
    const timer = window.setTimeout(() => {
      rowRefs.current[targetKey]?.scrollIntoView?.({ block: "center" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [targetKey, openKey]);

  const toggleRow = (key: string) => {
    setOpenKey((current) => (current === key ? null : key));
    if (svc) dropService();
  };

  // Copy reads only what is already on screen: sysRowCopyText rebuilds the
  // line from the row object this render already rendered. No fetch, no clock.
  const copyRow = (index: number, row: SystemHealthRow) => {
    const text = sysRowCopyText(row);
    void copyTextToClipboard(text).then((ok) => setRowCopy({ index, text, failed: !ok }));
  };

  useEffect(() => {
    if (!openKey) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenKey(null);
      if (svc) {
        setSvc(null);
        setTargetKey(null);
        writeServiceParam(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openKey, svc]);

  useEffect(() => {
    if (preview !== null) {
      publishSourceRead("health", {
        status: "skipped",
        statusReason: "预览态不发起请求。",
        durationMs: null,
        durationReason: "预览态没有发起请求，没有本次耗时。",
        asOf: null,
        asOfReason: "预览态没有发起请求，采集时刻未知。",
        requestId: null,
      });
      return;
    }
    let live = true;
    if (!hasDataRef.current) setState({ k: "loading" });
    if (!hasDataRef.current) publishSourceRead("health", {
      status: "loading",
      statusReason: null,
      durationMs: null,
      durationReason: "读取尚未结束，耗时未记录。",
      asOf: null,
      asOfReason: "读取尚未结束，采集时刻未知。",
      requestId: null,
    });
    const started = performance.now();
    void fetchJSON<unknown>(SYS3_PATH)
      .then((payload) => {
        const durationMs = Math.round(performance.now() - started);
        if (!live) return;
        const read = readSystemHealth(payload);
        if (read === null) {
          if (!hasDataRef.current) setState({ k: "error", message: HEALTH_SHAPE_COPY, requestId: null });
          if (refreshTick > 0) onResultRef.current?.({ message: HEALTH_SHAPE_COPY, requestId: null });
          publishSourceRead("health", {
            status: "failed",
            statusReason: HEALTH_SHAPE_COPY,
            durationMs,
            durationReason: null,
            asOf: null,
            asOfReason: "响应无法解析，读不到顶层 asOf。",
            requestId: null,
          });
          return;
        }
        publishSourceRead("health", {
          status: read.overall === "降级" ? "degraded" : "ok",
          statusReason: read.overallReason,
          durationMs,
          durationReason: null,
          ...topLevelIsoAsOf(payload),
          requestId: null,
        });
        hasDataRef.current = true;
        setState(read.rows.length === 0 ? { k: "empty", read } : { k: "ready", read });
        if (refreshTick > 0) onResultRef.current?.(null);
      })
      .catch((error: unknown) => {
        const durationMs = Math.round(performance.now() - started);
        if (!live) return;
        const info = sys3Failure(error);
        const read = failureRead(error);
        publishSourceRead("health", { ...read, durationMs, durationReason: null });
        const failure = { message: info.text, requestId: info.requestId };
        if (refreshTick > 0) onResultRef.current?.(failure);
        if (hasDataRef.current) return;
        if (info.status === 401) setState({ k: "login", message: info.text });
        else if (info.status === 403 || info.status === 404) setState({ k: "gap", message: info.text, requestId: info.requestId });
        else setState({ k: "error", message: info.text, requestId: info.requestId });
      });
    return () => { live = false; };
  }, [preview, reload, refreshTick]);

  const retry = () => {
    // A failed health read retries only that read. The probe list has its own
    // refresh; firing it here would turn one failure into four requests.
    // Keep the expanded row, local filter and ?svc= while the read is retried.
    if (state.k === "ready") onRetry?.();
    if (state.k !== "error" && state.k !== "gap") {
      setFilter(null);
      setOpenKey(null);
    }
    setReload((n) => n + 1);
  };
  const refreshEnabled = state.k === "ready";
  const refreshTitle = refreshEnabled
    ? "重新读取服务健康清单；不会重发三条探针。"
    : state.k === "loading"
      ? "正在读取服务健康清单，完成前刷新不可用。"
      : state.k === "empty"
        ? "数据源已接入但清单为空；空态下刷新已收起。"
        : "当前不是可刷新状态；请使用重试或先处理数据源。";

  const countReason =
    state.k === "loading" ? "正在读取服务健康清单，计数尚未取数。"
      : state.k === "gap" ? `平台未提供数据源：${state.message}`
        : state.k === "login" ? state.message
          : state.k === "error" ? `${failureCopy("read_failed").headline}（${state.message}）`
            : state.k === "empty" ? "健康接口返回了空清单，计数为 0；这不等于所有服务正常。"
              : null;
  const searchRows = state.k === "ready" && q
    ? state.read.rows.filter((row) => matchesServiceSearch(row.name ?? row.key, row.key, row.endpoint, q))
    : state.k === "ready" ? state.read.rows : [];
  const counts = COUNT_BUCKETS.map((bucket) => ({
    ...bucket,
    count: state.k === "ready" || state.k === "empty"
      ? searchRows.filter((row) => row.state === bucket.state).length
      : null,
  }));
  const filterable = state.k === "ready";
  const visibleRows = state.k === "ready" && filter
    ? searchRows.filter((row) => row.state === filter)
    : searchRows;

  const linkReason =
    state.k === "gap" ? `平台未提供健康数据源，无法把「${svc ?? ""}」定位到服务行。`
      : state.k === "login" ? `需要登录后才能把「${svc ?? ""}」定位到服务行。`
        : state.k === "error" ? `${failureCopy("read_failed").headline}无法定位「${svc ?? ""}」。`
          : state.k === "empty" ? `健康接口返回了空清单，无法定位「${svc ?? ""}」。`
            : state.k === "ready" ? `本次健康清单里没有匹配「${svc ?? ""}」的服务；清单来自一次真实响应，不补行。`
              : "";

  return (
    <div className="sys3-body" data-testid="sys3-page">
      <div className="sys3-inner space-y-3" data-fixture={preview ?? undefined}>
        <div className="sys5-bar">
          <div className="sys5-counts" data-testid="sys5-counts" aria-label="服务状态计数">
            {counts.map((bucket) => {
              const value = bucket.count === null ? "—" : String(bucket.count);
              const title = bucket.count === null
                ? countReason ?? "计数不可用。"
                : filterable && filter === bucket.state
                  ? `取消「${bucket.label}」筛选，显示全部服务。`
                  : filterable
                    ? `只看状态为「${bucket.label}」的服务；筛选只在本地生效，不改网址。`
                    : countReason ?? undefined;
              return filterable ? (
                <button
                  key={bucket.key}
                  type="button"
                  className="sys5-count"
                  data-testid={`sys5-count-${bucket.key}`}
                  data-state={bucket.state}
                  aria-pressed={filter === bucket.state}
                  title={title}
                  onClick={() => {
                    setOpenKey(null);
                    setFilter((current) => (current === bucket.state ? null : bucket.state));
                    if (svc) clearService();
                  }}
                >
                  <span className="sys5-count-label">{bucket.label}</span>
                  <b className="sys5-count-value">{value}</b>
                </button>
              ) : (
                <span
                  key={bucket.key}
                  className="sys5-count is-muted"
                  data-testid={`sys5-count-${bucket.key}`}
                  data-state={bucket.state}
                  title={title}
                >
                  <span className="sys5-count-label">{bucket.label}</span>
                  <b className="sys5-count-value">{value}</b>
                </span>
              );
            })}
          </div>
          <div className="sys-search-bar" data-testid="sys-search-bar">
            <input
              type="search"
              className="sys-search-input"
              data-testid="sys-search"
              value={q}
              disabled={!filterable}
              aria-disabled={!filterable ? "true" : undefined}
              title={!filterable ? countReason ?? "当前不是可搜索状态。" : "按服务名或口径 key 过滤下面的服务表与读源矩阵；只在已加载行内搜索。"}
              placeholder="按服务名或口径 key 搜索"
              aria-label="按服务名或口径 key 搜索"
              onChange={(event) => {
                const value = event.target.value;
                setQ(value);
                writeServiceQuery(value || null);
              }}
            />
            {q ? (
              <button type="button" className="sys-search-clear" data-testid="sys-search-clear" onClick={() => { setQ(""); writeServiceQuery(null); }}>
                清空搜索
              </button>
            ) : null}
          </div>
          <span className="sys-search-scope-note" data-testid="sys-search-scope-note">
            仅在当前已加载 {state.k === "ready" ? state.read.rows.length : 0} 行内搜索
          </span>
          <span className="sys5-bar-gap" />
          <span
            className="sys3-planned"
            data-testid="sys3-planned-edit"
            data-planned="1"
            title="控制台还没有探针写入口；接入后会提供编辑与启停管理。"
          >
            编辑探针（暂未开放）
          </span>
          {hideRefresh ? null : <Button size="sm" outlined onClick={retry} disabled={!refreshEnabled} aria-disabled={!refreshEnabled ? "true" : undefined} title={refreshTitle} data-testid="sys3-refresh">刷新</Button>}
        </div>

        {svc ? (
          <div
            data-testid="sys14-link"
            data-state={state.k === "loading" ? "loading" : linkedRow ? "target" : "missing"}
          >
            {state.k === "loading" ? (
              <p className="sys14-link-note" data-testid="sys14-link-loading" role="status">
                正在定位「{svc}」…
                <a
                  href="#/system?tab=health"
                  data-testid="sys14-link-clear"
                  onClick={(event) => { event.preventDefault(); clearService(); }}
                >
                  取消定位
                </a>
              </p>
            ) : linkedRow ? (
              <p className="sys14-link-note" data-testid="sys14-link-target" role="status">
                已定位到「{linkedRow.name ?? linkedRow.key}」。
                <a
                  href="#/system?tab=health"
                  data-testid="sys14-link-clear"
                  onClick={(event) => { event.preventDefault(); clearService(); }}
                >
                  清除定位
                </a>
              </p>
            ) : (
              <div className="sys14-link-missing" data-testid="sys14-link-missing" title={SERVICE_GAP} role="status">
                <b>该服务不在当前清单里</b>
                <span>{linkReason}</span>
                <a
                  href="#/system?tab=health"
                  data-testid="sys14-link-clear"
                  onClick={(event) => { event.preventDefault(); clearService(); }}
                >
                  回到全部服务
                </a>
              </div>
            )}
          </div>
        ) : null}

        {state.k === "loading" ? (
          <div data-testid="sys3-loading" aria-busy="true">
            <SystemStatePanel kind="loading" title="正在读取服务健康清单…" />
          </div>
        ) : state.k === "gap" ? (
          <div data-testid="sys3-gap" title={SYS3_GAP}>
            <SystemStatePanel
              kind="denied"
              title="平台未提供健康数据源"
              reason={state.message}
              requestId={state.requestId}
              legacyRidTestId="sys3-request-id"
              applyHref="#/approvals"
              applyTestId="sys3-apply"
            />
          </div>
        ) : state.k === "login" ? (
          <p className="sys3-gap" data-testid="sys3-login">{state.message}</p>
        ) : state.k === "error" ? (
          <div data-testid="sys3-error">
            <SystemStatePanel
              kind="error"
              title="健康清单暂时读不出来"
              reason={state.message}
              requestId={state.requestId}
              legacyRidTestId="sys3-request-id"
              onRetry={retry}
              retryTestId="sys3-retry"
            />
          </div>
        ) : state.k === "empty" ? (
          <div data-testid="sys3-empty">
            <SystemStatePanel
              kind="empty"
              title="健康接口返回了空清单"
              reason="这不等于所有服务正常；不补服务行，也不给绿色结论。"
            />
          </div>
        ) : (
          <>
            <div className="sys3-summary" data-testid="sys3-summary">
              <Badge tone={tone(state.read.overall)} data-testid="sys3-overall">{state.read.overall}</Badge>
              <span data-testid="sys3-sources">来源 {state.read.sources ?? "—"} 项</span>
              <span data-testid="sys3-asof" title={state.read.asOfTitle}>{state.read.asOf ?? "—"}</span>
              <span className="sys3-summary-hint" title="点行或按 Enter 展开详情，Esc 收起；同时只展开一行">行可展开</span>
              {state.read.overallReason ? <span className="sys3-reason">{state.read.overallReason}</span> : null}
              {state.read.asOfReason ? <span className="sys3-reason">{state.read.asOfReason}</span> : null}
            </div>
            {filter ? (
              <p className="sys5-filter-note" data-testid="sys5-filter-note">
                {`已筛：${filter} · ${visibleRows.length} 项。筛选只在本地生效，不改网址；刷新后回到全部服务。`}
                {visibleRows.length > 0 ? (
                  <button type="button" data-testid="sys5-clear" onClick={() => { setFilter(null); setOpenKey(null); }}>
                    清除筛选
                  </button>
                ) : null}
              </p>
            ) : null}
            {q && searchRows.length === 0 ? (
              <div className="sys-search-empty" data-testid="sys-search-empty">
                <p>没有匹配的服务</p>
                <button type="button" className="sys-search-clear" data-testid="sys-search-clear" onClick={() => { setQ(""); writeServiceQuery(null); }}>
                  清空搜索
                </button>
              </div>
            ) : visibleRows.length === 0 ? (
              <div data-testid="sys5-filter-empty">
                <SystemStatePanel
                  kind="empty-filter"
                  title="当前筛选下没有服务"
                  reason="计数来自同一次健康响应，这里不补服务行。"
                  onClear={() => { setFilter(null); setOpenKey(null); }}
                  clearTestId="sys5-clear"
                />
              </div>
            ) : (
            <>
            <p className="sys3-scrollhint" data-testid="sys3-scrollhint">左右滑动查看全部列</p>
            <div className="sys3-scroll">
              <table className="sys3-table" data-testid="sys3-table">
                <thead>
                  <tr>
                    <th scope="col">服务</th>
                    <th scope="col">状态</th>
                    <th scope="col">延迟</th>
                    <th scope="col" className="sys-hide-sm">端口</th>
                    <th scope="col">采集时间</th>
                    <th scope="col" className="sys-row-copy-head">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row, index) => (
                    <Fragment key={row.key}>
                      <tr
                        ref={(node) => { rowRefs.current[row.key] = node; }}
                        data-testid={`sys3-row-${row.key}`}
                        data-open={openKey === row.key ? "1" : undefined}
                        tabIndex={0}
                        aria-expanded={openKey === row.key}
                        aria-current={targetKey === row.key ? "true" : undefined}
                        aria-controls={`sys4-detail-row-${row.key}`}
                        className={`sys3-row${targetKey === row.key ? " is-svc-target" : ""}`}
                        onClick={() => toggleRow(row.key)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            toggleRow(row.key);
                          }
                        }}
                      >
                        <td data-testid="sys3-name" title={[row.name, row.nameReason].filter(Boolean).join(" · ") || undefined}>
                          <span className="sys15-trunc" data-testid="sys15-trunc-name">{row.name ?? "—"}</span>
                        </td>
                        <td data-testid="sys3-state" title={row.stateReason ?? row.stateRaw ?? undefined}>
                          <Badge tone={tone(row.state)}>{row.state}</Badge>
                        </td>
                        <td data-testid="sys3-latency" title={row.latencyReason ?? undefined}>{row.latency ?? "—"}</td>
                        <td className="sys-hide-sm sys-port" data-testid="sys3-port" title={row.port === null ? "健康清单没有给出这个服务的端口" : `配置派生端口 :${row.port}；不是探测读数`}>
                          {row.port === null ? "—" : `:${row.port}`}
                        </td>
                        <td className="sys-col-time" data-testid="sys3-checked" title={row.checkedReason ?? undefined}>
                          {row.checkedAt ?? "—"}
                        </td>
                        <td className="sys-row-copy-cell" data-testid="sys3-note">
                          <span className="sys-note-line">
                            <button
                              type="button"
                              className="sys-row-copy"
                              data-testid={`sys-row-copy-${index}`}
                              aria-label={`复制${row.name ?? row.key}这一行`}
                              title="复制这一行的表名、读数、数据时刻与状态；只读屏上已显示的值，不会再发请求。"
                              onClick={(event) => {
                                // The row itself toggles on click; copying must not open the detail.
                                event.stopPropagation();
                                copyRow(index, row);
                              }}
                              onKeyDown={(event) => {
                                // Enter/Space would bubble to the row handler and toggle it too.
                                if (event.key === "Enter" || event.key === " ") event.stopPropagation();
                              }}
                            >
                              复制该行
                            </button>
                          </span>
                        </td>
                      </tr>
                      {openKey === row.key ? (
                        <tr data-testid={`sys4-detail-row-${row.key}`} id={`sys4-detail-row-${row.key}`}>
                          <td colSpan={6}><RowDetail row={row} /></td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {rowCopy ? (
              <div className="sys-row-copy-result" data-row-index={rowCopy.index}>
                <span className="sys-row-copy-status" data-testid="sys-row-copy-status" role="status" aria-live="polite">
                  {rowCopy.failed ? "复制失败，已展开可手动选择的文本" : "已复制"}
                </span>
                {rowCopy.failed ? (
                  <textarea
                    className="sys-row-copy-fallback"
                    data-testid="sys-row-copy-fallback-text"
                    aria-label={`手动复制第 ${rowCopy.index + 1} 行`}
                    readOnly
                    rows={1}
                    value={rowCopy.text}
                  />
                ) : null}
              </div>
            ) : null}
            </>
            )}
            <VersionFoot rows={state.read.rows} />
          </>
        )}
      </div>
    </div>
  );
}
