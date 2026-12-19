/**
 * 知识页顶部的「知识库登录态」状态条（`kn-auth-banner`）。
 *
 * 只在能证伪「正常」时出现：auth-state 回 `expired`/`unreachable`，或页面已出现
 * 502 `knowledge.upstream_unreachable`。`valid` 且无 502 时整条不渲染（不占位、不留空壳）。
 * 挂载先读一次 auth-state；这条读失败不阻塞主数据，仅记录（兜底交给 upstream 观测）。
 *
 * 「重新连接」按平台返回如实播报，不为好看隐藏 unreachable，也不把失败写成已保存；
 * 文案不出现「立即生效」。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@nous-research/ui/ui/components/button";
import { failureCopy } from "@/components/console/failureCopy";

import {
  readKnowledgeAuthState,
  reconnectKnowledge,
  resetUpstreamUnreachable,
  useUpstreamUnreachableObserved,
  type KnowledgeAuthState,
} from "./authState";

const DETAIL_MAX = 200;
/** 重连成功后「已重新连接」这句回执的短暂停留时长，之后状态条按 valid 收起。 */
const RECONNECTED_FLASH_MS = 2500;

type BannerAction =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "in-progress" }
  | { kind: "state-failed"; state: "expired" | "unreachable"; detail: string | null }
  | { kind: "unavailable"; detail: string | null }
  | { kind: "network"; message: string; requestId: string | null };

function truncate(value: string | null): string | null {
  if (value === null) return null;
  return value.length > DETAIL_MAX ? value.slice(0, DETAIL_MAX) : value;
}

function isFailedAuthState(state: string): state is "expired" | "unreachable" {
  return state === "expired" || state === "unreachable";
}

export function KnowledgeAuthBanner({ onReconnected }: { onReconnected: () => void }): ReactNode {
  // null = auth-state 还没读到 / 读不到（不阻塞，仅靠 upstream 观测兜底）。
  const [authState, setAuthState] = useState<KnowledgeAuthState | null>(null);
  const [action, setAction] = useState<BannerAction>({ kind: "idle" });
  const [flash, setFlash] = useState(false);
  const upstreamSeen = useUpstreamUnreachableObserved();
  const readOnce = useRef(false);

  useEffect(() => {
    if (readOnce.current) return;
    readOnce.current = true;
    let live = true;
    readKnowledgeAuthState().then(
      (state) => {
        if (live && state !== null) setAuthState(state);
      },
      () => {
        // 挂载读 auth-state 失败：不阻塞主数据加载，仅记录，交给页面兜底信号。
      },
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(false), RECONNECTED_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const baseVariant: KnowledgeAuthState | null =
    authState === "expired" || authState === "unreachable" ? authState : upstreamSeen ? "unreachable" : null;

  // valid 且无 502：不渲染该条（不占位、不留空壳）。
  if (baseVariant === null && !flash) return null;

  const reconnecting = action.kind === "busy";
  const buttonDisabled = reconnecting || action.kind === "unavailable";
  const buttonTitle =
    action.kind === "unavailable"
      ? "这台机器上的自动重连脚本不可用，重试也跑不起来。"
      : reconnecting
        ? "重连正在进行中。"
        : undefined;

  // 状态条正文：unreachable 不隐藏，按 variant 给对应一句；flash-only（valid 回执）不铺状态句。
  const headline =
    baseVariant === "expired"
      ? "知识库登录已过期，页面上的数据不是最新的。"
      : baseVariant === "unreachable"
        ? "连不上知识库服务。"
        : null;

  let note: string | null = null;
  switch (action.kind) {
    case "in-progress":
      note = "已经在重连了，稍等。";
      break;
    case "state-failed":
      note = truncate(action.detail);
      break;
    case "unavailable":
      note = `这台机器上跑不了自动重连：${truncate(action.detail) ?? "原因未知"}`;
      break;
    case "network":
      note = action.requestId
        ? `${action.message} 请求编号：${action.requestId}`
        : `${action.message} 本次回答没有带请求编号`;
      break;
    case "idle":
    case "busy":
      note = null;
      break;
  }

  const onReconnect = () => {
    if (buttonDisabled) return;
    setAction({ kind: "busy" });
    reconnectKnowledge().then(
      (outcome) => {
        if (outcome.kind === "in-progress") {
          setAction({ kind: "in-progress" });
          return;
        }
        const { state, detail } = outcome;
        if (state === "valid") {
          // 重连成功：如实回执「已重新连接」并立刻重拉当前页数据（复用 reload）。
          resetUpstreamUnreachable();
          setAuthState("valid");
          setAction({ kind: "idle" });
          setFlash(true);
          onReconnected();
          return;
        }
        if (state === "unavailable") {
          setAction({ kind: "unavailable", detail });
          return;
        }
        if (isFailedAuthState(state)) {
          setAuthState(state);
          setAction({ kind: "state-failed", state, detail });
          return;
        }
        setAction({ kind: "idle" });
      },
      (cause: unknown) => {
        const message =
          cause instanceof Error && cause.message.trim() !== ""
            ? cause.message.trim()
            : failureCopy("read_failed").headline;
        const requestId = cause && typeof cause === "object" && "requestId" in cause
          ? (cause as { requestId?: string }).requestId ?? null
          : null;
        setAction({ kind: "network", message, requestId });
      },
    );
  };

  return (
    <div className="kn-auth-banner" data-testid="kn-auth-banner" data-state={baseVariant ?? "reconnected"} role="status">
      {headline ? <span className="kn-auth-banner-text" data-testid="kn-auth-banner-text">{headline}</span> : null}
      {baseVariant === null && flash ? (
        <span className="kn-auth-banner-text" data-testid="kn-auth-banner-text">已重新连接</span>
      ) : null}
      {baseVariant === "unreachable" ? (
        <span className="kn-auth-banner-hint" data-testid="kn-auth-banner-hint">如果一直失败，说明平台服务没起来。</span>
      ) : null}
      {note ? <span className="kn-auth-banner-note" data-testid="kn-auth-reconnect-note">{note}</span> : null}
      <Button
        size="sm"
        outlined
        onClick={onReconnect}
        disabled={buttonDisabled}
        title={buttonTitle}
        data-testid="kn-auth-reconnect"
      >
        {reconnecting ? "正在重新连接…" : "重新连接知识库"}
      </Button>
    </div>
  );
}
