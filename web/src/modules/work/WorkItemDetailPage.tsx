/**
 * 工作项详情（已知 ID 直达，wave-4B）。
 *
 * 只消费 W12 只读代理：GET /api/workflows/<id>、/evidence、/artifacts。
 * 域侧没有工作项列表，所以这里不做列表、不做“新建”，任何写动作都不接。
 * 六阶段条按 Oracle §3 的现网证据快照标标签：只有提需有部分实证，其余
 * 「未验端到端」照实写，冒烟样本显式标注。
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";

import { CapabilityChip, DataStateLine } from "@/components/console/StateChips";
import { failureCopy } from "@/components/console/failureCopy";

const STAGES = [
  { id: "intake", label: "提需", status: "部分", note: "API 建单与幂等重放已证；真实飞书群消息未验" },
  { id: "demo", label: "Demo 产出", status: "未验端到端", note: "工单读面可查，未证角色实际产出可预览 Demo" },
  { id: "confirm", label: "需求确认", status: "未验端到端", note: "未见版本比较与人工确认证据" },
  { id: "dev", label: "开发", status: "未验端到端", note: "任务台账独立存在，未证与本工作项关联" },
  { id: "release", label: "发布", status: "未验端到端", note: "未见版本、评测、放行、部署与回滚证据链" },
  { id: "runtime", label: "线上运行", status: "未验端到端", note: "健康与运行统计独立可见，未证回到具体版本" },
] as const;

type Workflow = {
  workflowId: string;
  tenantId: string;
  title: string;
  state: string;
  createdAt: string;
  updatedAt: string;
  sourceChannel?: string;
  sourceRef?: string;
  requestedBy?: string;
  timeline?: Array<{ eventId: string; eventType: string; occurredAt: string; actor?: string }>;
};
type EvidenceRow = {
  eventId?: string;
  eventType?: string;
  occurredAt?: string;
  actor?: string;
  summary?: string;
  source?: { table?: string; rowId?: string };
};
type EvidenceBody = {
  workflow?: Workflow;
  evidence?: EvidenceRow[];
  sources?: Record<string, number>;
  gaps?: Array<{ source: string; status: string; note: string }>;
};
type Artifact = { artifactId: string; artifactType?: string; title?: string; version?: string | number; createdAt?: string };
type ArtifactsBody = { artifacts?: Artifact[] };

const STATE_LABEL: Record<string, string> = {
  requested: "已提需",
  intake: "已提需",
  accepted: "已受理",
  demo: "Demo 产出中",
  confirmed: "需求已确认",
  developing: "开发中",
  released: "已发布",
  running: "线上运行",
  blocked: "被阻塞",
  cancelled: "已取消",
};
const STAGE_OF_STATE: Record<string, (typeof STAGES)[number]["id"]> = {
  requested: "intake",
  intake: "intake",
  accepted: "intake",
  demo: "demo",
  confirmed: "confirm",
  developing: "dev",
  released: "release",
  running: "runtime",
};

function beijing(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
}

type Loaded<T> = { k: "loading" } | { k: "ready"; data: T } | { k: "error"; status: number; message: string; rid: string | null };

async function read<T>(path: string): Promise<Loaded<T>> {
  try {
    const res = await fetch(path, { credentials: "same-origin" });
    const text = await res.text();
    if (!res.ok) {
      let message = "";
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? "";
      } catch {
        message = "";
      }
      const rid = res.headers.get("X-Console-Request-Id");
      return { k: "error", status: res.status, message: message || "读取失败", rid };
    }
    return { k: "ready", data: JSON.parse(text) as T };
  } catch {
    return { k: "error", status: 0, message: "网络没有响应", rid: null };
  }
}

const SOURCE_LABEL: Record<string, string> = {
  workflow_event: "流程事件",
  delegation: "委派",
  approval: "审批",
  audit_event: "审计事件",
};

export function WorkItemDetailPage() {
  const { workflowId = "" } = useParams<{ workflowId: string }>();
  const [detail, setDetail] = useState<Loaded<Workflow>>({ k: "loading" });
  const [evidence, setEvidence] = useState<Loaded<EvidenceBody>>({ k: "loading" });
  const [artifacts, setArtifacts] = useState<Loaded<ArtifactsBody>>({ k: "loading" });
  const [attempt, setAttempt] = useState(0);
  // 失败态话术走统一表；404 的断点解释是本页特有事实，另起一句。
  const readFailed = failureCopy("read_failed");
  const base = `/agent-api/api/workflows/${encodeURIComponent(workflowId)}`;

  useEffect(() => {
    if (!workflowId) return;
    let live = true;
    setDetail({ k: "loading" });
    setEvidence({ k: "loading" });
    setArtifacts({ k: "loading" });
    read<Workflow>(base).then((v) => live && setDetail(v));
    read<EvidenceBody>(`${base}/evidence`).then((v) => live && setEvidence(v));
    read<ArtifactsBody>(`${base}/artifacts`).then((v) => live && setArtifacts(v));
    return () => {
      live = false;
    };
  }, [base, workflowId, attempt]);

  const wf = detail.k === "ready" ? detail.data : evidence.k === "ready" ? evidence.data.workflow ?? null : null;
  const current = wf ? STAGE_OF_STATE[wf.state] ?? "intake" : null;
  const gaps = evidence.k === "ready" ? evidence.data.gaps ?? [] : [];
  const sources = evidence.k === "ready" ? evidence.data.sources ?? {} : {};
  const rows = evidence.k === "ready" ? evidence.data.evidence ?? [] : [];
  const arts = artifacts.k === "ready" ? artifacts.data.artifacts ?? [] : [];

  const nextStep = useMemo(() => {
    if (!wf) return "先读出工作项";
    if (current === "intake") return "确认需求版本后进入 Demo 产出（本环境尚未接线）";
    if (current === "demo") return "人工确认 Demo 产物（未验证端到端）";
    if (current === "confirm") return "确认通过后派发开发（未验证端到端）";
    if (current === "dev") return "开发完成后进入发布（未验证端到端）";
    if (current === "release") return "发布后观察线上运行（未验证端到端）";
    return "线上反馈尚未回流为关联工作项（未验证端到端）";
  }, [wf, current]);

  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="wi-page" data-page="work-item">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <CapabilityChip status="partial" detail="冒烟样本" testid="wi-cap" />
        <span className="rounded border border-[var(--color-border-subtle-ls)] px-2 py-0.5 text-xs text-[var(--color-text-muted-ls)]">
          只读 · 不接写动作
        </span>
        <Link
          to="/work?tab=board"
          className="ml-auto text-xs text-[var(--color-text-muted-ls)] underline-offset-2 hover:underline"
        >
          回任务台账
        </Link>
      </div>

      {detail.k === "loading" ? (
        <div className="text-sm text-[var(--color-text-muted-ls)]" data-testid="wi-loading">正在读取工作项…</div>
      ) : detail.k === "error" ? (
        <div className="rounded border border-[var(--color-border-subtle-ls)] p-4 text-sm" data-testid="wi-error">
          <p>{readFailed.headline}</p>
          <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">回包说明：{detail.message}</p>
          {detail.rid ? <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">请求编号：{detail.rid}</p> : null}
          {detail.status === 404 ? (
            <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">
              404 表示当前环境没有这个编号，或只读代理未开启；不是“工作项不存在于任何环境”。
            </p>
          ) : null}
          <button type="button" className="mt-2 text-sm underline" onClick={() => setAttempt((n) => n + 1)}>
            重新读取
          </button>
        </div>
      ) : wf ? (
        <>
          <header className="flex min-w-0 flex-col gap-1">
            <h2 className="min-w-0 break-words text-lg font-medium" data-testid="wi-title">{wf.title}</h2>
            <p className="text-xs text-[var(--color-text-muted-ls)]" data-testid="wi-meta">
              归属 {wf.tenantId} · 环境 冒烟/验收（来源 {wf.sourceChannel ?? "—"}） · 建单 {beijing(wf.createdAt)} ·
              编号 {wf.workflowId}
            </p>
          </header>

          <div className="rounded border border-[var(--color-border-subtle-ls)] p-3" data-testid="wi-current">
            <p className="text-sm">
              当前阶段：<b>{STAGES.find((s) => s.id === current)?.label ?? "—"}</b>
              <span className="ml-2 text-xs text-[var(--color-text-muted-ls)]" data-testid="wi-state">
                （状态 {STATE_LABEL[wf.state] ?? wf.state}）
              </span>
            </p>
            <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">下一步：{nextStep}</p>
            <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">
              阻塞：{gaps.length > 0 ? gaps.map((g) => `${g.source} 无关联行`).join("、") : "未返回阻塞项（不代表无阻塞）"}
            </p>
          </div>

          <div data-testid="wi-stages" className="flex min-w-0 flex-col gap-1">
            {STAGES.map((s, i) => (
              <div
                key={s.id}
                className={`flex min-w-0 flex-wrap items-baseline gap-2 rounded border px-2 py-1 ${
                  s.id === current
                    ? "border-[var(--color-warning-ls)]"
                    : "border-[var(--color-border-subtle-ls)]"
                }`}
                data-testid={`wi-stage-${s.id}`}
              >
                <span className="text-xs text-[var(--color-text-faint-ls)]">{i + 1}</span>
                <span className="text-sm">{s.label}</span>
                <span className="rounded border border-[var(--color-border-subtle-ls)] px-1 text-[11px] text-[var(--color-text-muted-ls)]">
                  {s.status}
                </span>
                <span className="min-w-0 text-[11px] text-[var(--color-text-muted-ls)]">{s.note}</span>
              </div>
            ))}
          </div>

          <div className="rounded border border-[var(--color-border-subtle-ls)] p-3" data-testid="wi-evidence">
            <p className="text-sm">本轮证据（{rows.length} 条）</p>
            {rows.length === 0 ? (
              <DataStateLine kind="empty_true" detail="证据读面已响应，这个工作项名下没有行" testid="wi-evidence-empty" />
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {rows.map((r, i) => (
                  <li key={r.eventId ?? i} className="text-xs text-[var(--color-text-subtle-ls)]" data-testid="wi-evidence-row">
                    {r.eventType ?? "事件"} · {r.actor ?? "—"} · {beijing(r.occurredAt)}
                    {r.source?.table ? ` · 来源 ${r.source.table}` : ""}
                  </li>
                ))}
              </ul>
            )}
            {/* P2-15：默认正文只说人话；原始来源键与计数收进折叠，需要时再看。 */}
            <details className="wi-sources-more" data-testid="wi-sources-more">
              <summary>来源与原始读数</summary>
              <p className="mt-1 text-[var(--font-size-ls-1)] text-[var(--color-text-muted-ls)]" data-testid="wi-sources">
                来源计数：流程事件 {sources.workflow_event ?? 0} · 委派 {sources.delegation ?? 0} ·
                审批 {sources.approval ?? 0} · 审计事件 {sources.audit_event ?? 0}
                （原始键 workflow_event / delegation / approval / audit_event）
              </p>
            </details>
            {gaps.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-0.5" data-testid="wi-gaps">
                {gaps.map((g) => (
                  <li key={g.source} className="text-[var(--font-size-ls-1)] text-[var(--color-text-muted-ls)]">
                    {SOURCE_LABEL[g.source] ?? g.source}：{g.note}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="rounded border border-[var(--color-border-subtle-ls)] p-3" data-testid="wi-artifacts">
            <p className="text-sm">产物（{arts.length}）</p>
            {artifacts.k === "error" ? (
              <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">产物读面没读出来：{artifacts.message}</p>
            ) : arts.length === 0 ? (
              <p className="mt-1 text-xs text-[var(--color-text-muted-ls)]">产物读面没有返回条目。</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {arts.map((a) => (
                  <li key={a.artifactId} className="text-xs text-[var(--color-text-subtle-ls)]">
                    {a.title ?? a.artifactId} · {a.artifactType ?? "—"}
                    {a.version === undefined ? "" : ` · v${a.version}`} · {beijing(a.createdAt)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : (
        <div className="text-sm text-[var(--color-text-muted-ls)]">工作项与证据都没有读出可用数据。</div>
      )}
    </section>
  );
}
