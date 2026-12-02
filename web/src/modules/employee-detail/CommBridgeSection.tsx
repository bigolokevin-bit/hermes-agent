/**
 * 员工详情「配置」左栏第 10 节：通信桥（只读）。
 *
 * 用户问题原话：「Agent 的详情配置这里要有专门可以独立配置各个通信桥的地方」。
 * 本期只做「看得见」：这位员工的 profile 上，飞书 / 企微智能机器人 / 企微自建应用
 * 各自启没启用、凭据齐不齐、上游 state 是什么、哪些键已经有值、什么时候更新的。
 *
 * 两条硬判据见 `commBridge.ts` 的文件头：profile 只用 slug；
 * 与 `?profile=default` 回包逐字相同 ⇒ 判回落、只说「身份未确认」。
 */
import { useEffect, useState } from "react";

import { Badge, Button, Card, CardContent } from "@nous-research/ui";
import { failureCopy } from "@/components/console/failureCopy";
import { Pill } from "@/components/console/Pill";
import { RequestIdCopy } from "@/components/RequestIdCopy";
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import {
  bridgeFlagText,
  bridgeRowsOf,
  bridgeStateLabel,
  catalogFingerprint,
  effectiveCredentialFacts,
  hasAnyBridgeConfig,
  sameCatalogFingerprint,
  type BridgeRow,
  type EffectiveCredentialFacts,
} from "@/modules/employee-detail/commBridge";

type BridgeState =
  | { k: "loading" }
  /** 员工 id 映射不出合法 profile 名（连请求都不该发）。 */
  | { k: "no-slug" }
  | { k: "failed"; requestId: string | null }
  /** 目标 profile 与 default 回包逐字相同：读到的可能不是这位员工的档。 */
  | { k: "unconfirmed" }
  | { k: "ready"; rows: BridgeRow[]; defaultRows: BridgeRow[] };

