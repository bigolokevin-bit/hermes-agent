/**
 * 侧栏「模型路由」卡的读数 —— 与配置页「模型与提示词」共用同一个读口
 * （`/api/model/info?profile=emp-xxxx`，读的是该档 config.yaml），不另造第二份数据。
 *
 * 之前这张卡六行全写「—」，理由写「员工读口与 effective-config 均未回传模型字段」——
 * 事实上档案读口回传了 model/provider/上下文窗口，配置页也已经在用它。
 * 一处写「未回传」、另一处显示真值，屏幕上就是两个说法；所以这里按同一个读口取值。
 *
 * 仍然没有读口的（备用模型 / 温度 / 最大输出 token / 单次超时 / 失败重试）保持「—」，
 * 原因写清楚，不拿默认值假装已配置。
 */
import { useEffect, useState } from "react";
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import { modelInfoUrl } from "./modelChoice";

export type ModelRoute =
  | { phase: "unmapped"; reason: string }
  | { phase: "loading"; reason: null }
  | { phase: "failed"; reason: string }
  | { phase: "empty"; reason: string }
  | {
      phase: "ready";
      provider: string;
      model: string;
      contextTokens: number | null;
      reason: null;
    };

export const MODEL_ROUTE_UNMAPPED = "员工编号无法映射到运行时档案名，本卡不猜当前模型。";
export const MODEL_ROUTE_EMPTY = "该员工档案没有配置主模型，接口也没有返回模型。";
export const MODEL_ROUTE_LOADING = "正在读取该员工的模型配置。";
export const MODEL_ROUTE_NO_CONTEXT = "该档没有回传上下文窗口，不按默认值填。";

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** `/api/model/info` 回包 → 卡片状态。形状不认识 / 没有模型名都算「没回传」。 */
export function modelRouteOf(body: unknown): ModelRoute {
  const root = record(body);
  const model = text(root?.model);
  if (model === "") return { phase: "empty", reason: MODEL_ROUTE_EMPTY };
  return {
    phase: "ready",
    provider: text(root?.provider),
    model,
    contextTokens:
      count(root?.effective_context_length) ??
      count(root?.auto_context_length) ??
      count(root?.config_context_length),
    reason: null,
  };
}

/** 卡片主值：有 provider 就用 `provider/model`，只有模型名就原样写，都不猜。 */
export function modelRouteLabel(route: ModelRoute): string {
  if (route.phase !== "ready") return "";
  return route.provider ? `${route.provider}/${route.model}` : route.model;
}

function readMessage(err: unknown): string {
  if (err instanceof ApiError) return `${err.status} · ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

export function useModelRoute(employeeId: string): ModelRoute {
  const profile = employeeProfileName(employeeId);
  const [state, setState] = useState<ModelRoute>(
    profile
      ? { phase: "loading", reason: null }
      : { phase: "unmapped", reason: MODEL_ROUTE_UNMAPPED },
  );
  useEffect(() => {
    if (!profile) {
      setState({ phase: "unmapped", reason: MODEL_ROUTE_UNMAPPED });
      return;
    }
    let cancelled = false;
    setState({ phase: "loading", reason: null });
    fetchJSON<unknown>(modelInfoUrl(profile))
      .then((body) => {
        if (!cancelled) setState(modelRouteOf(body));
      })
      .catch((err: unknown) => {
        // PC-2/3.2：失败态话术走公共表（read_failed），原始码只作补充。
    if (!cancelled) setState({ phase: "failed", reason: `${failureCopy("read_failed").headline}（${readMessage(err)}）` });
      });
    return () => {
      cancelled = true;
    };
  }, [profile]);
  return state;
}
