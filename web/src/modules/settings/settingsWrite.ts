/* ------------------------------------------------------------------ *
 * 默认设置写侧：只对 FIELD_FILLS 声明过的 4 个真字段开放写入。
 *
 * 写口是 BFF 的 `PUT /api/config`（体 `{config: {...}}` 只含部分配置，
 * 上游 deep-merge）；成功回 `{ok:true, verified, upstream, audit}`，
 * 失败 4xx/403/502 带 `code` 与 `X-Console-Request-Id` 头。
 * 纪律：
 *   - 只发改动过的字段；未改动不发，校验不过不发。
 *   - 写成功后必须回读 `GET /api/config`，以回读值为准，不做乐观更新。
 *   - CSRF cookie 缺失时根本不发写请求，落「需要登录」的诚实文案。
 *   - 失败不把工程码搬上屏主句：code / 请求编号只进 title 与折叠处。
 * ------------------------------------------------------------------ */

import { fetchJSON } from "@/lib/api";
import { csrfFailureCopy, csrfWriteHeaders, NOT_LOGGED_IN_COPY } from "@/lib/csrf";
import { FIELD_FILLS } from "./configReadout";

/** 开放写入的 4 个字段（FIELD_FILLS 里 real:true 的那四个）。 */
export const WRITABLE_FIELDS = ["model-text", "model-fallback", "notify-density", "st-limit"] as const;
export type WritableField = (typeof WRITABLE_FIELDS)[number];

/** 默认密度的两个可选项：舒适=false，紧凑=true。 */
export const DENSITY_OPTIONS = ["舒适", "紧凑"] as const;

/** 回退链文本 → 数组：逗号分隔、逐项去空白、丢空项；空文本 = 空数组（显式清空）。 */
export function parseFallbackList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

export type FieldValidation<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateModelText(raw: string): FieldValidation<string> {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: false, error: "模型名不能为空" };
  return { ok: true, value: trimmed };
}

/** 存储上限：只收非负数字（单位 MB），其余前端拦下不发送。 */
export function validateStLimit(raw: string): FieldValidation<number> {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: false, error: "请填写存储上限（MB）" };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { ok: false, error: "存储上限必须是数字" };
  if (parsed < 0) return { ok: false, error: "存储上限不能是负数" };
  return { ok: true, value: parsed };
}

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let cursor = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const segment = parts[index]!;
    const next = cursor[segment];
    cursor[segment] =
      next !== null && typeof next === "object" && !Array.isArray(next) ? next : {};
    cursor = cursor[segment] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]!] = value;
}

/**
 * 编辑值 → partial config：按 FIELD_FILLS 的点路径嵌套，只含改动过的字段。
 * 无改动、或任一改动值不合法（模型名为空 / 上限非数字或负数 / 密度不在两项内）
 * 时返回 null，调用方据此不发请求。
 */
export function buildPartialConfig(
  baseline: Record<string, string>,
  edits: Record<string, string>,
): Record<string, unknown> | null {
  const partial: Record<string, unknown> = {};
  let touched = false;
  for (const key of WRITABLE_FIELDS) {
    const before = baseline[key];
    const after = edits[key];
    // 基线没有（键未读到）或没改动：不发。
    if (before === undefined || after === undefined || after === before) continue;
    const fill = FIELD_FILLS[key];
    if (!fill) continue;
    if (key === "model-text") {
      const checked = validateModelText(after);
      if (!checked.ok) return null;
      setPath(partial, fill.path, checked.value);
    } else if (key === "model-fallback") {
      // 空文本 = 用户显式清空回退链，写空数组。
      setPath(partial, fill.path, parseFallbackList(after));
    } else if (key === "notify-density") {
      if (!(DENSITY_OPTIONS as readonly string[]).includes(after)) return null;
      setPath(partial, fill.path, after === "紧凑");
    } else {
      const checked = validateStLimit(after);
      if (!checked.ok) return null;
      setPath(partial, fill.path, checked.value);
    }
    touched = true;
  }
  return touched ? partial : null;
}

export type SaveConfigResult =
  | { ok: true; config: Record<string, unknown> }
  | { ok: false; sentence: string; requestId: string | null; code: string | null };

/** 与 lib/api 的 setActiveProfile 同惯例：递增序号 + 时间戳，保证每次唯一。 */
let writeSeq = 0;

function readBodyCode(body: string | null): string | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object") {
      const code = (parsed as Record<string, unknown>).code;
      if (typeof code === "string" && code.trim() !== "") return code.trim();
    }
  } catch {
    // 非 JSON 体：没有 code 可取。
  }
  return null;
}

function readErrField(err: unknown, field: string): unknown {
  if (typeof err !== "object" || err === null) return undefined;
  return (err as Record<string, unknown>)[field];
}

/**
 * 写 partial config：PUT /api/config（带写门三件套 headers），成功后回读
 * GET /api/config 刷新读数。回读失败时如实说「写入已被接受但未能确认」，
 * 不把失败装成成功。
 */
export async function saveConfigPartial(partial: Record<string, unknown>): Promise<SaveConfigResult> {
  const csrf = csrfWriteHeaders();
  if (!csrf) {
    return { ok: false, sentence: NOT_LOGGED_IN_COPY, requestId: null, code: null };
  }
  writeSeq += 1;
  try {
    const res = await fetchJSON<unknown>("/api/config", {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "x-console-write": "1",
        "Idempotency-Key": `settings-config-${writeSeq}-${Date.now()}`,
        ...csrf,
      },
      body: JSON.stringify({ config: partial }),
    });
    if (res !== null && typeof res === "object" && (res as { ok?: unknown }).ok === false) {
      return { ok: false, sentence: "写入未被确认，请核对配置后重试。", requestId: null, code: null };
    }
  } catch (err) {
    const statusRaw = readErrField(err, "status");
    const status = typeof statusRaw === "number" && Number.isFinite(statusRaw) ? statusRaw : 0;
    const bodyRaw = readErrField(err, "body");
    const body = typeof bodyRaw === "string" ? bodyRaw : null;
    const ridRaw = readErrField(err, "requestId");
    const rid = typeof ridRaw === "string" && ridRaw.trim() !== "" ? ridRaw.trim() : null;
    const mapped = csrfFailureCopy(status, body, rid);
    const messageRaw = err instanceof Error ? err.message.trim() : "";
    const sentence =
      mapped?.sentence ?? (messageRaw !== "" ? messageRaw : "保存失败，请稍后重试。");
    return { ok: false, sentence, requestId: mapped?.requestId ?? rid, code: readBodyCode(body) };
  }
  // 回读为准：PUT 平台返回只说明写动作被接受，生效与否由 GET /api/config 说了算。
  try {
    const fresh = await fetchJSON<unknown>("/api/config");
    if (fresh !== null && typeof fresh === "object" && !Array.isArray(fresh)) {
      return { ok: true, config: fresh as Record<string, unknown> };
    }
    return {
      ok: false,
      sentence: "写入已被接受，但回读到的配置形状不对，请刷新后核对。",
      requestId: null,
      code: null,
    };
  } catch {
    return {
      ok: false,
      sentence: "写入已被接受，但没能回读确认这次写入。",
      requestId: null,
      code: null,
    };
  }
}