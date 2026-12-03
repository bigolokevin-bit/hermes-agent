/**
 * PE-08① · 员工新建模态（EMP-02 真实写入，幂等提交）。
 *
 * 现网契约（bff-v4-serve apps/console/server.py `_resource_write` 3014-3147，
 * services/domain/service.py `validate_create` 116-190，2026-11-24 实测）：
 * - POST /agent-api/api/employees → BFF 门序：身份 → CSRF 同源+双提交 →
 *   Idempotency-Key 必填（缺键 400 request.missing_idempotency_key，实测 P1）
 *   → 最小体校验 → 域 POST /v1/employees（体原样透传，上游 4xx/5xx 不改写）。
 * - 域要求 name/title/ownerUserId 皆非空 + 嵌套 initialVersion
 *   （jobDescription 非空、knowledgeScopes/skillRefs/grantIds 数组、
 *   responsePolicy{triggers 非空子集/mode=realtime/loopGuard/四枚 fail-closed
 *   fallback 字面量}、memoryScope）。缺任一 → 400 employee.invalid_initial_version
 *   （实测 P2：仅 name → "title is required"，逐字透传）。
 *   卡面「最小集 {name,title?,department?}」与实测冲突——以域源码为准，
 *   initialVersion 由前端按裁定构造（fail-closed 缺省，见 buildInitialVersion）。
 * - department：创建体是投影快照写入口（service.py _build_records
 *   `"department": body.get("department")`，projections.py 恒出键），表单如实采集；
 *   P-PE-2 的被忽略是**读口 query 参数**，与写体无关。
 * - 幂等键只在**成功**时落库（create_employee_with_version 同事务写 idempotency 行；
 *   校验失败仅记 denied 审计，键未消耗）⇒ 同一轮编辑复用同键重试安全；
 *   成功后换新键。502/503 状态未知：保留同键 + 冻结原体可重放（改体会撞
 *   409 request.idempotency_conflict，故 unknown 态字段只读）。
 * - 成功语义：200/201 后由父级重读列表（refetch），确认行在列才关表单、才发
 *   success toast；禁乐观插入；重读完成前提交钮保持 disabled。
 * - name 上限 120：卡面引域 schema 实测值（employee_models Field max_length=120）。
 *   现跑域的 dict 校验未检长度（121 字探针仅报 initialVersion，DONE 留痕），
 *   表单仍按裁定钉 maxLength=120——比上游更严不造假。
 * PE-08②（2026-12-03 用户拍板）：管理员要在建档这一头就把飞书/企微应用的
 * AppID 与 Secret 填进来，而不是建完员工再去详情页找一遍入口。因此**重读确认在列
 * 之后**不再直接 onClose，而是进入同一条流程的「通信桥（可跳过）」步骤：
 * - 建档契约与副作用顺序不变（建员工 → 建独立 profile → 重读确认 → 桥步骤）；
 *   桥步骤任何失败都不回滚员工、也不拦住关闭（次要入口「稍后在员工详情配置」
 *   就是 onClose，零写入）。
 * - 写口只有 `PUT /agent-api/api/messaging/platforms/{id}`（BFF 写门），profile **只走
 *   body**：9122 的代理会把非法 `?profile=` 摘掉并静默落 default（见 modules/
 *   employee-detail/CommBridgeSection.tsx 文件头），所以 URL 不带 query 且必须
 *   skipProfileScope；写门回包里的 `verified` 是唯一成功判据。
 * - 连接校验口 `POST …/verify?profile=<slug>` 反过来只认 **query** 上的 profile。
 * - 输入框由该平台 `env_vars[].required` 动态决定（键名不写死），secret 类走
 *   type=password，已存值两个方向都不回显。
 * - 「连接已验证」只能来自 verify 的 accepted；其余结局各自如实说未确认。
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@nous-research/ui";

import { RequestIdCopy } from "@/components/RequestIdCopy";
import { fetchJSON } from "@/lib/api";
import { composeEmployeeOverlay, composeEmployeeSoul } from "@/modules/chat/employeeSoul";
import { employeeProfileDescription, employeeProfileName } from "@/modules/chat/employeeProfile";
import { verifyResultOf } from "@/modules/employee-detail/commBridge";
import { fieldLabel, platformSpec } from "@/modules/employee-detail/commBridgeWrite";
import { ApiError } from "@/lib/api-error";
import { csrfFailureCopy, csrfWriteHeaders, NOT_LOGGED_IN_COPY } from "@/lib/csrf";

const CREATE_URL = "/agent-api/api/employees";
/** 读口：平台目录（不经写门）。URL 里带 /api 前缀，判断写口时不能用 includes。 */
const PLATFORMS_URL = "/api/messaging/platforms";
/** 写口：只走 9122 的 BFF 写门；裸写 dashboard 会绕掉写门/CSRF/审计。 */
const PLATFORMS_WRITE_URL = "/agent-api/api/messaging/platforms";

