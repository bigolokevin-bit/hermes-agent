// @vitest-environment jsdom
/**
 * 2026-12-02 假状态审计 P0-2：逐节生效声明（`edcfg-effect-<节>`）。
 *
 * 判据只判目标节的块，不扫整页：每节的说法必须与它自己的写口一致，
 * 页级那句话不许替各节承诺生效时机。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { fetchJSON } from "@/lib/api";
import { must } from "@/test/must";
import EmployeeDetailModulePage from "@/modules/employee-detail/EmployeeDetailModulePage";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";
const PROFILE = "emp-a3f1b2c4";

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const page = <EmployeeDetailModulePage employeeId={EMP} />;

const EMPLOYEE = {
  id: EMP,
  name: "小鲤",
  title: "客服专员",
  department: "产品部",
  lifecycleState: "active",
  revision: 3,
};

/** 十节各自最少需要的读口形状；其余一律空对象，只为让本节渲染出来。 */
function serveAll(overrides?: (url: string, init?: RequestInit) => Promise<unknown> | null) {
  vi.mocked(fetchJSON).mockImplementation(((url: string, init?: RequestInit) => {
    const hit = overrides?.(url, init) ?? null;
    if (hit) return hit;
    if (url.includes("/agent-api/api/employee?id=")) {
      return Promise.resolve(init?.method === "PATCH" ? { ...EMPLOYEE, revision: 4 } : EMPLOYEE);
    }
    if (url.includes("/agent-api/api/effective-config")) {
      return Promise.resolve({ grants: [], version: { versionNo: 1, knowledgeScopes: [] }, snapshotRef: "snap_1" });
    }
    if (url.includes("/agent-api/api/workstations")) return Promise.resolve({ items: [] });
    if (url.includes("/agent-api/api/approvals")) return Promise.resolve({ items: [] });
    if (url.includes("/agent-api/api/matrix")) {
      return Promise.resolve({ items: [{ employeeId: EMP, skillCount: 1, skillRefs: ["kb"] }] });
    }
    if (url.includes("/api/skills")) return Promise.resolve([{ name: "kb", enabled: true }]);
    if (url.includes("/api/tools/toolsets")) {
      return Promise.resolve({ toolsets: [{ name: "core", label: "核心工具", enabled: true }] });
    }
    if (url.includes("/agent-api/api/employee-versions")) {
      return Promise.resolve({ items: [{ id: "empv_1", versionNo: 1, effectiveFrom: "2026-11-20T02:00:00Z" }] });
    }
    if (url.includes(`/api/profiles/${PROFILE}/soul`)) return Promise.resolve({ content: "你是谁", exists: true });
    if (url.includes("/api/profiles")) {
      return Promise.resolve({ profiles: [{ name: PROFILE, model: "deepseek-v4", provider: "opencode-go" }] });
    }
    return Promise.resolve({});
  }) as never);
}

