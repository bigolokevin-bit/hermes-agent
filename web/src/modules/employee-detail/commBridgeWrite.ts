/**
 * 员工详情「通信桥」写口的纯逻辑：平台键表、提交体构造、读回校验。
 *
 * 写口只有一个：`PUT /agent-api/api/messaging/platforms/{platform_id}`（BFF 写门），
 * profile **只走 body.profile**。9122 的反代会把「本机不存在或不合法的 `?profile=`」整个
 * 摘掉并静默落 default（survey.md §6），所以 URL 上不许带 profile，写前还要用
 * `GET /api/profiles` 校验 slug 真实存在。裸写 dashboard 会绕掉写门、CSRF 与审计。
 *
 * secret 语义（survey.md §3）：留空/不传 = 不改；清空只能 `clear_env`；
 * 回传脱敏串会被 400。因此输入框永远空、永不预填，只有勾「清除」才进 clear_env。
 */
import type { BridgeRow } from "@/modules/employee-detail/commBridge";

export interface BridgeFieldSpec {
  /** 上游 env 键名（大写原文）。只进 `title` / 脚注，不上屏。 */
  key: string;
  /** 屏上中文名。 */
  label: string;
  /** 密钥类：输入框 type=password，且读口只回 is_set，不回值。 */
  secret: boolean;
  /** 启用该平台时必须齐备。 */
  required: boolean;
  /** 放进「高级设置」折叠。 */
  advanced: boolean;
}

export interface BridgePlatformSpec {
  /** 上游 platform id（feishu / wecom / wecom_callback）。 */
  id: string;
  /** 屏上平台名。 */
  name: string;
  fields: BridgeFieldSpec[];
}

/**
 * 三张平台卡。键表对照 survey.md §4 与 `hermes_cli/web_routers/messaging.py`
 * 的 `_MESSAGING_ENV_FALLBACKS`；企微群机器人密钥的真实键名是 `WECOM_SECRET`
 * （`plugins/platforms/wecom/adapter.py:858`），不是 `WECOM_BOT_SECRET`。
 */
export const BRIDGE_PLATFORM_SPECS: readonly BridgePlatformSpec[] = [
  {
    id: "feishu",
    name: "飞书",
    fields: [
      { key: "FEISHU_APP_ID", label: "应用 App ID", secret: false, required: true, advanced: false },
      { key: "FEISHU_APP_SECRET", label: "应用 App Secret", secret: true, required: true, advanced: false },
      { key: "FEISHU_ENCRYPT_KEY", label: "加密 Key", secret: true, required: false, advanced: true },
      { key: "FEISHU_VERIFICATION_TOKEN", label: "校验 Token", secret: true, required: false, advanced: true },
      { key: "FEISHU_ALLOWED_USERS", label: "允许使用的人员", secret: false, required: false, advanced: true },
    ],
  },
  {
    id: "wecom",
    name: "企业微信智能机器人",
    fields: [
      { key: "WECOM_BOT_ID", label: "机器人 ID", secret: false, required: true, advanced: false },
      { key: "WECOM_SECRET", label: "机器人 Secret", secret: true, required: true, advanced: false },
      { key: "WECOM_WEBSOCKET_URL", label: "WebSocket 地址", secret: false, required: false, advanced: true },
      { key: "WECOM_ALLOWED_USERS", label: "允许使用的人员", secret: false, required: false, advanced: true },
    ],
  },
  {
    id: "wecom_callback",
    name: "企业微信自建应用",
    fields: [
      {
        key: "WECOM_CALLBACK_CORP_ID",
        label: "企业 Corp ID",
        secret: false,
        required: true,
        advanced: false,
      },
      {
        key: "WECOM_CALLBACK_CORP_SECRET",
        label: "应用 Secret",
        secret: true,
        required: true,
        advanced: false,
      },
      {
        key: "WECOM_CALLBACK_AGENT_ID",
        label: "应用 Agent ID",
        secret: false,
        required: true,
        advanced: false,
      },
      {
        key: "WECOM_CALLBACK_TOKEN",
        label: "回调 Token",
        secret: true,
        required: false,
        advanced: true,
      },
      {
        key: "WECOM_CALLBACK_ENCODING_AES_KEY",
        label: "回调 AES Key",
        secret: true,
        required: false,
        advanced: true,
      },
    ],
  },
];

export function platformSpec(id: string): BridgePlatformSpec | null {
  return BRIDGE_PLATFORM_SPECS.find((spec) => spec.id === id) ?? null;
}

export function fieldLabel(spec: BridgePlatformSpec, key: string): string {
  return spec.fields.find((field) => field.key === key)?.label ?? key;
}

/** 每张卡的草稿：值永远从空开始（secret 不预填），清除标记单列。 */
export interface BridgeDraft {
  enabled: boolean;
  values: Record<string, string>;
  clear: Record<string, boolean>;
}

export function draftForRow(spec: BridgePlatformSpec, row: BridgeRow | null | undefined): BridgeDraft {
  const values: Record<string, string> = {};
  const clear: Record<string, boolean> = {};
  for (const field of spec.fields) {
    values[field.key] = "";
    clear[field.key] = false;
  }
  return { enabled: row?.enabled === true, values, clear };
}

export interface BridgeUpdate {
  enabled: boolean;
  env: Record<string, string>;
  clear_env: string[];
}

export interface BridgeBuildResult extends BridgeUpdate {
  /** 启用态下缺失的必填键（空 = 可以提交）。 */
  missing: BridgeFieldSpec[];
}

