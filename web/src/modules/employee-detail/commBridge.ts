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
  /** 上游 gateway_running，未上报时 null（不猜）。 */
  gatewayRunning: boolean | null;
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
      gatewayRunning: bool(row.gateway_running),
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

/** 上游 state 词表 → 中文短标（未识别的原样指出，不硬翻译）。 */
export type BridgeTone = "ok" | "warn" | "bad" | "mut";

/** 判断一行状态所需的全部事实；`null` 表示上游没有这一行。 */
export interface BridgeStateFacts {
  stateRaw: string | null;
  enabled?: boolean | null;
  configured?: boolean | null;
  gatewayRunning?: boolean | null;
  errorCode?: string | null;
}

/**
 * 「连接未确认」的固定解释：本模块的话术核心，测试按这串字钉住。
 *
 * 上游 `state=connected` 只是**配置态**（enabled/configured 齐了），不回传适配器
 * 是否真的连上；现网 `emp-217a91ba` 读回 connected 的同时 `gateway.log` 写着
 * `0 adapter(s) connected`。所以这里只能说「已配置 · 连接未确认」。
 */
export const CONNECTION_UNVERIFIED_TITLE =
  "服务端只回报配置态（enabled/configured），不回报适配器是否真的连上；以 gateway.log 的 adapter(s) connected 为准。";

function factsTitle(facts: BridgeStateFacts): string {
  const flag = (value: boolean | null | undefined) =>
    value === true ? "true" : value === false ? "false" : "未上报";
  return `原始 state=${facts.stateRaw ?? "未上报"}；enabled=${flag(facts.enabled)}；configured=${flag(facts.configured)}；gateway_running=${flag(facts.gatewayRunning)}。`;
}

/**
 * 状态短标。优先级：error_code > 网关未运行 > 已配置但未启用 > state 词表。
 *
 * 一切「连上了」的说法都已降级为可证的说法：上游给不出适配器连接数时，`connected`
 * 只翻成「已配置 · 连接未确认」，绝不写「已连接 / 已绑定 / 生效中」。
 */
export function bridgeStateLabel(facts: BridgeStateFacts | null): {
  text: string;
  tone: BridgeTone;
  title: string;
} {
  const f: BridgeStateFacts = facts ?? { stateRaw: null };
  const title = factsTitle(f);
  if (f.errorCode) {
    return { text: `服务端报错 · ${f.errorCode}`, tone: "bad", title: `服务端回报 error_code=${f.errorCode}。${title}` };
  }
  if (f.gatewayRunning === false) {
    return {
      text: "网关未运行",
      tone: "warn",
      title: `服务端回报 gateway_running=false：网关进程没在跑，凭据再全也收不到消息。${title}`,
    };
  }
  if (f.configured === true && f.enabled === false) {
    return {
      text: "已配置 · 未启用",
      tone: "warn",
      title: `凭据已配置，但 enabled=false，运行时不会启动这个渠道。${title}`,
    };
  }
  switch (f.stateRaw) {
    case "connected":
      return f.configured === false
        ? {
            text: "未配置",
            tone: "mut",
            title: `服务端同时回报 state=connected 与 configured=false，按配置态判为未配置。${title}`,
          }
        : { text: "已配置 · 连接未确认", tone: "warn", title: `${CONNECTION_UNVERIFIED_TITLE}${title}` };
    case "not_configured":
      return { text: "缺凭据", tone: "warn", title: `服务端回报 not_configured：必填凭据没配齐。${title}` };
    case "disabled":
      return f.configured === false
        ? { text: "未配置", tone: "mut", title: `服务端回报 disabled 且 configured=false。${title}` }
        : { text: "未启用", tone: "mut", title: `服务端回报 disabled：配置在，但渠道没有启用。${title}` };
    case "pending_restart":
      return { text: "待重启", tone: "warn", title: `服务端回报 pending_restart：改动要等网关重启才生效。${title}` };
    case "startup_failed":
      return { text: "启动失败", tone: "bad", title: `服务端回报 startup_failed。${title}` };
    case "gateway_stopped":
      return { text: "网关未运行", tone: "warn", title: `服务端回报 gateway_stopped。${title}` };
    case "fatal":
      return { text: "致命错误", tone: "bad", title: `服务端回报 fatal。${title}` };
    case null:
      return { text: "状态未上报", tone: "mut", title: `服务端没有返回这个平台的状态。${title}` };
    default:
      return { text: `状态未识别：${f.stateRaw}`, tone: "mut", title: `服务端回报了未识别的 state=${f.stateRaw}。${title}` };
  }
}

