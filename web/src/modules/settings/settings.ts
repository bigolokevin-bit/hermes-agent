/* ------------------------------------------------------------------ *
 * 默认设置（`/system?tab=defaults`）——骨架形制的配置表单数据层。
 *
 * 骨架是一张配置表单（17 卡）。写口已落地：`PUT /api/config`（体
 * `{config: {...}}` 只含部分配置，上游 deep-merge），但只对 FIELD_FILLS
 * 声明过的 4 个真字段开放写入（model / fallback_providers /
 * display.compact / checkpoints.max_total_size_mb）；其余骨架字段没有
 * 配置键对应，保持 disabled 骨架化：
 *   - `/api/hermes-summary`  → 运行时（平台 / 版本 / 网关 / 活动员工）
 *   - `/api/health/sources`  → 服务与端口（真实端口与连通态）
 *   - `/api/config` → 调度 / 模型 / 通知 / 网络 / 存储 / 审批 / 规则 / 钩子
 *     九张卡：仅与配置键语义一一对应的字段才填值（FIELD_FILLS），其余保留
 *     「未读到」，卡底由 configReadout 逐键声明可读 / 键在值为空 / 无此键。
 *     2026-12-04 之前这九张卡一律写「配置值当前不可读」，与同页直读
 *     `/api/config` 的 ProviderKeyTable / CheckpointTable 自相矛盾。
 *
 * 纪律：缺值不补 0、不估算、不猜默认；工程枚举（hermes-agent / running /
 * ok）一律转人话，原始键值只进 title。
 * ------------------------------------------------------------------ */

import { DENSITY_OPTIONS } from "./settingsWrite";
import { filledField, editableField, readCardConfig, FIELD_FILLS, type ConfigProbe } from "./configReadout";

export type FieldKind = "select" | "input" | "switch";

/** 可编辑字段的写侧元数据；只有 4 个真字段（FIELD_FILLS 覆盖）才有。 */
export type FieldEdit = {
  /** 可编辑初值（来自 /api/config 回读，与 filledField 同一道闸）。 */
  initial: string;
  /** 编辑控件形态。 */
  control: "text" | "number" | "select";
  /** select 编辑时的选项（密度 舒适/紧凑）。 */
  options?: string[];
  /** input 编辑时的占位提示（存储上限 单位 MB）。 */
  placeholder?: string;
};


export type FieldSpec = {
  key: string;
  /** 行左的字段名（13px）。 */
  label: string;
  kind: FieldKind;
  /** 控件里显示的当前读数；缺读口时为「未读到」。可编辑字段的初值另由
   *  configReadout.editableField 从同一回包派生（同一道闸）。 */
  value: string;
  /** select 的选项；缺读口时只有「未读到」一项。 */
  options?: string[];
  /** switch 的当前状态；缺读口时 false 不代表关闭。 */
  checked?: boolean;
  /** 行下 12px 弱色说明（骨架字段说明 / 口径）。 */
  hint?: string;
  /** 该行是否接了真读口。 */
  real?: boolean;
  /** 可编辑写侧元数据；仅 4 个真字段有，骨架字段为 undefined。 */
  edit?: FieldEdit;
};

