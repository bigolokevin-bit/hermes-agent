/**
 * 员工详情「配置」左栏第 10 节：通信桥（按员工绑定，可读写）。
 *
 * 用户拍板：每个员工是独立 Agent，飞书 / 企微应用各绑各的。这一节从只读升级为
 * 可编辑，写口只有 `PUT /api/messaging/platforms/{id}`，**profile 只走 body**：
 * 9122 的控制台代理会摘掉非法/不存在的 `?profile=` 并静默落 default（survey §6），
 * 所以写前用 `GET /api/profiles` 校验 slug、写后重读目标与 default 两份回包，
 * 不把「configured=true」当成「已绑定」，更不把提交 200 当成「保存成功」。
 *
 * 两条读口硬判据见 `commBridge.ts` 文件头；写口键表与提交体见 `commBridgeWrite.ts`。
 *
 * 保存凭据后的闭环状态机：先 `POST …/verify` 判凭据本身是否被对方接受，
 * accepted 再 `POST …/reconnect` 让网关用新凭据重建适配器；reconnected 才允许
 * 「连接已验证」。verify 口缺席（后端未上线 / 404）时回退旧的 /test 自测行为，
 * 不报错。「重新校验」按钮走同一状态机；本机没有保存记录时绝不调 reconnect。
 */
import { useEffect, useRef, useState } from "react";

import { Badge, Button, Card, CardContent } from "@nous-research/ui";
import { failureCopy } from "@/components/console/failureCopy";
import { Pill } from "@/components/console/Pill";
import { RequestIdCopy } from "@/components/RequestIdCopy";
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { csrfWriteHeaders, NOT_LOGGED_IN_COPY } from "@/lib/csrf";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import {
  authPostureCopy,
  bridgeFlagText,
  bridgeRowsOf,
  bridgeStateLabel,
  catalogFingerprint,
  connectProbeOf,
  connectedSince,
  effectiveCredentialFacts,
  hasAnyBridgeConfig,
  reconnectResultOf,
  sameCatalogFingerprint,
  verifyResultOf,
  type BridgeConnectProbe,
  type BridgeReconnectResult,
  type BridgeRow,
  type BridgeVerifyResult,
  type EffectiveCredentialFacts,
} from "@/modules/employee-detail/commBridge";
import {
  BRIDGE_PLATFORM_SPECS,
  bridgePutInit,
  bridgeWriteUrl,
  bridgeAuditOf,
  bridgeWriteVerified,
  type BridgeAudit,
  buildBridgeUnbind,
  buildBridgeUpdate,
  draftForRow,
  fieldLabel,
  intentOf,
  verifyBridgeReadback,
  type BridgeDraft,
  type BridgePlatformSpec,
  type BridgeUpdate,
} from "@/modules/employee-detail/commBridgeWrite";
import {
  failureLine,
  NoWriteSessionError,
  writeFailure,
} from "@/modules/employee-detail/employeeEdits";

type BridgeState =
  | { k: "loading" }
  /** 员工 id 映射不出合法 profile 名（连请求都不该发）。 */
  | { k: "no-slug" }
  | { k: "failed"; requestId: string | null }
  /** 目标 profile 与 default 回包逐字相同：读到的可能不是这位员工的档。 */
  | { k: "unconfirmed" }
  | { k: "ready"; rows: BridgeRow[]; defaultRows: BridgeRow[] };

/** 一张平台卡的写状态。 */
type WritePhase =
  | { k: "idle" }
  | { k: "saving" }
  | { k: "missing"; labels: string[] }
  | { k: "unknownProfile" }
  | { k: "failed"; text: string; requestId: string | null }
  /** 只保存了开关，没有提交凭据：不冒充「凭据已生效」。 */
  | { k: "savedOnly"; row: BridgeRow | null; audit: BridgeAudit | null }
  /** 连接已验证：reconnect 回报重连成功，或（旧路径）平台在保存后重新报状态且自测 passed。 */
  | { k: "verified"; row: BridgeRow | null; posture: string | null; verifiedAt: string }
  /** 服务端自测明确失败（verify 口缺席的旧路径才会走到）。 */
  | { k: "rejected"; row: BridgeRow | null; probe: BridgeConnectProbe }
  /** verify 判凭据本身被拒：红色 + 上游码 + 原文，绝不写「已保存 / 已生效 / 已验证」。 */
  | { k: "verifyRejected"; row: BridgeRow | null; code: number | null; message: string | null }
  /** verify 回报该平台没有可用凭据：如实说明，不许说成功。 */
  | { k: "verifyNoCredentials"; row: BridgeRow | null; message: string | null }
  /** verify 回报该平台不支持自动校验：如实说明，不许说成功。 */
  | { k: "verifyUnsupported"; row: BridgeRow | null; message: string | null }
  /** verify 通过了（凭据有效），但 reconnect 没能重建连接：黄色 + 终端命令兜底。 */
  | { k: "reconnectFailed"; row: BridgeRow | null; message: string | null }
  /**
   * 已落盘，但连接未确认。
   *
   * 三个维度分开说，不许混：凭据是否被对方接受（verifyAccepted）、适配器是否在跑
   * （本态即未确认）、凭据何时保存（`edcfg-bridge-at` 行的本机保存时间）。
   * verify 口缺席时保持旧行为（「已保存但连接未确认」+ 重启命令）。
   */
  | { k: "savedUnverified"; row: BridgeRow | null; probe: BridgeConnectProbe | null; verifyAccepted: boolean }
  | { k: "unbound"; row: BridgeRow | null }
  | { k: "notApplied"; issues: string[]; row: BridgeRow | null }
  | { k: "upstreamError"; row: BridgeRow }
  | { k: "readbackUnconfirmed" };

