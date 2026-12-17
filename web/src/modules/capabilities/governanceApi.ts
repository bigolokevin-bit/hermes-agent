/**
 * S9 capability-governance data layer — 能力治理（/capabilities?tab=governance）.
 *
 * BFF-ROUTE-MATRIX rows 60-67 (read-only reference repo bff-v4-serve):
 *   GET  /agent-api/api/capabilities                    -> {items: CapabilityRow[]}
 *   GET  /agent-api/api/capability?id=                 -> CapabilityRow (404 capability.not_found)
 *   GET  /agent-api/api/capability-check?capabilityId=&employeeId=&scope= -> CapabilityCheck
 *   GET  /agent-api/api/capability-grants?capabilityId=&employeeId=       -> {items: GrantRow[]}
 * Reads need `capability.read`. Writes need `capability.write` and pass the
 * console write gate (CSRF / Idempotency-Key / X-Console-Write /
 * Content-Type); when the deployment's write flag is off the BFF answers 405
 * `console.read_only` — an honest 「本环境写口未开放」, never a fake success.
 *
 * The register form mirrors the BFF allowlist validator: type ∈ tool|mcp|skill,
 * risk ∈ low|medium|high, version/owner/source non-empty strings ≤200 chars,
 * optional id (no slashes), optional signature, optional allowedScopes list of
 * non-empty strings ≤50 chars. Client-side validation exists so the person sees
 * the rule before sending; the server answer is still the truth.
 */
import { gatedWrite, type WriteOutcome } from "@/lib/gatedWrite";
import { probeOf, type ProbeOutcome } from "@/modules/audit/retention";

export { probeOf };
export type { ProbeOutcome, WriteOutcome };

export const CAPABILITIES_PATH = "/agent-api/api/capabilities";
export const CAPABILITY_PATH = "/agent-api/api/capability";
export const CAPABILITY_CHECK_PATH = "/agent-api/api/capability-check";
export const CAPABILITY_GRANTS_PATH = "/agent-api/api/capability-grants";
export const CAPABILITY_APPROVE_PATH = "/agent-api/api/capability-approve";
export const CAPABILITY_DISABLE_PATH = "/agent-api/api/capability-disable";

export const GAP = "GAP-13";
export const FIELD_REASON = "服务没有给出这一项，本页不替它猜，也不记作 0。";

