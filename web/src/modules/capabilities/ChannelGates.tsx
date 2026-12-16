// 能力与接入 · 平台接入 —— 发送门 / 熔断 / 最近拦截三块的读数层
// （console-capabilities-gates 3.3）。
//
// 现状（勘查见 openspec/changes/console-capabilities-gates/evidence-survey.md）：
// `/api/messaging/{gate,status,queue,events}` 与 `/api/gateway{,/status}` 全 404，
// 网关运行摘要 `/api/hermes-summary` 只给 platforms 与 metrics_today。所以这三块
// 原本只能写「—」或一个恒为 0 的拦截数字，两者都无法被事实推翻，属于假绿。
//
// 本模块把三块都做成**声明式**且彼此独立可推翻：只要回包里出现对应段与字段，
// 该块声明消失、改出真值；另两块不受影响。声明只写事实与缺什么，不写「即将支持」。
//
// 候选字段名放在下面几张名单里。名单是「可能承载这块数据的字段」，不是服务端契约：
// 服务端真加了字段、但用了名单外的名字，块会继续判 missing 并列出它认识的名单，
// 让人能一眼看出「名字对不上」而不是「没数据」。

import { failureCopy } from "@/components/console/failureCopy";

export type GateGapState = "missing" | "zero" | "provided" | "failed";

export type GateGapRow = { label: string; value: string };

export type GateGap = {
  id: "send-gate" | "breaker" | "recent-blocks";
  title: string;
  state: GateGapState;
  /** 为什么现在读不到 / 或已读到什么（人话，不写承诺词）。 */
  detail: string;
  /** 需要的读口（路径原文）。 */
  port: string;
  /** 需要的字段形状。 */
  needs: string;
  rows: GateGapRow[];
};

const SUMMARY_PORT = "/api/hermes-summary 的 gateway 段";

const SEND_GATE_KEYS = ["send_gate", "sendGate", "outbound_gate", "outboundGate"];
const SEND_GATE_FIELDS = {
  passed: ["passed", "allowed", "permitted"],
  blocked: ["blocked", "intercepted", "denied"],
  timeout: ["timeout_fallback", "timeoutFallback", "timeouts", "timeouted"],
  override: ["admin_override_enabled", "adminOverrideEnabled", "override_enabled"],
};

const BREAKER_KEYS = ["circuit_breaker", "circuitBreaker", "breaker"];
const BREAKER_FIELDS = {
  state: ["state", "status"],
  openedAt: ["opened_at", "openedAt", "tripped_at", "trippedAt"],
  cooldown: ["cooldown_seconds", "cooldownSeconds", "cooldown"],
  triggers: ["triggers", "history", "events"],
};

const BLOCKS_KEYS = ["recent_blocks", "recentBlocks", "blocks", "intercepts"];

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function pickValue(row: Record<string, unknown>, names: string[]): { name: string; value: string } | null {
  for (const name of names) {
    const value = str(row[name]);
    if (value !== null) return { name, value };
  }
  return null;
}

function section(gateway: Record<string, unknown>, keys: string[]): { key: string; value: unknown } | null {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(gateway, key)) return { key, value: gateway[key] };
  }
  return null;
}