async function renderAt(entry: string) {
  await act(async () => {
    root.render(
      <MemoryRouter key={entry} initialEntries={[entry]}>
        <Routes>
          <Route path="/employees/:employeeId" element={<>{page}</>} />
        </Routes>
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

const at = (zone: string) => `/employees/${encodeURIComponent(EMP)}?zone=${zone}`;

const qid = (id: string) => container.querySelector(`[data-testid="${id}"]`);

async function press(testid: string) {
  const el = qid(testid) as HTMLElement | null;
  expect(el, testid).toBeTruthy();
  await act(async () => {
    el!.click();
  });
  for (let i = 0; i < 4; i += 1) await act(async () => {});
}

async function openSub(sub: string) {
  await renderAt(at("config"));
  await press(`edcfg-rail-item-${sub}`);
}

/** 本节声明节点的文本（缺失即抛，不许空串兜底）。 */
function effectText(section: string): string {
  return must(qid(`edcfg-effect-${section}`), `edcfg-effect-${section}`).textContent ?? "";
}

/** 逐节口径表：节 → 期望生效条件（`readonly` 是只读节，不是写口）。 */
const EFFECTS: ReadonlyArray<{ sub: string; effect: string; text: string }> = [
  { sub: "identity", effect: "archive-write", text: "生效条件：立即写入员工档案，不产生新版本" },
  { sub: "lifecycle", effect: "live", text: "生效条件：立即生效" },
  { sub: "permission", effect: "unknown", text: "生效条件未知" },
  { sub: "capability", effect: "next-session", text: "生效条件：下一次新会话生效" },
  { sub: "tools", effect: "next-session", text: "生效条件：下一次新会话生效" },
  { sub: "budget", effect: "unknown", text: "生效条件未知" },
  { sub: "versions", effect: "unknown", text: "生效条件未知" },
  { sub: "knowledge", effect: "unknown", text: "生效条件未知" },
  { sub: "model", effect: "next-session", text: "生效条件：下一次新会话生效" },
];

describe("EmployeeDetailModulePage — 逐节生效声明（P0-2）", () => {
  it("十节各自有 edcfg-effect 声明，文本与声明值一致（逐节，不扫整页）", async () => {
    serveAll();
    await renderAt(at("config"));
    for (const row of EFFECTS) {
      if (row.sub !== "identity") await press(`edcfg-rail-item-${row.sub}`);
      const node = must(qid(`edcfg-effect-${row.sub}`), `edcfg-effect-${row.sub}`);
      expect(node.textContent, row.sub).toBe(row.text);
      expect(node.getAttribute("data-effect"), row.sub).toBe(row.effect);
    }
    // 通信桥是第十节，深链直达。
    await renderAt(at("channels"));
    expect(effectText("channels")).toBe("生效条件：立即生效");
    expect(must(qid("edcfg-effect-channels"), "channels").getAttribute("data-effect")).toBe("live");
  });

  it("技能开关：本节写「下一次新会话生效」，同一块里不再出现「立即生效」", async () => {
    serveAll();
    await openSub("capability");
    expect(effectText("capability")).toBe("生效条件：下一次新会话生效");
    const block = must(qid("edcfg-skills"), "技能目录卡片");
    expect(block.textContent).toContain("下一次新会话生效");
    expect(block.textContent).not.toContain("立即生效");
  });

  it("工具组：本节写「下一次新会话生效」，人格节同理；身份块不得跟着说新会话", async () => {
    serveAll();
    await openSub("tools");
    expect(effectText("tools")).toBe("生效条件：下一次新会话生效");
    expect(must(qid("edcfg-tools"), "工具清单卡片").textContent).not.toContain("立即生效");

    await press("edcfg-rail-item-model");
    expect(effectText("model")).toBe("生效条件：下一次新会话生效");

    await press("edcfg-rail-item-identity");
    expect(effectText("identity")).toBe("生效条件：立即写入员工档案，不产生新版本");
    expect(must(qid("edcfg-id"), "身份卡片").textContent).not.toContain("下一次新会话生效");
  });

  it("权限与授权：两个写口口径不一 → 如实写「生效条件未知」，不冒充立即生效", async () => {
    serveAll();
    await openSub("permission");
    expect(effectText("permission")).toBe("生效条件未知");
    expect(must(qid("edcfg-perm-gates"), "四门判定卡片").textContent).not.toContain("立即生效");
  });

  it("localOnly 成功小签只有「已保存」，句子不再带「生效」二字", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveAll();
    await renderAt(at("config"));
    const input = must(qid("edcfg-id-input-title"), "职位输入") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "资深客服");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("edcfg-id-save");

    expect(qid("edcfg-save-state-kind")?.textContent?.trim()).toBe("localOnly");
    expect(qid("edcfg-save-state")?.querySelector(".edw-save-chip")?.textContent).toBe("已保存");
    const status = must(qid("edcfg-id-status"), "保存反馈").textContent ?? "";
    expect(status).toContain("已写入档案（revision 4）");
    expect(status).not.toContain("生效");
    // 生效说法只出现在本节的声明节点里（一次，且带「生效条件：」）。
    expect(effectText("identity")).toBe("生效条件：立即写入员工档案，不产生新版本");
  });

  it("页级说明不再声称每节都立即生效，改为指向逐节声明", async () => {
    serveAll();
    await renderAt(at("config"));
    const note = must(qid("edcfg-save-semantics"), "页级保存说明").textContent ?? "";
    expect(note).toContain("各节的生效时机见这一节内的说明");
    expect(note).not.toContain("都是");
    expect(note).not.toContain("一律立即生效");
    // rail title 同步：只承诺写回，不承诺统一时机。
    const tag = must(qid("edcfg-rail-tag-identity"), "左栏可改标签");
    expect(tag.getAttribute("title")).toBe("本节有写口，可在本节修改并保存；生效时机见本节内的说明");
  });

  it("P1-9: 通信桥元数据是可写节，左栏不再标只读，并真有保存口", async () => {
    serveAll((url) => {
      if (url.includes("/api/messaging/platforms?profile=default")) {
        return Promise.resolve({ platforms: [] });
      }
      if (url.includes("/api/messaging/platforms?profile=")) {
        return Promise.resolve({
          platforms: [{ id: "feishu", name: "飞书", enabled: true, configured: true, is_set: ["FEISHU_APP_ID"] }],
        });
      }
      return null;
    });
    await renderAt(at("channels"));
    const tag = must(qid("edcfg-rail-tag-channels"), "左栏通信桥标签");
    expect(tag.textContent).toBe("可改");
    expect(tag.getAttribute("title")).toBe("本节有写口，可在本节修改并保存；生效时机见本节内的说明");
    expect(tag.getAttribute("title")).not.toContain("只读");
    expect(qid("edcfg-bridge-save-feishu"), "通信桥保存口").toBeTruthy();
  });

  it("P1-10: 工具组开关成功给「已保存」与真实生效条件，不写「立即生效」", async () => {
    serveAll();
    await openSub("tools");
    await press("edcfg-tools-toggle-0");
    const saved = must(qid("edcfg-tools-toggle-saved"), "工具组保存反馈").textContent ?? "";
    expect(saved).toContain("已保存");
    expect(saved).toContain("下一次新会话生效");
    expect(saved).not.toContain("立即生效");
  });

  it("版本节：回滚写新版本，不承诺任何生效时机", async () => {
    serveAll();
    await openSub("versions");
    expect(effectText("versions")).toBe("生效条件未知");
    const block = must(qid("edcfg-vers"), "版本卡片").textContent ?? "";
    expect(block).not.toContain("保存后立即生效");
    expect(block).not.toContain("立即生效");
  });
});
