/* ------------------------------------------------------------------ *
 * 默认设置九张卡：把「配置值当前不可读」换成跟着 /api/config 回包走的
 * 四态声明（provided / nullish / absent / failed）。
 *
 * 背景（2026-12-04 夜班）：这九张卡原来一律写「配置值当前不可读」，
 * 而同一页的 ProviderKeyTable / CheckpointTable / ConfigGaps 都直读
 * `/api/config`（GET 200）。但骨架字段与配置键并非一一对应——
 * 例如「最大并发运行」对得上 max_live_sessions（16）也对得上
 * max_concurrent_sessions（键在、值为 null）。直接按名字填值就是换名假接，
 * 所以这里做两件事：
 *   1) 逐个候选键上屏真实路径与取值（可审计，键名不改写）；
 *   2) 只有语义确实一一对应的字段才填值（FIELD_FILLS），其余保留
 *      「未读到」并在字段提示里点名候选键与为何不填。
 *
 * 四态口径与 ConfigGaps 一致，失败与真空集永不共用一句话：
 *   loading / provided（至少一个键有值）/ nullish（键在、值为空）
 *   / absent（路径不存在）/ failed（请求失败）
 * ------------------------------------------------------------------ */

import { failureCopy } from "@/components/console/failureCopy";

export type ConfigPhase = "loading" | "ready" | "failed";

export interface ConfigProbe {
  phase: ConfigPhase;
  data: Record<string, unknown> | null;
  error: string | null;
}

export type PathState = "value" | "nullish" | "absent";

export interface CandidateSpec {
  /** 这个键自己的语义，不冒充骨架字段名。 */
  label: string;
  /** 点路径，例如 `checkpoints.max_total_size_mb`。 */
  path: string;
}

export interface CandidateRead extends CandidateSpec {
  state: PathState;
  /** 上屏值；alias 为回包里的原始键名。 */
  display: string;
}

/** 九张卡的候选键清单——每个路径都在 2026-12-04 的实机上核过存在性。 */
export const CARD_CANDIDATES: Record<string, CandidateSpec[]> = {
  schedule: [
    { label: "活跃会话上限", path: "max_live_sessions" },
    { label: "并发运行上限（未设置时为空）", path: "max_concurrent_sessions" },
    { label: "定时任务并行上限（未设置时为空）", path: "cron.max_parallel_jobs" },
    { label: "网关单轮超时", path: "agent.gateway_timeout" },
    { label: "脚本超时", path: "cron.script_timeout_seconds" },
    { label: "单次运行预算（未设置时为空）", path: "agent.run_budget_seconds" },
    { label: "错过触发补跑", path: "cron.catch_up_missed" },
    { label: "接口重试次数", path: "agent.api_max_retries" },
    { label: "瞬时重试次数", path: "auxiliary.transient_retries" },
  ],
  retrieval: [],
  models: [
    { label: "默认文本模型", path: "model" },
    { label: "回退供应商链", path: "fallback_providers" },
    { label: "模型上下文长度", path: "model_context_length" },
    { label: "压缩专用模型", path: "auxiliary.compression.model" },
    { label: "视觉专用模型", path: "auxiliary.vision.model" },
  ],
  notify: [
    { label: "紧凑显示", path: "display.compact" },
    { label: "显示时间戳", path: "display.timestamps" },
    { label: "记忆通知", path: "display.memory_notifications" },
    { label: "后台进程通知", path: "display.background_process_notifications" },
    { label: "定时任务投递通知", path: "cron.delivery.notify" },
    { label: "审批超时秒数", path: "approvals.timeout" },
  ],
  network: [
    { label: "出站代理开关", path: "proxy.enabled" },
    { label: "代理解析端口", path: "proxy.tunnel_port" },
    { label: "代理凭据来源", path: "proxy.credential_source" },
    { label: "网站黑名单开关", path: "security.website_blocklist.enabled" },
    { label: "强制 IPv4", path: "network.force_ipv4" },
    { label: "允许私网地址", path: "security.allow_private_urls" },
  ],
  storage: [
    { label: "检查点开关", path: "checkpoints.enabled" },
    { label: "检查点总占用上限", path: "checkpoints.max_total_size_mb" },
    { label: "单文件上限", path: "checkpoints.max_file_size_mb" },
    { label: "保留天数", path: "checkpoints.retention_days" },
    { label: "保留快照数", path: "checkpoints.max_snapshots" },
    { label: "自动清理", path: "checkpoints.auto_prune" },
    { label: "最小间隔小时", path: "checkpoints.min_interval_hours" },
  ],
  approval: [
    { label: "审批模式", path: "approvals.mode" },
    { label: "审批超时秒数", path: "approvals.timeout" },
    { label: "审批人", path: "approvals.approvers" },
    { label: "定时任务模式", path: "approvals.cron_mode" },
    { label: "无人值守模式", path: "approvals.unattended_mode" },
    { label: "连拒熔断阈值", path: "approvals.denial_breaker_threshold" },
    { label: "破坏性命令确认", path: "approvals.destructive_slash_confirm" },
  ],
  rules: [
    { label: "审批模式", path: "approvals.mode" },
    { label: "命令白名单", path: "command_allowlist" },
    { label: "MCP 重载确认", path: "approvals.mcp_reload_confirm" },
    { label: "破坏性命令确认", path: "approvals.destructive_slash_confirm" },
    { label: "智能审批策略", path: "approvals.smart_policy" },
  ],
  hooks: [
    { label: "配置层钩子表", path: "hooks" },
    { label: "钩子回调超时", path: "plugins.hook_callback_timeout" },
  ],
};