/**
 * 构造 PUT 的 body 三件套（profile 由调用方补）。
 *
 * - 关闭时**不发 env**（只发 enabled:false 和用户勾选的 clear_env）；
 * - secret / 普通键一视同仁：留空 = 不改，绝不把空串写进 env；
 * - 勾了「清除」⇒ 进 clear_env、不进 env；
 * - 启用态下必填键既无输入也读口未设置 ⇒ missing（阻止提交）。
 */
export function buildBridgeUpdate(
  spec: BridgePlatformSpec,
  draft: BridgeDraft,
  setKeys: readonly string[],
): BridgeBuildResult {
  const env: Record<string, string> = {};
  const clear_env: string[] = [];
  const missing: BridgeFieldSpec[] = [];
  for (const field of spec.fields) {
    if (draft.clear[field.key] === true) {
      clear_env.push(field.key);
      continue;
    }
    const value = (draft.values[field.key] ?? "").trim();
    if (value !== "") {
      if (draft.enabled) env[field.key] = value;
      continue;
    }
    if (draft.enabled && field.required && !setKeys.includes(field.key)) {
      missing.push(field);
    }
  }
  return { enabled: draft.enabled, env, clear_env, missing };
}

/** 解绑：该平台全部键进 clear_env，并关掉 enabled。 */
export function buildBridgeUnbind(spec: BridgePlatformSpec): BridgeUpdate {
  return {
    enabled: false,
    env: {},
    clear_env: spec.fields.map((field) => field.key),
  };
}

export interface BridgeIntent extends BridgeUpdate {
  /** 本次显式写入的键。 */
  envKeys: string[];
}

export function intentOf(update: BridgeUpdate): BridgeIntent {
  return { ...update, envKeys: Object.keys(update.env) };
}

/**
 * 读回校验：提交意图 vs 重读到的该平台行。
 *
 * 返回人类可读的偏差句子（空 = 读回符合意图）。只凭 configured=true 不能算
 * 「已生效」——这里看的是 enabled、每个提交键的 is_set、每个清除键的 is_set，
 * 以及启用后上游是否仍报 disabled。
 */
export function verifyBridgeReadback(
  spec: BridgePlatformSpec,
  intent: BridgeIntent,
  row: BridgeRow | null,
): string[] {
  if (!row) return ["读回里没有这个平台"];
  const issues: string[] = [];
  if (row.enabled !== intent.enabled) {
    issues.push(intent.enabled ? "读回仍显示未启用" : "读回仍显示已启用");
  }
  for (const key of intent.envKeys) {
    if (!row.setKeys.includes(key)) issues.push(`${fieldLabel(spec, key)} 读回仍未设置`);
  }
  for (const key of intent.clear_env) {
    if (row.setKeys.includes(key)) issues.push(`${fieldLabel(spec, key)} 读回仍有值`);
  }
  if (intent.enabled && row.stateRaw === "disabled") issues.push("服务端仍把该平台报为未启用");
  return issues;
}

/**
 * 写口 URL：走 9122 的 BFF 写门（`/agent-api/api/messaging/platforms/{id}`）。
 * 不带任何 query（profile 只走 body）：反代仍会摘掉非法 `?profile=`。
 */
export function bridgeWriteUrl(platformId: string): string {
  return `/agent-api/api/messaging/platforms/${encodeURIComponent(platformId)}`;
}

/**
 * PUT 的 init：写门三门头一起带齐——`x-console-write`、幂等键、CSRF 双提交。
 * `csrf` 由 `csrfWriteHeaders()` 给出；拿不到就**不许发请求**（调用方提示登录）。
 */
export function bridgePutInit(
  profile: string,
  update: BridgeUpdate,
  gate: { csrf: Record<string, string>; seq: number },
): { method: "PUT"; headers: Record<string, string>; body: string } {
  return {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "x-console-write": "1",
      "Idempotency-Key": `bridge-put-${gate.seq}`,
      ...gate.csrf,
    },
    body: JSON.stringify({ ...update, profile }),
  };
}

/**
 * 写门回读判据：200 只说明请求被接受，`verified` 必须回传本次写的那一行（同 id）。
 * 缺席或 id 不符 ⇒ 未确认生效，不许当成功。
 */
export function bridgeWriteVerified(out: unknown, platformId: string): boolean {
  if (!out || typeof out !== "object") return false;
  const verified = (out as Record<string, unknown>).verified;
  if (!verified || typeof verified !== "object") return false;
  const id = (verified as Record<string, unknown>).id;
  return typeof id === "string" && id === platformId;
}

/** 写门回包的审计回执（BFF 写入后向域侧落审计的结果）。缺这段就不谈审计，不假装。 */
export interface BridgeAudit {
  recorded: boolean;
  eventId?: string;
  reason?: string;
}

/**
 * 从写门回包里取审计回执：`audit.recorded` 是布尔才算数；
 * 老版本 BFF 没有这个字段 ⇒ null（前端保持沉默，不冒充已审计）。
 */
export function bridgeAuditOf(out: unknown): BridgeAudit | null {
  if (!out || typeof out !== "object") return null;
  const audit = (out as Record<string, unknown>).audit;
  if (!audit || typeof audit !== "object") return null;
  const rec = audit as Record<string, unknown>;
  if (typeof rec.recorded !== "boolean") return null;
  const result: BridgeAudit = { recorded: rec.recorded };
  if (typeof rec.eventId === "string") result.eventId = rec.eventId;
  if (typeof rec.reason === "string") result.reason = rec.reason;
  return result;
}