/** 发送门：放行 / 拦截 / 超时退回 / 管理员代发开关。 */
export function sendGateGap(gateway: Record<string, unknown> | null, failure: string | null): GateGap {
  const base: GateGap = {
    id: "send-gate",
    title: "发送门",
    state: "missing",
    detail: "",
    port: `${SUMMARY_PORT}没有发送门计数；/api/messaging/gate、/api/gateway 均 404，没有独立的发送门读口。`,
    needs: "send_gate：passed（放行）、blocked（拦截）、timeout_fallback（超时退回）、admin_override_enabled（管理员代发开关）。",
    rows: [],
  };
  if (failure !== null) {
    return { ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的计数，也不把缺数补成 0。` };
  }
  if (gateway === null) {
    return { ...base, state: "missing", detail: "网关摘要还没读回来，发送门计数无从判断，先把缺口说清。" };
  }
  const found = section(gateway, SEND_GATE_KEYS);
  if (found === null) {
    return { ...base, detail: "网关摘要里没有 send_gate 这一段，所以拿不到放行与拦截计数：它既不能读成「没有拦截」，也不能读成一个恒为 0 的数字。" };
  }
  const row = record(found.value);
  const rows: GateGapRow[] = [];
  const missing: string[] = [];
  const pairs: [keyof typeof SEND_GATE_FIELDS, string][] = [
    ["passed", "放行"],
    ["blocked", "拦截"],
    ["timeout", "超时退回"],
    ["override", "管理员代发"],
  ];
  for (const [key, label] of pairs) {
    const hit = pickValue(row, SEND_GATE_FIELDS[key]);
    if (hit === null) missing.push(label);
    else rows.push({ label, value: hit.value });
  }
  if (rows.length === 0) {
    return {
      ...base,
      detail: `回包里有 ${found.key} 段，但没有 ${Object.values(SEND_GATE_FIELDS).flat().join(" / ")} 这些字段，形状对不上，不猜。`,
    };
  }
  return {
    ...base,
    state: "provided",
    detail: `已按回包的 ${found.key} 段出真值（共 ${rows.length} 项）${missing.length > 0 ? `；未提供的字段：${missing.join("、")}` : ""}。`,
    rows,
  };
}

/** 熔断：状态 / 触发时刻 / 冷却 / 触发史。 */
export function breakerGap(gateway: Record<string, unknown> | null, failure: string | null): GateGap {
  const base: GateGap = {
    id: "breaker",
    title: "熔断",
    state: "missing",
    detail: "",
    port: `${SUMMARY_PORT}没有熔断状态；/api/messaging/status、/api/gateway/status 均 404，没有熔断读口。`,
    needs: "circuit_breaker：state（状态）、opened_at（触发时刻）、cooldown_seconds（冷却）、triggers[]（触发史）。",
    rows: [],
  };
  if (failure !== null) {
    return { ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的状态，也不把缺数补成 0。` };
  }
  if (gateway === null) {
    return { ...base, state: "missing", detail: "网关摘要还没读回来，熔断状态无从判断，先把缺口说清。" };
  }
  const found = section(gateway, BREAKER_KEYS);
  if (found === null) {
    return { ...base, detail: "网关摘要里没有 circuit_breaker 这一段，所以拿不到熔断状态与触发史：它既不能读成「未触发」，也不能读成一个恒定的正常态。" };
  }
  const row = record(found.value);
  const rows: GateGapRow[] = [];
  const state = pickValue(row, BREAKER_FIELDS.state);
  const openedAt = pickValue(row, BREAKER_FIELDS.openedAt);
  const cooldown = pickValue(row, BREAKER_FIELDS.cooldown);
  if (state) rows.push({ label: "状态", value: state.value });
  if (openedAt) rows.push({ label: "触发时刻", value: openedAt.value });
  if (cooldown) rows.push({ label: "冷却", value: `${cooldown.value} 秒` });
  const triggers = BREAKER_FIELDS.triggers.map((name) => row[name]).find((value) => Array.isArray(value));
  if (Array.isArray(triggers)) rows.push({ label: "触发史", value: `${triggers.length} 条` });
  if (rows.length === 0) {
    return {
      ...base,
      detail: `回包里有 ${found.key} 段，但没有 ${Object.values(BREAKER_FIELDS).flat().join(" / ")} 这些字段，形状对不上，不猜。`,
    };
  }
  return { ...base, state: "provided", detail: `已按回包的 ${found.key} 段出真值。`, rows };
}

export type BlockRow = {
  at: string;
  employee: string;
  action: string;
  target: string;
  reason: string;
  result: string;
};

