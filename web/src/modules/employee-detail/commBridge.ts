/**
 * 员工详情「通信桥」节（第 10 节，只读）的纯逻辑。
 *
 * 读口是 Hermes 仪表盘的 `GET /api/messaging/platforms?profile=<slug>`（9122 直通，
 * 裸 `/api/` 前缀，不是 `/agent-api/`）。每员工一份 profile，所以这一节必须显式带
 * `profile=<emp-xxxx>`；不带 profile 的后端会静默回落成 `default`（大写员工号同样
 * 认不出来），屏幕上就会把默认档的飞书当成这位员工的 —— 这正是本模块要防的「假绑定」。
 *
 * 两条判据：
 * 1) profile 只用 `employeeProfileName()` 的产出（`emp-` + 8 位小写），请求层不再拼。
 * 2) 目标 profile 的回包与 `?profile=default` 的回包逐字相同 ⇒ 判回落，整节只说
 *    「通信桥身份未确认」，绝不显示「已连接 / 已绑定」。
 */

export interface BridgeEnvVar {
  /** 环境变量键名（上游原文大写，如 FEISHU_APP_ID）。 */
  key: string;
  /** 上游是否标记为必填。 */
  required: boolean;
  /** 该 profile 的 .env / 密钥源里是否真有值。 */
  isSet: boolean;
}

export interface BridgeRow {
  /** 平台 id（feishu / wecom / wecom_callback …），三个平台各自独立一行。 */
  id: string;
  name: string;
  /** 上游 state 原文，未上报时 null。 */
  stateRaw: string | null;
  /** 上游 enabled，未上报时 null（不猜）。 */
  enabled: boolean | null;
  /** 上游 configured，未上报时 null（不猜）。 */
  configured: boolean | null;
  /** 只保留 is_set=true 的键名；值永不上屏。 */
  setKeys: string[];
  /** 上游 error_code 原文（同一 bot 被其它 Agent 占用时的现场证据）。 */
  errorCode: string | null;
  /** 上游 error_message 原文。 */
  errorMessage: string | null;
  /** 上游 updated_at 原文（含微秒，用于逐字比对）。 */
  updatedAt: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** `{platforms:[…]}` 或裸数组都收；不是对象的一律当空集（由调用方给失败/空态）。 */
export function platformsOf(body: unknown): Record<string, unknown>[] {
  const list = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.platforms)
      ? body.platforms
      : [];
  return list.filter(isRecord);
}

export function bridgeRowsOf(body: unknown): BridgeRow[] {
  return platformsOf(body).map((row) => {
    const envRaw = Array.isArray(row.env_vars) ? row.env_vars : [];
    const setKeys = envRaw
      .filter(isRecord)
      .filter((v) => v.is_set === true)
      .map((v) => text(v.key))
      .filter((k): k is string => k !== null);
    return {
      id: text(row.id) ?? "",
      name: text(row.name) ?? text(row.id) ?? "",
      stateRaw: text(row.state),
      enabled: bool(row.enabled),
      configured: bool(row.configured),
      setKeys,
      errorCode: text(row.error_code),
      errorMessage: text(row.error_message),
      updatedAt: text(row.updated_at),
    };
  });
}

/**
 * 回包指纹：平台清单的逐字序列化（含 `updated_at` 微秒与 `env_vars[].is_set`）。
 * 两个 profile 的回包若指纹相同，就判成「读到的可能是默认 profile」。
 */
export function catalogFingerprint(body: unknown): string {
  return JSON.stringify(platformsOf(body));
}

export function sameCatalogFingerprint(a: string, b: string): boolean {
  return a !== "" && a === b;
}

/** 是否存在任何可称为「已绑定」的配置：凭据齐、至少一个键有值、或上游报已接通。 */
export function hasAnyBridgeConfig(rows: BridgeRow[]): boolean {
  return rows.some(
    (row) => row.configured === true || row.setKeys.length > 0 || row.stateRaw === "connected",
  );
}

export type BridgeTone = "ok" | "warn" | "bad" | "mut";

/** 上游 state 词表 → 中文短标（未识别的原样指出，不硬翻译）。 */
export function bridgeStateLabel(raw: string | null): { text: string; tone: BridgeTone } {
  switch (raw) {
    case "connected":
      return { text: "已接通", tone: "ok" };
    case "not_configured":
      return { text: "缺凭据", tone: "warn" };
    case "disabled":
      return { text: "未启用", tone: "mut" };
    case "pending_restart":
      return { text: "待重启", tone: "warn" };
    case "startup_failed":
      return { text: "启动失败", tone: "bad" };
    case "gateway_stopped":
      return { text: "网关未运行", tone: "warn" };
    case "fatal":
      return { text: "致命错误", tone: "bad" };
    case null:
      return { text: "状态未上报", tone: "mut" };
    default:
      return { text: `状态未识别：${raw}`, tone: "mut" };
  }
}

/** enabled / configured 的如实短标；上游没报就写「未上报」，不猜成否。 */
export function bridgeFlagText(value: boolean | null, whenTrue: string, whenFalse: string): string {
  if (value === true) return whenTrue;
  if (value === false) return whenFalse;
  return "未上报";
}

/** 三个通信桥平台；只有这几行参与「实际生效凭据」的判断。 */
const BRIDGE_PLATFORM_IDS = new Set(["feishu", "wecom", "wecom_callback"]);

/** 一行算「已启用且有凭据」：上游同时报 enabled 与 configured 为真（不猜未上报）。 */
function isConfiguredBridge(row: BridgeRow): boolean {
  return BRIDGE_PLATFORM_IDS.has(row.id) && row.enabled === true && row.configured === true;
}

/**
 * 「实际生效凭据」的事实：本员工自己的 profile 有没有配置、没有时系统默认有没有。
 *
 * - `own`：本员工 profile 上有 enabled && configured 的平台 ⇒ 运行用本员工凭据；
 * - `inherited`：本员工没有、`default` 有 ⇒ 运行时继承默认 profile 的凭据；
 * - `none`：两边都没有。
 *
 * 注意：`inherited` 是 profile 级继承，**不是**这位员工的绑定——文案不能写成「已绑定」。
 */
export type EffectiveCredentialFacts =
  | { k: "own"; platformNames: string[] }
  | { k: "inherited"; platformNames: string[]; defaultUpdatedAt: string | null }
  | { k: "none" };

/** 只比较可解析的时刻；缺失/非法一律排到最后（返回 null）。 */
function latestUpdatedAt(rows: BridgeRow[]): string | null {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    if (!row.updatedAt) continue;
    const ms = new Date(row.updatedAt).getTime();
    if (Number.isNaN(ms) || ms < bestMs) continue;
    best = row.updatedAt;
    bestMs = ms;
  }
  return best;
}

export function effectiveCredentialFacts(
  ownRows: BridgeRow[],
  defaultRows: BridgeRow[],
): EffectiveCredentialFacts {
  const own = ownRows.filter(isConfiguredBridge);
  if (own.length > 0) {
    return { k: "own", platformNames: own.map((row) => row.name || row.id) };
  }
  const fallback = defaultRows.filter(isConfiguredBridge);
  if (fallback.length > 0) {
    return {
      k: "inherited",
      platformNames: fallback.map((row) => row.name || row.id),
      defaultUpdatedAt: latestUpdatedAt(fallback),
    };
  }
  return { k: "none" };
}