export interface CapabilityRow {
  id: string | null;
  type: string | null;
  version: string | null;
  owner: string | null;
  source: string | null;
  /** Whether the BFF reported a signature; the signature material itself never rides here. */
  hasSignature: boolean | null;
  risk: string | null;
  status: string | null;
  allowedScopes: string[] | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GrantRow {
  capabilityId: string | null;
  employeeId: string | null;
  allowedScopes: string[] | null;
  grantedAt: string | null;
  grantedBy: string | null;
  revokedAt: string | null;
}

export interface CapabilityCheck {
  capabilityId: string | null;
  employeeId: string | null;
  scope: string | null;
  /** Whether the service answered this combination is allowed. */
  allowed: boolean | null;
  reason: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items = value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
  return items;
}

function capabilityOf(rec: Record<string, unknown>): CapabilityRow {
  return {
    id: text(rec.id),
    type: text(rec.type),
    version: text(rec.version),
    owner: text(rec.owner),
    source: text(rec.source),
    hasSignature: typeof rec.hasSignature === "boolean" ? rec.hasSignature : null,
    risk: text(rec.risk),
    status: text(rec.status),
    allowedScopes: stringList(rec.allowedScopes),
    createdAt: text(rec.createdAt),
    updatedAt: text(rec.updatedAt),
  };
}

/** Read the capability list answer; `null` only when `items` is not a list. */
export function readCapabilities(payload: unknown): CapabilityRow[] | null {
  if (!isRecord(payload)) return null;
  if (!Array.isArray(payload.items)) return null;
  return payload.items.map((item) => capabilityOf(isRecord(item) ? item : {}));
}

/** Read a single capability detail answer; `null` on wrong shape. */
export function readCapability(payload: unknown): CapabilityRow | null {
  if (!isRecord(payload)) return null;
  return capabilityOf(payload);
}

/** Read the grants answer; `null` only when `items` is not a list. */
export function readGrants(payload: unknown): GrantRow[] | null {
  if (!isRecord(payload)) return null;
  if (!Array.isArray(payload.items)) return null;
  return payload.items.map((item) => {
    const rec = isRecord(item) ? item : {};
    return {
      capabilityId: text(rec.capabilityId),
      employeeId: text(rec.employeeId),
      allowedScopes: stringList(rec.allowedScopes),
      grantedAt: text(rec.grantedAt),
      grantedBy: text(rec.grantedBy),
      revokedAt: text(rec.revokedAt),
    };
  });
}

/** Read the check answer; `null` on wrong shape. */
export function readCheck(payload: unknown): CapabilityCheck | null {
  if (!isRecord(payload)) return null;
  return {
    capabilityId: text(payload.capabilityId),
    employeeId: text(payload.employeeId),
    scope: text(payload.scope),
    allowed: typeof payload.allowed === "boolean" ? payload.allowed : null,
    reason: text(payload.reason),
  };
}

export interface CapabilityRegisterBody {
  id?: string;
  type: string;
  version: string;
  owner: string;
  source: string;
  signature?: string;
  risk: string;
  allowedScopes?: string[];
}

/**
 * Validate the register form the way the BFF validator will
 * (`_validate_capability_register_body`): type ∈ tool|mcp|skill,
 * risk ∈ low|medium|high, version/owner/source non-empty ≤200, optional id
 * without slashes, optional allowedScopes (each non-empty ≤50). Returns an
 * honest sentence, or null when the form may be sent.
 */
export function registerFormError(input: {
  id: string;
  type: string;
  version: string;
  owner: string;
  source: string;
  risk: string;
  scopes: string;
}): string | null {
  const types = ["tool", "mcp", "skill"];
  const risks = ["low", "medium", "high"];
  const type = input.type.trim();
  if (!types.includes(type)) return "类型要填 tool、mcp 或 skill。";
  const risk = input.risk.trim();
  if (!risks.includes(risk)) return "风险等级要填 low、medium 或 high。";
  const version = input.version.trim();
  if (version === "" || version.length > 200) return "版本要填 1–200 个字符的非空文本。";
  const owner = input.owner.trim();
  if (owner === "" || owner.length > 200) return "负责人要填 1–200 个字符的非空文本。";
  const source = input.source.trim();
  if (source === "" || source.length > 200) return "来源要填 1–200 个字符的非空文本。";
  const id = input.id.trim();
  if (id !== "" && (id.length > 64 || id.includes("/"))) return "能力 ID 可留空（由服务生成）；填了就不能带斜杠且不超过 64 个字符。";
  if (input.scopes.trim() !== "") {
    const scopes = input.scopes.split(",").map((item) => item.trim());
    for (const scope of scopes) {
      if (scope === "" || scope.length > 50) return "授权范围逗号分隔，每项 1–50 个字符，不能为空。";
    }
  }
  return null;
}

/** Validate the grant form (capabilityId + employeeId required). */
export function grantFormError(employeeId: string): string | null {
  const trimmed = employeeId.trim();
  if (trimmed === "") return "员工 ID 必填。";
  if (trimmed.length > 200) return "员工 ID 不能超过 200 个字符。";
  return null;
}

/** Validate the check form (capabilityId + employeeId + scope all required). */
export function checkFormError(employeeId: string, scope: string): string | null {
  if (employeeId.trim() === "") return "员工 ID 必填。";
  if (scope.trim() === "") return "授权范围必填（例如 web.fetch）。";
  return null;
}

/** POST a new capability through the write gate. */
export function registerCapability(body: CapabilityRegisterBody): Promise<WriteOutcome> {
  return gatedWrite(CAPABILITIES_PATH, "POST", body, "capability-register");
}

/** POST approve through the write gate; body is exactly {capabilityId}. */
export function approveCapability(capabilityId: string): Promise<WriteOutcome> {
  return gatedWrite(CAPABILITY_APPROVE_PATH, "POST", { capabilityId }, "capability-approve");
}

/** POST disable through the write gate; body is exactly {capabilityId}. */
export function disableCapability(capabilityId: string): Promise<WriteOutcome> {
  return gatedWrite(CAPABILITY_DISABLE_PATH, "POST", { capabilityId }, "capability-disable");
}

/** POST a grant through the write gate. */
export function grantCapability(input: { capabilityId: string; employeeId: string; scopes?: string[] }): Promise<WriteOutcome> {
  const body: { capabilityId: string; employeeId: string; allowedScopes?: string[] } = {
    capabilityId: input.capabilityId,
    employeeId: input.employeeId,
  };
  if (input.scopes !== undefined) body.allowedScopes = input.scopes;
  return gatedWrite(CAPABILITY_GRANTS_PATH, "POST", body, "capability-grant");
}

/** DELETE a grant through the write gate (query string, no body). */
export function revokeGrant(input: { capabilityId: string; employeeId: string }): Promise<WriteOutcome> {
  const query = `capabilityId=${encodeURIComponent(input.capabilityId)}&employeeId=${encodeURIComponent(input.employeeId)}`;
  return gatedWrite(`${CAPABILITY_GRANTS_PATH}?${query}`, "DELETE", undefined, "capability-revoke");
}