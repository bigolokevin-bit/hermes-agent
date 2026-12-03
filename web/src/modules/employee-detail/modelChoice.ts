/**
 * 按员工选模型的纯函数：读口回包的形状、写请求体、上屏字句。
 *
 * 数据来源（都是 dashboard 自己的接口，按 profile 作用域）：
 * - `GET /api/model/options?profile=<slug>` 可选 provider/model 清单；
 * - `GET /api/model/info?profile=<slug>` 该档 config.yaml 里当前的 model/provider；
 * - `POST /api/model/set?profile=<slug>` 写该档的 config.yaml（只对新会话生效）。
 *
 * 为什么不在这里兜底：清单读不到时给空下拉等于让用户以为「没有模型可选」，
 * 所以 `readModelChoices` 只做形状投影，是否可写由调用点按 `total` 判定并明说。
 */

import type { ModelAssignmentRequest } from "@/lib/api";

/** 写入成功的唯一一句话：写明只影响新会话。改这里必须同时改测试。 */
export const MODEL_SAVED_TEXT =
  "已写入该员工的模型配置，下一次新会话生效；正在进行的会话不变。";

/** 清单读不出来时的固定开头，调用点只追加原因。 */
export const MODEL_LIST_UNREADABLE = "模型清单没有读出来";

export interface ModelChoiceProvider {
  slug: string;
  label: string;
  models: string[];
}

export interface ModelChoiceRead {
  providers: ModelChoiceProvider[];
  /** 全部 provider 的可选模型总数；0 = 本屏没有可写的东西。 */
  total: number;
}

export interface CurrentModel {
  /** 可能为空串：config.yaml 只写了模型名、没写 provider 时就是空。 */
  provider: string;
  model: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 清单读口：dashboard 的 `/api/model/options`，按 profile 作用域、带上 Models 页同款的
 * `include_unconfigured=1`（未配置的 provider 也要出现在选择器里，而不是悄悄消失）。 */
export function modelOptionsUrl(profile: string): string {
  return `/api/model/options?profile=${encodeURIComponent(profile)}&include_unconfigured=1`;
}

/** 当前配置读口：该档 config.yaml 里生效的 provider/model。 */
export function modelInfoUrl(profile: string): string {
  return `/api/model/info?profile=${encodeURIComponent(profile)}`;
}

/** `/api/model/options` 回包 → 可选项。形状不认识时返回空清单（由调用点明说读不到）。 */
export function readModelChoices(body: unknown): ModelChoiceRead {
  const providers: ModelChoiceProvider[] = [];
  const root = record(body);
  const rows = root !== null && Array.isArray(root.providers) ? root.providers : [];
  for (const row of rows) {
    const item = record(row);
    if (item === null) continue;
    const slug = text(item.slug);
    if (slug === "") continue;
    const rawModels = Array.isArray(item.models) ? item.models : [];
    const models = rawModels
      .filter((m): m is string => typeof m === "string" && m.trim() !== "")
      .map((m) => m.trim());
    providers.push({ slug, label: text(item.name) || slug, models });
  }
  return { providers, total: providers.reduce((n, p) => n + p.models.length, 0) };
}

/** `/api/model/info` 回包 → 当前配置；没有模型名就是「当前值未知」（null）。 */
export function readCurrentModel(body: unknown): CurrentModel | null {
  const root = record(body);
  if (root === null) return null;
  const model = text(root.model);
  if (model === "") return null;
  return { provider: text(root.provider), model };
}

/** 写请求体：主模型槽，scope 固定 main（本页不改 auxiliary）。 */
export function modelAssignmentBody(
  provider: string,
  model: string,
  confirmExpensive = false,
): ModelAssignmentRequest {
  const body: ModelAssignmentRequest = { scope: "main", provider, model };
  if (confirmExpensive) body.confirm_expensive_model = true;
  return body;
}