/**
 * 本机记录的「上次凭据提交时刻」（localStorage，按 profile + 平台分开）。
 *
 * 上游 GET 里的 `updated_at` 是平台状态变化时间，不是凭据落盘时间；写口也不回时间戳，
 * 所以「更新于是什么时候」只能由本机保存时记下来。取不到就如实写「未上报」。
 */
const SAVED_AT_PREFIX = "sekoi.commbridge.savedAt";

function savedAtKey(slug: string, platformId: string): string {
  return `${SAVED_AT_PREFIX}.${slug}.${platformId}`;
}

function readSavedAt(slug: string, platformId: string): string | null {
  try {
    const raw = window.localStorage.getItem(savedAtKey(slug, platformId));
    if (!raw) return null;
    return Number.isNaN(new Date(raw).getTime()) ? null : raw;
  } catch {
    return null;
  }
}

function writeSavedAt(slug: string, platformId: string, iso: string): void {
  try {
    window.localStorage.setItem(savedAtKey(slug, platformId), iso);
  } catch {
    // 无痕模式 / 禁用存储：时间显示退化为「未上报」，不影响保存本身。
  }
}

/** ISO → 北京时间到分；非法/缺失写「未上报时刻」，不拿页面时钟顶替。 */
function beijingMinute(value: string | null): string {
  if (!value) return "未上报时刻";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未上报时刻";
  const t = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

/** 工程语言（profile 名、接口路径）只进 `title`；屏上文案只说事实。 */
function effectiveCredentialCopy(
  facts: EffectiveCredentialFacts,
  slug: string,
): { text: string; title: string } {
  if (facts.k === "own") {
    return {
      text: "本员工已单独绑定，运行使用本员工凭据",
      title: `本员工 profile=${slug} 的 ${facts.platformNames.join(" / ")} 已 enabled 且 configured；运行时使用本员工 profile 的凭据。`,
    };
  }
  if (facts.k === "inherited") {
    return {
      text: `本员工未单独绑定；系统默认配置已启用（更新于 ${beijingMinute(facts.defaultUpdatedAt)}），运行时会使用默认凭据`,
      // 「继承」不是「绑定」：title 里点明这是 profile 级继承。
      title: `本员工 profile=${slug} 自身没有 enabled 且 configured 的通信桥配置；运行时使用系统默认 profile（profile=default）的 ${facts.platformNames.join(" / ")} 配置。这是 profile 级继承，不是本员工的绑定。`,
    };
  }
  return {
    text: "本员工与系统默认都没有配置通信桥",
    title: `本员工 profile=${slug} 与系统默认 profile 都没有 enabled 且 configured 的通信桥配置。`,
  };
}

function EffectiveCredentialNote({
  facts,
  slug,
}: {
  facts: EffectiveCredentialFacts;
  slug: string;
}) {
  const copy = effectiveCredentialCopy(facts, slug);
  return (
    <p className="px-4 pt-3 text-xs text-white/65" data-testid="edcfg-bridge-effective" title={copy.title}>
      <span className="text-white/45">实际生效凭据：</span>
      {copy.text}
    </p>
  );
}

/** 白名单键 = 各平台的「允许使用的人员」（飞书 `FEISHU_ALLOWED_USERS` 等）。 */
function allowlistKeyOf(spec: BridgePlatformSpec): string | null {
  return spec.fields.find((field) => field.key.endsWith("_ALLOWED_USERS"))?.key ?? null;
}

/**
 * 白名单口径说明。
 *
 * 由来（2026-12-03 实测）：网关授权层 `gateway/authz_mixin.py` 的
 * `_is_user_authorized` 比对的是**平台 user_id**，不是 open_id；白名单只写了
 * `ou_…` 时所有私聊被 `Unauthorized user (ignored)` 静默丢弃，用户连发三条
 * 都「没回」，而页面上看不出任何异常。
 *
 * 这段说明对**所有平台是同一套授权逻辑**，所以只渲染一次（放在平台卡列表之上），
 * 并且只在确实存在白名单键时才出现；文案按 spec 派生平台名与键名，不硬编码。
 * testid 固定一个，不要按平台复制成两份（重复 testid 会让测试取第一个就算过）。
 */
function AllowlistHint() {
  const withAllowlist = BRIDGE_PLATFORM_SPECS.map((spec) => ({
    spec,
    key: allowlistKeyOf(spec),
  })).filter((entry): entry is { spec: BridgePlatformSpec; key: string } => entry.key !== null);
  if (withAllowlist.length === 0) return null;
  const keys = withAllowlist.map((entry) => entry.key).join(" / ");
  const names = withAllowlist.map((entry) => entry.spec.name).join("、");
  return (
    <p
      className="min-w-0 break-words px-4 pt-2 text-[11px] leading-relaxed text-white/55"
      data-testid="edcfg-bridge-allowlist-hint"
    >
      <span className="text-white/45">白名单口径：</span>
      <span className="break-all font-mono">{keys}</span>
      （{names}的「允许使用的人员」）比对的是平台 user_id（8 位十六进制那种形制），只写 open_id（ou_…）不够。
      不知道 user_id 时：先让本人私聊一次，被拦会在{" "}
      <span className="break-all font-mono">~/.hermes/logs/gateway.log</span> 打出{" "}
      <span className="break-all font-mono">unrecognized … (&lt;user_id&gt;)</span>
      ，把括号里那串加进白名单。或在员工档案的{" "}
      <span className="break-all font-mono">gateway.unauthorized_dm_behavior</span> 设为{" "}
      <span className="break-all font-mono">pair</span>
      ，陌生人首次私聊会收到配对码，终端执行{" "}
      <span className="break-all font-mono">hermes pairing approve</span> 一次即永久放行。
    </p>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `GET /api/profiles` 里的 profile 名；形状不对就当空集（写前校验会据此拒绝）。 */
function profileNamesOf(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.profiles)) return [];
  return body.profiles
    .filter(isRecord)
    .map((row) => (typeof row.name === "string" ? row.name.trim() : ""))
    .filter((name) => name !== "");
}

/**
 * 保存失败的一句话：与员工详情其它写口同一套投影（`writeFailure` / `failureLine`），
 * 写口未接（405）时先说清「已降级为只读」，再把上游 `code · message` 原样附上——
 * 不把 `first console is read-only; only GET/HEAD allowed` 这类英文原文单独甩给用户，
 * 也不给写操作造「成功」。
 */
function writeErrorInfo(err: unknown): { text: string; requestId: string | null } {
  if (err instanceof NoWriteSessionError) {
    return { text: err.message, requestId: null };
  }
  const f = writeFailure(err);
  const prefix = f.readOnly ? "写口未接，已降级为只读。" : "";
  return { text: `${prefix}${failureLine(f)}`, requestId: f.requestId };
}

/** 读回行里的「实际状态」：屏上用中文短标，原始 state 只进 title。 */
function readbackLine(
  spec: BridgePlatformSpec,
  row: BridgeRow | null,
): { text: string; title: string } {
  if (!row) {
    return { text: "读回里没有这个平台", title: `平台 ${spec.id} 未出现在重读回包里。` };
  }
  const label = bridgeStateLabel(row);
  const setLabels = row.setKeys.map((key) => fieldLabel(spec, key));
  return {
    text: `实际状态：${label.text}；已设置：${setLabels.length > 0 ? setLabels.join(" · ") : "无"}`,
    title: `原始 state=${row.stateRaw ?? "未上报"}；enabled=${row.enabled === null ? "未上报" : String(row.enabled)}；configured=${row.configured === null ? "未上报" : String(row.configured)}；is_set 键：${row.setKeys.join(", ") || "无"}。`,
  };
}

/** 自测失败的「一句话原因」；原始 state / message 只进脚注。 */
function rejectionReason(probe: BridgeConnectProbe): string {
  switch (probe.state) {
    case "not_configured":
      return "必填凭据没有配齐";
    case "disabled":
      return "该渠道没有启用";
    case "gateway_stopped":
      return "网关没有运行";
    case "startup_failed":
      return "适配器启动失败，凭据多半被拒绝";
    case "fatal":
      return "适配器报致命错误";
    case "pending_restart":
      return "改动还没有被网关加载";
    default:
      return "服务端自测没有通过";
  }
}

function UpstreamErrorNote({ spec, row }: { spec: BridgePlatformSpec; row: BridgeRow }) {
  if (!row.errorCode && !row.errorMessage) return null;
  return (
    <p
      className="text-[11px] text-rose-300"
      data-testid={`edcfg-bridge-upstream-${spec.id}`}
      title={`平台 ${spec.id} 的上游 error_code=${row.errorCode ?? "未上报"}；error_message=${row.errorMessage ?? "未上报"}。同一应用被另一个 Agent 占用时，这里会亮。`}
    >
      上游报错：{row.errorCode ?? "未给出错误码"}
      {row.errorMessage ? `（${row.errorMessage}）` : ""}
    </p>
  );
}

/** 一张平台卡：启用开关 + 必填键 + 高级折叠 + 保存/解绑。 */
function BridgePlatformCard({
  spec,
  row,
  slug,
}: {
  spec: BridgePlatformSpec;
  row: BridgeRow | null;
  slug: string;
}) {
  const [liveRow, setLiveRow] = useState<BridgeRow | null>(row);
  const [draft, setDraft] = useState<BridgeDraft>(() => draftForRow(spec, row));
  const [phase, setPhase] = useState<WritePhase>({ k: "idle" });
  const [confirmingUnbind, setConfirmingUnbind] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(() => readSavedAt(slug, spec.id));
  // 幂等键序号：ref 自增，避免在渲染期调 Date.now()（react-hooks/purity）。
  const writeSeq = useRef(0);

  /** 写门 init：拿不到 CSRF 就返回 null——调用方必须零请求并提示登录。 */
  function gateInit(update: BridgeUpdate) {
    const csrf = csrfWriteHeaders();
    if (!csrf) return null;
    writeSeq.current += 1;
    return bridgePutInit(slug, update, { csrf, seq: writeSeq.current });
  }

  const saving = phase.k === "saving";
  const setKeys = liveRow?.setKeys ?? [];
  const setEnabled = (enabled: boolean) => setDraft((prev) => ({ ...prev, enabled }));
  const setValue = (key: string, value: string) =>
    setDraft((prev) => ({ ...prev, values: { ...prev.values, [key]: value } }));
  const setClear = (key: string, cleared: boolean) =>
    setDraft((prev) => ({ ...prev, clear: { ...prev.clear, [key]: cleared } }));

  /** ① 写前校验：slug 必须真实存在于 `GET /api/profiles`。 */
  async function profileExists(): Promise<boolean> {
    const body = await fetchJSON<unknown>("/api/profiles");
    return profileNamesOf(body).includes(slug);
  }

  /**
   * ② 连通性自测：`POST /api/messaging/platforms/{id}/test?profile=`（只认 query）。
   *
   * 这个口读的是运行中网关的 state，不会拿新凭据去拨号：平台在本次保存之后没重新报过
   * 状态时，即便自测 ok 也只能算「旧连接还在」，不能算「新凭据已验证」。
   */
  async function probeConnection(
    row: BridgeRow | null,
    savedAtIso: string,
  ): Promise<WritePhase> {
    let body: unknown;
    try {
      body = await fetchJSON<unknown>(
        `/api/messaging/platforms/${encodeURIComponent(spec.id)}/test?profile=${encodeURIComponent(slug)}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      );
    } catch {
      return { k: "savedUnverified", row, probe: null, verifyAccepted: false };
    }
    const probe = connectProbeOf(body);
    if (!probe) return { k: "savedUnverified", row, probe: null, verifyAccepted: false };
    if (!probe.ok) return { k: "rejected", row, probe };
    const savedAtMs = new Date(savedAtIso).getTime();
    if (row && Number.isFinite(savedAtMs) && connectedSince(row, savedAtMs)) {
      return { k: "verified", row, posture: probe.authPosture, verifiedAt: new Date().toISOString() };
    }
    return { k: "savedUnverified", row, probe, verifyAccepted: false };
  }

  /** 凭据校验口（车道 A 新增）；404 / 坏形一律按「不可用」回退，不当任何一态。 */
  async function callVerify(): Promise<BridgeVerifyResult | null> {
    try {
      const body = await fetchJSON<unknown>(
        `/api/messaging/platforms/${encodeURIComponent(spec.id)}/verify?profile=${encodeURIComponent(slug)}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      );
      return verifyResultOf(body);
    } catch {
      return null;
    }
  }

  /** 重连口（车道 A 新增）；失败/缺席一律回退到「连接未确认」，不许猜成成功。 */
  async function callReconnect(): Promise<BridgeReconnectResult | null> {
    try {
      const body = await fetchJSON<unknown>(
        `/api/messaging/platforms/${encodeURIComponent(spec.id)}/reconnect?profile=${encodeURIComponent(slug)}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      );
      return reconnectResultOf(body);
    } catch {
      return null;
    }
  }

  /**
   * 保存后的真校验状态机：verify 判凭据本身 → accepted 才 reconnect 判适配器。
   *
   * - `rejected` ⇒ 红色被拒（带上游码），**不写**「已保存 / 已生效 / 已验证」；
   * - `no_credentials` / `unsupported` ⇒ 如实说明，不许说成功；
   * - `accepted` 且 `mayReconnect` ⇒ reconnect：reconnected 绿、failed 黄 + 兜底命令；
   * - verify 口缺席（404/坏形）⇒ 保持现状行为（旧 /test 自测 + 重启命令），不报错；
   * - 本机没有保存记录（`savedAtIso=null`）⇒ 永不调 reconnect。
   */
  async function verifyThenReconnect(
    row: BridgeRow | null,
    savedAtIso: string | null,
    mayReconnect: boolean,
  ): Promise<WritePhase> {
    const verdict = await callVerify();
    if (verdict) {
      if (verdict.state === "rejected") {
        return { k: "verifyRejected", row, code: verdict.code, message: verdict.message };
      }
      if (verdict.state === "no_credentials") {
        return { k: "verifyNoCredentials", row, message: verdict.message };
      }
      if (verdict.state === "unsupported") {
        return { k: "verifyUnsupported", row, message: verdict.message };
      }
      // accepted 但 ok/checked 不齐 ⇒ 结论不可信，只说未确认。
      if (!(verdict.ok && verdict.checked)) {
        return { k: "savedUnverified", row, probe: null, verifyAccepted: false };
      }
      if (!mayReconnect || !savedAtIso) {
        return { k: "savedUnverified", row, probe: null, verifyAccepted: true };
      }
      const reconnect = await callReconnect();
      if (reconnect && reconnect.ok && (reconnect.state === "reconnected" || reconnect.state === "connected")) {
        return { k: "verified", row, posture: null, verifiedAt: new Date().toISOString() };
      }
      if (reconnect && reconnect.state === "failed") {
        return { k: "reconnectFailed", row, message: reconnect.message };
      }
      // reconnect 口缺席 / unsupported / 结果不明 ⇒ 凭据维度已确认，连接维度未确认。
      return { k: "savedUnverified", row, probe: null, verifyAccepted: true };
    }
    // verify 不可用：有本机保存记录才走旧自测路径（保持现状），否则只报未确认。
    if (savedAtIso) return await probeConnection(row, savedAtIso);
    return { k: "savedUnverified", row, probe: null, verifyAccepted: false };
  }

  /**
   * 挂载时若本机有保存记录，就按记录核一次（verify 只读判凭据，不触发 reconnect）：
   * 重启网关后刷新页面即可看到真实结论，不用每个人都去点按钮。
   */
  useEffect(() => {
    if (!savedAt || !row) return;
    let cancelled = false;
    void (async () => {
      const next = await verifyThenReconnect(row, savedAt, false);
      if (!cancelled) setPhase(next);
    })();
    return () => {
      cancelled = true;
    };
    // 只在挂载时按本机保存记录核一次；后续由保存/重新校验驱动。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** ③ 保存后必重读（目标 + default），重跑身份判定与意图比对，再做连通性自测。 */
  async function readBack(
    update: BridgeUpdate,
    submittedAt: string,
    action: "save" | "unbind",
    audit: BridgeAudit | null,
  ) {
    let mineBody: unknown;
    let baseBody: unknown;
    try {
      [mineBody, baseBody] = await Promise.all([
        fetchJSON<unknown>(`/api/messaging/platforms?profile=${encodeURIComponent(slug)}`),
        fetchJSON<unknown>("/api/messaging/platforms?profile=default"),
      ]);
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({
        k: "failed",
        text: `已提交，但重读失败，无法确认是否写入：${e.text}`,
        requestId: e.requestId,
      });
      return;
    }
    if (sameCatalogFingerprint(catalogFingerprint(mineBody), catalogFingerprint(baseBody))) {
      // 读回内容与 default 逐字相同 ⇒ 不能拿它当这位员工的落点。
      setPhase({ k: "readbackUnconfirmed" });
      return;
    }
    const mine = bridgeRowsOf(mineBody).find((candidate) => candidate.id === spec.id) ?? null;
    setLiveRow(mine);
    setDraft(draftForRow(spec, mine));
    const issues = verifyBridgeReadback(spec, intentOf(update), mine);
    if (issues.length > 0) {
      setPhase({ k: "notApplied", issues, row: mine });
      return;
    }
    if (action === "unbind") {
      setSavedAt(submittedAt);
      writeSavedAt(slug, spec.id, submittedAt);
      setPhase({ k: "unbound", row: mine });
      return;
    }
    if (mine && mine.errorCode && mine.errorMessage) {
      setPhase({ k: "upstreamError", row: mine });
      return;
    }
    // 只有真的提交/清除了凭据，才刷新「凭据更新于」；只改开关不冒充凭据时间。
    const credentialsChanged =
      intentOf(update).envKeys.length > 0 || update.clear_env.length > 0;
    if (!credentialsChanged) {
      setPhase({ k: "savedOnly", row: mine, audit });
      return;
    }
    setSavedAt(submittedAt);
    writeSavedAt(slug, spec.id, submittedAt);
    setPhase(await verifyThenReconnect(mine, submittedAt, true));
  }

  async function submit() {
    if (saving) return;
    const update = buildBridgeUpdate(spec, draft, setKeys);
    if (update.missing.length > 0) {
      setPhase({ k: "missing", labels: update.missing.map((field) => field.label) });
      return;
    }
    setPhase({ k: "saving" });
    let exists = false;
    try {
      exists = await profileExists();
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({
        k: "failed",
        text: `无法确认这位员工的运行时档案，已停止提交：${e.text}`,
        requestId: e.requestId,
      });
      return;
    }
    if (!exists) {
      setPhase({ k: "unknownProfile" });
      return;
    }
    const submittedAt = new Date().toISOString();
    const init = gateInit(update);
    let audit: BridgeAudit | null = null;
    if (!init) {
      setPhase({
        k: "failed",
        text: `${NOT_LOGGED_IN_COPY}当前没有可用的写入会话，请先登录后再保存。`,
        requestId: null,
      });
      return;
    }
    try {
      // ② profile 只在 body 里；URL 不带 query（skipProfileScope 禁止全局管理档追加）。
      const out = await fetchJSON<unknown>(bridgeWriteUrl(spec.id), init, {
        skipProfileScope: true,
      });
      audit = bridgeAuditOf(out);
      // 写门回读是成功判据：没有 verified 行 = 未确认生效，绝不往下说「已保存」。
      if (!bridgeWriteVerified(out, spec.id)) {
        setPhase({
          k: "failed",
          text: "写请求已被接受，但写门没有回读确认这次写入（未确认生效）。请点「重新校验」再核对一次。",
          requestId: null,
        });
        return;
      }
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({ k: "failed", text: e.text, requestId: e.requestId });
      return;
    }
    await readBack(update, submittedAt, "save", audit);
  }

  /** 「重新校验」：重读平台行后走与保存后同一状态机（本机没有保存记录时不调 reconnect）。 */
  async function recheck() {
    if (saving) return;
    setPhase({ k: "saving" });
    let mineBody: unknown;
    let baseBody: unknown;
    try {
      [mineBody, baseBody] = await Promise.all([
        fetchJSON<unknown>(`/api/messaging/platforms?profile=${encodeURIComponent(slug)}`),
        fetchJSON<unknown>("/api/messaging/platforms?profile=default"),
      ]);
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({ k: "failed", text: `重读失败：${e.text}`, requestId: e.requestId });
      return;
    }
    if (sameCatalogFingerprint(catalogFingerprint(mineBody), catalogFingerprint(baseBody))) {
      setPhase({ k: "readbackUnconfirmed" });
      return;
    }
    const mine = bridgeRowsOf(mineBody).find((candidate) => candidate.id === spec.id) ?? null;
    setLiveRow(mine);
    setDraft(draftForRow(spec, mine));
    setPhase(await verifyThenReconnect(mine, savedAt, savedAt !== null));
  }

  async function unbind() {
    if (saving) return;
    setConfirmingUnbind(false);
    setPhase({ k: "saving" });
    let exists = false;
    try {
      exists = await profileExists();
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({
        k: "failed",
        text: `无法确认这位员工的运行时档案，已停止提交：${e.text}`,
        requestId: e.requestId,
      });
      return;
    }
    if (!exists) {
      setPhase({ k: "unknownProfile" });
      return;
    }
    const update = buildBridgeUnbind(spec);
    const submittedAt = new Date().toISOString();
    const init = gateInit(update);
    if (!init) {
      setPhase({
        k: "failed",
        text: `${NOT_LOGGED_IN_COPY}当前没有可用的写入会话，请先登录后再解绑。`,
        requestId: null,
      });
      return;
    }
    try {
      const out = await fetchJSON<unknown>(bridgeWriteUrl(spec.id), init, {
        skipProfileScope: true,
      });
      if (!bridgeWriteVerified(out, spec.id)) {
        setPhase({
          k: "failed",
          text: "解绑请求已被接受，但写门没有回读确认这次写入（未确认生效）。请点「重新校验」再核对一次。",
          requestId: null,
        });
        return;
      }
    } catch (err: unknown) {
      const e = writeErrorInfo(err);
      setPhase({ k: "failed", text: e.text, requestId: e.requestId });
      return;
    }
    await readBack(update, submittedAt, "unbind", null);
  }

  // 保存后真校验已证明这条连接重建成功时，顶部读数必须跟上——否则会同时出现
  // 「已配置 · 连接未确认」和「连接已验证」两句相反的话（一线实测踩到）。
  const label =
    phase.k === "verified"
      ? { text: "连接已验证", tone: "ok" as const, title: "适配器已在本次保存后重新连接；凭据与连接都确认过。" }
      : bridgeStateLabel(liveRow);
  const platformName = liveRow?.name || spec.name;
  const requiredFields = spec.fields.filter((field) => !field.advanced);
  const advancedFields = spec.fields.filter((field) => field.advanced);
  const readback = phase.k === "notApplied" || phase.k === "upstreamError" ? readbackLine(spec, phase.row) : null;
  const saveDisabled = saving || !liveRow;

  function fieldControl(field: BridgePlatformSpec["fields"][number]) {
    const cleared = draft.clear[field.key] === true;
    const isSet = setKeys.includes(field.key);
    return (
      <div className="flex flex-wrap items-center gap-2" key={field.key}>
        <label className="edw-form-field flex-1" title={field.key}>
          <span className="edw-form-label">
            {field.label}
            {field.required ? "（必填）" : ""}
          </span>
          <input
            className="edw-input"
            type={field.secret ? "password" : "text"}
            data-testid={`edcfg-bridge-input-${spec.id}-${field.key}`}
            value={draft.values[field.key] ?? ""}
            placeholder={isSet ? "已设置（不显示）" : "未设置"}
            autoComplete="off"
            spellCheck={false}
            disabled={saving || !liveRow || cleared}
            onChange={(e) => setValue(field.key, e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1 text-[11px] text-white/55" title={`清空 ${field.key}（只有勾选才会写 clear_env）`}>
          <input
            type="checkbox"
            data-testid={`edcfg-bridge-clear-${spec.id}-${field.key}`}
            checked={cleared}
            disabled={saving || !liveRow}
            onChange={(e) => setClear(field.key, e.target.checked)}
          />
          清除
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-2 border-t border-white/5 px-4 py-3" data-testid={`edcfg-bridge-row-${spec.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-white/85" title={spec.id}>
          {platformName}
        </span>
        <Pill tone={label.tone} title={label.title} data-testid={`edcfg-bridge-state-${spec.id}`}>
          {label.text}
        </Pill>
        <span className="text-[11px] text-white/50" data-testid={`edcfg-bridge-flag-${spec.id}`}>
          {bridgeFlagText(liveRow?.enabled ?? null, "已启用", "未启用")} ·{" "}
          {bridgeFlagText(liveRow?.configured ?? null, "已配置", "未配置")}
        </span>
      </div>

      <p
        className="text-[11px] text-white/45"
        data-testid={`edcfg-bridge-keys-${spec.id}`}
        title={setKeys.join(", ") || undefined}
      >
        {setKeys.length > 0 ? `已配置键：${setKeys.join(" · ")}` : "尚未配置任何凭据键"}
      </p>
      <p className="text-[11px] text-white/40" data-testid={`edcfg-bridge-at-${spec.id}`}>
        凭据更新于 {savedAt ? beijingMinute(savedAt) : "未上报"}（本机保存时间）
      </p>

      {liveRow ? <UpstreamErrorNote spec={spec} row={liveRow} /> : null}

      {!liveRow ? (
        <p className="text-[11px] text-amber-300" data-testid={`edcfg-bridge-missing-${spec.id}`}>
          上游没有上报这个平台，暂不能写入。
        </p>
      ) : (
        <div className="edw-form">
          <label className="flex items-center gap-2 text-xs text-white/70" title={`platforms.${spec.id}.enabled`}>
            <input
              type="checkbox"
              data-testid={`edcfg-bridge-enabled-${spec.id}`}
              checked={draft.enabled}
              disabled={saving}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            为该员工启用这个渠道
          </label>
          <p className="edw-write-note" data-testid={`edcfg-bridge-enabled-note-${spec.id}`}>
            关闭时只保存开关状态，不提交凭据；凭据留空表示不改动已保存的值，「清除」才删除。
          </p>

          <div className="edw-form-grid">{requiredFields.map(fieldControl)}</div>

          {advancedFields.length > 0 ? (
            <details data-testid={`edcfg-bridge-advanced-${spec.id}`}>
              <summary className="cursor-pointer text-[11px] text-white/55">高级设置</summary>
              <div className="edw-form-grid">{advancedFields.map(fieldControl)}</div>
            </details>
          ) : null}

          <div className="edw-form-actions">
            <Button
              size="sm"
              onClick={() => void submit()}
              disabled={saveDisabled}
              aria-disabled={saveDisabled ? "true" : undefined}
              data-testid={`edcfg-bridge-save-${spec.id}`}
            >
              {saving ? "提交中…" : "保存"}
            </Button>
            {confirmingUnbind ? (
              <Button
                size="sm"
                outlined
                onClick={() => void unbind()}
                disabled={saveDisabled}
                data-testid={`edcfg-bridge-unbind-yes-${spec.id}`}
              >
                确认解绑
              </Button>
            ) : (
              <Button
                size="sm"
                outlined
                onClick={() => setConfirmingUnbind(true)}
                disabled={saveDisabled}
                data-testid={`edcfg-bridge-unbind-${spec.id}`}
              >
                解绑
              </Button>
            )}
            <Button
              size="sm"
              outlined
              onClick={() => void recheck()}
              disabled={saveDisabled}
              data-testid={`edcfg-bridge-recheck-${spec.id}`}
            >
              重新校验
            </Button>
          </div>

          {confirmingUnbind ? (
            <p className="text-[11px] text-amber-300" data-testid={`edcfg-bridge-unbind-confirm-${spec.id}`}>
              解绑后该员工不再接收该渠道消息；只清空这位员工自己的凭据，不会影响默认档案。运行中的连接仍持旧凭据，重启网关后才会断开。
            </p>
          ) : null}

          {phase.k === "missing" ? (
            <p
              role="alert"
              className="edw-write-error"
              data-testid={`edcfg-bridge-status-${spec.id}`}
            >
              还缺：{phase.labels.join("、")}。启用该渠道前必须填写或保留这些凭据。
            </p>
          ) : null}

          {phase.k === "unknownProfile" ? (
            <p
              role="alert"
              className="edw-write-error"
              data-testid={`edcfg-bridge-unknown-${spec.id}`}
            >
              这位员工还没有独立的运行时档案，已停止提交，避免写进默认档案。
            </p>
          ) : null}

          {phase.k === "failed" ? (
            <p role="alert" className="edw-write-error" data-testid={`edcfg-bridge-error-${spec.id}`}>
              {phase.text}
              {phase.requestId ? <span className="edw-write-rid">请求编号 {phase.requestId}</span> : null}
            </p>
          ) : null}

          {phase.k === "savedOnly" ? (
            <p role="status" className="edw-write-ok" data-testid={`edcfg-bridge-status-${spec.id}`}>
              已保存开关状态（本次没有改动凭据）。
              {phase.audit === null ? null : phase.audit.recorded ? (
                <span data-testid={`edcfg-bridge-audit-${spec.id}`} data-audit-recorded="true">
                  本次改动已记入审计。
                </span>
              ) : (
                <span data-testid={`edcfg-bridge-audit-${spec.id}`} data-audit-recorded="false">
                  但审计未落{phase.audit.reason ? `（${phase.audit.reason}）` : ""}，请到「证据 → 审计」核对。
                </span>
              )}
            </p>
          ) : null}

          {phase.k === "verified" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="status" className="edw-write-ok">
                连接已验证：适配器已在本次保存后重新连接
                {authPostureCopy(phase.posture) ? `（${authPostureCopy(phase.posture)}）` : ""}。
              </p>
              <p
                className="text-[11px] text-white/45"
                data-testid={`edcfg-bridge-verified-at-${spec.id}`}
              >
                校验时刻 {beijingMinute(phase.verifiedAt)}（北京时间）
              </p>
            </div>
          ) : null}

          {phase.k === "rejected" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="alert" className="edw-write-error">
                凭据或连接被拒：{rejectionReason(phase.probe)}。
              </p>
              <p
                className="text-[11px] text-white/45"
                data-testid={`edcfg-bridge-reject-code-${spec.id}`}
                title={phase.probe.message ?? undefined}
              >
                上游状态 {phase.probe.state ?? "未上报"}
                {phase.probe.message ? `；原始信息（英文）：${phase.probe.message}` : ""}
              </p>
            </div>
          ) : null}

          {phase.k === "verifyRejected" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="alert" className="edw-write-error">
                凭据或连接被拒
                {phase.code !== null ? `（上游码 ${phase.code}）` : "（上游未给出错误码）"}
                。
              </p>
              {phase.message ? (
                <p
                  role="alert"
                  className="text-[11px] text-rose-300"
                  data-testid={`edcfg-bridge-reject-msg-${spec.id}`}
                >
                  上游原话（英文）：{phase.message}
                </p>
              ) : null}
            </div>
          ) : null}

          {phase.k === "verifyNoCredentials" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="alert" className="text-[11px] text-amber-300">
                自动校验回报：该平台没有可用凭据。刚才提交的凭据没有通过对方校验。
              </p>
              {phase.message ? (
                <p className="text-[11px] text-white/45">上游原话（英文）：{phase.message}</p>
              ) : null}
            </div>
          ) : null}

          {phase.k === "verifyUnsupported" ? (
            <p role="status" className="text-[11px] text-white/60" data-testid={`edcfg-bridge-status-${spec.id}`}>
              该平台不支持自动校验（凭据是否被对方接受无法确认）
              {phase.message ? `；上游原话（英文）：${phase.message}` : ""}。
            </p>
          ) : null}

          {phase.k === "reconnectFailed" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="alert" className="text-[11px] text-amber-300">
                凭据有效，但连接没能重建
                {phase.message ? `（上游原话（英文）：${phase.message}）` : ""}。
              </p>
              <p className="text-[11px] text-white/60">
                凭据已通过对方校验，是网关没能用它重建这条连接。下一步（这是兜底，不是唯一路径）：在终端运行{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                  hermes -p default gateway restart
                </code>
                ，再点「重新校验」。
              </p>
            </div>
          ) : null}

          {phase.k === "savedUnverified" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="status" className="edw-write-ok">
                {phase.verifyAccepted
                  ? "凭据已通过对方校验，但运行中的连接未确认。"
                  : "凭据已保存，但连接未确认。"}
              </p>
              <p className="text-[11px] text-white/60">
                运行中的适配器仍在使用保存前的凭据：服务端自测回报的是那条旧连接，它不会因为凭据变更就重连，所以不能据此断定新凭据可连。
              </p>
              <p className="text-[11px] text-white/60">
                该员工的机器人连接需要重启网关后才会使用新凭据。下一步（这是兜底，不是唯一路径）：在终端运行{" "}
                <code className="rounded bg-white/10 px-1 py-0.5 text-[11px]">
                  hermes -p default gateway restart
                </code>
                ，再点「重新校验」。
              </p>
              {phase.probe ? (
                <p
                  className="text-[11px] text-white/40"
                  data-testid={`edcfg-bridge-probe-${spec.id}`}
                  title={phase.probe.message ?? undefined}
                >
                  自测状态：{phase.probe.state ?? "未上报"}
                  {phase.probe.message ? `（${phase.probe.message}）` : ""}
                </p>
              ) : (
                <p className="text-[11px] text-white/40" data-testid={`edcfg-bridge-probe-${spec.id}`}>
                  自测不可用：这次没能读到服务端自测结果。
                </p>
              )}
            </div>
          ) : null}

          {phase.k === "unbound" ? (
            <p role="status" className="edw-write-ok" data-testid={`edcfg-bridge-status-${spec.id}`}>
              已解绑（读回确认：{bridgeStateLabel(phase.row).text}）。运行中的连接要等重启网关后才会断开。
            </p>
          ) : null}

          {phase.k === "notApplied" || phase.k === "upstreamError" ? (
            <div className="space-y-1" data-testid={`edcfg-bridge-status-${spec.id}`}>
              <p role="alert" className="edw-write-error">
                {phase.k === "notApplied"
                  ? "已提交，但读回未生效"
                  : `已提交，但上游报错：${phase.row.errorCode ?? "未给出错误码"}`}
              </p>
              {phase.k === "notApplied"
                ? phase.issues.map((issue) => (
                    <p key={issue} className="edw-write-error">
                      {issue}
                    </p>
                  ))
                : null}
              {readback ? (
                <p
                  className="text-[11px] text-white/60"
                  data-testid={`edcfg-bridge-readback-${spec.id}`}
                  title={readback.title}
                >
                  {readback.text}
                </p>
              ) : null}
              <p className="text-[11px] text-white/40">
                这通常表示同一个应用正被另一个 Agent 使用；同一应用不能同时绑定两个员工。
              </p>
            </div>
          ) : null}

          {phase.k === "readbackUnconfirmed" ? (
            <p role="alert" className="edw-write-error" data-testid={`edcfg-bridge-status-${spec.id}`}>
              已提交，但读回未生效：读回内容可能是默认档案，无法确认写入落在这位员工档案上。
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function CommBridgeSection({ empId }: { empId: string }) {
  const slug = employeeProfileName(empId);
  const [state, setState] = useState<BridgeState>({ k: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!slug) {
      setState({ k: "no-slug" });
      return;
    }
    let cancelled = false;
    setState({ k: "loading" });
    // 逐字比对要同一次请求里的两个回包：目标档案 vs default。
    Promise.all([
      fetchJSON<unknown>(`/api/messaging/platforms?profile=${encodeURIComponent(slug)}`),
      fetchJSON<unknown>("/api/messaging/platforms?profile=default"),
    ])
      .then(([mine, baseline]) => {
        if (cancelled) return;
        if (sameCatalogFingerprint(catalogFingerprint(mine), catalogFingerprint(baseline))) {
          setState({ k: "unconfirmed" });
          return;
        }
        setState({ k: "ready", rows: bridgeRowsOf(mine), defaultRows: bridgeRowsOf(baseline) });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({ k: "failed", requestId: err instanceof ApiError ? (err.requestId ?? null) : null });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, nonce]);

  const retry = () => setNonce((n) => n + 1);

  return (
    <Card data-testid="edcfg-bridge">
      <CardContent className="p-0">
        <div className="ui-c-head">
          <h3 className="ui-c-head-title">通信桥</h3>
          <Badge>按员工绑定</Badge>
        </div>

        {state.k === "loading" ? (
          <p className="px-4 py-3 text-xs text-white/50" data-testid="edcfg-bridge-loading">
            正在读取这位员工的通信桥配置…
          </p>
        ) : state.k === "no-slug" ? (
          <p className="px-4 py-3 text-xs text-white/55" data-testid="edcfg-bridge-noslug">
            这位员工的编号无法映射到运行时档案名（需要至少一位数字或字母），因此这一节不显示通信桥状态。
          </p>
        ) : state.k === "failed" ? (
          <div className="space-y-2 px-4 py-3" data-testid="edcfg-bridge-failed">
            <p className="text-xs text-white/70">{failureCopy("read_failed").headline}</p>
            <p className="text-[11px] text-white/45" data-testid="edcfg-bridge-failed-rid">
              <RequestIdCopy requestId={state.requestId} fallback="请求编号：未提供" />
            </p>
            <Button size="sm" outlined onClick={retry} data-testid="edcfg-bridge-retry">
              重试
            </Button>
          </div>
        ) : state.k === "unconfirmed" ? (
          <p className="px-4 py-3 text-xs text-amber-300" data-testid="edcfg-bridge-unconfirmed">
            通信桥身份未确认：读到的可能是默认 profile，这一节不显示绑定状态，也不能在这里保存。
          </p>
        ) : (
          <>
            <EffectiveCredentialNote
              facts={effectiveCredentialFacts(state.rows, state.defaultRows)}
              slug={slug ?? "—"}
            />
            <AllowlistHint />
            {!hasAnyBridgeConfig(state.rows) ? (
              <p className="px-4 py-2 text-xs text-white/70" data-testid="edcfg-bridge-empty">
                尚未绑定任何通信桥；在下面按平台填写凭据并保存即可。
              </p>
            ) : null}
            {BRIDGE_PLATFORM_SPECS.map((spec) => {
              const row = state.rows.find((candidate) => candidate.id === spec.id) ?? null;
              return (
                <BridgePlatformCard
                  // 父级重读换了行（updated_at 变化）时重挂卡片，草稿与状态一起重置。
                  key={`${spec.id}:${row?.updatedAt ?? "none"}`}
                  spec={spec}
                  row={row}
                  slug={slug ?? ""}
                />
              );
            })}
          </>
        )}

        <p className="px-4 py-2 text-[11px] text-white/35" data-testid="edcfg-bridge-foot">
          读写口：/api/messaging/platforms?profile={slug ?? "—"}（键名在各自行内，值不上屏；写入时档案名随请求正文提交）
        </p>
      </CardContent>
    </Card>
  );
}

export default CommBridgeSection;