/** 域 schema 实测的姓名上限（卡面冻结值，校验文案引用它，不发明）。 */
export const EMP_NAME_MAX = 120;

export type CreatedRef = { id: string | null; name: string };

/** 父级重读列表的三种诚实结局。 */
export type VerifyOutcome =
  | { k: "found" }
  | { k: "absent" }
  | { k: "refetch-failed"; message: string };

type Phase = "editing" | "submitting" | "verifying" | "unknown" | "unconfirmed";

/** initialVersion 的 fail-closed 缺省（域契约默认值，逐项可在详情页后补）：
 *  知识域/技能/授权全空；仅 @ 提及触发、实时模式、常规 loopGuard；
 *  fallback 四枚字面量是契约钉死的（fail-closed, never allow）；
 *  budget 键缺省 → 域套用 policy_defaults.DEFAULT_BUDGET（显式 null 会被拒）。 */
export function buildInitialVersion(jobDescription: string) {
  return {
    jobDescription,
    knowledgeScopes: [] as string[],
    skillRefs: [] as { skillId: string; version: string }[],
    grantIds: [] as string[],
    responsePolicy: {
      triggers: ["mention"],
      mode: "realtime",
      loopGuard: { maxTurnsPerConversation: 20, maxToolCallsPerRun: 40 },
      fallback: {
        onUnknownSender: "deny_with_guidance",
        onLowConfidence: "ask_clarifying",
        onPolicyDeny: "explain_and_escalate",
        onBudgetExhausted: "denied_with_notification",
      },
    },
    memoryScope: { employeeScope: true, teamScopeIds: [] as string[], retentionDays: 90 },
  };
}