export type BlockSpec = {
  id: string;
  /** 卡头小标题。 */
  label: string;
  /** 卡头右端微读数。 */
  meta: string;
  fields: FieldSpec[];
  /** 缺读口只在卡底声明一次。 */
  availability?: { label: string; reason?: string }[];
  note: string;
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/** ISO 时刻 → 北京时间（UTC+8）`YYYY-MM-DD HH:mm:ss`；解析失败如实回 null。 */
export function fmtInstant(iso: unknown): string | null {
  const raw = text(iso);
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

/* ------------------------------------------------------------------ *
 * 运行时摘要（`GET /agent-api/api/hermes-summary`）
 * ------------------------------------------------------------------ */

export type RuntimeFacts = {
  /** loading = 还在读；unavailable = 读失败但如实说；ready = 读到。 */
  phase: "loading" | "unavailable" | "ready";
  /** 字段 → 屏上人话值；缺键即「未读到」。 */
  values: Record<string, string>;
  collectedAt: string | null;
};

const PLATFORM_LABELS: Record<string, string> = {
  "hermes-agent": "Hermes 运行时",
};
const GATEWAY_LABELS: Record<string, string> = {
  running: "运行中",
  draining: "排空中",
  stopped: "已停止",
};
const STATUS_LABELS: Record<string, string> = {
  ok: "正常",
  degraded: "降级",
  connected: "已连接",
  disconnected: "已断开",
};

const human = (map: Record<string, string>, value: string | null): string | null =>
  value ? map[value] ?? null : null;

/**
 * 只搬运运行时摘要里的值，不推导、不补默认：
 * 缺字段不建档（渲染成「未读到」），工程枚举翻成人话。
 */
export function readRuntimeFacts(payload: unknown): RuntimeFacts {
  const root = record(payload);
  const gateway = record(root.gateway);
  if (Object.keys(gateway).length === 0) {
    return { phase: "unavailable", values: {}, collectedAt: null };
  }
  const values: Record<string, string> = {};
  const platform = human(PLATFORM_LABELS, text(gateway.platform));
  if (platform) values.platform = platform;
  const version = text(gateway.version);
  if (version && version !== "unknown") values.version = version;
  const gatewayState = human(GATEWAY_LABELS, text(gateway.gateway_state));
  if (gatewayState) values.gateway = gatewayState;
  const status = human(STATUS_LABELS, text(gateway.status));
  if (status) values.status = status;
  if (typeof gateway.active_agents === "number" && Number.isFinite(gateway.active_agents)) {
    values.active = String(gateway.active_agents);
  }
  return { phase: "ready", values, collectedAt: fmtInstant(gateway.updated_at) };
}

/* ------------------------------------------------------------------ *
 * 服务探测（`GET /agent-api/api/health/sources`）
 * ------------------------------------------------------------------ */

export type SourceRow = { id: string; name: string; port: string; state: string };
export type SourcesFacts = {
  phase: "loading" | "unavailable" | "ready";
  rows: SourceRow[];
  collectedAt: string | null;
};

/** 已知服务的屏上人话名（上游 id 是工程键，不上屏）。 */
export const SOURCE_NAMES: Record<string, string> = {
  console: "控制台服务",
  runtime: "Hermes 运行时",
  bisheng: "毕升知识库",
};
const SOURCE_ORDER = ["console", "runtime", "bisheng"] as const;

const SOURCE_STATE: Record<string, string> = {
  ok: "正常",
  down: "探测失败",
  degraded: "降级",
};
const sourceState = (value: string | null): string => (value ? SOURCE_STATE[value] ?? "未读到" : "未读到");

export function readSourcePorts(payload: unknown): SourcesFacts {
  const root = record(payload);
  const list = Array.isArray(root.sources) ? root.sources : [];
  if (list.length === 0) {
    return { phase: "unavailable", rows: [], collectedAt: null };
  }
  const rows: SourceRow[] = list.map((value, index) => {
    const entry = record(value);
    const id = text(entry.id) ?? `source-${index}`;
    return {
      id,
      name: SOURCE_NAMES[id] ?? "其他服务",
      port: text(entry.port) ?? "未读到",
      state: sourceState(text(entry.state)),
    };
  });
  const rank = (id: string): number => {
    const at = SOURCE_ORDER.indexOf(id as (typeof SOURCE_ORDER)[number]);
    return at < 0 ? SOURCE_ORDER.length : at;
  };
  rows.sort((a, b) => rank(a.id) - rank(b.id));
  return { phase: "ready", rows, collectedAt: fmtInstant(root.asOf) };
}

/* ------------------------------------------------------------------ *
 * 卡片装配
 * ------------------------------------------------------------------ */

const noRead = (key: string, label: string, kind: FieldKind, hint?: string): FieldSpec => {
  if (kind === "switch") {
    return {
      key,
      label,
      kind,
      value: "未读到",
      checked: false,
      hint: hint ? `${hint} · 当前值未读到` : "当前值未读到（不代表关闭）",
      real: false,
    };
  }
  return {
    key,
    label,
    kind,
    value: "未读到",
    options: kind === "select" ? ["未读到"] : undefined,
    hint,
    real: false,
  };
};

export function buildBlocks(runtime: RuntimeFacts, sources: SourcesFacts, config?: ConfigProbe): BlockSpec[] {
  const v = runtime.values;
  const probe: ConfigProbe = config ?? { phase: "loading", data: null, error: null };
  // 卡底声明跟着 /api/config 回包走：可读 / 键在值为空 / 无此键 / 读取失败，四态各说各的。
  const claim = (cardId: string, label: string, suffix = ""): { label: string; reason: string }[] => {
    const readout = readCardConfig(cardId, probe);
    return [{ label, reason: `${readout.detail}${suffix}` }];
  };
  // 只有 FIELD_FILLS 声明过的键才填值；没有就保持「未读到」，不按名字猜。
  // 4 个真字段（FIELD_FILLS 覆盖）同时带可编辑初值（editableField，同一道闸），
  // 供写侧开放编辑；骨架字段没有 edit，保持 disabled。
  const fillable = (key: string, label: string, kind: FieldKind = "input", editHint?: string): FieldSpec => {
    const filled = filledField(key, probe);
    if (filled === null) return noRead(key, label, kind);
    const editable = editableField(key, probe);
    const format = FIELD_FILLS[key]?.format;
    let edit: FieldEdit | undefined;
    if (editable !== null && format !== undefined) {
      if (format === "density") {
        edit = { initial: editable.value, control: "select", options: [...DENSITY_OPTIONS] };
      } else if (format === "mb") {
        edit = { initial: editable.value, control: "number", placeholder: "MB" };
      } else {
        edit = { initial: editable.value, control: "text" };
      }
    }
    return {
      key,
      label,
      kind,
      value: filled.value,
      options: kind === "select" ? [filled.value] : undefined,
      hint: editHint
        ? `取自 /api/config · ${filled.path} · ${editHint}`
        : `取自 /api/config · ${filled.path}`,
      real: true,
      edit,
    };
  };
  // 读取中不下「未读到」的结论：读口 8 秒才回来，先喊没读到就是假话。
  const runtimePending = runtime.phase === "loading";
  const sourcesPending = sources.phase === "loading";
  const runtimeValue = (value: string | undefined): string =>
    value ?? (runtimePending ? "读取中…" : "未读到");

  const runtimeFields: FieldSpec[] = [
    { key: "runtime-platform", label: "平台", kind: "input", value: runtimeValue(v.platform), hint: "来自运行时摘要", real: Boolean(v.platform) },
    { key: "runtime-version", label: "版本", kind: "input", value: runtimeValue(v.version), hint: v.version ? "取自运行时摘要" : "上游未给出可用版本", real: Boolean(v.version) },
    { key: "runtime-gateway", label: "网关状态", kind: "input", value: runtimeValue(v.gateway), real: Boolean(v.gateway) },
    { key: "runtime-status", label: "运行状态", kind: "input", value: runtimeValue(v.status), real: Boolean(v.status) },
    { key: "runtime-active", label: "活动员工", kind: "input", value: runtimeValue(v.active), hint: "当前活动员工数，缺值不补 0", real: Boolean(v.active) },
  ];

  const sourceFields: FieldSpec[] = SOURCE_ORDER.map((id) => {
    const row = sources.phase === "ready" ? sources.rows.find((entry) => entry.id === id) : undefined;
    return {
      key: `source-${id}`,
      label: SOURCE_NAMES[id]!,
      kind: "input",
      value: row ? `${row.port} · ${row.state}` : sourcesPending ? "读取中…" : "未读到",
      real: Boolean(row),
    };
  });

  return [
    {
      id: "runtime",
      label: "运行时",
      meta: "读取自运行时摘要",
      fields: runtimeFields,
      availability:
        runtime.phase === "unavailable"
          ? [{ label: "运行时摘要", reason: "本次未读到，不代表 0 或停止" }]
          : undefined,
      note:
        runtime.phase === "loading"
          ? "来源：运行时摘要；正在读取…"
          : runtime.collectedAt
            ? `采集于 ${runtime.collectedAt} · 来源：运行时摘要，缺值按缺口标注`
            : "来源：运行时摘要；本次未读到，缺值按缺口标注，不补 0、不估算",
    },
    {
      id: "schedule",
      label: "调度与并发",
      meta: "全局调度器",
      fields: [
        noRead("sched-concurrency", "最大并发运行", "input", "回包有 max_live_sessions 与 max_concurrent_sessions 两个候选，语义未对齐，不按名字填"),
        noRead("sched-timeout", "单次运行超时", "input", "候选键 agent.gateway_timeout（网关单轮）与 cron.script_timeout_seconds（脚本），不是同一件事"),
        noRead("sched-interval", "最小间隔", "input", "回包没有调度最小间隔键"),
        noRead("sched-miss", "错过触发策略", "select", "回包只有 cron.catch_up_missed（补跑开关），没有三选一策略"),
        noRead("sched-retry", "失败重试", "input", "回包有 agent.api_max_retries（接口重试）与 auxiliary.transient_retries（瞬时重试），不等于运行重试"),
      ],
      availability: claim("schedule", "调度字段与配置键的对应"),
      note: "仅展示：骨架字段未被上游配置键覆盖，本卡只上屏能对上的读数。",
    },
    {
      id: "retrieval",
      label: "知识检索",
      meta: "默认值，可按员工覆盖",
      fields: [
        noRead("ret-topk", "默认 Top-K", "input", "Hermes 配置回包没有检索默认值键"),
        noRead("ret-score", "最低相关度", "input", "同上：检索参数不在网关配置里，若由知识空间给出需另接读口"),
        noRead("ret-chunk", "切分长度", "input"),
        noRead("ret-overlap", "重叠", "input"),
        noRead("ret-cite", "强制带引用", "switch", "回包没有引用开关（compression.* 是上下文压缩，不是检索）"),
      ],
      availability: claim("retrieval", "检索默认值读口"),
      note: "仅展示：本环境配置里没有检索默认值这一段，不按默认值填充。",
    },
    {
      id: "models",
      label: "模型默认",
      meta: "按员工覆盖优先",
      fields: [
        fillable("model-text", "默认文本模型", "input", "直接填写模型名，保存后写回"),
        noRead("model-embed", "默认嵌入模型", "select", "回包没有嵌入模型键（auxiliary 下 vision / compression / approval / review 的 model 均为空）"),
        fillable("model-fallback", "回退链", "input", "多个模型用逗号分隔；清空后保存即清空回退链"),
        noRead("model-degrade", "自动降级并继续任务", "switch", "回包没有自动降级开关；fallback 段只有 min_switch_reset_seconds"),
      ],
      availability: [
        ...claim("models", "模型默认与回退链"),
        { label: "模型价目", reason: "价目当前不可读，不显示单价与额度" },
      ],
      note: "文本模型与回退链可编辑，保存写 /api/config；嵌入模型与价目无读口，仅展示。",
    },
    {
      id: "notify",
      label: "通知与界面",
      meta: "控制台",
      fields: [
        fillable("notify-density", "默认密度", "select"),
        noRead("notify-timefmt", "时间格式", "select", "回包只有 display.timestamps（是否显示时间戳），不是 12 / 24 小时制"),
        noRead("notify-sla", "审批超时提醒", "switch", "回包有 approvals.timeout（超时秒数），没有 SLA 一半提醒"),
        noRead("notify-digest", "每日摘要", "switch", "回包没有每日摘要键"),
      ],
      availability: claim("notify", "通知与界面默认值"),
      note: "默认密度可编辑，保存写 /api/config；其余键未对齐，仅展示。",
    },
    {
      id: "network",
      label: "网络与出站",
      meta: "门禁联动",
      fields: [
        noRead("net-egress", "出站模式", "select", "回包只有 proxy.enabled 与 security.website_blocklist.enabled 两个开关，没有三选一出站模式"),
        noRead("net-proxy", "代理", "input", "proxy 段有开关与端口，没有代理地址字段"),
        noRead("net-log", "记录全部出站请求", "switch", "回包没有出站请求日志开关"),
        noRead("net-window", "维护窗口", "input", "回包没有维护窗口字段"),
      ],
      availability: claim("network", "出站与代理"),
      note: "仅展示：代理与黑名单开关见卡内读数，骨架四字段均未被上游键覆盖。",
    },
    {
      id: "services",
      label: "服务与端口",
      meta: "2 秒连通探测",
      fields: sourceFields,
      availability:
        sources.phase === "unavailable"
          ? [{ label: "服务探测", reason: "本次未读到，不代表服务停止" }]
          : undefined,
      note:
        sourcesPending
          ? "来源：服务探测；正在读取…"
          : sources.phase === "ready"
            ? "来源：服务探测；浅探针非深健康检查，探测口径为 2 秒连通。"
            : "来源：服务探测；本次未读到，不补 0。",
    },
    {
      id: "keys",
      label: "密钥库",
      meta: "只写不读",
      // console-capabilities-gates 2.3：四行 kv 占位（已配置供应商 / 密钥库 /
      // 最近轮换 / 轮换周期）已删除，改由 ProviderKeyTable（供应商与默认项）
      // 与 ConfigGapNotes（密钥库元数据、轮换记录）分块说明缺哪个读口。
      fields: [],
      availability: [{ label: "供应商与密钥状态", reason: "密钥只写不读，本页不显示明文、长度或指纹" }],
      note: "密钥只写不读；任何「查看明文」的请求都会被拒绝，这是设计，不是权限不足。",
    },
    {
      id: "checkpoints",
      label: "检查点",
      meta: "每 2 小时自动",
      // 2.3：四行 kv 占位（保留数量 / 自动检查点 / 最近检查点 / 占用容量）已删除，
      // 策略值由 CheckpointTable 逐字段给出，快照清单由 ConfigGapNotes 声明缺读口。
      fields: [],
      availability: [{ label: "检查点列表与占用", reason: "检查点当前不可读，不显示快照数量、大小与耗时" }],
      note: "检查点不含会话与运行日志；上限类键经「存储与校验」卡写入。",
    },
    {
      id: "storage",
      label: "存储与校验",
      meta: "检查点占用",
      fields: [
        noRead("st-used", "当前占用", "input", "需要实时占用读口；配置回包只有上限与保留策略"),
        fillable("st-limit", "存储上限", "input", "只填数字，单位 MB"),
        noRead("st-verify", "最近校验", "select", "回包没有校验记录"),
        noRead("st-manual", "手动快照", "switch", "回包只有 checkpoints.enabled / auto_prune 策略，没有手动快照开关"),
      ],
      availability: claim("storage", "存储占用与校验"),
      note: "存储上限可编辑，保存写 /api/config；实时占用与校验仍无读口，仅展示。",
    },
    {
      id: "approval",
      label: "审批链",
      meta: "只读摘要",
      fields: [
        noRead("ap-chain", "默认审批链", "select", "回包只有 approvals.mode（smart），没有链路定义"),
        noRead("ap-lead", "直属上级 SLA", "input", "回包只有一个 approvals.timeout，不是两条 SLA"),
        noRead("ap-security", "安全复核 SLA", "input", "同上：复核链路与时长没有独立键"),
        noRead("ap-escalate", "超时自动升级", "switch", "回包没有超时升级键（unattended_mode=deny 是拒绝，不是升级）"),
      ],
      availability: claim("approval", "审批链与 SLA"),
      note: "仅展示：审批模式与超时见卡内读数，链路与双 SLA 未被上游键覆盖。",
    },
    {
      id: "rules",
      label: "自动通过规则",
      meta: "按优先级自上而下匹配",
      fields: [
        noRead("rule-small", "小额工具调用", "select", "回包没有按调用额度的自动通过规则"),
        noRead("rule-read", "只读知识检索", "select", "回包没有按工具类型的自动通过规则"),
        noRead("rule-send", "对外发送", "select", "回包没有对外发送规则（destructive_slash_confirm 只覆盖破坏性命令）"),
        noRead("rule-delete", "删除与覆盖", "select", "回包没有删除双人复核键"),
      ],
      availability: claim("rules", "自动通过规则与命中数"),
      note: "仅展示：命令白名单与确认开关见卡内读数，四条规则本身无键。",
    },
    {
      id: "hooks",
      label: "钩子",
      meta: "运行时钩子",
      fields: [
        noRead("hook-before", "运行前检查", "switch", "配置层 hooks 为空（真 0），运行时钩子列表无读口"),
        noRead("hook-step", "步骤写时间线", "switch", "同上：钩子配置为空，启停状态读不到"),
        noRead("hook-failure", "失败处置", "switch", "同上"),
        noRead("hook-approval", "审批后恢复", "switch", "同上"),
      ],
      availability: claim("hooks", "运行时钩子列表", "；上表为配置层读数，服务器侧钩子列表仍无读口。"),
      note: "仅展示：配置层钩子表为空（真 0，不是读不到），运行时列表未接入。",
    },
  ];
}