/** 语义一一对应、可以放心填进骨架字段的键。其余字段不填。 */
export const FIELD_FILLS: Record<string, { path: string; format: "text" | "list" | "density" | "mb" }> = {
  "model-text": { path: "model", format: "text" },
  "model-fallback": { path: "fallback_providers", format: "list" },
  "notify-density": { path: "display.compact", format: "density" },
  "st-limit": { path: "checkpoints.max_total_size_mb", format: "mb" },
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** 点路径取值：返回 `{found, value}`；`found` 区分「键在、值为空」与「没有这个键」。 */
export function readPath(config: Record<string, unknown>, path: string): { found: boolean; value: unknown } {
  const parts = path.split(".");
  let cursor: unknown = config;
  for (let index = 0; index < parts.length; index += 1) {
    const holder = record(cursor);
    if (holder === null || !Object.prototype.hasOwnProperty.call(holder, parts[index]!)) {
      return { found: false, value: undefined };
    }
    cursor = holder[parts[index]!];
  }
  return { found: true, value: cursor };
}

export function formatValue(value: unknown): string {
  if (value === null) return "键在，值为空";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim() === "" ? "键在，值为空串" : value.trim();
  if (Array.isArray(value)) return value.length === 0 ? "0 条（空）" : `${value.length} 项`;
  const holder = record(value);
  if (holder !== null) {
    const size = Object.keys(holder).length;
    return size === 0 ? "0 个键（空）" : `${size} 个键`;
  }
  return String(value);
}

export function readCandidate(config: Record<string, unknown>, spec: CandidateSpec): CandidateRead {
  const { found, value } = readPath(config, spec.path);
  if (!found) return { ...spec, state: "absent", display: "回包无此键" };
  const empty = value === null || (typeof value === "string" && value.trim() === "");
  return { ...spec, state: empty ? "nullish" : "value", display: formatValue(value) };
}

const SEGMENT_LABELS: Record<string, string> = {
  schedule: "调度",
  retrieval: "检索默认值",
  models: "模型默认",
  notify: "通知与界面",
  network: "网络与出站",
  storage: "存储",
  approval: "审批",
  rules: "自动通过规则",
  hooks: "钩子",
};

export type CardConfigState = "loading" | "failed" | "provided" | "nullish" | "absent";

export interface CardReadout {
  state: CardConfigState;
  rows: CandidateRead[];
  /** 一句话说清这张卡现在能说什么、不能说什么。 */
  detail: string;
}

export function readCardConfig(cardId: string, probe: ConfigProbe): CardReadout {
  const specs = CARD_CANDIDATES[cardId] ?? [];
  if (probe.phase === "loading") {
    return { state: "loading", rows: [], detail: "正在读取 /api/config…" };
  }
  if (probe.phase === "failed" || probe.data === null) {
    return {
      state: "failed",
      rows: [],
      detail: `这次没读到配置：${probe.error ?? failureCopy("read_failed").headline}。不写「无」，也不补 0。`,
    };
  }
  const rows = specs.map((spec) => readCandidate(probe.data!, spec));
  const values = rows.filter((row) => row.state === "value");
  if (specs.length === 0) {
    return {
      state: "absent",
      rows,
      detail: "Hermes /api/config 没有这一段（检索默认值不在网关配置里），不是读取失败。",
    };
  }
  if (values.length > 0) {
    const nullish = rows.filter((row) => row.state === "nullish").length;
    const absent = rows.filter((row) => row.state === "absent").length;
    return {
      state: "provided",
      rows,
      detail:
        `上游回包可读 ${values.length} 个相关键` +
        (nullish > 0 ? `，${nullish} 个键在但值为空` : "") +
        (absent > 0 ? `，${absent} 个键不在回包里` : "") +
        "；键名与骨架字段并非逐一对应，未对齐的字段不按名字填值。",
    };
  }
  if (rows.some((row) => row.state === "nullish")) {
    return {
      state: "nullish",
      rows,
      detail: "键在、值为空（不是读不到），骨架字段暂无可填真值。",
    };
  }
  return {
    state: "absent",
    rows,
    detail: failureCopy("bad_shape", { segment: SEGMENT_LABELS[cardId] ?? "这项配置", field: "配置值" }).headline,
  };
}

/**
 * 可编辑初值：与 filledField 同一道闸（键在、值非空才给），但返回**可编辑的
 * 原文**而非上屏格式化值——text 为原串、list 为逗号连接（空数组 = 空串）、
 * density 为 舒适/紧凑、mb 为纯数字（单位在字段 hint 里）。
 * 键不在或形状不符时返回 null，字段保持骨架化。
 */
export function editableField(fieldKey: string, probe: ConfigProbe): { value: string; path: string } | null {
  const fill = FIELD_FILLS[fieldKey];
  if (!fill || probe.phase !== "ready" || probe.data === null) return null;
  const { found, value } = readPath(probe.data, fill.path);
  if (!found || value === null) return null;
  if (fill.format === "list") {
    if (!Array.isArray(value)) return null;
    return { value: value.map((entry) => String(entry)).join(","), path: fill.path };
  }
  if (fill.format === "density") {
    if (typeof value !== "boolean") return null;
    return { value: value ? "紧凑" : "舒适", path: fill.path };
  }
  if (fill.format === "mb") {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return { value: String(value), path: fill.path };
  }
  if (typeof value === "number" && Number.isFinite(value)) return { value: String(value), path: fill.path };
  if (typeof value !== "string" || value.trim() === "") return null;
  return { value: value.trim(), path: fill.path };
}

/** 给骨架字段取值：只有 FIELD_FILLS 里声明的键才返回真值。 */
export function filledField(
  fieldKey: string,
  probe: ConfigProbe,
): { value: string; path: string } | null {
  const fill = FIELD_FILLS[fieldKey];
  if (!fill || probe.phase !== "ready" || probe.data === null) return null;
  const { found, value } = readPath(probe.data, fill.path);
  if (!found) return null;
  if (value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  if (fill.format === "list") {
    if (!Array.isArray(value)) return null;
    return { value: value.length === 0 ? "未配置（0 条）" : `${value.length} 项`, path: fill.path };
  }
  if (fill.format === "density") {
    if (typeof value !== "boolean") return null;
    return { value: value ? "紧凑" : "舒适", path: fill.path };
  }
  if (fill.format === "mb") {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return { value: `${value} MB`, path: fill.path };
  }
  return { value: formatValue(value), path: fill.path };
}