/**
 * `POST /api/messaging/platforms/{id}/test?profile=` 的回包。
 *
 * 这个口**不拨号**：它读的是运行中网关报上来的 state（`gateway_state.json`）。
 * 所以它只能证明「当前运行中的适配器连没连上」，不能证明「刚保存的凭据能用」——
 * 运行中的适配器不会因为 .env 变了就换凭据（gateway/run_adapters.py 的
 * `_start_one_profile_adapters` 会跳过已 live 的平台）。UI 必须按这个语义读数。
 */
export interface BridgeConnectProbe {
  ok: boolean;
  /** 上游 state 原文（connected / not_configured / startup_failed …）。 */
  state: string | null;
  /** 上游人话（英文原文）。 */
  message: string | null;
  /** 授权姿态（allowlist / open / pairing / deny_all），无此面时为 null。 */
  authPosture: string | null;
}

export function connectProbeOf(body: unknown): BridgeConnectProbe | null {
  if (!isRecord(body) || typeof body.ok !== "boolean") return null;
  return {
    ok: body.ok,
    state: text(body.state),
    message: text(body.message),
    authPosture: text(body.auth_posture),
  };
}

/**
 * `POST /api/messaging/platforms/{id}/verify?profile=` 的回包（车道 A 契约）。
 *
 * 与 `/test` 的本质区别：verify 拿**刚保存的凭据**去上游校验本身，
 * 读的不是运行中网关的旧连接状态。state 词表封闭；形状不符返回 null，
 * 由调用方按「校验口不可用」回退，绝不把缺字段猜成任何一态。
 */
export interface BridgeVerifyResult {
  ok: boolean;
  /** 上游是否真的执行了校验（false ⇒ 结论不可信，不许当 accepted）。 */
  checked: boolean;
  state: "accepted" | "rejected" | "unsupported" | "no_credentials";
  /** 上游错误码（int），未给出时 null。 */
  code: number | null;
  message: string | null;
}

const VERIFY_STATES = new Set(["accepted", "rejected", "unsupported", "no_credentials"]);

export function verifyResultOf(body: unknown): BridgeVerifyResult | null {
  if (!isRecord(body)) return null;
  if (typeof body.ok !== "boolean" || typeof body.checked !== "boolean") return null;
  const state = text(body.state);
  if (state === null || !VERIFY_STATES.has(state)) return null;
  const code = typeof body.code === "number" && Number.isFinite(body.code) ? body.code : null;
  return {
    ok: body.ok,
    checked: body.checked,
    state: state as BridgeVerifyResult["state"],
    code,
    message: text(body.message),
  };
}

/**
 * `POST /api/messaging/platforms/{id}/reconnect?profile=` 的回包（车道 A 契约）。
 *
 * reconnect 让网关用新凭据重建该平台的适配器；reconnected 才是
 * 「适配器确实在本次保存之后重新连接过」的直接证据。形状不符返回 null。
 */
export interface BridgeReconnectResult {
  ok: boolean;
  state: "reconnected" | "connected" | "failed" | "unsupported";
  message: string | null;
}

// 后端 /reconnect 如实回 `state:"connected"`（gateway 的用词），前端历史词表用 reconnected；
// 两者是同一次成功，都收，否则真成功会被判成「结果不明」。
const RECONNECT_STATES = new Set(["reconnected", "connected", "failed", "unsupported"]);

export function reconnectResultOf(body: unknown): BridgeReconnectResult | null {
  if (!isRecord(body) || typeof body.ok !== "boolean") return null;
  const state = text(body.state);
  if (state === null || !RECONNECT_STATES.has(state)) return null;
  return {
    ok: body.ok,
    state: state as BridgeReconnectResult["state"],
    message: text(body.message),
  };
}

/** 授权姿态 → 中文短句；未识别的姿态不硬翻译。 */
export function authPostureCopy(posture: string | null): string | null {
  switch (posture) {
    case "allowlist":
      return "仅白名单用户可用";
    case "open":
      return "允许任意用户";
    case "pairing":
      return "已配对用户可用";
    case "deny_all":
      return "连接已建立，但暂无用户被授权";
    default:
      return null;
  }
}

/**
 * 「适配器在本次保存之后报过状态」= 这条连接是保存之后才建立的，才可能用了新凭据。
 * 平台行的 `updated_at` 只在状态变化（连接 / 断开 / 报错）时前进，不随心跳刷新，
 * 所以它可以当「重新连接发生在保存之后」的判据；仍只是必要条件，不是上游拨号结果。
 */
export function connectedSince(row: BridgeRow, savedAtMs: number): boolean {
  if (!row.updatedAt) return false;
  const ms = new Date(row.updatedAt).getTime();
  return Number.isFinite(ms) && ms > savedAtMs;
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
