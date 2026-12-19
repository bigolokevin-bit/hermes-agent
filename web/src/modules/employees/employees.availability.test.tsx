// @vitest-environment jsdom
/**
 * 第四轮并排验收 C 的护栏：三态口径、说明带/三段条、技能芯片、脏字符串清理，
 * 以及「更多」面板（表内不再常驻勾选/chevron/铅笔）。
 *
 * 三态是唯一派生：可上岗=在岗且 V1/V2/V6 全过；受限=在岗但至少一门未过或未知；
 * 停用=生命周期不是在岗。页头四个数、说明带图例、表内 pill 只吃同一张视图表。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";
import { must } from "@/test/must";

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
  Card: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  CardContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import { fetchJSON } from "@/lib/api";
import EmployeesModulePage, { displayName, roleLine } from "@/modules/employees/EmployeesModulePage";

const mock = vi.mocked(fetchJSON);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OK_ID = "emp_AAAA1111BBBB2222";
const LIMITED_ID = "emp_BBBB2222CCCC3333";
const STOPPED_ID = "emp_CCCC3333DDDD4444";

const employees = {
  items: [
    { employeeId: OK_ID, name: "小鲤", title: "内容编辑", lifecycleState: "active", updatedAt: "2026-11-17T05:52:48.030Z", department: "内容中心" },
    { employeeId: LIMITED_ID, name: "阿朝", title: "增长", lifecycleState: "active", updatedAt: "2026-11-18T05:52:48.030Z", department: "增长组" },
    { employeeId: STOPPED_ID, name: "草稿 1794894768", title: "草稿 1794894768（dev 库，可清理）", lifecycleState: "draft", updatedAt: "2026-11-19T01:00:00Z", department: null },
  ],
};

const matrix = {
  items: [
    { employeeId: OK_ID, skillRefs: ["skill:检索", "skill:写作", "skill:图像", "skill:集成"], skillCount: 4 },
    { employeeId: LIMITED_ID, skillRefs: [], skillCount: 0 },
    { employeeId: STOPPED_ID, skillRefs: [], skillCount: 0 },
  ],
};

function serve(): void {
  mock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/api/employees?")) return employees;
    if (u.endsWith("/api/matrix")) return matrix;
    if (u.includes("/api/runs?")) return { items: [] };
    if (u.includes("/api/employee-stats")) return { total: 3, byLifecycle: { active: 2, draft: 1 } };
    if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
    if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
    if (u.includes(`/api/workstations?id=${OK_ID}`)) return { items: [{ bindingType: "group", status: "active" }] };
    if (u.includes(`/api/workstations?id=${LIMITED_ID}`)) return { items: [{ bindingType: "dm", status: "active" }] };
    if (u.includes("/api/workstations")) return { items: [{ bindingType: "dm", status: "active" }] };
    if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
    if (u.includes("/api/approvals?status=all"))
      return {
        items: [
          {
            status: "approved",
            expiresAt: null,
            action: "message.send",
            approvers: [{ id: "1" }],
            binding: { subjectType: "employee", subjectId: OK_ID },
          },
        ],
      };
    if (u.includes("/api/knowledge/citations")) return { count: 2, asOf: "2026-11-24T06:20:18Z" };
    return {};
  });
}

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  mock.mockReset();
});

async function render(node: ReactElement = <EmployeesModulePage />, entry = "/employees"): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<MemoryRouter initialEntries={[entry]}>{node}</MemoryRouter>);
  });
  await act(async () => {});
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => must(q(id), id).textContent?.replace(/\s+/g, " ").trim() ?? "";

async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const pill = (id: string) => text(`emp-life-${id}`);

describe("第四轮 · 可上岗三态只此一处派生", () => {
  it("draft→停用、三门全过→可上岗、缺一门→受限（title 点名）", async () => {
    serve();
    await render();
    await waitFor(() => pill(LIMITED_ID) !== "—" && pill(OK_ID) !== "—", "gates settled");

    expect(pill(STOPPED_ID)).toBe("停用");
    expect(pill(OK_ID)).toBe("可上岗");
    expect(pill(LIMITED_ID)).toBe("受限");
    expect(q(`emp-life-${LIMITED_ID}`)?.querySelector("span[title]")?.getAttribute("title")).toContain("V1 群@未过");
  });

  it("页头四个数、说明带图例与表内 pill 同源", async () => {
    serve();
    await render();
    await waitFor(() => pill(OK_ID) !== "—", "gates settled");

    expect(text("emp-page-summary")).toContain("3 名");
    expect(text("emp-page-summary")).toContain("1 可上岗");
    expect(text("emp-page-summary")).toContain("1 受限");
    expect(text("emp-page-summary")).toContain("1 停用");
    const legend = text("emp-band-legend");
    expect(legend).toContain("1 可上岗");
    expect(legend).toContain("1 受限");
    expect(legend).toContain("1 停用");
    // 三段条存在且只画非零段（三段都非零时 = 3 个 i）。
    const bar = document.querySelector(".emp-seg3");
    expect(bar).toBeTruthy();
    expect(bar?.querySelectorAll("i").length).toBe(3);
    expect(text("emp-band-note")).toContain("可上岗=在岗且");
  });

  it("生命周期字段没回的行整格「—」，不拿未知冒充受限", async () => {
    mock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/api/employees?"))
        return { items: [{ ...employees.items[1], lifecycleState: undefined }, employees.items[2]] };
      if (u.endsWith("/api/matrix")) return matrix;
      return {};
    });
    await render();
    await waitFor(() => !!q("employees-table"), "list settled");
    expect(pill(LIMITED_ID)).toBe("—");
    // 副行禁止出现「—」：判不出「可上岗/受限」时那两段整段不渲染，只留能判的段。
    const summaryText = text("emp-page-summary");
    expect(summaryText).not.toContain("—");
    expect(summaryText).toContain("2 名");
    expect(summaryText).toContain("1 停用");
    expect(summaryText).not.toContain("可上岗");
    expect(summaryText).not.toContain("受限");
    // 图例同源同值：缺读数的那两段同样不渲染，不写 0 也不写「—」。
    const legendText = text("emp-band-legend");
    expect(legendText).not.toContain("—");
    expect(legendText).toContain("1 停用");
    // 缺一段就不画三段条（避免拿 0 充数造出假比例）。
    expect(document.querySelector(".emp-seg3")).toBeNull();
    // 停用行不需要门读数，照常可判。
    expect(pill(STOPPED_ID)).toBe("停用");
  });
});

describe("第四轮 · 清上屏脏字符串", () => {
  it("姓名结尾 8 位以上连续数字只在显示层剥掉，title 保留原文", () => {
    const row = { employeeId: STOPPED_ID, name: "草稿 1794894768" };
    expect(displayName(row)).toBe("草稿");
    expect(row.name).toBe("草稿 1794894768");
    expect(displayName({ employeeId: STOPPED_ID, name: "1794894768" })).toBe("—");
  });

  it("岗位段丢掉运维括注与姓名重复，只留真岗位", () => {
    expect(roleLine("草稿 1794894768（dev 库，可清理）", "草稿 1794894768")).toBe("");
    expect(roleLine("产品助理（数字员工 · Pilot）", "AgentOS 产品助理")).toBe("产品助理");
    expect(roleLine("产品助理（Pilot）", "AgentOS 产品助理")).toBe("产品助理");
    expect(roleLine("内容编辑", "小鲤")).toBe("内容编辑");
    expect(roleLine(undefined, "小鲤")).toBe("");
  });
});

describe("第四轮 · 技能芯片与「更多」面板", () => {
  it("有引用就出最多 3 枚 chip + N，0 个就写「无」并说明真空集", async () => {
    serve();
    await render();
    await waitFor(() => !!q(`emp-skills-${OK_ID}`), "rows");

    const cells = q(`emp-skills-${OK_ID}`) as HTMLElement;
    expect(cells.querySelectorAll(".emp-chip").length).toBe(3);
    expect(cells.textContent).toContain("+1");
    expect(cells.querySelector(".emp-chip")?.textContent).toBe("检索");

    const empty = q(`emp-skills-${LIMITED_ID}`) as HTMLElement;
    expect(empty.textContent?.trim()).toBe("无");
    expect(empty.getAttribute("title")).toContain("已确认没有");
  });

  it("表内没有勾选/chevron/铅笔；这些控件只在「更多」面板里，面板默认不出现", async () => {
    serve();
    await render();
    await waitFor(() => !!q("employees-table"), "table");

    const table = q("employees-table") as HTMLElement;
    expect(table.querySelector('[data-testid^="emp-row-select-"]')).toBeNull();
    expect(table.querySelector('[data-testid^="emp-row-preview-toggle-"]')).toBeNull();
    expect(table.querySelector('[data-testid^="emp-row-edit-"]')).toBeNull();

    const panel = q("emp-more-panel");
    expect(panel?.hasAttribute("hidden")).toBe(true);

    await act(async () => {
      (q("emp-more-trigger") as HTMLButtonElement).click();
    });
    expect(q("emp-more-panel")?.hasAttribute("hidden")).toBe(false);
    expect(q(`emp-row-select-${OK_ID}`)).toBeTruthy();
    expect(q(`emp-row-edit-${OK_ID}`)).toBeTruthy();
    expect(q("emp-list-copy")).toBeTruthy();
    expect(q("emp-list-export")).toBeTruthy();
    expect(q("employees-refresh")).toBeTruthy();
  });

  it("卡头微标签用真租户（org_id）而不是写死骨架串", async () => {
    serve();
    await render();
    await waitFor(() => !!q("emp-tenant-tag"), "tenant tag");
    expect(text("emp-tenant-tag")).toBe("SEAKOI · PILOT");
  });
});

describe("第五轮 · 列结构与说明带补到骨架同级", () => {
  it("表头八列按骨架顺序，主模型列不许消失（批量读口没给真值时格内只给指针「看详情」）", async () => {
    serve();
    await render();
    await waitFor(() => !!q("employees-table-head"), "head");

    const head = q("employees-table-head") as HTMLElement;
    const labels = [...head.children].map((el) => el.textContent?.replace(/\s+/g, " ").trim() ?? "");
    expect(labels).toEqual([
      "员工",
      "部门 / 岗位",
      "可上岗",
      "主模型",
      "技能",
      "今日预算",
      "近 7 天",
      "成功率",
    ]);
    // 表头禁止出现「—」。
    expect(head.textContent).not.toContain("—");

    // 行内也有这 8 格；批量读口没给真值时主模型格只给指针「看详情」（不编模型名、不拿「—」冒充）。
    const row = q(`emp-l-row-${OK_ID}`) as HTMLElement;
    const cells = row.querySelector(".emp-grid--row") as HTMLElement;
    expect(cells.children.length).toBe(8);
    const modelCell = q(`emp-model-${OK_ID}`) as HTMLElement;
    expect(modelCell.textContent?.trim()).toBe("看详情");
    // 指针不是「未接入」：批量口在但没给这一行真值，格内不写缺读口的警告词。
    expect(modelCell.querySelector(".emp-na")).toBeNull();
    // 点名：title 说出真值出处是批量读口（/api/model/infos），不再是「整列无读口」旧口径。
    expect(modelCell.getAttribute("title") ?? "").toContain("model/infos");
    // 按档真值仍在详情「模型路由」：回落指针必须指向它。
    expect(modelCell.getAttribute("title") ?? "").toContain("模型路由");
    // 回落指针仍点名单档详情口路径。
    expect(modelCell.getAttribute("title") ?? "").toContain("model/info");
    expect(text("emp-cost-" + OK_ID)).not.toContain("/");
  });

  it("矩阵/运行两腿失败时四列写「未接入」，不落 0 或「—」冒充（列表读口对账 1.2）", async () => {
    mock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/api/employees?")) return employees;
      if (u.endsWith("/api/matrix")) throw new Error("502 matrix down");
      if (u.includes("/api/runs?")) throw new Error("502 runs down");
      if (u.includes("/api/employee-stats")) return { total: 3, byLifecycle: { active: 2, draft: 1 } };
      if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
      if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
      if (u.includes("/api/workstations")) return { items: [{ bindingType: "group", status: "active" }] };
      if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
      return {};
    });
    await render();
    await waitFor(() => text(`emp-cost-${OK_ID}`) === "平台未提供", "runs leg failed");
    for (const id of [`emp-skills-${OK_ID}`, `emp-cost-${OK_ID}`, `emp-runs-${OK_ID}`, `emp-rate-${OK_ID}`]) {
      expect(text(id)).toBe("平台未提供");
      expect((q(id) as HTMLElement).getAttribute("title") ?? "").toContain("平台未提供");
    }
    expect(text(`emp-model-${OK_ID}`)).toBe("看详情");
  });

  it("读口成功但该员工确实为空时写「无」并说明真空集，与「未接入」可区分（列表读口对账 1.3）", async () => {
    serve();
    await render();
    await waitFor(() => !!q(`emp-cost-${OK_ID}`)?.querySelector(".emp-zero"), "true-zero settled");

    // 真空集：技能 0 项、今日 0 元、近 7 天 0 条、无成功/失败样本 ⇒ 一律「无」。
    // 今日预算格另有 2.4 的预算档标签（本夹具矩阵行不带 budget ⇒「预算读不到」），
    // 故该格断言「无」徽标存在，其余三格断言整格文本。
    expect(q(`emp-cost-${OK_ID}`)?.querySelector(".emp-zero")?.textContent?.trim()).toBe("无");
    for (const id of [`emp-skills-${LIMITED_ID}`, `emp-runs-${OK_ID}`, `emp-rate-${OK_ID}`]) {
      expect(text(id)).toBe("无");
      expect((q(id) as HTMLElement).getAttribute("title") ?? "").toContain("已确认没有");
      expect((q(id) as HTMLElement).querySelector(".emp-na")).toBeNull();
    }
    // 同一页里主模型列不再借「未接入」：批量读口没给真值，只给指针；两种文案不可互换。
    expect(text(`emp-model-${OK_ID}`)).toBe("看详情");
    expect((q(`emp-model-${OK_ID}`) as HTMLElement).getAttribute("title") ?? "").toContain("model/infos");
  });

  it("缺读口只声明一次：卡底可用性块点名主模型与日预算上限，正文不再铺散文", async () => {
    serve();
    await render();
    await waitFor(() => !!q("employees-list-card"), "card");

    const block = q("employees-list-card")?.querySelector("details.console-card__availability");
    expect(block).toBeTruthy();
    expect(block?.getAttribute("data-availability-count")).toBe("2");
    expect(block?.textContent).toContain("主模型");
    expect(block?.textContent).toContain("今日预算上限");
    // 2026-12-16：主模型列已接批量读口 /api/model/infos；卡底说明回落口径，按档真值仍指详情「模型路由」。
    expect(block?.textContent).toContain("模型路由");
    expect(block?.textContent).not.toContain("都不回传主模型字段，故整列写「未接入」并点名缺的口");
    expect(block?.textContent).toContain("看详情");

    const notes = q("emp-list-notes") as HTMLElement;
    expect(notes.textContent).toContain("按已加载 3 人统计");
    expect(notes.textContent).not.toContain("缺读口");
  });

  it("副行与图例同源同值，且副行不出现「—」", async () => {
    serve();
    await render();
    await waitFor(() => text("emp-page-summary").includes("可上岗"), "gates settled");

    const summary = text("emp-page-summary");
    expect(summary).not.toContain("—");
    expect(summary).toMatch(/\d+ 名/);
    expect(summary).toMatch(/\d+ 可上岗/);
    expect(summary).toMatch(/\d+ 受限/);
    expect(summary).toMatch(/\d+ 停用/);
    // 图例三段的数字逐字等于副行对应段（同一函数出的同一份数）。
    const legend = text("emp-band-legend");
    for (const label of ["可上岗", "受限", "停用"]) {
      const fromSummary = summary.match(new RegExp(`(\\d+) ${label}`))?.[1];
      const fromLegend = legend.match(new RegExp(`(\\d+) ${label}`))?.[1];
      expect(fromLegend).toBe(fromSummary);
    }
  });
});

describe("主模型批量读口（/api/model/infos）接线", () => {
  // 档案名按 employeeProfileName 的产出逐字钉住（emp_ 前缀剥掉、取尾 8 位小写），
  // 派生逻辑若改动必须过这里，防止页面与读口各算各的档案名。
  const PROFILE_OK = "emp-aaaa1111";
  const PROFILE_LIMITED = "emp-bbbb2222";
  const PROFILE_STOPPED = "emp-cccc3333";

  function serveModels(items: unknown[] | "throw"): void {
    mock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes("/api/employees?")) return employees;
      if (u.endsWith("/api/matrix")) return matrix;
      if (u.includes("/api/runs?")) return { items: [] };
      if (u.includes("/api/model/infos?profiles=")) {
        if (items === "throw") throw new Error("404 model infos not deployed");
        return { items };
      }
      if (u.includes("/api/employee-stats")) return { total: 3, byLifecycle: { active: 2, draft: 1 } };
      if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
      if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
      if (u.includes("/api/workstations")) return { items: [{ bindingType: "dm", status: "active" }] };
      if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
      if (u.includes("/api/approvals?status=all")) return { items: [] };
      return {};
    });
  }

  it("批量成功：可见行去重后一次请求全档，ok 档上屏模型真值，title 带 provider 并指向完整路由", async () => {
    serveModels([
      { profile: PROFILE_OK, ok: true, model: "qwen4-max", provider: "bailian" },
      { profile: PROFILE_LIMITED, ok: true, model: "deepseek-v3", provider: "deepseek" },
      { profile: PROFILE_STOPPED, ok: true, model: "gpt-5.1", provider: "openai" },
    ]);
    await render();
    await waitFor(() => text(`emp-model-${OK_ID}`) === "qwen4-max", "model leg settled");

    const infosCalls = mock.mock.calls.filter((c) => String(c[0]).includes("/api/model/infos?profiles="));
    expect(infosCalls, "可见行共享一条批量请求").toHaveLength(1);
    const infosUrl = String(infosCalls[0][0]);
    expect(infosUrl, "profiles 去重逗号拼接").toContain(PROFILE_OK);
    expect(infosUrl).toContain(PROFILE_LIMITED);
    expect(infosUrl).toContain(PROFILE_STOPPED);

    expect(text(`emp-model-${OK_ID}`), "ok 档上屏模型真值").toBe("qwen4-max");
    expect(text(`emp-model-${LIMITED_ID}`), "第二档同样上屏").toBe("deepseek-v3");
    expect(text(`emp-model-${STOPPED_ID}`), "停用档也上屏（列不按生命周期区别）").toBe("gpt-5.1");
    const title = (q(`emp-model-${OK_ID}`) as HTMLElement).getAttribute("title") ?? "";
    expect(title, "title 带 provider").toContain("bailian");
    expect(title, "title 指向详情完整路由").toContain("详情看完整路由");
    expect(title, "title 点名批量读口").toContain("model/infos");
  });

  it("单档 ok=false：该行回落指针「看详情」，其余档照常上屏真值", async () => {
    serveModels([
      { profile: PROFILE_OK, ok: true, model: "qwen4-max", provider: "bailian" },
      { profile: PROFILE_LIMITED, ok: false, httpStatus: 503 },
      { profile: PROFILE_STOPPED, ok: true, model: "gpt-5.1", provider: "openai" },
    ]);
    await render();
    await waitFor(() => text(`emp-model-${OK_ID}`) === "qwen4-max", "model leg settled");

    expect(text(`emp-model-${LIMITED_ID}`), "ok=false 行不编模型名").toBe("看详情");
    expect(q(`emp-model-${LIMITED_ID}`)?.querySelector(".emp-dim"), "回落用既有指针形制").toBeTruthy();
    const title = (q(`emp-model-${LIMITED_ID}`) as HTMLElement).getAttribute("title") ?? "";
    expect(title, "回落 title 点名批量读口").toContain("model/infos");
    expect(title, "回落 title 指向「模型路由」").toContain("模型路由");
    expect(text(`emp-model-${OK_ID}`), "同批 ok 档不受牵连").toBe("qwen4-max");
    expect(text(`emp-model-${STOPPED_ID}`), "同批 ok 档不受牵连").toBe("gpt-5.1");
  });

  it("整批失败（未部署/404/形制不认）：所有行回落指针，列表与其它列照常", async () => {
    serveModels("throw");
    await render();
    await waitFor(() => pill(OK_ID) !== "—", "gates settled（批量腿在其之前已落定）");

    for (const id of [OK_ID, LIMITED_ID, STOPPED_ID]) {
      expect(text(`emp-model-${id}`), "整批失败每行都回落指针").toBe("看详情");
      const title = (q(`emp-model-${id}`) as HTMLElement).getAttribute("title") ?? "";
      expect(title, "回落 title 点名批量读口").toContain("model/infos");
    }
    expect(q("employees-table"), "整批失败不 error 整页").toBeTruthy();
    expect(text(`emp-skills-${OK_ID}`), "其它列不受牵连").not.toBe("平台未提供");
  });
});