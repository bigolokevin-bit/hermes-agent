// @vitest-environment jsdom
// 覆盖规格 Scenario: 有写口的分类
// 覆盖规格 Scenario: 无写口的分类
// 覆盖规格 Scenario: 档案已存在
// 覆盖规格 Scenario: 保存失败
// 覆盖规格 Scenario: 档案尚不存在
// 覆盖规格 Scenario: 员工编号无法映射到档案
// 覆盖规格 Scenario: 停用某工具组
// 覆盖规格 Scenario: 开关失败
// 覆盖规格 Scenario: 回包缺标识的行
// 覆盖规格 Scenario: 启用一条技能
// 覆盖规格 Scenario: 锁定项
// 覆盖规格 Scenario: 读口失败或无法解析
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
import { ApiError } from "@/lib/api-error";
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
      // 真实形制：裸数组（tools.py 直接 return result），不是 {toolsets: [...]}
      return Promise.resolve([{ name: "core", label: "核心工具", enabled: true }]);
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
  { sub: "identity", effect: "archive-write", text: "保存后立即生效（不会生成新版本）。" },
  { sub: "lifecycle", effect: "live", text: "保存后立即生效。" },
  { sub: "permission", effect: "unknown", text: "平台没有说明何时生效。" },
  { sub: "capability", effect: "next-session", text: "保存后，下一次对话开始时生效。" },
  { sub: "tools", effect: "next-session", text: "保存后，下一次对话开始时生效。" },
  { sub: "budget", effect: "archive-write", text: "保存后立即生效（不会生成新版本）。" },
  { sub: "knowledge", effect: "archive-write", text: "保存后立即生效（不会生成新版本）。" },
  { sub: "model", effect: "next-session", text: "保存后，下一次对话开始时生效。" },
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
    expect(effectText("channels")).toBe("保存后立即生效。");
    expect(must(qid("edcfg-effect-channels"), "channels").getAttribute("data-effect")).toBe("live");
  });

  it("技能开关：本节写「下一次对话开始时生效」，同一块里不再出现「立即生效」", async () => {
    serveAll();
    await openSub("capability");
    expect(effectText("capability")).toBe("保存后，下一次对话开始时生效。");
    const block = must(qid("edcfg-skills"), "技能目录卡片");
    expect(block.textContent).toContain("下一次对话开始时生效");
    expect(block.textContent).not.toContain("立即生效");
  });

  it("工具组：本节写「下一次对话开始时生效」，人格节同理；身份块不得跟着说新会话", async () => {
    serveAll();
    await openSub("tools");
    expect(effectText("tools")).toBe("保存后，下一次对话开始时生效。");
    expect(must(qid("edcfg-tools"), "工具清单卡片").textContent).not.toContain("立即生效");

    await press("edcfg-rail-item-model");
    expect(effectText("model")).toBe("保存后，下一次对话开始时生效。");

    await press("edcfg-rail-item-profile");
    expect(effectText("identity")).toBe("保存后立即生效（不会生成新版本）。");
    expect(must(qid("edcfg-id"), "身份卡片").textContent).not.toContain("下一次对话开始时生效");
  });

  it("权限与授权：两个写口口径不一 → 如实写「平台没有说明何时生效。」，不冒充立即生效", async () => {
    serveAll();
    await openSub("permission");
    expect(effectText("permission")).toBe("平台没有说明何时生效。");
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
    expect(status).toContain("已写入档案（版本 4）");
    expect(status).not.toContain("生效");
    // 生效说法只出现在本节的声明节点里（一次，且带「生效条件：」）。
    expect(effectText("identity")).toBe("保存后立即生效（不会生成新版本）。");
  });

  it("页级说明不再声称每节都立即生效，改为指向逐节声明", async () => {
    serveAll();
    await renderAt(at("config"));
    // wave-4C：页级保存说明整段删除（减法）；生效说法只在各节 EffectNote。
    expect(qid("edcfg-save-semantics")).toBeNull();

    // rail title 同步：只承诺写回，不承诺统一时机。
    const tag = must(qid("edcfg-rail-tag-profile"), "左栏可改标签");
    expect(tag.getAttribute("title")).toBe("可修改；保存后何时生效见下方一行");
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
    expect(tag.textContent).toBe("可修改");
    expect(tag.getAttribute("title")).toBe("可修改；保存后何时生效见下方一行");
    expect(tag.getAttribute("title")).not.toContain("只读");
    expect(qid("edcfg-bridge-save-feishu"), "通信桥保存口").toBeTruthy();
  });

  it("P1-10: 工具组开关成功给「已保存」与真实生效条件，不写「立即生效」", async () => {
    serveAll();
    await openSub("tools");
    await press("edcfg-tools-toggle-0");
    const saved = must(qid("edcfg-tools-toggle-saved"), "工具组保存反馈").textContent ?? "";
    expect(saved).toContain("已保存");
    expect(saved).toContain("下一次对话开始时生效");
    expect(saved).not.toContain("立即生效");
  });

});

