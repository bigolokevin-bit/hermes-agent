// @vitest-environment jsdom
// 版本历史回滚（2026-12-03）：回滚 = 用旧版内容新建一个版本，历史不被改写。
// 覆盖规格 Scenario: 以历史版为底稿
// 覆盖规格 Scenario: 撤销底稿
// 覆盖规格 Scenario: 底稿发布完成
// 四类失败逐条如实报（版本不存在 / no-op / 生效时间冲突 / 需要审批），
// 成功以「重读版本列表 + 重读生效配置」为准，不做乐观更新，也不说「立即生效」。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";
import type { ReactElement } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children, ...rest }: { children?: React.ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import EmployeeDetailModulePage from "@/modules/employee-detail/EmployeeDetailModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";
const ROLLBACK_URL = "/agent-api/api/employee-version-rollback";

let container: HTMLDivElement;
let root: Root;
let versionsReads = 0;
let effectiveReads = 0;

const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);
function blockText(id: string): string {
  const text = must(qid(id), id).textContent;
  if (text === null) throw new Error(`节点没有文本：${id}`);
  return text.trim();
}

const V6 = {
  id: "empv_6",
  employeeId: EMP,
  versionNo: 6,
  effectiveFrom: "2026-12-01T04:00:00.000Z",
  changeNote: "v6 当前生效",
  jobDescription: "负责产品助理工作。",
  knowledgeScopes: ["product_assistant"],
  skillRefs: [] as string[],
  grantIds: ["gr_A"],
  responsePolicy: { triggers: ["mention"], mode: "realtime" },
  memoryScope: { employeeScope: true, retentionDays: 30 },
};
const V5 = {
  ...V6,
  id: "empv_5",
  versionNo: 5,
  effectiveFrom: "2026-11-21T04:00:00.000Z",
  changeNote: "v5 旧版",
};

type Handler = (url: string, init?: RequestInit) => Promise<unknown>;

function serve(handler: Handler) {
  vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => {
    if (url.startsWith("/agent-api/api/employee-versions")) versionsReads += 1;
    if (url.startsWith("/agent-api/api/effective-config")) effectiveReads += 1;
    return handler(url, init);
  }) as never);
}