/** ISO → 北京时间到分；非法/缺失写「未上报时刻」，不拿页面时钟顶替。 */
function beijingMinute(value: string | null): string {
  if (!value) return "未上报时刻";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未上报时刻";
  const t = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

/** 工程语言（profile 名、接口路径）只进 `title`；屏上文案只说事实。 */
function effectiveCredentialCopy(
  facts: EffectiveCredentialFacts,
  slug: string,
): { text: string; title: string } {
  if (facts.k === "own") {
    return {
      text: "本员工已单独绑定，运行使用本员工凭据",
      title: `本员工 profile=${slug} 的 ${facts.platformNames.join(" / ")} 已 enabled 且 configured；运行时使用本员工 profile 的凭据。`,
    };
  }
  if (facts.k === "inherited") {
    return {
      text: `本员工未单独绑定；系统默认配置已启用（更新于 ${beijingMinute(facts.defaultUpdatedAt)}），运行时会使用默认凭据`,
      // 「继承」不是「绑定」：title 里点明这是 profile 级继承。
      title: `本员工 profile=${slug} 自身没有 enabled 且 configured 的通信桥配置；运行时使用系统默认 profile（profile=default）的 ${facts.platformNames.join(" / ")} 配置。这是 profile 级继承，不是本员工的绑定。`,
    };
  }
  return {
    text: "本员工与系统默认都没有配置通信桥",
    title: `本员工 profile=${slug} 与系统默认 profile 都没有 enabled 且 configured 的通信桥配置。`,
  };
}

function EffectiveCredentialNote({
  facts,
  slug,
}: {
  facts: EffectiveCredentialFacts;
  slug: string;
}) {
  const copy = effectiveCredentialCopy(facts, slug);
  return (
    <p className="px-4 pt-3 text-xs text-white/65" data-testid="edcfg-bridge-effective" title={copy.title}>
      <span className="text-white/45">实际生效凭据：</span>
      {copy.text}
    </p>
  );
}

export function CommBridgeSection({ empId }: { empId: string }) {
  const slug = employeeProfileName(empId);
  const [state, setState] = useState<BridgeState>({ k: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!slug) {
      setState({ k: "no-slug" });
      return;
    }
    let cancelled = false;
    setState({ k: "loading" });
    // 逐字比对要同一次请求里的两个回包：目标档案 vs default。
    Promise.all([
      fetchJSON<unknown>(`/api/messaging/platforms?profile=${encodeURIComponent(slug)}`),
      fetchJSON<unknown>("/api/messaging/platforms?profile=default"),
    ])
      .then(([mine, baseline]) => {
        if (cancelled) return;
        if (sameCatalogFingerprint(catalogFingerprint(mine), catalogFingerprint(baseline))) {
          setState({ k: "unconfirmed" });
          return;
        }
        setState({ k: "ready", rows: bridgeRowsOf(mine), defaultRows: bridgeRowsOf(baseline) });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({ k: "failed", requestId: err instanceof ApiError ? (err.requestId ?? null) : null });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, nonce]);

  const retry = () => setNonce((n) => n + 1);

  return (
    <Card data-testid="edcfg-bridge">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">通信桥</h3>
          <Badge>只读</Badge>
        </div>

        {state.k === "loading" ? (
          <p className="px-4 py-3 text-xs text-white/50" data-testid="edcfg-bridge-loading">
            正在读取这位员工的通信桥配置…
          </p>
        ) : state.k === "no-slug" ? (
          <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-bridge-noslug">
            这位员工的编号无法映射到运行时档案名（需要至少一位数字或字母），因此这一节不显示通信桥状态。
          </p>
        ) : state.k === "failed" ? (
          <div className="space-y-2 px-4 py-3" data-testid="edcfg-bridge-failed">
            <p className="text-xs text-white/70">{failureCopy("read_failed").headline}</p>
            <p className="text-[11px] text-white/45" data-testid="edcfg-bridge-failed-rid">
              <RequestIdCopy requestId={state.requestId} fallback="请求编号：未提供" />
            </p>
            <Button size="sm" outlined onClick={retry} data-testid="edcfg-bridge-retry">
              重试
            </Button>
          </div>
        ) : state.k === "unconfirmed" ? (
          <p className="px-4 py-3 text-xs text-amber-300" data-testid="edcfg-bridge-unconfirmed">
            通信桥身份未确认：读到的可能是默认 profile，这一节不显示绑定状态。
          </p>
        ) : (
          <>
            <EffectiveCredentialNote
              facts={effectiveCredentialFacts(state.rows, state.defaultRows)}
              slug={slug ?? "—"}
            />
            {!hasAnyBridgeConfig(state.rows) ? (
              <div className="space-y-1 px-4 py-3" data-testid="edcfg-bridge-empty">
                <p className="text-xs text-white/70">未绑定通信桥</p>
                <p className="text-[11px] text-white/45">绑定入口在配置侧，本期只读。</p>
              </div>
            ) : (
              <ul className="divide-y divide-white/5">
                {state.rows.map((row) => {
                  const label = bridgeStateLabel(row.stateRaw);
                  return (
                    <li key={row.id} className="space-y-1 px-4 py-3" data-testid={`edcfg-bridge-row-${row.id}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-white/85" title={row.id}>
                          {row.name || row.id}
                        </span>
                        <Pill tone={label.tone} data-testid={`edcfg-bridge-state-${row.id}`}>
                          {label.text}
                        </Pill>
                        <span className="text-[11px] text-white/50" data-testid={`edcfg-bridge-flag-${row.id}`}>
                          {bridgeFlagText(row.enabled, "已启用", "未启用")} ·{" "}
                          {bridgeFlagText(row.configured, "已配置", "未配置")}
                        </span>
                      </div>
                      <p
                        className="text-[11px] text-white/45"
                        data-testid={`edcfg-bridge-keys-${row.id}`}
                        title={row.setKeys.join(", ") || undefined}
                      >
                        {row.setKeys.length > 0 ? `已配置键：${row.setKeys.join(" · ")}` : "尚未配置任何凭据键"}
                      </p>
                      <p className="text-[11px] text-white/40" data-testid={`edcfg-bridge-at-${row.id}`}>
                        更新于 {beijingMinute(row.updatedAt)}（北京时间）
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        <p className="px-4 py-2 text-[11px] text-white/35" data-testid="edcfg-bridge-foot">
          读口：/api/messaging/platforms?profile={slug ?? "—"}（只读；键名在各自行内，值不上屏）
        </p>
      </CardContent>
    </Card>
  );
}

export default CommBridgeSection;