/** 最近拦截明细：逐条 时间 / 员工 / 动作 / 对象 / 原因 / 结果。 */
export function recentBlocksGap(
  gateway: Record<string, unknown> | null,
  failure: string | null,
): { gap: GateGap; rows: BlockRow[] } {
  const base: GateGap = {
    id: "recent-blocks",
    title: "最近拦截明细",
    state: "missing",
    detail: "",
    port: `${SUMMARY_PORT}没有拦截台账；/api/messaging/events、/api/messaging/queue 均 404，没有拦截事件读口。`,
    needs: "recent_blocks[]：at（时刻）、employee（员工）、action（动作）、target（对象）、reason（原因）、result（结果）。",
    rows: [],
  };
  const done = (gap: GateGap): { gap: GateGap; rows: BlockRow[] } => ({ gap, rows: [] });
  if (failure !== null) {
    return done({ ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的计数，也不把缺数补成 0。` });
  }
  if (gateway === null) {
    return done({ ...base, state: "missing", detail: "网关摘要还没读回来，拦截台账无从判断，先把缺口说清。" });
  }
  const found = section(gateway, BLOCKS_KEYS);
  if (found === null) {
    return done({
      ...base,
      detail: "网关摘要里没有 recent_blocks 这一段，所以拿不到拦截台账：这既不能读成「没有拦截」，也不能读成一个恒为 0 的数字。",
    });
  }
  if (!Array.isArray(found.value)) {
    return done({
      ...base,
      detail: `回包里有 ${found.key}，但不是数组，形状对不上，不猜。`,
    });
  }
  if (found.value.length === 0) {
    return done({
      ...base,
      state: "zero",
      detail: `回包里的 ${found.key} 是空数组：这个窗口内没有拦截记录（真 0），不是读不到。`,
    });
  }
  const rows: BlockRow[] = found.value.slice(0, 50).map((item) => {
    const row = record(item);
    return {
      at: str(row.at) ?? str(row.occurred_at) ?? str(row.occurredAt) ?? "",
      employee: str(row.employee) ?? str(row.employeeId) ?? str(row.employee_id) ?? "",
      action: str(row.action) ?? "",
      target: str(row.target) ?? str(resourceOf(row)) ?? "",
      reason: str(row.reason) ?? str(row.message) ?? "",
      result: str(row.result) ?? str(row.outcome) ?? "",
    };
  });
  return {
    gap: { ...base, state: "provided", detail: `已按回包的 ${found.key} 出真值（共 ${found.value.length} 条${found.value.length > 50 ? "，本页只列前 50 条" : ""}）。` },
    rows,
  };
}

function resourceOf(row: Record<string, unknown>): unknown {
  const resource = record(row.resource);
  return resource.id ?? resource.name;
}

/** 三块一次性派生（各自独立：只给其中一块的数据，另两块仍判 missing）。 */
export function gateGaps(
  gateway: Record<string, unknown> | null,
  failure: string | null,
): { sendGate: GateGap; breaker: GateGap; recentBlocks: GateGap; blocks: BlockRow[] } {
  const recent = recentBlocksGap(gateway, failure);
  return {
    sendGate: sendGateGap(gateway, failure),
    breaker: breakerGap(gateway, failure),
    recentBlocks: recent.gap,
    blocks: recent.rows,
  };
}

const STATE_TAG: Record<GateGapState, string> = {
  missing: "未接入",
  zero: "无（真 0）",
  provided: "已接入",
  failed: failureCopy("label").headline,
};

/** 一块声明（发送门 / 熔断共用；最近拦截用它出声明行，真值行由表格渲染）。 */
export function GateGapNote({ gap, testid }: { gap: GateGap; testid: string }) {
  return (
    <div className="cap-gap" data-testid={testid} data-state={gap.state}>
      <p className="cap-para" data-testid={`${testid}-detail`}>
        <span className="cap-mono cap-mut" data-testid={`${testid}-tag`}>
          {STATE_TAG[gap.state]}
        </span>
        {gap.state === "provided" ? "" : "：本环境无法读取这一块。"}
        {gap.detail}
      </p>
      {gap.state === "provided" ? null : (
        <>
          <p className="cap-para cap-mut" data-testid={`${testid}-port`}>
            缺的读口：{gap.port}
          </p>
          <p className="cap-para cap-mut" data-testid={`${testid}-needs`}>
            需要的字段形状：{gap.needs}
          </p>
        </>
      )}
    </div>
  );
}

/** 已读到真值时的 kv 行（发送门 / 熔断）。 */
export function GateRows({ gap, testid }: { gap: GateGap; testid: string }) {
  if (gap.state !== "provided") return null;
  return (
    <table className="cap-t" data-testid={`${testid}-table`}>
      <tbody>
        {gap.rows.map((row, index) => (
          <tr key={`${gap.id}-${index}`} data-testid={`${testid}-row-${index}`}>
            <th scope="row">{row.label}</th>
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