/** 回滚成功后的版本列表：新版本 v7 进入列表（证明成功来自重读，不是本地乐观插入）。 */
function versionsAfter(): Promise<unknown> {
  return Promise.resolve({ items: [{ ...V6, id: "empv_7", versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z", changeNote: "回滚自 v5" }, V6, V5] });
}

function apiError(status: number, code: string, url = ROLLBACK_URL): ApiError {
  return new ApiError(code, { status, body: JSON.stringify({ code, message: code }), url, requestId: `rid-${code}` });
}

async function renderVersions() {
  await act(async () => {
    root.render(
      <MemoryRouter key="config" initialEntries={[`/employees/${encodeURIComponent(EMP)}?zone=config`]}>
        <EmployeeDetailModulePage employeeId={EMP} />
      </MemoryRouter> as ReactElement,
    );
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
  await press("edcfg-rail-item-versions");
}

async function press(testid: string) {
  const el = qid(testid) as HTMLElement | null;
  expect(el, testid).toBeTruthy();
  await act(async () => {
    el!.click();
  });
  for (let i = 0; i < 5; i += 1) await act(async () => {});
}

beforeEach(() => {
  document.cookie = "console_csrf=csrf-test; path=/";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  versionsReads = 0;
  effectiveReads = 0;
  vi.mocked(fetchJSON).mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("员工详情 · 版本历史回滚", () => {
  it("以历史版为底稿：点「回滚到此版本」→ 二次确认写明「新建版本、不改写历史」，确认前零写请求", async () => {
    serve((url) => (url.startsWith("/agent-api/api/employee-versions") ? Promise.resolve({ items: [V6, V5] }) : Promise.resolve({})));
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    const confirm = blockText("edcfg-vers-rollback-confirm-1");
    expect(confirm).toContain("回滚=用这个版本的内容新建一个版本，历史版本不会被改写");
    expect(qid("edcfg-vers-rollback-confirm-0")).toBeNull();
    expect(
      vi.mocked(fetchJSON).mock.calls.filter((call) => (call[1] as RequestInit | undefined)?.method === "POST"),
    ).toHaveLength(0);
  });

  it("撤销底稿：确认块收起，列表与生效配置都没有变化，仍然零写请求", async () => {
    serve((url) => (url.startsWith("/agent-api/api/employee-versions") ? Promise.resolve({ items: [V6, V5] }) : Promise.resolve({})));
    await renderVersions();
    const rowsBefore = [blockText("edcfg-vers-row-0"), blockText("edcfg-vers-row-1")];
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-cancel-1");
    expect(qid("edcfg-vers-rollback-confirm-1")).toBeNull();
    expect([blockText("edcfg-vers-row-0"), blockText("edcfg-vers-row-1")], "取消不改列表").toEqual(rowsBefore);
    expect(
      vi.mocked(fetchJSON).mock.calls.filter((call) => (call[1] as RequestInit | undefined)?.method === "POST"),
    ).toHaveLength(0);
  });

  it("底稿发布完成：确认后 POST 同一端点，v7 由重读落地，v5 行内容逐字未变", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") {
        return Promise.resolve({ id: "empv_7", versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z" });
      }
      if (url.startsWith("/agent-api/api/employee-versions")) {
        return versionsReads === 1 ? Promise.resolve({ items: [V6, V5] }) : versionsAfter();
      }
      if (url.startsWith("/agent-api/api/effective-config")) {
        return Promise.resolve({ version: { versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z" } });
      }
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");

    const post = vi.mocked(fetchJSON).mock.calls.find((call) => call[0] === ROLLBACK_URL);
    expect(post).toBeTruthy();
    expect((post?.[1] as RequestInit).method).toBe("POST");
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({ employeeId: EMP, versionId: "empv_5" });

    const ok = blockText("edcfg-vers-rollback-ok");
    expect(ok).toContain("已创建新版本 v7");
    expect(ok).toContain("生效时间 2026-12-03 12:00");
    expect(ok).toContain("历史版本没有被改写");
    expect(ok).not.toContain("立即生效");
    expect(qid("edcfg-vers-rollback-fail")).toBeNull();

    expect(versionsReads).toBeGreaterThanOrEqual(2);
    expect(effectiveReads).toBeGreaterThanOrEqual(1);
    expect(blockText("edcfg-vers-row-0")).toContain("v7");
    // 旧版内容逐字未变：v5 行退到第三位，changeNote 原样。
    expect(blockText("edcfg-vers-row-2")).toContain("v5 旧版");
  });

  it("④版本不存在（404 employee.version_not_found）：点名缺哪个版本，不显示成功", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") return Promise.reject(apiError(404, "employee.version_not_found"));
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    const fail = blockText("edcfg-vers-rollback-fail");
    expect(fail).toContain("employee.version_not_found");
    expect(fail).toContain("v5");
    expect(fail).toContain("不存在");
    expect(qid("edcfg-vers-rollback-ok")).toBeNull();
  });

  it("⑤回滚到当前版本（400 employee.rollback_noop）：如实写不产生新版本，不显示成功", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") return Promise.reject(apiError(400, "employee.rollback_noop"));
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    const fail = blockText("edcfg-vers-rollback-fail");
    expect(fail).toContain("employee.rollback_noop");
    expect(fail).toContain("就是当前生效版本");
    expect(fail).toContain("不会产生新版本");
    expect(qid("edcfg-vers-rollback-ok")).toBeNull();
  });

  it("⑥生效时间冲突（409 employee.version_effective_conflict）：说明必须严格晚于最新版", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") return Promise.reject(apiError(409, "employee.version_effective_conflict"));
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    const fail = blockText("edcfg-vers-rollback-fail");
    expect(fail).toContain("employee.version_effective_conflict");
    expect(fail).toContain("严格晚于最新版");
    expect(qid("edcfg-vers-rollback-ok")).toBeNull();
  });

  it("⑦需要审批（409 employee.version_requires_approval）：必须点名 approvalRef", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") return Promise.reject(apiError(409, "employee.version_requires_approval"));
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    const fail = blockText("edcfg-vers-rollback-fail");
    expect(fail).toContain("approvalRef");
    expect(fail).toContain("employee.version_requires_approval");
    expect(fail).not.toContain("保存失败");
    expect(qid("edcfg-vers-rollback-ok")).toBeNull();
  });

  it("⑧重读生效配置失败：版本已创建但如实写「生效时机未知」，不猜生效时间", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") {
        return Promise.resolve({ id: "empv_7", versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z" });
      }
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      if (url.startsWith("/agent-api/api/effective-config")) return Promise.reject(new Error("boom"));
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    expect(blockText("edcfg-vers-rollback-reread")).toContain("生效时机未知");
    const ok = blockText("edcfg-vers-rollback-ok");
    expect(ok).toContain("生效时机未知");
    expect(ok).not.toContain("立即生效");
  });

  it("⑨读回没有版本行：仍说「生效时机未知」，不是「立即生效」", async () => {
    serve((url, init) => {
      if (url === ROLLBACK_URL && init?.method === "POST") {
        return Promise.resolve({ id: "empv_7", versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z" });
      }
      if (url.startsWith("/agent-api/api/employee-versions")) return Promise.resolve({ items: [V6, V5] });
      if (url.startsWith("/agent-api/api/effective-config")) return Promise.resolve({});
      return Promise.resolve({});
    });
    await renderVersions();
    await press("edcfg-vers-rollback-1");
    await press("edcfg-vers-rollback-go-1");
    expect(blockText("edcfg-vers-rollback-reread")).toContain("没有回传版本行");
    expect(blockText("edcfg-vers-rollback-ok")).toContain("生效时机未知");
    expect(blockText("edcfg-vers-rollback-ok")).not.toContain("立即生效");
  });
});