/**
 * 配置竖栏的读写形制补充用例（console-employee-config-write）：每一条都断言
 * 该 Scenario 的可见结果，形制沿用本档 serveAll / openSub / press。
 */
describe("EmployeeDetailModulePage — 配置竖栏写口形制", () => {
  const textOf = (testid: string) => must(qid(testid), testid).textContent ?? "";
  const buttonOf = (testid: string) => must(qid(testid), testid) as HTMLButtonElement;

  async function typeSoul(value: string) {
    const area = must(qid("edcfg-model-soul"), "SOUL 正文") as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(area, value);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("档案已存在：档案标识与真读数上屏，身份正文可改、有未保存提示、可放弃", async () => {
    serveAll();
    await openSub("model");
    expect(textOf("edcfg-model-profile")).toBe(PROFILE);
    expect(textOf("edcfg-model-model")).toContain("deepseek-v4");
    expect(textOf("edcfg-model-provider")).toContain("opencode-go");
    expect((must(qid("edcfg-model-soul"), "SOUL 正文") as HTMLTextAreaElement).value).toBe("你是谁");

    await typeSoul("新的人格正文");
    expect(textOf("edcfg-model-dirty")).toBe("未保存改动");

    await press("edcfg-model-reset");
    expect((must(qid("edcfg-model-soul"), "SOUL 正文") as HTMLTextAreaElement).value).toBe("你是谁");
    expect(qid("edcfg-model-dirty")).toBeNull();
  });

  it("保存失败：原地报失败原因与请求编号，编辑内容不丢", async () => {
    serveAll((url, init) => {
      if (String(url).endsWith("/soul") && init?.method === "PUT") {
        return Promise.reject(
          new ApiError("身份正文没有保存成功：上游写入被拒。", {
            status: 500,
            body: "",
            url: String(url),
            requestId: "req-soul-9",
          }),
        );
      }
      return null;
    });
    await openSub("model");
    await typeSoul("新的人格正文");
    await press("edcfg-model-save");

    expect(textOf("edcfg-model-error-save")).toContain("req-soul-9");
    expect((must(qid("edcfg-model-soul"), "SOUL 正文") as HTMLTextAreaElement).value).toBe(
      "新的人格正文",
    );
  });

  it("档案尚不存在：说明「打开一次对话会自动创建」，不建空档、不显示猜测值", async () => {
    serveAll((url) => {
      if (String(url).startsWith("/api/profiles") && String(url).endsWith("/soul")) {
        return Promise.resolve({ content: "", exists: false });
      }
      if (String(url).startsWith("/api/profiles")) return Promise.resolve({ profiles: [] });
      return null;
    });
    await openSub("model");

    const note = textOf("edcfg-model-absent");
    expect(note).toContain("打开一次它的对话会自动创建");
    expect(note).toContain("不抢先建档");
    expect(qid("edcfg-model-soul")).toBeNull();
    const wrote = vi
      .mocked(fetchJSON)
      .mock.calls.some((call) => (call[1] as { method?: string } | undefined)?.method === "POST");
    expect(wrote).toBe(false);
  });

  it("员工编号无法映射到档案：本节不展示模型与人设，也没有可提交的写控件", async () => {
    serveAll();
    const weird = "emp___";
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/employees/${encodeURIComponent(weird)}?zone=config`]}>
          <Routes>
            <Route path="/employees/:employeeId" element={<EmployeeDetailModulePage employeeId={weird} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
    await press("edcfg-rail-item-model");

    expect(textOf("edcfg-model-note")).toContain("无法映射到运行时档案名");
    expect(qid("edcfg-model-soul")).toBeNull();
    expect(qid("edcfg-model-assign-save")).toBeNull();
  });

  it("工具组读口回裸数组（真实形制）：按组渲染，不把真行数读成空集", async () => {
    serveAll((url) => {
      if (String(url).startsWith("/api/tools/toolsets")) {
        // tools.py 的 get_toolsets 直接 return result：裸数组，没有 toolsets 键
        return Promise.resolve([
          { name: "web", label: "Web Search & Scraping", enabled: false },
          { name: "terminal", label: "Terminal", enabled: true },
        ]);
      }
      return null;
    });
    await openSub("tools");
    expect(textOf("edcfg-tools-group-0")).toContain("Web Search");
    expect(textOf("edcfg-tools-group-0")).toContain("已启用 否");
    expect(qid("edcfg-tools-empty")).toBeNull();
  });
  it("PC-3/3.3: 子工具徽章与能力页同名——中文主线、英文进 title 括注，目录未收录照实显英文名", async () => {
    serveAll((url) => {
      if (String(url).startsWith("/api/tools/toolsets")) {
        return Promise.resolve([
          { name: "web", label: "Web Search & Scraping", enabled: true, tools: ["web_search", "unlisted_tool_xyz"] },
        ]);
      }
      return null;
    });
    await openSub("tools");
    const group = container.querySelector('[data-testid="edcfg-tools-group-0"]');
    expect(group?.textContent).toContain("网页搜索");
    expect(group?.textContent).not.toContain("web_search");
    expect(container.querySelector('[title="网页搜索（web_search）"]')).toBeTruthy();
    // 目录未收录：不猜中文名，照实显英文名，title 即原名
    expect(group?.textContent).toContain("unlisted_tool_xyz");
    expect(container.querySelector('[title="unlisted_tool_xyz"]')).toBeTruthy();
  });
  it("停用某工具组：刷新后该组显示未启用，并写明下一次对话开始时生效", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let enabled = true;
    const writes: Array<{ url: string; init?: RequestInit }> = [];
    serveAll((url, init) => {
      if (String(url).includes("/agent-api/api/tools/toolsets/")) {
        writes.push({ url: String(url), init });
        enabled = JSON.parse(String(init?.body)).enabled === true;
        return Promise.resolve({ ok: true, verified: { name: "core", enabled } });
      }
      if (String(url).startsWith("/api/tools/toolsets")) {
        return Promise.resolve([{ name: "core", label: "核心工具", enabled }]);
      }
      return null;
    });
    await openSub("tools");
    expect(textOf("edcfg-tools-group-0")).toContain("已启用 是");

    await press("edcfg-tools-toggle-0");

    expect(textOf("edcfg-tools-group-0")).toContain("已启用 否");
    expect(textOf("edcfg-tools")).toContain("下一次对话开始时生效");
    // 写口必须经 BFF 写门：URL 换门、三门头齐备、体里带同一 profile。
    expect(writes).toHaveLength(1);
    expect(writes[0].url).toBe("/agent-api/api/tools/toolsets/core");
    const headers = writes[0].init?.headers as Record<string, string>;
    expect(headers["x-console-write"]).toBe("1");
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(String(headers["Idempotency-Key"])).toMatch(/^toolset-toggle-/);
    expect(JSON.parse(String(writes[0].init?.body)).profile).toBe(PROFILE);
    // all_channels：开关必须一并落到 cli/feishu/api_server——网关按会话来源取组，
    // 只写 cli 会让飞书会话继续拿到该工具组（界面写停用、实际没用）。
    expect(JSON.parse(String(writes[0].init?.body)).all_channels).toBe(true);
  });

  it("工具组回包 2xx 但回读没确认开关值：上屏「未确认生效」", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveAll((url) => {
      if (String(url).includes("/agent-api/api/tools/toolsets/")) {
        return Promise.resolve({ ok: true, verified: { name: "core", enabled: true } });
      }
      if (String(url).startsWith("/api/tools/toolsets")) {
        return Promise.resolve({ toolsets: [{ name: "core", label: "核心工具", enabled: true }] });
      }
      return null;
    });
    await openSub("tools");
    await press("edcfg-tools-toggle-0");
    expect(textOf("edcfg-tools-toggle-error")).toContain("未确认生效");
  });

  it("工具组开关没有 CSRF cookie：不发写入请求，说明要登录", async () => {
    document.cookie = "console_csrf=; path=/; max-age=0";
    let writes = 0;
    serveAll((url) => {
      if (String(url).includes("/agent-api/api/tools/toolsets/")) {
        writes += 1;
        return Promise.resolve({ ok: true });
      }
      if (String(url).startsWith("/api/tools/toolsets")) {
        return Promise.resolve({ toolsets: [{ name: "core", label: "核心工具", enabled: true }] });
      }
      return null;
    });
    await openSub("tools");
    await press("edcfg-tools-toggle-0");
    expect(writes).toBe(0);
    expect(textOf("edcfg-tools-toggle-error")).toContain("登录");
  });

  it("开关失败：卡片内点名是哪个组，其余组状态不被改动", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveAll((url, init) => {
      if (String(url).includes("/agent-api/api/tools/toolsets/") && init?.method === "PUT") {
        return Promise.reject(
          new ApiError("上游拒绝了这次写入。", { status: 502, body: "", url: String(url) }),
        );
      }
      return null;
    });
    await openSub("tools");
    await press("edcfg-tools-toggle-0");

    expect(textOf("edcfg-tools-toggle-error")).toContain("core");
    expect(textOf("edcfg-tools-group-0")).toContain("已启用 是");
    expect(qid("edcfg-tools-toggle-saved")).toBeNull();
  });

  it("回包缺标识的行：没有组名的行开关禁用，不猜测组名发起写入", async () => {
    serveAll((url) =>
      String(url).startsWith("/api/tools/toolsets")
        ? Promise.resolve({ toolsets: [{ label: "没有组名的一行", enabled: true }] })
        : null,
    );
    await openSub("tools");

    expect(buttonOf("edcfg-tools-toggle-0").disabled).toBe(true);
    const writes = vi
      .mocked(fetchJSON)
      .mock.calls.filter(
        (call) =>
          String(call[0]).includes("/tools/toolsets/") &&
          (call[1] as { method?: string } | undefined)?.method === "PUT",
      );
    expect(writes).toHaveLength(0);
  });

  it("启用一条技能：刷新后该技能显示已启用，并写明下一次对话开始时生效", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    let enabled = false;
    const writes: Array<{ url: string; init?: RequestInit }> = [];
    serveAll((url, init) => {
      if (String(url).includes("/api/skills")) {
        if (init?.method === "PUT") {
          writes.push({ url: String(url), init });
          enabled = JSON.parse(String(init.body)).enabled === true;
          return Promise.resolve({ ok: true, verified: { name: "kb", enabled } });
        }
        return Promise.resolve([{ name: "kb", enabled, locked: false }]);
      }
      return null;
    });
    await openSub("capability");
    expect(textOf("edcfg-skills-row-0")).toContain("否");

    await press("edcfg-skills-toggle-0");

    expect(textOf("edcfg-skills-row-0")).toContain("是");
    expect(textOf("edcfg-skills-list")).toContain("下一次对话开始时生效");
    expect(qid("edcfg-skills-toggle-error")).toBeNull();
    // 写口必须经 BFF 写门：URL 换门、三门头齐备、体里带同一 profile。
    expect(writes).toHaveLength(1);
    expect(writes[0].url).toBe("/agent-api/api/skills/toggle");
    const headers = writes[0].init?.headers as Record<string, string>;
    expect(headers["x-console-write"]).toBe("1");
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(String(headers["Idempotency-Key"])).toMatch(/^skill-toggle-/);
    expect(JSON.parse(String(writes[0].init?.body)).profile).toBe(PROFILE);
  });

  it("回包 2xx 但回读没确认开关值：上屏「未确认生效」，不谎报已生效", async () => {
    document.cookie = "console_csrf=csrf-test; path=/";
    serveAll((url, init) => {
      if (String(url).includes("/api/skills")) {
        if (init?.method === "PUT") {
          return Promise.resolve({ ok: true, verified: { name: "kb", enabled: false } });
        }
        return Promise.resolve([{ name: "kb", enabled: false, locked: false }]);
      }
      return null;
    });
    await openSub("capability");
    await press("edcfg-skills-toggle-0");
    expect(textOf("edcfg-skills-toggle-error")).toContain("未确认生效");
  });

  it("没有 CSRF cookie：不发写入请求，说明要登录", async () => {
    document.cookie = "console_csrf=; path=/; max-age=0";
    let writes = 0;
    serveAll((url, init) => {
      if (String(url).includes("/api/skills")) {
        if (init?.method === "PUT") {
          writes += 1;
          return Promise.resolve({ ok: true });
        }
        return Promise.resolve([{ name: "kb", enabled: false, locked: false }]);
      }
      return null;
    });
    await openSub("capability");
    await press("edcfg-skills-toggle-0");
    expect(writes).toBe(0);
    expect(textOf("edcfg-skills-toggle-error")).toContain("登录");
  });

  it("读口失败或无法解析：按失败呈现（原因 + 重试），不显示空清单、不显示 0", async () => {
    let reads = 0;
    serveAll((url, init) => {
      if (String(url).startsWith("/api/skills")) {
        reads += 1;
        if (init?.method === "PUT") return Promise.resolve({ ok: true });
        return Promise.reject(
          new ApiError("技能读口返回了无法解析的内容。", {
            status: 500,
            body: "",
            url: String(url),
          }),
        );
      }
      return null;
    });
    await openSub("capability");

    const block = must(qid("edcfg-skills-failed"), "技能失败块");
    expect(block.textContent ?? "").toContain("无法解析");
    expect(qid("edcfg-skills-list")).toBeNull();
    expect(textOf("edcfg-cap")).not.toContain("0 项挂载");

    const retry = [...block.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes("重试"),
    );
    expect(retry, "失败态要有重试入口").toBeTruthy();
    const before = reads;
    await act(async () => {
      retry!.click();
    });
    for (let i = 0; i < 4; i += 1) await act(async () => {});
    expect(reads).toBe(before + 1);
  });

  it("锁定项：该行显示「已锁定」，开关不可用", async () => {
    serveAll((url) =>
      String(url).startsWith("/api/skills")
        ? Promise.resolve([{ name: "kb", enabled: true, locked: true }])
        : null,
    );
    await openSub("capability");

    expect(textOf("edcfg-skills-locked-0")).toBe("已锁定");
    expect(buttonOf("edcfg-skills-toggle-0").disabled).toBe(true);
  });
});

// ------------------------------------------------------------------ *
// wave-4C：六分类结构 + 变更记录迁移 + 默认视图禁术语
// ------------------------------------------------------------------ *
describe("配置页六分类（wave-4C）", () => {
  it("左栏只有六项：基本资料 / 权限与访问 / 工作能力 / 知识与记忆 / 通信渠道 / 费用与用量", () => {
    serveAll();
    return renderAt(at("config")).then(() => {
      const rail = qid("edcfg-rail");
      const items = Array.from(rail?.querySelectorAll("[data-sub]") ?? []).map((el) => ({
        id: el.getAttribute("data-sub"),
        label: (el.textContent ?? "").trim(),
      }));
      // 标签里还挂着状态签，取首段即可。
      expect(items.map((i) => i.id)).toEqual(["profile", "access", "capability", "knowledge", "channels", "budget"]);
      // PC-5/R-CONFIG-1：六标签逐一断言（此前只钉首项，台账 3.1 验收的「左栏六项」要逐字核）。
      const expectLabels: ReadonlyArray<[string, string]> = [
        ["profile", "基本资料"], ["access", "权限与访问"], ["capability", "工作能力"],
        ["knowledge", "知识与记忆"], ["channels", "通信渠道"], ["budget", "费用与用量"],
      ];
      for (const [id, label] of expectLabels) {
        expect(items.find((i) => i.id === id)?.label.startsWith(label), id).toBe(true);
      }
      expect(qid("edcfg-rail-item-proposals")).toBeNull();
      expect(qid("edcfg-rail-item-versions")).toBeNull();
    });
  });
  it("PC-5：权限摘要与 375 分类下拉在默认配置视图存在（六选项齐）", async () => {
    serveAll();
    await renderAt(at("config"));
    // 1440 首屏「基本资料 + 权限摘要」的摘要段。
    const summary = qid("edcfg-permission-summary");
    expect(summary).toBeTruthy();
    expect((summary?.textContent ?? "").includes("权限摘要")).toBe(true);
    // 375 档 RailGrid 的一行下拉（≤767px 显 select 隐竖排 nav）。
    expect(qid("edcfg-rail-select")).toBeTruthy();
    for (const id of ["profile", "access", "capability", "knowledge", "channels", "budget"]) {
      expect(qid(`edcfg-rail-option-${id}`), id).toBeTruthy();
    }
  });
  it("PC-5：?sub=proposals 深链与 versions 同形（落基本资料 + 指路变更记录横幅）", async () => {
    serveAll();
    await renderAt(at("config&sub=proposals"));
    expect(qid("edcfg-changes-moved")).toBeTruthy();
    const link = qid("edcfg-changes-moved")?.querySelector("a");
    expect(link?.getAttribute("href") ?? "").toContain("zone=evidence");
    expect(link?.getAttribute("href") ?? "").toContain("sub=changes");
    expect(qid("edcfg-rail")?.querySelector('[data-sub="profile"]')?.getAttribute("aria-current")).toBe("true");
  });

  it("旧 ?sub=versions|proposals 深链仍可达，并指向证据区「变更记录」", async () => {
    serveAll();
    await renderAt(at("config&sub=versions"));
    expect(qid("edcfg-changes-moved")).toBeTruthy();
    const link = qid("edcfg-changes-moved")?.querySelector("a");
    expect(link?.getAttribute("href") ?? "").toContain("zone=evidence");
    expect(link?.getAttribute("href") ?? "").toContain("sub=changes");
    // 落到基本资料（原身份与组织），页面不报未识别分区。
    expect(qid("edcfg-rail")?.querySelector('[data-sub="profile"]')?.getAttribute("aria-current")).toBe("true");
  });

  it("证据 ?sub=changes 打开配置变更提案与历史版本（不再占配置栏）", async () => {
    serveAll();
    await renderAt(at("evidence&sub=changes"));
    const rail = qid("edevi-rail");
    expect(rail?.querySelector('[data-sub="changes"]')?.getAttribute("aria-current")).toBe("true");
    expect(qid("edcfg-proposal-panel")).toBeTruthy();
    expect(qid("edcfg-vers")).toBeTruthy();
  });

  it("默认可见视图不再出现工程术语（写口/读口/回包/上游/BFF/config.yaml/真 0/骨架/不猜值）", async () => {
    serveAll();
    await renderAt(at("config"));
    const text = container.textContent ?? "";
    for (const banned of ["写口", "读口", "回包", "上游", "BFF", "GAP-", "config.yaml", "真 0", "骨架", "不猜值"]) {
      expect(text, banned).not.toContain(banned);
    }
    // 页级保存语义段已删除。
    expect(qid("edcfg-save-semantics")).toBeNull();
  });
});
