// @vitest-environment node
// retention 数据层（S10 接线后）：读取、探针、表单校验与写口委托。
// 诚实口径：缺值不记 0、未配置要说未配置、405 是写口未开放、服务原文逐字透传。

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const gw = vi.hoisted(() => ({ gatedWrite: vi.fn() }));
vi.mock("@/lib/gatedWrite", () => ({ gatedWrite: gw.gatedWrite }));

import {
  ARCHIVES_PATH,
  POLICY_PATH,
  archiveFormError,
  beijingMinute,
  codeOf,
  createArchive,
  failureSentence,
  policyFormError,
  probeOf,
  readArchives,
  readPolicy,
  savePolicy,
  writeFailureSentence,
} from "./retention";
import type { WriteOutcome } from "@/lib/gatedWrite";

function apiError(status: number, body: unknown): ApiError {
  return new ApiError("probe", {
    status,
    body: JSON.stringify(body),
    url: POLICY_PATH,
    requestId: `rid-${status}`,
  });
}

describe("readPolicy", () => {
  it("reads a full answer including configured:false defaults", () => {
    const policy = readPolicy({
      tenantId: "t1",
      hotDays: 90,
      archiveDays: 365,
      legalHold: false,
      configured: false,
      updatedAt: null,
      updatedBy: null,
    });
    expect(policy).toEqual({
      hotDays: 90,
      archiveDays: 365,
      legalHold: false,
      configured: false,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it("reads a configured policy with updatedBy", () => {
    const policy = readPolicy({
      hotDays: 30,
      archiveDays: 90,
      legalHold: true,
      configured: true,
      updatedAt: "2026-12-17T00:00:00Z",
      updatedBy: "10001",
    });
    expect(policy?.configured).toBe(true);
    expect(policy?.legalHold).toBe(true);
    expect(policy?.updatedAt).toBe("2026-12-17T00:00:00Z");
    expect(policy?.updatedBy).toBe("10001");
  });

  it("keeps a missing field null instead of inventing 0", () => {
    const policy = readPolicy({ hotDays: 10 });
    expect(policy?.archiveDays).toBeNull();
    expect(policy?.legalHold).toBeNull();
    expect(policy?.configured).toBeNull();
    expect(policy?.updatedAt).toBeNull();
    expect(policy?.updatedBy).toBeNull();
  });

  it("returns null only for a non-object payload (shape failure)", () => {
    expect(readPolicy(null)).toBeNull();
    expect(readPolicy("nope")).toBeNull();
    expect(readPolicy([1, 2])).toBeNull();
  });
});

describe("readArchives", () => {
  const archiveStub = {
    archiveId: "arc_demo",
    tenantId: "t1",
    periodStart: "2026-01-01T00:00:00Z",
    periodEnd: "2026-01-02T00:00:00Z",
    rowCount: 2,
    fileSha256: "a".repeat(64),
    storageRef: "/tmp/arc_demo.jsonl.gz",
    createdAt: "2026-01-02T00:00:00Z",
    createdBy: "10001",
  };

  it("reads the items list", () => {
    const rows = readArchives({ items: [archiveStub] });
    expect(rows).toHaveLength(1);
    expect(rows?.[0]).toEqual({
      archiveId: "arc_demo",
      periodStart: "2026-01-01T00:00:00Z",
      periodEnd: "2026-01-02T00:00:00Z",
      rowCount: 2,
      fileSha256: "a".repeat(64),
      storageRef: "/tmp/arc_demo.jsonl.gz",
      createdAt: "2026-01-02T00:00:00Z",
      createdBy: "10001",
    });
  });

  it("an empty items list is an honest empty catalogue, not null", () => {
    expect(readArchives({ items: [] })).toEqual([]);
  });

  it("missing or non-list items is a shape failure (null)", () => {
    expect(readArchives({})).toBeNull();
    expect(readArchives({ items: "nope" })).toBeNull();
    expect(readArchives(null)).toBeNull();
  });

  it("keeps missing row fields null instead of inventing 0", () => {
    const rows = readArchives({ items: [{ archiveId: "arc_x" }] });
    expect(rows?.[0]?.rowCount).toBeNull();
    expect(rows?.[0]?.periodStart).toBeNull();
    expect(rows?.[0]?.fileSha256).toBeNull();
  });
});

describe("codeOf / probeOf", () => {
  it("codeOf reads the envelope code", () => {
    expect(codeOf(apiError(404, { code: "console.unknown_route" }))).toBe("console.unknown_route");
    expect(codeOf(apiError(500, { detail: "boom" }))).toBeNull();
    expect(codeOf(new Error("plain"))).toBeNull();
  });

  it("404 console.unknown_route is 未接入, not a denial", () => {
    const outcome = probeOf(apiError(404, { code: "console.unknown_route" }));
    expect(outcome.kind).toBe("unwired");
    expect(outcome.status).toBe(404);
    expect(outcome.code).toBe("console.unknown_route");
  });

  it("403 and a bare 404 are one denied body", () => {
    expect(probeOf(apiError(403, { code: "console.forbidden" })).kind).toBe("denied");
    expect(probeOf(apiError(404, { code: "capability.not_found" })).kind).toBe("denied");
  });

  it("anything else is a nameable failure", () => {
    expect(probeOf(apiError(500, { detail: "boom" })).kind).toBe("error");
    expect(probeOf(apiError(429, { code: "console.rate_limited" })).kind).toBe("error");
    expect(probeOf(new Error("network down")).kind).toBe("error");
  });
});

describe("beijingMinute / failureSentence", () => {
  it("formats a Beijing wall clock to the minute", () => {
    expect(beijingMinute("2026-01-01T16:30:00Z")).toMatch(/2026-01-02 00:30/);
    expect(beijingMinute(null)).toBeNull();
    expect(beijingMinute("not-a-date")).toBeNull();
  });

  it("the failure sentence never prints a raw HTTP code", () => {
    expect(failureSentence(0)).toContain("连不上");
    expect(failureSentence(401)).toContain("登录");
    expect(failureSentence(500)).not.toContain("500");
  });
});

describe("writeFailureSentence", () => {
  const outcome = (kind: WriteOutcome["kind"], message: string | null = null): WriteOutcome => ({
    ok: false,
    kind,
    status: kind === "readonly" ? 405 : kind === "forbidden" ? 403 : kind === "conflict" ? 409 : 0,
    code: null,
    message,
    requestId: null,
    payload: null,
  });

  it("405 is an honest 写口未开放, never a retry hint", () => {
    const sentence = writeFailureSentence(outcome("readonly"));
    expect(sentence).toContain("写操作未开放");
    expect(sentence).toContain("没有保存");
  });

  it("403 names the missing permission, 409 names the legal hold", () => {
    expect(writeFailureSentence(outcome("forbidden"))).toContain("权限");
    expect(writeFailureSentence(outcome("conflict"))).toContain("法务保留");
  });

  it("no session and network failures say nothing was saved", () => {
    expect(writeFailureSentence(outcome("no_session"))).toContain("登录");
    expect(writeFailureSentence(outcome("network"))).toContain("没有保存");
    expect(writeFailureSentence(outcome("http"))).toContain("没有保存");
  });
});

describe("policyFormError / archiveFormError", () => {
  it("hot days is required, integer, 1..3650", () => {
    expect(policyFormError("30", "")).toBeNull();
    expect(policyFormError("", "")).not.toBeNull();
    expect(policyFormError("0", "")).not.toBeNull();
    expect(policyFormError("3651", "")).not.toBeNull();
    expect(policyFormError("30.5", "")).not.toBeNull();
  });

  it("archive days optional, integer, >= hot, <= 36500", () => {
    expect(policyFormError("30", "90")).toBeNull();
    expect(policyFormError("30", "30")).toBeNull();
    expect(policyFormError("30", "10")).not.toBeNull();
    expect(policyFormError("30", "36501")).not.toBeNull();
    expect(policyFormError("30", "x")).not.toBeNull();
  });

  it("archive maxRows optional, integer, 1..100000", () => {
    expect(archiveFormError("")).toBeNull();
    expect(archiveFormError("1")).toBeNull();
    expect(archiveFormError("100000")).toBeNull();
    expect(archiveFormError("0")).not.toBeNull();
    expect(archiveFormError("100001")).not.toBeNull();
    expect(archiveFormError("2.5")).not.toBeNull();
  });
});

describe("savePolicy / createArchive delegate through the write gate", () => {
  beforeEach(() => {
    gw.gatedWrite.mockReset();
    gw.gatedWrite.mockResolvedValue({ ok: true, kind: "ok", status: 200, code: null, message: null, requestId: null, payload: {} });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("savePolicy PUTs the policy body with a stable key prefix", async () => {
    await savePolicy({ hotDays: 30, archiveDays: 90, legalHold: true });
    expect(gw.gatedWrite).toHaveBeenCalledWith(POLICY_PATH, "PUT", { hotDays: 30, archiveDays: 90, legalHold: true }, "retention-policy");
  });

  it("createArchive POSTs {maxRows} when given, {} otherwise", async () => {
    await createArchive(500);
    expect(gw.gatedWrite).toHaveBeenCalledWith(ARCHIVES_PATH, "POST", { maxRows: 500 }, "audit-archive");
    await createArchive();
    expect(gw.gatedWrite).toHaveBeenCalledWith(ARCHIVES_PATH, "POST", {}, "audit-archive");
  });
});