/** 创建回执的员工 id：字段拼写以域投影为准（id 实测；employeeId 容错），取不到不编造。 */
function createdId(body: unknown): string | null {
  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    for (const key of ["id", "employeeId"]) {
      const v = rec[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return null;
}

/** 上游错误体逐字提取 {code, message}（BFF/域两家都是这个形状）；解不出的退成人话。 */
function upstreamQuote(err: ApiError): string {
  try {
    const parsed: unknown = JSON.parse(err.body);
    if (parsed && typeof parsed === "object") {
      const rec = parsed as Record<string, unknown>;
      const code = typeof rec.code === "string" ? rec.code : null;
      const message = typeof rec.message === "string" ? rec.message : null;
      if (code && message) return `${code}：${message}`;
      if (message) return message;
      if (code) return code;
    }
  } catch {
    /* 非 JSON 体：下面退回 ApiError.message（fetchJSON 已从 detail/message/error 取过人话句） */
  }
  return err.message;
}

/** 通信桥步骤里一个平台的一个键（来自上游 `env_vars`，键名不写死）。 */
type BridgeKey = { key: string; required: boolean };

/** 平台清单的一行：`GET /api/messaging/platforms` 里这一步用得上的三件事。 */
type BridgePlatform = { id: string; name: string; enabled: boolean; keys: BridgeKey[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 平台清单解析：`{platforms:[…]}` 与裸数组都收，形状不符一律空集。
 *
 * 只要「有哪些平台 / 各自哪些键必填 / 上游有没有启用」这三件事，值一个都不取——
 * 读口本就只回 `is_set`，建档流程里更不许把任何已存凭据带上屏。
 */
function bridgePlatformsOf(body: unknown): BridgePlatform[] {
  const list = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.platforms)
      ? body.platforms
      : [];
  return list
    .filter(isRecord)
    .map((row) => {
      const id = typeof row.id === "string" ? row.id.trim() : "";
      const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : id;
      const keys = (Array.isArray(row.env_vars) ? row.env_vars : [])
        .filter(isRecord)
        .map((v) => ({
          key: typeof v.key === "string" ? v.key.trim() : "",
          required: v.required === true,
        }))
        .filter((k) => k.key !== "");
      return { id, name, enabled: row.enabled === true, keys };
    })
    .filter((p) => p.id !== "");
}

/**
 * 密钥类判定：已登记的平台沿用详情页那份逐字核对过的键表，未登记的按键名词面兜底。
 * 判错的代价只是遮不掩码——值在两个方向上都不回显。
 */
function bridgeKeyIsSecret(platformId: string, key: string): boolean {
  const field = platformSpec(platformId)?.fields.find((f) => f.key === key);
  if (field) return field.secret;
  return /(?:SECRET|TOKEN|PASSWORD|CREDENTIAL|_KEY$)/i.test(key);
}

/**
 * 屏上标签：已登记平台复用详情页那套中文名（不再造第九种叫法）；
 * 没登记的按键尾两个词面兜底，完整键名只进 `title`。
 */
function bridgeKeyLabel(platformId: string, key: string): string {
  const spec = platformSpec(platformId);
  if (spec && spec.fields.some((f) => f.key === key)) return fieldLabel(spec, key);
  return key
    .split(/[_\s]+/)
    .filter(Boolean)
    .slice(-2)
    .join(" ")
    .toLowerCase();
}

/** 校验口 URL：profile 只认 query（与 PUT 相反，这条是后端实测形状）。 */
function verifyUrl(platformId: string, profile: string): string {
  return `${PLATFORMS_URL}/${encodeURIComponent(platformId)}/verify?profile=${encodeURIComponent(profile)}`;
}

/** 建档后「通信桥（可跳过）」步骤的状态机；每种结局的措辞见渲染处。 */
type BridgePhase =
  | { k: "loading" }
  | { k: "readFailed"; message: string; requestId: string | null }
  /** 员工号映射不出合法 profile 名（大写工号直接当 profile 会静默落 default）。 */
  | { k: "noSlug" }
  | { k: "ready" }
  | { k: "saving" }
  | { k: "missing"; labels: string[] }
  /** 这位员工的独立 profile 没建好：写下去会落进默认档案，故一个请求都不发。 */
  | { k: "profileMissing" }
  /** PUT 失败：一个字节都没存，不许出现「已保存」字样。 */
  | { k: "writeFailed"; message: string; requestId: string | null }
  /** 唯一能写「连接已验证」的结局：verify 回报 accepted 且确认真执行了校验。 */
  | { k: "verified" }
  | { k: "rejected"; code: number | null; message: string | null }
  | { k: "noCredentials"; message: string | null }
  | { k: "unsupported"; message: string | null }
  /** 落盘了，但连接维度没有证据（无校验端点 / 结论不可信）。 */
  | { k: "unverified"; reason: string };

export function CreateEmployeeModal({
  open,
  onClose,
  onVerifyCreated,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  /** 2xx 之后由父级重读第一页并回报：新员工在列 / 不在列 / 重读失败。 */
  onVerifyCreated: (created: CreatedRef) => Promise<VerifyOutcome>;
  /** 重读确认在列后回调（success toast 归页面所有，模态卸载不吞回执）。 */
  onConfirmed: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [department, setDepartment] = useState("");
  // 人格（SOUL）：留空则按姓名/岗位/部门/职责自动生成；填写则原样使用。
  const [soul, setSoul] = useState("");
  const [phase, setPhase] = useState<Phase>("editing");
  const [feedback, setFeedback] = useState<{ message: string; requestId: string | null } | null>(null);
  // PE-08②：员工确认在列后，同一条流程接「通信桥（可跳过）」步骤。
  const [stage, setStage] = useState<"form" | "bridge">("form");
  const [createdName, setCreatedName] = useState("");
  const [bridgeProfile, setBridgeProfile] = useState<string | null>(null);
  const [platforms, setPlatforms] = useState<BridgePlatform[]>([]);
  const [platformId, setPlatformId] = useState("");
  const [bridgeValues, setBridgeValues] = useState<Record<string, string>>({});
  const [bridge, setBridge] = useState<BridgePhase>({ k: "loading" });
  // 幂等键：每轮打开（新编辑会话）生成一次，存 ref；本轮内所有重试沿用同键，
  // 拿到 2xx 回执即换新键（键已随成功落库，旧键只会被回放）。
  const idemRef = useRef<string>("");
  // 独立 profile 的建档链（照旧不 await，不能拖慢创建→重读主链）；桥步骤写凭据前
  // 先看它落定结果——profile 不存在就 PUT，会静默写进默认档案（=假绑定）。
  const profileSetupRef = useRef<Promise<boolean> | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
// 写门幂等键序号：ref 自增（不在渲染期调 Date.now()，react-hooks/purity 会判 impurity）。
const bridgePutSeq = useRef(0);
  // busy 的键盘回调快照：避免把 Esc 监听器随每次状态切换重挂。
  const busyRef = useRef(false);

  const busy = phase === "submitting" || phase === "verifying" || bridge.k === "saving";

  // 父级每次重渲染都换新 onClose 函数，effect 因此会重跑：一轮编辑的初始化只能
  // 跟着 open 的沿走一次，否则刚进桥步骤就被重渲染洗回表单（幂等键也白白换掉）。
  const sessionRef = useRef(false);

  useEffect(() => {
    if (!open) {
      sessionRef.current = false;
      return;
    }
    if (!sessionRef.current) {
      sessionRef.current = true;
      idemRef.current = crypto.randomUUID();
      setPhase("editing");
      setFeedback(null);
      // 每一轮编辑都是新会话：桥步骤与它的草稿不许从上一轮带过来。
      setStage("form");
      setCreatedName("");
      setBridgeProfile(null);
      setPlatforms([]);
      setPlatformId("");
      setBridgeValues({});
      setBridge({ k: "loading" });
      profileSetupRef.current = null;
    }
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      // 提交/重读在途时不关：表单未终结，关闭会吞掉结果。
      if (e.key === "Escape" && !busyRef.current) onClose();
    };
    document.addEventListener("keydown", onKey);
    window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);

  busyRef.current = busy;

  if (!open) return null;

  const locked = phase === "unknown"; // 502/503：原体同键重放，字段冻结防 409 冲突

  if (stage === "bridge") {
    const platform = platforms.find((row) => row.id === platformId) ?? null;
    const required = platform ? platform.keys.filter((entry) => entry.required) : [];
    const saving = bridge.k === "saving";
    const box = "mt-3 rounded-md border p-2 text-xs";
    return createPortal(
      <div
        className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 sm:items-center"
        onMouseDown={(e) => {
          // 校验在途不关：结果还没落地，关掉就等于把结论吞掉。
          if (e.target === e.currentTarget && !saving) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="通信桥（可跳过）"
          data-testid="emp-bridge-dialog"
          className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-white/15 bg-[#141414] p-4 shadow-xl"
        >
          <h2 className="font-mondwest text-base">通信桥（可跳过）</h2>
          <p className="mt-1 text-xs text-white/50" data-testid="emp-bridge-who">
            员工「{createdName}」已在名册。这一步把这台 Agent 收发消息要用的应用凭据填上；
            跳过也可以，之后在员工详情页同样能配。
          </p>

          {bridge.k === "loading" ? (
            <p className={`${box} border-white/10 bg-white/5 text-white/55`} data-testid="emp-bridge-status">
              正在读取通信平台清单…
            </p>
          ) : null}

          {bridge.k === "noSlug" ? (
            <p role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
              这位员工的编号映射不出可用的档案名，这里不能填通信桥（填了会落进默认档案）。
            </p>
          ) : null}

          {bridge.k === "profileMissing" ? (
            <p role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
              这位员工的独立档案还没有准备好，这里一个凭据都没有提交（否则配置会写进默认档案）。
              稍后在员工详情页再填一次即可。
            </p>
          ) : null}

          {bridge.k === "readFailed" ? (
            <div role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
              <span>没能读到通信平台清单：{bridge.message}</span>
              {bridge.requestId !== null ? (
                <span className="text-white/45">
                  <RequestIdCopy requestId={bridge.requestId} fallback="本次请求未记录编号" />
                </span>
              ) : null}
              <span className="text-white/45">员工本身已经建好，这一步可以稍后再来。</span>
            </div>
          ) : null}

          {bridge.k !== "loading" && bridge.k !== "readFailed" && bridge.k !== "noSlug" ? (
            <div className="mt-3 flex min-w-0 flex-col gap-3">
              <label className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="text-white/55">通信平台</span>
                <select
                  value={platformId}
                  disabled={saving}
                  onChange={(e) => pickPlatform(e.target.value)}
                  className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
                  data-testid="emp-bridge-platform"
                >
                  <option value="">请选择平台</option>
                  {platforms.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                      {row.enabled ? "" : "（未启用）"}
                    </option>
                  ))}
                </select>
              </label>

              {platform && required.length === 0 ? (
                <p className={`${box} border-amber-400/40 bg-amber-400/5 text-amber-200`} data-testid="emp-bridge-status">
                  这个平台没有上报必填项，这里先不写。需要接这个平台，请到员工详情页配置。
                </p>
              ) : null}

              {platform && required.length > 0 ? (
                <div className="flex min-w-0 flex-col gap-2">
                  {required.map((entry) => (
                    <label key={entry.key} className="flex min-w-0 flex-col gap-1 text-xs" title={entry.key}>
                      <span className="text-white/55">{bridgeKeyLabel(platform.id, entry.key)}（必填）</span>
                      <input
                        type={bridgeKeyIsSecret(platform.id, entry.key) ? "password" : "text"}
                        value={bridgeValues[entry.key] ?? ""}
                        disabled={saving}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="填写后不会回显；需要改动时重新输入一次"
                        className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
                        data-testid={`emp-bridge-input-${platform.id}-${entry.key}`}
                        onChange={(e) =>
                          setBridgeValues((prev) => ({ ...prev, [entry.key]: e.target.value }))
                        }
                      />
                    </label>
                  ))}
                </div>
              ) : null}

              {bridge.k === "missing" ? (
                <p role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
                  还缺：{bridge.labels.join("、")}。补齐这些才能保存。
                </p>
              ) : null}

              {bridge.k === "writeFailed" ? (
                <div role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
                  <span>凭据没有保存：{bridge.message}</span>
                  {bridge.requestId !== null ? (
                    <span className="text-white/45">
                      <RequestIdCopy requestId={bridge.requestId} fallback="本次请求未记录编号" />
                    </span>
                  ) : null}
                </div>
              ) : null}

              {bridge.k === "verified" ? (
                <p role="status" className={`${box} border-emerald-400/40 bg-emerald-400/5 text-emerald-200`} data-testid="emp-bridge-status">
                  连接已验证
                </p>
              ) : null}

              {bridge.k === "rejected" ? (
                <div className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="emp-bridge-status">
                  <p role="alert">
                    凭据或连接被拒
                    {bridge.code !== null ? `（上游码 ${bridge.code}）` : "（上游未给出错误码）"}。
                  </p>
                  {bridge.message ? (
                    <p className="mt-1 text-[11px] text-white/45" data-testid="emp-bridge-reject-detail">
                      对方原话（英文）：{bridge.message}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {bridge.k === "noCredentials" ? (
                <div className={`${box} border-amber-400/40 bg-amber-400/5 text-amber-200`} data-testid="emp-bridge-status">
                  <p>自动校验回报：这个平台当前没有可用凭据，所以连接不能算验证过。</p>
                  {bridge.message ? (
                    <p className="mt-1 text-[11px] text-white/45">{bridge.message}</p>
                  ) : null}
                </div>
              ) : null}

              {bridge.k === "unsupported" ? (
                <div className={`${box} border-amber-400/40 bg-amber-400/5 text-amber-200`} data-testid="emp-bridge-status">
                  <p>这个平台不支持自动校验：凭据是否被对方接受，这里无法确认。</p>
                  {bridge.message ? (
                    <p className="mt-1 text-[11px] text-white/45">{bridge.message}</p>
                  ) : null}
                </div>
              ) : null}

              {bridge.k === "unverified" ? (
                <p className={`${box} border-amber-400/40 bg-amber-400/5 text-amber-200`} data-testid="emp-bridge-status">
                  {bridge.reason}
                </p>
              ) : null}
            </div>
          ) : null}

          {bridge.k !== "loading" && bridge.k !== "readFailed" && bridge.k !== "noSlug" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => void saveBridge()}
                disabled={saving || !platform || required.length === 0}
                aria-disabled={saving || !platform || required.length === 0 ? "true" : undefined}
                data-testid="emp-bridge-save"
              >
                {saving ? "保存并校验中…" : "保存并校验"}
              </Button>
              <Button size="sm" outlined onClick={onClose} disabled={saving} data-testid="emp-bridge-skip">
                稍后在员工详情配置
              </Button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" outlined onClick={onClose} data-testid="emp-bridge-skip">
                稍后在员工详情配置
              </Button>
            </div>
          )}

          <p
            className="mt-3 text-[11px] text-white/35"
            data-testid="emp-bridge-foot"
            title="写入顺序：PUT /agent-api/api/messaging/platforms/{id}（BFF 写门，profile 只走正文，回读确认才算成功）→ POST /api/messaging/platforms/{id}/verify?profile=<档案名>。输入框来自 GET /api/messaging/platforms 的 env_vars[].required。"
          >
            先保存到这位员工自己的配置里，再向对方校验一次；跳过则一个字节都不写。
          </p>
        </div>
      </div>,
      document.body,
    );
  }


  async function submit() {
    if (busy) return;
    const n = name.trim();
    const t = title.trim();
    const o = ownerUserId.trim();
    const j = jobDescription.trim();
    if (!n) {
      setFeedback({ message: `姓名是必填的（最长 ${EMP_NAME_MAX} 字，按域 schema 实测值拦截）。`, requestId: null });
      return;
    }
    if (n.length > EMP_NAME_MAX) {
      setFeedback({ message: `姓名超出上限：${n.length} 字，最多 ${EMP_NAME_MAX} 字（域 schema 实测值）。`, requestId: null });
      return;
    }
    if (!t) {
      setFeedback({ message: "岗位是必填的（域契约实测：title is required）。", requestId: null });
      return;
    }
    if (!o) {
      setFeedback({ message: "责任人是必填的，填真实责任人 id，占位符会被域拒绝。", requestId: null });
      return;
    }
    if (!j) {
      setFeedback({ message: "职责说明是必填的（initialVersion.jobDescription，域实测非空）。", requestId: null });
      return;
    }
    // CSRF 双提交：没有会话 cookie 就没有诚实的写入——先说明，不发注定被拦的请求。
    const csrf = csrfWriteHeaders();
    if (!csrf) {
      setFeedback({ message: "需要登录后才能提交。当前没有可用的写入会话，请先登录。", requestId: null });
      return;
    }
    const body: Record<string, unknown> = {
      name: n,
      title: t,
      ownerUserId: o,
      initialVersion: buildInitialVersion(j),
    };
    const dept = department.trim();
    if (dept) body.department = dept;
    setPhase("submitting");
    setFeedback(null);
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "Idempotency-Key": idemRef.current,
      // 每趟请求一个新的追踪号（幂等键标识「这一轮编辑」，请求号标识「这一趟」）。
      "X-Request-Id": crypto.randomUUID(),
      ...csrf,
    };
    let res: unknown;
    try {
      res = await fetchJSON<unknown>(CREATE_URL, { method: "POST", headers, body: JSON.stringify(body) });
    } catch (err: unknown) {
      const api = err instanceof ApiError ? err : null;
      const status = api?.status ?? 0;
      if (status === 502 || status === 503) {
        // 上游超时 ≠ 失败：可能已建。保留同键 + 冻结原体，重放不会双建；
        // 若上游真建成了，重放会拿回缓存的成功回执。
        setPhase("unknown");
        setFeedback({
          message: `已提交状态未知，请刷新列表确认。（上游应答 ${status}${api ? `：${upstreamQuote(api)}` : ""}）重试将沿用同一幂等键，不会产生第二个员工。`,
          requestId: api?.requestId ?? null,
        });
        return;
      }
      if (status === 400 && api) {
        // 幂等门（理论上不会走到——本表单恒带键）与体校验拒绝都逐字透传。
        setPhase("editing");
        setFeedback({ message: `提交被拒绝：${upstreamQuote(api)}`, requestId: api.requestId ?? null });
        return;
      }
      const csrfCopy = api ? csrfFailureCopy(api.status, api.body, api.requestId) : null;
      setPhase("editing");
      setFeedback({
        message: csrfCopy
          ? csrfCopy.sentence
          : status === 401
            ? "需要登录：登录状态已失效，员工没有提交。重新登录后再试。"
            : status === 403
              ? "这个写入没有被后台允许，员工没有提交。需要开通时，请联系工作区管理员。"
              : api
                ? `员工没有提交成功：${api.message}`
                : "员工没有提交成功：服务暂时不可达，请稍后重试。",
        requestId: csrfCopy?.requestId ?? api?.requestId ?? null,
      });
      return;
    }
    // 拿到 2xx：本轮幂等键已终结（成功会落库），先换新键再重读列表。
    idemRef.current = crypto.randomUUID();

    // 建档那一刻就给它独立身份：专属 profile + 该员工自己的 SOUL.md。
    // 留空用自动生成的那份（姓名/岗位/部门/职责），填写则原样使用。
    // 失败不阻断创建（员工已在域侧落库）：打开对话时会再试一次并如实说明，
    // 所以这里不显示「已建好人格」这种没证据的话。
    const newId = createdId(res);
    const profileName = newId ? employeeProfileName(newId) : null;
    if (newId && profileName) {
      // 同一份素材两处用：SOUL.md（身份）与 agent.system_prompt（组织上下文叠加层）。
      // 新员工此刻还没有可读的版本号，所以版本行留空，不编 v1。
      const source = {
        name: n,
        title: t,
        department: dept || null,
        jobDescription: j,
        // 与初始版本的 fail-closed 缺省一致：仅被 @ 提及触发、realtime 应答。
        triggers: ["被 @ 提及"],
        mode: "realtime",
        versionNo: null,
        effectiveFrom: null,
      };
      const soulText = soul.trim() || composeEmployeeSoul(source);
      // 不 await：这一步不能拖慢「创建 → 重读确认」这条主链（确认句依赖它）。
      // 失败由对话页的 ensure 路径兜底重试，并在那里如实说明原因。
      profileSetupRef.current = (async () => {
        try {
          await fetchJSON<unknown>("/api/profiles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: profileName,
              clone_from_default: true,
              soul: soulText,
              description: employeeProfileDescription(newId),
            }),
          });
        } catch {
          // 建档失败：桥步骤据此拒写并如实说明；对话页仍会兜底重试。
          return false;
        }
        try {
          // 叠加层同拍写对：克隆默认档会带「上一位员工」的组织说明，必须换掉。
          // 这一层不能删（Hermes 的补充说明能力），只换内容。
          await fetchJSON<unknown>(`/api/config?profile=${encodeURIComponent(profileName)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              config: { agent: { system_prompt: composeEmployeeOverlay(source) } },
            }),
          });
        } catch {
          // 叠加层失败不影响「档案是否存在」，桥步骤照旧可写。
        }
        return true;
      })();
    }
    setPhase("verifying");
    const outcome = await onVerifyCreated({ id: createdId(res), name: n });
    if (outcome.k === "found") {
      // 确认句与关表单都交回页面：toast 的生命周期不能挂在被卸载的模态里。
      onConfirmed(n);
      // 表单交棒给通信桥步骤：这一步可跳过，跳过才 onClose（零写入）。
      openBridgeStep(newId ?? null, n);
      return;
    }
    setPhase("unconfirmed");
    setFeedback({
      message:
        outcome.k === "absent"
          ? `创建请求已成功${createdId(res) ? `（回执 ${createdId(res)}）` : ""}，但按当前筛选重读名册没有见到TA：新员工初始为草稿态，可能被在职态筛选挡住。请清除筛选或稍后刷新确认；不要重复提交。`
          : `创建请求已成功，但列表重读失败：${outcome.message}。请稍后用「刷新」确认新员工是否出现；不要重复提交。`,
      requestId: null,
    });
  }

  /** 读平台清单（桥步骤挂载时一次）。 */
  async function loadBridgePlatforms() {
    setBridge({ k: "loading" });
    try {
      // skipProfileScope：这一步只要「有哪些平台、各要哪些键」，
      // 平台目录与 profile 无关，硬加管理档反而把 is_set 读成默认档的事。
      const body = await fetchJSON<unknown>(PLATFORMS_URL, undefined, { skipProfileScope: true });
      const rows = bridgePlatformsOf(body);
      if (rows.length === 0) {
        setBridge({ k: "readFailed", message: "通信平台清单没有回内容", requestId: null });
        return;
      }
      setPlatforms(rows);
      setBridge({ k: "ready" });
    } catch (err: unknown) {
      const api = err instanceof ApiError ? err : null;
      setBridge({
        k: "readFailed",
        message: api ? api.message : "没能读到通信平台清单，请稍后重试。",
        requestId: api?.requestId ?? null,
      });
    }
  }

  /**
   * 进入桥步骤。
   *
   * 员工已经建成并确认在列，所以这一步只做加法：读清单失败、填错、被拒，
   * 都不动员工，也不拦住关闭。
   */
  function openBridgeStep(id: string | null, employeeName: string) {
    setCreatedName(employeeName);
    const slug = id ? employeeProfileName(id) : null;
    setStage("bridge");
    setBridgeValues({});
    setPlatformId("");
    if (!slug) {
      // 工号映射不出合法 profile 名（大写工号直接当 profile 会静默落 default）：
      // 宁可不写，也不冒充绑定。
      setBridgeProfile(null);
      setBridge({ k: "noSlug" });
      return;
    }
    setBridgeProfile(slug);
    void loadBridgePlatforms();
  }

  function pickPlatform(id: string) {
    setPlatformId(id);
    // 换平台就重开一份空草稿：上一家的值不许悄悄跟过来。
    setBridgeValues({});
    if (bridge.k !== "saving") setBridge({ k: "ready" });
  }

  /**
   * 保存并校验：PUT（profile 只走 body）→ verify（profile 只走 query）。
   *
   * 顺序与结论都是钉死的：verify 的 accepted 是唯一能写「连接已验证」的出口；
   * rejected / unsupported / no_credentials / 无校验端点各说各的，一律不带成功字样。
   */
  async function saveBridge() {
    if (bridge.k === "saving") return;
    const slug = bridgeProfile;
    if (!slug) {
      setBridge({ k: "noSlug" });
      return;
    }
    // profile 必须先真的存在：否则会静默写进默认档案（假绑定）。
    // 这条链子在建档那一刻就发起了，正常早已落定，这里只是不去猜。
    const setupDone = profileSetupRef.current ? await profileSetupRef.current : false;
    if (!setupDone) {
      setBridge({ k: "profileMissing" });
      return;
    }
    const platform = platforms.find((row) => row.id === platformId);
    if (!platform) {
      setBridge({ k: "readFailed", message: "还没有选择通信平台", requestId: null });
      return;
    }
    const required = platform.keys.filter((entry) => entry.required);
    if (required.length === 0) {
      setBridge({ k: "readFailed", message: "这个平台没有上报必填项，这里先不写。", requestId: null });
      return;
    }
    const missing = required.filter((entry) => !bridgeValues[entry.key]?.trim());
    if (missing.length > 0) {
      setBridge({ k: "missing", labels: missing.map((entry) => bridgeKeyLabel(platform.id, entry.key)) });
      return;
    }
    const env: Record<string, string> = {};
    for (const entry of required) env[entry.key] = bridgeValues[entry.key].trim();
    setBridge({ k: "saving" });
    // 写门三道头：x-console-write 是显式写入意图，Idempotency-Key 防双击双写，
    // X-Console-CSRF 与 cookie 成对（double-submit）。缺 CSRF 就零请求。
    const csrf = csrfWriteHeaders();
    if (!csrf) {
      setBridge({
        k: "writeFailed",
        message: `${NOT_LOGGED_IN_COPY}当前没有可用的写入会话，凭据没有提交。`,
        requestId: null,
      });
      return;
    }
    bridgePutSeq.current += 1;
    let putOut: unknown;
    try {
      // PUT 的 URL 不带 query，档案名随正文提交：9122 的代理会把非法 ?profile=
      // 摘掉并静默落 default，正文里的 profile 才是唯一可信的落点。
      putOut = await fetchJSON<unknown>(
        `${PLATFORMS_WRITE_URL}/${encodeURIComponent(platform.id)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "x-console-write": "1",
            "Idempotency-Key": `bridge-create-put-${bridgePutSeq.current}`,
            ...csrf,
          },
          body: JSON.stringify({ profile: slug, enabled: true, env }),
        },
        { skipProfileScope: true },
      );
    } catch (err: unknown) {
      const api = err instanceof ApiError ? err : null;
      setBridge({
        k: "writeFailed",
        message: api ? `${api.message}` : "凭据没有提交成功：服务暂时不可达，请稍后重试。",
        requestId: api?.requestId ?? null,
      });
      return;
    }
    // 写门回读才是成功判据：verified 里必须是被写的那家平台，否则不往下宣称已保存。
    const verified = (putOut as { verified?: { id?: unknown } } | null)?.verified;
    if (!verified || verified.id !== platform.id) {
      setBridge({
        k: "unverified",
        reason:
          "写入没有被写门回读确认（未确认生效）：请到渠道页核对这家平台的凭据是否落盘，这一条不算成功。",
      });
      return;
    }
    // 写完立刻校验：verify 拿的是刚落盘的凭据去问对方认不认。
    let verdictBody: unknown;
    try {
      verdictBody = await fetchJSON<unknown>(verifyUrl(platform.id, slug), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch (err: unknown) {
      const api = err instanceof ApiError ? err : null;
      if (api?.status === 404) {
        // 这个版本的后台没有校验端点：说「已保存」，但连接一律不背书。
        setBridge({ k: "unverified", reason: "已保存，连接未确认（该版本无校验端点）" });
      } else {
        setBridge({
          k: "unverified",
          reason: `已保存，连接未确认（校验请求没有成功：${api ? api.message : "服务暂时不可达"}）`,
        });
      }
      return;
    }
    const verdict = verifyResultOf(verdictBody);
    if (!verdict) {
      setBridge({ k: "unverified", reason: "已保存，连接未确认（校验结果读不出可信的结论）" });
      return;
    }
    if (verdict.state === "rejected") {
      setBridge({ k: "rejected", code: verdict.code, message: verdict.message });
      return;
    }
    if (verdict.state === "no_credentials") {
      setBridge({ k: "noCredentials", message: verdict.message });
      return;
    }
    if (verdict.state === "unsupported") {
      setBridge({ k: "unsupported", message: verdict.message });
      return;
    }
    // accepted 还要求上游确认真做过校验（ok && checked），否则结论不可信。
    if (verdict.ok && verdict.checked) {
      setBridge({ k: "verified" });
      return;
    }
    setBridge({ k: "unverified", reason: "已保存，连接未确认（校验口未确认执行）" });
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="新建员工"
        data-testid="emp-create-modal"
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-white/15 bg-[#141414] p-4 shadow-xl"
      >
        <h2 className="font-mondwest text-base">新建员工</h2>
        <p className="mt-1 text-xs text-white/50">
          提交走员工服务真接口（POST /api/employees）；本轮重试沿用同一幂等键，成功前重复点击不会产生第二个员工。
        </p>
        <div className="mt-3 flex min-w-0 flex-col gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">姓名（必填，最长 {EMP_NAME_MAX} 字）</span>
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={EMP_NAME_MAX}
              disabled={locked}
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-name"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">岗位（必填，域实测 title is required）</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              disabled={locked}
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-title"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">责任人 id（必填，真实负责人，占位符会被域拒绝）</span>
            <input
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
              maxLength={120}
              disabled={locked}
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-owner"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">职责说明（必填，作为初始版本 jobDescription）</span>
            <textarea
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              rows={3}
              disabled={locked}
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-job"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">人格 SOUL（可选；留空则按姓名/岗位/部门/职责自动生成一份）</span>
            <textarea
              value={soul}
              onChange={(e) => setSoul(e.target.value)}
              rows={4}
              disabled={locked}
              placeholder="留空即可。填写会原样写进这位员工的 SOUL.md，成为它的身份与行为基调。"
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-soul"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            <span className="text-white/55">部门（可选；创建时作为投影快照写入，之后仍以组织同步为准）</span>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              maxLength={120}
              disabled={locked}
              className="min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm"
              data-testid="emp-create-department"
            />
          </label>
          <p className="text-xs text-white/40" data-testid="emp-create-defaults-note">
            初始版本按 fail-closed 缺省构造：仅被 @ 提及触发、知识域/技能/授权为空、记忆保留 90 天、预算套用服务端缺省；创建后可在详情页补。
          </p>

          {feedback ? (
            <div
              role="alert"
              data-testid="emp-create-feedback"
              className={`flex min-w-0 flex-col gap-1 rounded-md border p-2 text-xs ${
                phase === "unknown" || phase === "unconfirmed"
                  ? "border-amber-400/40 bg-amber-400/5 text-amber-200"
                  : "border-red-400/40 bg-red-400/5 text-red-200"
              }`}
            >
              <span>{feedback.message}</span>
              {feedback.requestId !== null ? (
                <span className="text-white/45">
                  <RequestIdCopy requestId={feedback.requestId} fallback="本次请求未记录编号" />
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => void submit()}
              disabled={busy}
              aria-disabled={busy || undefined}
              data-testid="emp-create-submit"
            >
              {phase === "submitting" ? "提交中…" : phase === "verifying" ? "重读列表确认中…" : phase === "unknown" ? "同键重试" : "提交创建"}
            </Button>
            <Button size="sm" outlined onClick={onClose} disabled={busy} data-testid="emp-create-cancel">
              {phase === "unconfirmed" || phase === "unknown" ? "关闭（稍后刷新确认）" : "取消"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
