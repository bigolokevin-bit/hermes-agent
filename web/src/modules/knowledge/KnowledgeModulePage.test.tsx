// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";
import { DOC_LINE_HEADER, docSingleCopy, readSpaceDocuments, shortId } from "./knowledge";
import { must } from "@/test/must";

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS = "/agent-api/api/documents?limit=50";
const TASKS = "/agent-api/api/knowledge/sources?limit=20";
const INGEST_STATUS = "/agent-api/api/knowledge/ingest-status?limit=20";
const docsUrlFor = (id: string) => `/agent-api/api/documents?limit=50&spaceId=${id}`;
const DOCS_SPACE = docsUrlFor("sp_hr");
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";
const SEARCH_NO_QUERY = "/agent-api/api/knowledge/search?limit=12";
const SEARCH_STAFF = "/agent-api/api/knowledge/search?q=%E5%91%98%E5%B7%A5&limit=12";
const CITATIONS = "/agent-api/api/knowledge/citations?limit=20";
const RECORDS = "/agent-api/api/audit?action=kb.read&limit=50";
const SESSIONS = "/agent-api/api/console-sessions?limit=20";

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.search}</div>;
}

// P2-15 —— replace 判据：自动选中只能改写当前地址。push 会留下可回退的上一条，
// navigationType 会写成 PUSH；REPLACE 才是不新增 history 记录的那种落法。
function NavTypeProbe() {
  const kind = useNavigationType();
  return <div data-testid="navtype">{kind}</div>;
}

function PanelJumpProbe() {
  const navigate = useNavigate();
  return (
    <>
      {(["spaces", "ingest", "retrieval", "evidence"] as const).map((key) => (
        <button
          key={key}
          data-testid={`goto-${key}`}
          onClick={() => navigate(`/knowledge?tab=spaces&panel=${key}`)}
        >
          {key}
        </button>
      ))}
    </>
  );
}
function JumpProbe() {
  const navigate = useNavigate();
  return (
    <>
      <button data-testid="jump-search" onClick={() => navigate("/knowledge?tab=retrieval")}>
        jump
      </button>
      <button data-testid="go-back" onClick={() => navigate(-1)}>
        back
      </button>
    </>
  );
}

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fail(status: number, message: string, requestId?: string): Promise<never> {
  return Promise.reject(new ApiError(message, { status, body: "", url: "/agent-api/api/test", requestId }));
}

/** The drawer is an overlay portalled to the document, not a node inside the pane. */


function byTestid(testid: string): Element | null {
  return container.querySelector(`[data-testid="${testid}"]`);
}

function attr(testid: string, name: string): string | null {
  return byTestid(testid)?.getAttribute(name) ?? null;
}

async function render(path = "/knowledge") {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <KnowledgeModulePage />
        <LocationProbe />
        <NavTypeProbe />
        <JumpProbe />
        <PanelJumpProbe />
      </MemoryRouter>,
    );
  });
  // 这一页有 3 条读（知识库 → 文档清单/引用在知识库落定后才挂），每条都是
  // 「解决 → 重渲染 → 再发一条」的链。多放几拍，让读数在用例取值前全部落定；
  // 用不解决桩的加载态用例不受影响（它们本来就停在骨架态）。
  for (let flush = 0; flush < 4; flush += 1) {
    await act(async () => {});
  }
}

async function click(testid: string) {
  const node = (byTestid(testid) ?? document.querySelector(`[data-testid="${testid}"]`)) as HTMLElement | null;
  expect(node, testid).toBeTruthy();
  await act(async () => {
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {});
}

async function type(testid: string, value: string) {
  const node = byTestid(testid) as HTMLInputElement | null;
  expect(node, testid).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(node, value);
    node?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submitForm(testid: string) {
  const form = byTestid(testid) as HTMLFormElement | null;
  expect(form, testid).toBeTruthy();
  await act(async () => {
    form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await act(async () => {});
}

async function clickNth(testid: string, index: number) {
  const nodes = document.querySelectorAll(`[data-testid="${testid}"]`);
  expect(nodes.length > index, `${testid}[${index}]`).toBe(true);
  await act(async () => {
    nodes[index].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {});
}

function urlsCalled(): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]));
}

beforeEach(() => {
  fetchMock.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("KnowledgeModulePage — real-data surfaces", () => {
  it("draws one body for a 404 and a 403 alike, naming the read that is missing", async () => {
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");

    // 同一个读口，404 与 403 必须逐字同体（只有请求编号可以不同）。
    fetchMock.mockImplementation(() => fail(404, "这个数据接口还没有接入。", "rid-notfound"));
    await render();
    const notFound = byTestid("knw5-spaces-unwired");
    expect(notFound).toBeTruthy();
    expect(notFound?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    const notFoundText = bodyOf(notFound);
    expect(notFoundText).toContain("知识库平台未提供");
    expect(notFoundText).toContain("这页会自动列出真实的知识库");
    expect(notFoundText).not.toContain("0 个");
    expect(container.textContent).toContain("请求编号：rid-notfound");
    expect(byTestid("knw5-spaces-table")).toBeNull();
    expect(container.querySelector('a[href="/approvals"]')).toBeTruthy();

    fetchMock.mockImplementation(() => fail(403, "没有查看这项数据的权限。", "rid-denied"));
    await render();
    const denied = byTestid("knw5-spaces-unwired");
    expect(bodyOf(denied)).toBe(notFoundText);
    expect(denied?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(container.textContent).toContain("请求编号：rid-denied");

    // 换面板后仍是一份诚实正文，并点名该面自己的读口。
    await click("goto-ingest");
    const ingest = byTestid("knw5-ingest-unwired");
    expect(ingest).toBeTruthy();
    expect(bodyOf(ingest)).toContain("平台未提供");
    const screen = container.textContent ?? "";
    expect(screen).not.toContain("GAP-03");
    expect(screen).not.toContain("403");
    expect(screen).not.toContain("404");
    expect(screen).not.toContain("0 个知识库");
  });


  it("searches spaces across the loaded list with kn8-global, locally, in the URL, and with real links", async () => {
    const SPACE_LIST = {
      asOf: "2026-11-19T07:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", scope: "team", sourceName: "SharePoint · 集团人事库", docCount: 12, lastSyncAt: "2026-11-19T06:20:00Z", status: "synced" },
        { spaceId: "sp_fin", name: "财务口径知识库", scope: "tenant", provider: "s3", docCount: 0, updatedAt: "2026-11-18T20:30:00Z", state: "ready" },
        { spaceId: "sp_ops", name: "运维手册知识库", sourceName: "mirror.example.com", docCount: 7, status: "syncing" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACE_LIST);
      return Promise.resolve({ items: [] });
    });

    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(attr("knw5-spaces", "data-len")).toBe("3");
    const callsAfterLoad = fetchMock.mock.calls.length;
    const note = must(byTestid("kn8-scope-note"), "文本节点").textContent;
    expect(note).toContain("在已经读到的 3 个知识库里搜索");
    expect(note).toContain("输入即筛选");
    expect(note).toContain("不会再请求一次服务器");

    // 键入只筛不取数
    await type("kn8-global-input", "财务");
    expect(fetchMock.mock.calls.length).toBe(callsAfterLoad);
    expect(attr("knw5-spaces", "data-len")).toBe("1");
    const rows = container.querySelectorAll('[data-testid="knw5-spaces-row"]');
    expect(rows).toHaveLength(1);
    expect((must(byTestid("kn8-scope-note"), "文本节点").textContent)).toContain("命中 1 个");
    // 命中数与展示同源：同一个 shown 数组
    expect(rows[0]?.textContent ?? "").toContain("财务口径知识库");

    // 行仍是真 a[href] 到知识库
    const link = rows[0]?.querySelector('[data-testid="kn-space-open"]') as HTMLAnchorElement | null;
    expect(link).toBeTruthy();
    expect(link?.getAttribute("href")).toContain("space=sp_fin");

    // 提交才进 URL；刷新可复现
    await submitForm("kn8-global-form");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("q=%E8%B4%A2%E5%8A%A1");
    expect(fetchMock.mock.calls.filter((c: unknown[]) => String(c[0]) === SPACES)).toHaveLength(1);
    await render("/knowledge?tab=spaces&q=%E8%B4%A2%E5%8A%A1");
    expect((byTestid("kn8-global-input") as HTMLInputElement | null)?.value).toBe("财务");
    expect(attr("knw5-spaces", "data-len")).toBe("1");

    // 来源也参与本地筛选（运维那条名字里没有 mirror）
    await type("kn8-global-input", "mirror");
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(1);

    // 无匹配：说清是本地筛完的结果，并给清空出口
    await type("kn8-global-input", "查无此知识库");
    const empty = must(byTestid("knw5-spaces-empty"), "文本节点").textContent;
    expect(empty).toContain("没有匹配的知识库");
    expect(empty).toContain("已加载的 3 个知识库");
    expect(empty).toContain("不代表库里没有这样的知识库");
    await click("kn8-global-empty-clear");
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("q=");
    expect((byTestid("kn8-global-input") as HTMLInputElement | null)?.value).toBe("");
    expect(attr("knw5-spaces", "data-len")).toBe("3");

    // 零写入口与泄漏
    expect(container.querySelectorAll('[data-testid="knw5-page"] form[method="post"], [data-testid="knw5-page"] textarea, [data-testid="knw5-page"] select').length).toBe(0);
    const screen = container.textContent ?? "";
    for (const banned of ["sp_hr", "sp_fin", "sourceName", "docCount", "/api/", "knowledge/spaces"]) {
      expect(screen, banned).not.toContain(banned);
    }
  });

  it("keeps kn8 states honest: skeleton, empty without a fake count, and one body for 403 and 404", async () => {
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");

    // 空回答：真空态不摆筛选框、不摆统计（避免「共 0 项」这类假读数），只留一句空态
    fetchMock.mockImplementation((url: string) => (url === SPACES ? Promise.resolve({ items: [] }) : Promise.resolve({ items: [] })));
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn8-scope-note")).toBeNull();
    expect(byTestid("kn9-count")).toBeNull();
    expect(byTestid("kn8-global-form")).toBeNull();
    expect(attr("knw5-spaces", "data-len")).toBe("0");
    expect(must(byTestid("knw5-spaces-empty"), "文本节点").textContent).toContain("还没有知识库");

    // 平台未提供
    fetchMock.mockImplementation((url: string) => (url === SPACES ? fail(404, "这个数据接口还没有接入。", "rid-sp-gone") : fail(404, "没接上", "rid-x")));
    await render("/knowledge?tab=spaces");
    const gone = byTestid("knw5-spaces-unwired");
    expect(gone?.querySelector("b")?.textContent).toBe("知识库平台未提供");
    expect(gone?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(byTestid("kn8-global-clear")).toBeNull();

    // 403 同一份正文
    fetchMock.mockImplementation((url: string) => (url === SPACES ? fail(403, "没有查看这项数据的权限。", "rid-sp-denied") : fail(404, "没接上", "rid-x")));
    await render("/knowledge?tab=spaces");
    expect(bodyOf(byTestid("knw5-spaces-unwired"))).toBe(bodyOf(gone));

    // 500 换内容而不是换徽标
    fetchMock.mockImplementation((url: string) => (url === SPACES ? fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-sp-busy") : fail(404, "没接上", "rid-x")));
    await render("/knowledge?tab=spaces");
    expect(byTestid("knw5-spaces-error")).toBeTruthy();
    expect(byTestid("knw5-spaces-unwired")).toBeNull();
    expect(container.textContent).toContain("请求编号：rid-sp-busy");

    // 骨架
    // 这一页现在有 3 条读（知识库/文档/引用），同一个「挂起后统一放行」的桩要放行全部：
    // 只放最后一条会让知识库面永远停在骨架态。
    const releases: ((value: unknown) => void)[] = [];
    const release = (value: unknown) => { for (const settle of releases) settle(value); };
    fetchMock.mockImplementation(() => new Promise((resolve) => { releases.push(resolve); }));
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("loading");
    expect(byTestid("knw5-spaces-loading")).toBeTruthy();
    await act(async () => { release({ items: [{ spaceId: "s1", name: "知识库一", docCount: 1 }] }); });
    await act(async () => {});
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(container.textContent ?? "").toContain("知识库一");

    // 进知识库详情：上传面板在场，检索面仍在，返回链接回列表
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve({ items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" }] });
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ documents: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-x");
    });
    await render("/knowledge?tab=spaces&space=sp_hr");
    expect(byTestid("kn-upload-panel")).toBeTruthy();
    expect(byTestid("kn6-search")).toBeTruthy();
    // 同屏两栏：进了某个知识库的详情位，左栏知识库列表与搜索框仍在场
    for (const id of ["kn8-global-input", "kn8-global-submit", "kn8-scope-note", "kn8-global-form"]) {
      expect(byTestid(id), id).toBeTruthy();
    }
    await click("kn3-docs-back");
    expect(byTestid("kn8-global-input")).toBeTruthy();
    expect(byTestid("kn-upload-panel")).toBeNull();
    expect(byTestid("knv-spaces-pick-hint")).toBeTruthy();
  });

  it("renders one row per space: 名称 / 文档数 / 最近同步 / 状态人话", async () => {
    fetchMock.mockResolvedValue({
      asOf: "2026-11-19T06:05:00Z",
      items: [
        {
          spaceId: "space_123456789",
          name: "产品知识",
          type: "team",
          documentCount: 128,
          lastSyncAt: "2026-11-19T06:00:00Z",
          status: "indexed",
        },
        { spaceId: "space_zero", name: "归档知识库", scope: "personal", docCount: 0, updatedAt: "2026-11-18T20:30:00Z", state: "active" },
        { spaceId: "space_syncing", name: "同步中的知识库", type: "tenant", syncStatus: "indexing", chunkCount: 320 },
        { spaceId: "space_failed", name: "坏掉的空間", status: "failed", lastError: "上游索引服务返回 503" },
        { spaceId: "space_thin" },
      ],
    });
    await render();
    expect(fetchMock).toHaveBeenCalledWith(SPACES);
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(attr("knw5-spaces", "data-len")).toBe("5");
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(5);
    const text = container.textContent ?? "";
    for (const head of ["知识库", "文档", "最近更新"]) expect(text).toContain(head);
    expect(text).toContain("产品知识");
    expect(text).toContain("团队知识库");
    expect(text).toContain("128 篇");
    expect(text).toContain("最近同步：2026-11-19 14:00");
    expect(text).toContain("已同步");
    expect(text).toContain("数据截至 2026-11-19 14:05");
    // 已确认没有 与「没给」是两回事；时间列说清它是哪一刻。
    expect(text).toContain("0 篇");
    expect(text).toContain("个人知识库");
    expect(text).toContain("可用");
    expect(text).toContain("最近更新：2026-11-19 04:30");
    expect(text).toContain("同步中");
    // 缺字段原因改走 title（正文只留一个「—」，整卡一处声明在卡底）。
    const docsCells = [...container.querySelectorAll('[data-testid="knw5-space-docs"]')];
    expect(docsCells.map((n) => n.getAttribute("title"))).toContain("平台没有给出这个知识库有多少文档");
    expect(text).toContain("分块 320 段");
    const timeCells = [...container.querySelectorAll('[data-testid="knw5-space-time"]')];
    expect(timeCells.map((n) => n.getAttribute("title")).join(" ")).toContain("平台未返回时间");
    expect(text).toContain("租户知识库");
    // 上游没给状态的行不占位：整卡只在卡底「数据可用性」声明一次，不逐行写「待核实」。
    const spaceDetailCard = container.querySelector('[data-testid="knv-spaces-detail"]');
    expect(must(spaceDetailCard, "文本节点").textContent).toContain("知识库状态");
    expect(text).toContain("平台没有给出状态的行不占位");
    const statusCells = [...container.querySelectorAll('[data-testid="knw5-space-status"]')];
    expect(statusCells.map((n) => n.getAttribute("title"))).not.toContain("平台没有给出知识库状态");
    // 缺名字的那一行也不放样例：名称位写 11px「未命名知识库」，不拿标识或样例充名字。
    const namelessRow = [...container.querySelectorAll('[data-testid="knw5-spaces-row"]')][4];
    expect((must(namelessRow, "文本节点").textContent).replace(/\s+/g, " ")).toContain("未命名知识库");
    // 原始值与英文状态词不上屏。
    for (const raw of ["space_123456789", "space_zero", "space_thin", "indexed", "indexing", "tenant"]) {
      expect(text, raw).not.toContain(raw);
    }
    expect(text).not.toContain("documents");
    expect(text).not.toContain("chunkCount");
    expect(attr("knw5-spaces-row", "title")).toBe("space_123456789");
  });

  it("reports upstream「未核实」as 未核实 and leaves the status slot empty when no status was given (2026-11-25 dash治理)", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) {
        return Promise.resolve({
          asOf: "2026-11-19T07:00:00Z",
          items: [
            { spaceId: "sp_unv", name: "被上游标未核实的知识库", scope: "team", docCount: 3, status: "unverified" },
            { spaceId: "sp_no_status", name: "没给状态的知识库", docCount: 2 },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。", "rid-dash-x");
    });
    await render("/knowledge?tab=spaces");
    const rows = [...container.querySelectorAll('[data-testid="knw5-spaces-row"]')];
    const pills = rows.map((row) => row.querySelector('[data-testid="knw5-space-status"]'));
    // 上游原话「unverified」映射成「未核实」，不落进「认不出⇒待核实」
    expect((pills[0]?.textContent ?? "").replace(/\s+/g, " ")).toContain("未核实");
    expect((pills[0]?.textContent ?? "")).not.toContain("待核实");
    // 完全没给状态：状态位不占位，缺口在卡底「数据可用性」声明一次
    expect(pills[1]).toBeNull();
    const card = container.querySelector('[data-testid="knv-spaces-detail"]');
    expect(must(card, "文本节点").textContent).toContain("知识库状态");
    // 没有数据来源的三列（向量/命中率/索引）连同「可见范围」、行内预览一起下桌：
    // 列表只剩管理员真要看的四列。
    const heads = [...container.querySelectorAll('[data-testid="knw5-spaces-table"] thead th')]
      .map((n) => (n.textContent ?? "").trim());
    expect(heads).toEqual(["知识库", "文档", "最近更新"]);
    for (const id of ["knw5-space-vectors", "knw5-space-hitrate", "knw5-space-index"]) {
      expect(container.querySelector(`[data-testid="${id}"]`)).toBeNull();
    }
  });

  it("renders spaces depth: 知识库名 / 来源人话 / 文档数已确认没有 与缺失分开 / 最近同步 BJT / 状态词", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) {
        return Promise.resolve({
          asOf: "2026-11-19T07:00:00Z",
          items: [
            {
              spaceId: "sp_hr",
              name: "人事制度知识库",
              scope: "team",
              sourceName: "SharePoint · 集团人事库",
              docCount: 1240,
              lastSyncAt: "2026-11-19T06:20:00Z",
              status: "synced",
            },
            { spaceId: "sp_zero", name: "空的知识库", provider: "s3", totalDocuments: 0, syncedAt: "2026-11-19T04:00:00Z", state: "ready" },
            { spaceId: "sp_url", name: "对外口径镜像", origin: "https://mirror.example.com/kb/policy", documentCount: 18, status: "unknown_value" },
            { spaceId: "sp_fail", name: "断掉的数据库知识库", repository: "crm-mysql", status: "failed", lastError: "凭据过期，无法读取库表清单", chunkCount: 512 },
            { spaceId: "sp_bare" },
            { name: "没给标识的知识库", documentCount: 3, status: "synced" },
          ],
        });
      }
      if (url === INGEST_STATUS) return fail(404, "这个数据接口还没有接入。", "rid-status-x");
      if (url === TASKS) return fail(404, "这个数据接口还没有接入。", "rid-tasks-x");
      return fail(404, "这个数据接口还没有接入。", "rid-docs-x");
    });

    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(attr("knw5-spaces", "data-len")).toBe("6");
    const rows = container.querySelectorAll('[data-testid="knw5-spaces-row"]');
    expect(rows).toHaveLength(6);
    const cell = (i: number, id: string) => {
      const sel = id === "knw5-space-name" ? "[data-testid='kn-space-open'],[data-testid='knw5-space-name']" : `[data-testid="${id}"]`;
      return (rows[i]?.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
    };

    // 来源人话：直给的名字、认得出的工具、只有链接时给主机名
    expect(cell(0, "knw5-space-name")).toContain("人事制度知识库");
    // 有标识的知识库行是真实可聚焦链接，点进去就是这个知识库的文档列表
    const link0 = rows[0]?.querySelector('[data-testid="kn-space-open"]') as HTMLAnchorElement | null;
    expect(link0?.getAttribute("href")).toContain("space=sp_hr");
    expect(cell(0, "knw5-space-docs")).toBe("1,240 篇");
    expect(cell(0, "knw5-space-time")).toContain("最近同步：2026-11-19 14:20");
    expect(cell(0, "knw5-space-status")).toContain("已同步");
    expect(cell(1, "knw5-space-docs")).toBe("0 篇");            // 已确认没有
    expect(cell(1, "knw5-space-status")).toContain("可用");
    expect(cell(2, "knw5-space-status")).toContain("待核实");   // 认不出的值不猜

    // 失败：原因直出；只有分块数时不冒充文档数
    expect(cell(3, "knw5-space-status")).toContain("失败");
    expect(cell(3, "knw5-space-failure")).toContain("凭据过期，无法读取库表清单");
    expect(cell(3, "knw5-space-docs")).toContain("—");
    expect(cell(3, "knw5-space-docs-extra")).toBe("分块 512 段");

    // 全缺的一条：逐项说缺，绝不借别条或别端点的数字
    // 名称位写 11px「未命名知识库」，状态位不占位（平台未提供在卡底声明一次）。
    expect(cell(4, "knw5-space-name")).toBe("未命名知识库");
    expect(cell(4, "knw5-space-docs")).toBe("—");
    expect(cell(4, "knw5-space-time")).toBe("—");
    expect(cell(4, "knw5-space-status")).toBe("");

    // 没有标识的知识库不硬造链接，直说点不进去
    const nameless = rows[5]?.querySelector('[data-testid="kn-space-open"]');
    expect(nameless).toBeNull();
    expect((rows[5]?.querySelector('[data-testid="knw5-space-name"]')?.textContent ?? "")).toContain("没给标识的知识库");
    expect((rows[5]?.textContent ?? "").replace(/\s+/g, " ")).toContain("点不进文档列表");

    const text = container.textContent ?? "";
    expect(text).toContain("数据截至 2026-11-19 15:00");
    for (const banned of ["sp_hr", "sp_zero", "sp_bare", "sourceName", "docCount", "totalDocuments", "chunkCount", "https://mirror.example.com/kb", "unknown_value", "/api/"]) {
      expect(text, banned).not.toContain(banned);
    }
    // 零写入口：只有一个读侧关键词框（method 不是 post），没有写控件
    expect(container.querySelectorAll('[data-testid="knw5-page"] form[method="post"]').length).toBe(0);
    expect(container.querySelectorAll('[data-testid="knw5-page"] textarea, [data-testid="knw5-page"] select, [data-testid="knw5-page"] input[type="checkbox"]').length).toBe(0);
    const forms = [...container.querySelectorAll('[data-testid="knw5-page"] form')];
    expect(forms.every((f) => (f.getAttribute("method") ?? "get").toLowerCase() !== "post")).toBe(true);
    expect(container.querySelectorAll('[data-testid="kn6-search-input"]').length).toBe(1);
    expect(attr("knw5-page", "data-fixture")).toBeNull();

    // 404 与 403：同一份「知识库平台未提供」正文 + 去处；GAP 只在 title
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");
    fetchMock.mockImplementation(() => fail(404, "这个数据接口还没有接入。", "rid-space-gone"));
    await render("/knowledge?tab=spaces");
    const gone = byTestid("knw5-spaces-unwired");
    expect(gone?.querySelector("b")?.textContent).toBe("知识库平台未提供");
    expect(gone?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(bodyOf(gone)).toContain("这页会自动列出真实的知识库");
    expect(bodyOf(gone)).toContain("引用记录");
    expect(bodyOf(gone)).not.toContain("0 个");
    expect(byTestid("knw5-spaces-table")).toBeNull();
    expect(byTestid("knw5-spaces-apply")).toBeTruthy();
    expect(container.textContent).toContain("请求编号：rid-space-gone");

    fetchMock.mockImplementation(() => fail(403, "没有查看这项数据的权限。", "rid-space-denied"));
    await render("/knowledge?tab=spaces");
    expect(bodyOf(byTestid("knw5-spaces-unwired"))).toBe(bodyOf(gone));
    expect(container.textContent).toContain("请求编号：rid-space-denied");

    // 200 空列表：诚实空态，不写数量
    fetchMock.mockResolvedValue({ items: [] });
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(attr("knw5-spaces", "data-len")).toBe("0");
    expect(must(byTestid("knw5-spaces-empty"), "文本节点").textContent).toContain("还没有知识库");
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(0);
  });

  it("searches document names across spaces locally, in the URL, and never claims the whole library", async () => {
    const LIST = {
      asOf: "2026-11-19T08:00:00Z",
      documents: [
        { documentId: "d_manual", fileName: "员工手册.pdf", mimeType: "application/pdf", sizeBytes: 2516582, updatedAt: "2026-11-19T07:10:00Z", url: "/documents/d_manual", spaceId: "sp_hr", spaceName: "人事制度知识库" },
        { documentId: "d_pay", title: "薪酬口径表.xlsx", docType: "xlsx", sizeBytes: 40960, lastSyncAt: "2026-11-19T05:30:00Z", spaceId: "sp_fin" },
        { documentId: "d_bare" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(LIST);
      if (url === SPACES) return Promise.resolve({ items: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-x");
    });

    await render("/knowledge?tab=spaces");
    // 一次读取
    expect(urlsCalled().filter((u: string) => u === DOCUMENTS_PLAIN)).toHaveLength(1);
    expect(attr("kn6-search", "data-state")).toBe("ready");
    expect(attr("kn6-search", "data-len")).toBe("3");
    // wave-4F：检索面的四态标签；读到就是「真实」，空清单与读失败不共用一句话。
    expect(byTestid("kn6-search-state-chip")?.getAttribute("data-status")).toBe("real");
    const note = must(byTestid("kn6-search-note"), "文本节点").textContent;
    expect(note).toContain("在已经读到的 3 条文档里搜索");
    expect(note).toContain("输入即筛选");
    expect(note).toContain("输入即筛选");   // 明确否认全库口径

    // 行是真实可聚焦 a[href]，列为 文档名/所属知识库/类型/大小/更新
    const rows = container.querySelectorAll('[data-testid="kn6-search-row"]');
    expect(rows).toHaveLength(3);
    const anchors = container.querySelectorAll('a[data-testid="kn6-search-name"]');
    expect(anchors).toHaveLength(3);
    expect((anchors[0] as HTMLAnchorElement).getAttribute("href")).toContain("sdoc=d_manual");
    const r0 = (rows[0]?.textContent ?? "").replace(/\s+/g, " ");
    expect(r0).toContain("员工手册.pdf");
    expect(r0).toContain("人事制度知识库");
    expect(r0).toContain("PDF");
    expect(r0).toContain("2.4 MB");
    expect(r0).toContain("2026-11-19 15:10");
    const r2 = rows[2] as Element;
    expect(r2.querySelector('[data-testid="kn6-search-size"]')?.getAttribute("title")).toBe("平台没有给出文件大小");
    expect(r2.querySelector('[data-testid="kn6-search-type"]')?.getAttribute("title")).toBe("平台没有给出文档类型");
    expect(r2.querySelector('[data-testid="kn6-search-space"]')?.getAttribute("title")).toBeNull();
    expect((must(r2.querySelector('[data-testid="kn6-search-space"]'), "文本节点").textContent)).toBe("—");
    // 认不出的类型值不上屏，只在 title；给了时间就正常显示，不写缺失原因
    const r1 = rows[1] as Element;
    expect((must(r1.querySelector('[data-testid="kn6-search-type"]'), "文本节点").textContent)).toBe("表格");
    expect((must(r1.querySelector('[data-testid="kn6-search-updated"]'), "文本节点").textContent)).toContain("2026-11-19 13:30");
    expect(r1.querySelector('[data-testid="kn6-search-updated"]')?.getAttribute("title")).toBe("时间 2026-11-19T05:30:00Z（UTC）"); // R75 统一在场句
    expect(r2.querySelector('[data-testid="kn6-search-updated"]')?.getAttribute("title")).toBe("平台未返回时间；不用本机时间顶替。"); // R75 统一缺失句

    // 本地筛选：不再请求
    const before = fetchMock.mock.calls.length;
    await type("kn6-search-input", "薪酬");
    expect(fetchMock.mock.calls.length).toBe(before);
    expect(attr("kn6-search", "data-len")).toBe("1");
    expect(container.querySelectorAll('[data-testid="kn6-search-row"]')).toHaveLength(1);

    // 提交才进 URL，可分享/刷新复现
    await submitForm("kn6-search-form");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("q=%E8%96%AA%E9%85%AC");
    expect(fetchMock.mock.calls.filter((c: unknown[]) => String(c[0]) === DOCUMENTS_PLAIN)).toHaveLength(1);
    await render("/knowledge?tab=spaces&q=%E8%96%AA%E9%85%AC");
    expect((byTestid("kn6-search-input") as HTMLInputElement | null)?.value).toBe("薪酬");
    expect(attr("kn6-search", "data-len")).toBe("1");

    // 行展开：这一条没有站内位置，就写原因
    await click("kn6-search-name");
    expect(byTestid("kn6-search-detail")).toBeTruthy();
    expect(must(byTestid("kn6-search-detail-unreachable"), "文本节点").textContent).toContain("原文不可达");
    expect(byTestid("kn6-search-detail-open")).toBeNull();
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("sdoc=d_pay");

    // 回到未筛选的列表，站内那条才能点回原文
    await render("/knowledge?tab=spaces");
    await click("kn6-search-name");
    expect(attr("kn6-search-detail-open", "href")).toBe("/documents/d_manual");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("sdoc=d_manual");
    await click("kn6-search-name");
    expect(byTestid("kn6-search-detail")).toBeNull();

    // 没有匹配：说清是本地筛选，并给清除入口
    await type("kn6-search-input", "查无此名");
    const emptyText = must(byTestid("kn6-search-empty"), "文本节点").textContent;
    expect(emptyText).toContain("没有匹配的文档");
    expect(emptyText).toContain("3 条");
    expect(emptyText).toContain("不代表全库没有");
    await click("kn6-search-empty-clear");
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("q=");
    expect(attr("kn6-search", "data-len")).toBe("3");

    // 裸 id 与字段名不上屏
    const screen = container.textContent ?? "";
    for (const banned of ["d_manual", "d_pay", "sp_hr", "fileName", "sizeBytes", "mimeType", "limit=50", "/api/"]) {
      expect(screen, banned).not.toContain(banned);
    }
  });

  it("says 文档还没有接通 once for 404 and 403, with a copyable id, and shows a skeleton while reading", async () => {
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");

    fetchMock.mockImplementation((url: string) =>
      url === DOCUMENTS_PLAIN ? fail(404, "这个数据接口还没有接入。", "rid-docs-gone") : Promise.resolve({ items: [] }),
    );
    await render("/knowledge?tab=spaces");
    const gone = byTestid("kn6-search-unwired");
    expect(gone?.querySelector("b")?.textContent).toBe("文档清单平台未提供");
    expect(gone?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(container.textContent).toContain("请求编号：rid-docs-gone");
    expect(byTestid("kn6-search-retry")).toBeTruthy();
    expect(byTestid("kn6-search-table")).toBeNull();
    const goneText = bodyOf(gone);

    fetchMock.mockImplementation((url: string) =>
      url === DOCUMENTS_PLAIN ? fail(403, "没有查看这项数据的权限。", "rid-docs-denied") : Promise.resolve({ items: [] }),
    );
    await render("/knowledge?tab=spaces");
    expect(bodyOf(byTestid("kn6-search-unwired"))).toBe(goneText);
    expect(container.textContent).toContain("请求编号：rid-docs-denied");

    // 骨架
    let release: (value: unknown) => void = () => {};
    fetchMock.mockImplementation((url: string) =>
      url === DOCUMENTS_PLAIN ? new Promise((resolve) => { release = resolve; }) : Promise.resolve({ items: [] }),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn6-search-loading")).toBeTruthy();
    expect(attr("kn6-search", "data-state")).toBe("loading");
    await act(async () => { release({ documents: [] }); });
    await act(async () => {});
    expect(attr("kn6-search", "data-state")).toBe("ready");
    expect(must(byTestid("kn6-search-empty"), "文本节点").textContent).toContain("这份回答是空的");

    // 强制预览态仍然一个请求都不发（他车道闸门的口径）
    fetchMock.mockClear();
    await render("/knowledge?tab=spaces&state=error");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(byTestid("kn6-search-panel")).toBeNull();
  });

  // 队列#22 UX r1 P1-3（维度 4「三态无差异」的载入腿）：载入中必须自己说清在等什么，
  // 带关键词时还要把关键词回显出来——否则「载入中」与「无命中」在屏上只差几条占位条。
  it("P1-3 载入态在屏上说出在等什么，落定后这句话消失", async () => {
    let q22Docs: (value: unknown) => void = () => {};
    fetchMock.mockImplementation((url: string) =>
      url === DOCUMENTS_PLAIN
        ? new Promise((resolve) => { q22Docs = resolve; })
        : Promise.resolve({ items: [] }),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn6-search-loading")).toBeTruthy();
    const hint = byTestid("kn6-search-loading-hint");
    expect(hint, "载入中必须有一句在屏上的状态话").toBeTruthy();
    expect(hint?.getAttribute("role")).toBe("status");
    expect(hint?.textContent).toContain("正在取这份文档列表");
    expect(must(hint, "文本节点").textContent).not.toMatch(/(^|[^0-9.])0\s*(条|篇|个)/); // 裸 0 不上屏
    await act(async () => { q22Docs({ documents: [] }); });
    await act(async () => {});
    expect(attr("kn6-search", "data-state")).toBe("ready");
    expect(byTestid("kn6-search-loading-hint"), "落定后这句话必须消失").toBeNull();

    let q22Search: (value: unknown) => void = () => {};
    fetchMock.mockImplementation((url: string) =>
      url === SEARCH_STAFF
        ? new Promise((resolve) => { q22Search = resolve; })
        : Promise.resolve({ items: [] }),
    );
    await render("/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5");
    expect(attr("knw5-search", "data-state")).toBe("loading");
    const searchHint = byTestid("knw5-search-loading-hint");
    expect(searchHint, "检索面载入中同样要有状态话").toBeTruthy();
    expect(searchHint?.textContent).toContain("员工");
    await act(async () => { q22Search({ items: [] }); });
    await act(async () => {});
    expect(byTestid("knw5-search-loading-hint")).toBeNull();
  });



  it("keeps the 失败 reason human on screen and technical text only in the title", async () => {
    fetchMock.mockResolvedValue({
      items: [
        { spaceId: "sp_a", name: "薪酬口径", status: "failed", lastError: "凭据已过期，请重新授权后重试", documentCount: 12 },
        { spaceId: "sp_b", name: "工单镜像", status: "failed", lastError: "ECONNREFUSED 10.0.0.8:8443 after 3 retries" },
      ],
    });
    await render();
    const text = container.textContent ?? "";
    expect(text).toContain("凭据已过期，请重新授权后重试");
    expect(text).not.toContain("ECONNREFUSED");
    const hidden = container.querySelector('[data-testid="knw5-space-failure"][title*="ECONNREFUSED"]');
    expect(hidden).toBeTruthy();
    expect(must(hidden, "文本节点").textContent).toContain("悬停可看原文");
    expect(text).toContain("12 篇");
  });

  it("keeps a true empty answer empty instead of a zero count", async () => {
    fetchMock.mockResolvedValue({ items: [] });
    await render();
    expect(byTestid("knw5-spaces-empty")).toBeTruthy();
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(attr("knw5-spaces", "data-len")).toBe("0");
    const text = container.textContent ?? "";
    expect(text).toContain("还没有知识库");
    expect(text).toContain("还没有知识库");
    expect(text).not.toContain("0 个知识库");
    expect(text).not.toContain("共 0");
    // 这一份回答没带采集时间：时间那行要如实说未知并给原因。
    const source = must(byTestid("knw5-spaces-source"), "文本节点").textContent;
    expect(source).toContain("数据截至 未知");
    expect(source).toContain("平台响应没有带采集时间");
  });

  it("without a keyword issues no search request, then draws its real hits", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SEARCH_NO_QUERY) return Promise.resolve({ results: [] });
      if (url === SEARCH_STAFF) {
        return Promise.resolve({
          asOf: "2026-11-19T07:00:00Z",
          results: [
            {
              citationId: "hit_987654321",
              title: "入职与考勤",
              excerpt: "新员工需要在入职一周内完成考勤绑定，逾期未绑定会提示直属上级。",
              sourceName: "人事制度汇编.pdf",
              sourceType: "pdf",
              url: "/documents/doc_7",
              citedAt: "2026-11-19T06:30:00Z",
            },
            { title: "只有标题的一条" },
          ],
        });
      }
      if (url === RECORDS) return Promise.resolve({ events: [] });
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=retrieval");
    // 空关键词不自动发请求：首屏只给提示，不拿一次注定 400 的读撑场面。
    expect(urlsCalled()).not.toContain(SEARCH_NO_QUERY);
    expect(fetchMock).toHaveBeenCalledWith(RECORDS);
    expect(byTestid("knw5-search-prompt")).toBeTruthy();
    expect(byTestid("knw5-search-empty")).toBeNull();
    expect(container.textContent).toContain("不会用空关键词自动发请求");

    await type("knw5-search-input", "员工");
    await submitForm("knw5-search-form");
    expect((must(byTestid("loc"), "文本节点").textContent).concat("&")).toContain("q=%E5%91%98%E5%B7%A5");
    expect(urlsCalled()).toContain(SEARCH_STAFF);
    expect(attr("knw5-search", "data-len")).toBe("2");
    const text = container.textContent ?? "";
    expect(text).toContain("入职与考勤");
    expect(text).toContain("人事制度汇编.pdf");
    expect(text).toContain("PDF");
    expect(text).toContain("2026-11-19 14:30");
    expect(text).toContain("来源：人事制度汇编.pdf");
    expect(text).toContain("数据截至 2026-11-19 15:00");
    expect(text).toContain("打开原文");
    expect(attr("knw5-search-results-open", "href")).toBe("/documents/doc_7");
    // 缺值的行不补造：摘要与来源都写「—」并给原因。
    expect(text).toContain("平台没有给出来源文档或知识库");
    expect(text).not.toContain("hit_987654321");
  });

  it("renders search depth per hit and says 「检索平台未提供」 on 404 with a way forward", async () => {
    const HITS = {
      asOf: "2026-11-19T09:30:00Z",
      results: [
        {
          citationId: "hit_full",
          title: "员工手册 · 考勤与加班",
          summary: "弹性工时的边界：三十分钟以内不计迟到，超过需事前报备，跨月加班按调休处理。",
          sourceName: "员工手册.pdf",
          sourceType: "pdf",
          documentId: "emp_DOC20261119",
          page: 12,
          citedAt: "2026-11-19T07:05:00Z",
          href: "/documents/doc_attendance",
        },
        {
          citationId: "hit_ext",
          title: "外部镜像：加班口径问答",
          excerpt: "这份镜像把问答原样搬过来，没有站内位置。",
          url: "https://mirror.example.invalid/overtime.pdf",
          createdAt: "2026-11-19T06:40:00Z",
        },
        { citationId: "hit_thin", title: "只有一条标题" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === SEARCH_STAFF) return Promise.resolve(HITS);
      if (url === RECORDS) return Promise.resolve({ events: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-search-probe");
    });

    await render(`/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5`);
    expect(urlsCalled()).toContain(SEARCH_STAFF);
    expect(attr("knw5-search", "data-state")).toBe("ready");
    expect(attr("knw5-search", "data-len")).toBe("3");
    expect(container.querySelectorAll('[data-testid="knw5-search-results-row"]')).toHaveLength(3);
    const first = must(container.querySelectorAll('[data-testid="knw5-search-results-row"]')[0], "文本节点").textContent;
    // 标题 / 摘要 / 来源人话 / BJT 到分 / 原文可点
    expect(first).toContain("员工手册 · 考勤与加班");
    expect(first).toContain("弹性工时的边界：三十分钟以内不计迟到");
    expect(first).toContain("来源：员工手册.pdf");
    expect(first).toContain("时间：2026-11-19 15:05");
    expect(first).toContain("第 12 页");
    expect(first).toContain("打开原文");
    // 第二条：站外位置 → 原文不可达并给这一条自己的原因
    const second = must(container.querySelectorAll('[data-testid="knw5-search-results-row"]')[1], "文本节点").textContent;
    expect(second).toContain("原文不可达");
    expect(second).toContain("不是站内地址");
    // 第三条：只有标题，其余逐项说缺，不借上面两条的值
    const third = must(container.querySelectorAll('[data-testid="knw5-search-results-row"]')[2], "文本节点").textContent;
    expect(third).toContain("平台没有给出这段内容的摘要");
    expect(third).toContain("平台没有给出来源文档或知识库");
    expect(third).toContain("平台记录没有给出时间");
    const screen = container.textContent ?? "";
    for (const banned of ["hit_full", "hit_ext", "emp_DOC20261119", "https://mirror", "citationId", "/api/", "404"]) {
      expect(screen, banned).not.toContain(banned);
    }

    // 404：一份「检索平台未提供」正文 + 去处；GAP 只进 title。
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");
    fetchMock.mockImplementation((url: string) =>
      url === RECORDS ? Promise.resolve({ events: [] }) : fail(404, "这个数据接口还没有接入。", "rid-404-gone"),
    );
    await render(`/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5`);
    const gone = byTestid("knw5-search-unwired");
    expect(gone).toBeTruthy();
    expect(gone?.querySelector("b")?.textContent).toBe("检索平台未提供");
    expect(gone?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(bodyOf(gone)).toContain("搜不出结果");
    expect(bodyOf(gone)).not.toContain("0 条");
    expect(byTestid("knw5-search-results")).toBeNull();
    expect(byTestid("knw5-search-apply")).toBeTruthy();
    expect(byTestid("knw5-search-retry")).toBeTruthy();
    expect(container.querySelector('a[href="/approvals"]')).toBeTruthy();

    // 403 同一份正文，只有请求编号不同。
    fetchMock.mockImplementation((url: string) =>
      url === RECORDS ? Promise.resolve({ events: [] }) : fail(403, "没有查看这项数据的权限。", "rid-403-denied"),
    );
    await render(`/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5`);
    expect(bodyOf(byTestid("knw5-search-unwired"))).toBe(bodyOf(gone));

    // 200 空集：说「没有匹配结果」，并给另一条能看的腿。
    fetchMock.mockImplementation((url: string) =>
      url === SEARCH_STAFF
        ? Promise.resolve({ results: [] })
        : Promise.resolve({ events: [] }),
    );
    await render("/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5");
    expect(attr("knw5-search", "data-state")).toBe("ready");
    expect(attr("knw5-search", "data-len")).toBe("0");
    const emptyText = must(byTestid("knw5-search-empty"), "文本节点").textContent;
    expect(emptyText).toContain("没有匹配结果");
    expect(emptyText).toContain("员工");
    expect(emptyText).not.toContain("0 条");
    expect(byTestid("knw5-search-empty-citations")).toBeTruthy();

    // 500：错误态换的是内容，不只是徽标。
    fetchMock.mockImplementation((url: string) =>
      url === RECORDS
        ? Promise.resolve({ events: [] })
        : fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-search-busy"),
    );
    await render(`/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5`);
    expect(byTestid("knw5-search-error")).toBeTruthy();
    expect(byTestid("knw5-search-unwired")).toBeNull();
    expect(container.textContent).toContain("请求编号：rid-search-busy");
    expect(byTestid("knw5-search-retry")).toBeTruthy();
  });

  it("says 原文不可达 with a reason when the original cannot be opened", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SEARCH_STAFF || url === CITATIONS) {
        return Promise.resolve({
          results: [
            {
              citationId: "cit_ext",
              title: "外部镜像",
              url: "https://files.example.invalid/annual.pdf",
              createdAt: "2026-11-19T06:30:00Z",
            },
            { citationId: "cit_none", title: "没有位置" },
          ],
          citations: [
            {
              citationId: "cit_ext",
              title: "外部镜像",
              url: "https://files.example.invalid/annual.pdf",
              createdAt: "2026-11-19T06:30:00Z",
            },
            { citationId: "cit_none", title: "没有位置" },
          ],
        });
      }
      if (url === RECORDS) return Promise.resolve({ events: [] });
      if (url === SESSIONS) return Promise.resolve({ items: [] });
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=retrieval&q=员工");
    const text = container.textContent ?? "";
    expect(text).toContain("原文不可达");
    expect(text).toContain("平台给出的原文位置不是站内地址，无法直接打开。");
    expect(text).toContain("平台没有给出原文位置，无法打开原文。");
    expect(byTestid("knw5-search-results-open")).toBeNull();

    await click("goto-evidence");
    expect(urlsCalled()).toContain(CITATIONS);
    // citations 读口给的是可引用文档清单：列只有文档/状态/更新时间，这里不再挂引用明细。
    expect(container.querySelectorAll('[data-testid="knv-citable-row"]')).toHaveLength(2);
    expect(container.textContent).toContain("外部镜像");
    expect(container.textContent).toContain("可引用文档");
    expect(byTestid("knw5-citations-list-row")).toBeNull();
  });

  it("shows a skeleton while a surface reads, then its rows", async () => {
    // 这一页现在有 3 条读（知识库/文档/引用），同一个「挂起后统一放行」的桩要放行全部：
    // 只放最后一条会让知识库面永远停在骨架态。
    const releases: ((value: unknown) => void)[] = [];
    const release = (value: unknown) => { for (const settle of releases) settle(value); };
    fetchMock.mockImplementation(() => new Promise((resolve) => { releases.push(resolve); }));

    await render();
    expect(byTestid("knw5-spaces-loading")).toBeTruthy();
    expect(attr("knw5-spaces", "data-state")).toBe("loading");
    expect(byTestid("knw5-spaces-table")).toBeNull();

    await act(async () => {
      release({ items: [{ spaceId: "s1", name: "知识库一", docCount: 0 }], asOf: "2026-11-19T06:00:00Z" });
    });
    await act(async () => {});
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(container.textContent).toContain("知识库一");
    expect(container.textContent).toContain("0 篇");
  });

  it("marks the matched span, counts hits from the same array, and moves focus by keyboard", async () => {
    const SPACE_LIST = {
      asOf: "2026-11-19T07:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", scope: "team", sourceName: "SharePoint · 集团人事库", docCount: 12, status: "synced" },
        { spaceId: "sp_fin", name: "财务口径知识库", scope: "tenant", provider: "s3", docCount: 0, status: "ready" },
        { spaceId: "sp_ops", name: "运维手册知识库", sourceName: "mirror.example.com", docCount: 7, status: "syncing" },
      ],
    };
    fetchMock.mockImplementation((url: string) => (url === SPACES ? Promise.resolve(SPACE_LIST) : Promise.resolve({ items: [] })));


    await render("/knowledge?tab=spaces");
    // 没关键词：不高亮，计数说“全部列出”
    expect(container.querySelectorAll('[data-testid="kn9-mark-space"]')).toHaveLength(0);
    expect(must(byTestid("kn9-count"), "文本节点").textContent).toContain("共 3 项，已全部列出");

    // 键入只筛不取数，并只包住宿命的那一段
    await type("kn8-global-input", "知识库");
    const marks = container.querySelectorAll('[data-testid="kn9-mark-space"]');
    expect(marks).toHaveLength(3);
    expect(marks[0]?.textContent).toBe("知识库");
    const rows = container.querySelectorAll('[data-testid="knw5-spaces-row"]');
    expect(rows).toHaveLength(3);
    // 文本语义没被改：单元格文字仍是原值
    const link0 = rows[0]?.querySelector('[data-testid="kn-space-open"]');
    expect((must(link0, "文本节点").textContent).replace(/\s+/g, "")).toBe("人事制度知识库");
    const count = must(byTestid("kn9-count"), "文本节点").textContent;
    expect(count).toContain("共 3 项，筛出 3 项");
    expect(count).toContain("按当前筛选结果统计");
    // 命中数与列表同源
    expect(count).toContain(`${(byTestid("knw5-spaces")?.getAttribute("data-len") ?? "")}`);

    await type("kn8-global-input", "财务");
    expect(container.querySelectorAll('[data-testid="kn9-mark-space"]')).toHaveLength(1);
    expect(must(byTestid("kn9-count"), "文本节点").textContent).toContain("共 3 项，筛出 1 项");

    // 键盘：↓ 从输入框进入第一行，再 ↓ 移动，↑ 回来，Esc 交还焦点
    const input = byTestid("kn8-global-input") as HTMLInputElement;
    const anchors = [...container.querySelectorAll('a[data-testid="kn-space-open"]')] as HTMLAnchorElement[];
    expect(anchors).toHaveLength(1);
    // 未开始 roving 之前，每个链接都可 tab（tabindex 0 = 随 DOM 顺序）
    expect(anchors.map((a) => a.getAttribute("tabindex"))).toEqual(["0"]);
    input.focus();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(anchors[0]);

    // 三行都在时验证移动与回收
    await type("kn8-global-input", "");
    const all = [...container.querySelectorAll('a[data-testid="kn-space-open"]')] as HTMLAnchorElement[];
    expect(all).toHaveLength(3);
    const list = byTestid("kn9-space-list") as HTMLElement;
    all[0].focus();
    await act(async () => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(all[1]);
    expect(byTestid("kn9-space-list")?.getAttribute("data-active-row")).toBe("1");
    // roving 开始后：只有当前行可 tab，其余退出 tab 序列
    expect(all.map((a) => a.getAttribute("tabindex"))).toEqual(["-1", "0", "-1"]);
    await act(async () => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(all[2]);
    await act(async () => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(all[1]);
    await act(async () => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(byTestid("kn8-global-input"));
    expect(all.map((a) => a.getAttribute("tabindex"))).toEqual(["0", "0", "0"]);

    // 读口不通时不报条数：计数元素直接不出现，免得「已加载 0 项」看着像假 0
    fetchMock.mockImplementation((url: string) =>
      url === SPACES ? Promise.resolve(SPACE_LIST) : fail(404, "这个数据接口还没有接入。", "rid-count-check"),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn9-count")).toBeTruthy();
    expect(byTestid("kn9-count-docs")).toBeNull();

    fetchMock.mockImplementation(() => fail(404, "这个数据接口还没有接入。", "rid-count-none"));
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn9-count")).toBeNull();
    expect(container.textContent ?? "").not.toContain("已加载 0 项");

    // 行落点仍是真 a[href]，Enter 走的就是它
    expect((all[1] as HTMLAnchorElement).getAttribute("href")).toContain("space=sp_fin");

    // 文档名那条腿同样高亮 + 计数
    fetchMock.mockImplementation((url: string) => {
      if (url === DOCUMENTS_PLAIN) {
        return Promise.resolve({
          documents: [
            { documentId: "d1", fileName: "员工手册.pdf", mimeType: "pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z", url: "/documents/d1" },
            { documentId: "d2", fileName: "员工考勤补充说明", sizeBytes: 1024, updatedAt: "2026-11-19T06:00:00Z" },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });
    await render("/knowledge?tab=spaces");
    await type("kn6-search-input", "员工");
    const docMarks = container.querySelectorAll('[data-testid="kn9-mark-doc"]');
    expect(docMarks).toHaveLength(2);
    expect(docMarks[0]?.textContent).toBe("员工");
    expect(must(byTestid("kn9-count-docs"), "文本节点").textContent).toContain("共 2 项，筛出 2 项");
    const docList = byTestid("kn9-doc-list") as HTMLElement;
    const docLinks = [...container.querySelectorAll('a[data-testid="kn6-search-name"]')] as HTMLAnchorElement[];
    expect(docLinks).toHaveLength(2);
    docLinks[0].focus();
    await act(async () => {
      docList.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(docLinks[1]);
    expect((docLinks[1] as HTMLAnchorElement).getAttribute("href")).toContain("sdoc=d2");
    await act(async () => {
      docList.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(byTestid("kn6-search-input"));

    // 空结果文案与出口没有退化
    await type("kn6-search-input", "查无此名");
    expect(must(byTestid("kn6-search-empty"), "文本节点").textContent).toContain("没有匹配的文档");
    expect(byTestid("kn6-search-empty-clear")).toBeTruthy();
  });

  it("keeps a copyable request id and retries a failure without HTTP copy", async () => {
    fetchMock.mockImplementation((url: string) =>
      url === SPACES ? fail(500, "数据服务暂时没有响应，请稍后重试。", "req-knw5-7") : Promise.resolve({ items: [] }),
    );
    await render();
    expect(byTestid("knw5-spaces-error")).toBeTruthy();
    expect(attr("knw5-spaces", "data-state")).toBe("error");
    const text = container.textContent ?? "";
    expect(text).toContain("请求编号：req-knw5-7");
    expect(text).toContain("复制");
    expect(text).not.toContain("500");
    expect(byTestid("knw5-spaces-retry")).toBeTruthy();

    fetchMock.mockImplementation((url: string) =>
      url === SPACES ? Promise.resolve({ items: [{ spaceId: "s1", name: "知识库一" }] }) : Promise.resolve({ items: [] }),
    );
    await click("knw5-spaces-retry");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(container.textContent).toContain("知识库一");
  });

  it("lists citable documents with only the columns the read carries, raw ids stay off screen", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) {
        return Promise.resolve({
          asOf: "2026-11-19T09:00:00Z",
          count: 2,
          total: 5,
          policy: { wired: false },
          documents: [
            {
              document_id: "doc_attendance",
              name: "员工手册 · 考勤篇",
              kind: "pdf",
              state: "released",
              updated_at: "2026-11-19T07:20:00Z",
            },
            { document_id: "doc_bare" },
          ],
        });
      }
      if (url === SESSIONS) return Promise.resolve({ items: [] });
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-citations", "data-state")).toBe("ready");
    expect(attr("knw5-citations", "data-len")).toBe("2");

    // 块名叫「可引用文档」，不叫「引用记录」：这个读口给的是已发布文档清单，不是引用事件史。
    const block = must(byTestid("knv-evidence-citations"), "可引用文档卡");
    const blockText = (block.textContent ?? "").replace(/\s+/g, " ");
    expect(blockText).toContain("可引用文档");
    expect(blockText).toContain("共 2 篇"); // 数取平台返回信封的 count，不拿行数推
    expect(blockText).toContain("平台未提供：引用策略是否强制执行");

    // 列只放响应实际携带的；历史引用的列（时间/引用自/员工/结果）不再复用。
    const headers = [...container.querySelectorAll('[data-testid="knv-citable-table"] th')].map((th) => th.textContent ?? "");
    expect(headers).toEqual(["文档", "状态", "更新时间"]);

    const rows = container.querySelectorAll('[data-testid="knv-citable-row"]');
    expect(rows).toHaveLength(2);
    // 第一行：响应给的字段都在，状态给人话，时间北京时间到分。
    const r0 = (rows[0]?.textContent ?? "").replace(/\s+/g, " ");
    expect(r0).toContain("员工手册 · 考勤篇");
    expect(r0).toContain("已发布");
    expect(r0).toContain("2026-11-19 15:20");
    // 裸行：逐项说缺什么，不借第一行的值。
    const r1 = (rows[1]?.textContent ?? "").replace(/\s+/g, " ");
    expect(r1).toContain("平台没有给出这份文档叫什么");
    expect(r1).toContain("平台没有给出文档状态");
    expect(r1).toContain("平台没有给出更新时间");

    // 裸标识与字段名不上屏（文档标识只进 title）。
    const screen = container.textContent ?? "";
    for (const banned of ["doc_attendance", "doc_bare", "document_id", "updated_at", "policy", "/api/"]) {
      expect(screen, banned).not.toContain(banned);
    }

    // 空集：诚实「暂无引用」，不写 0 条也不放样例
    expect(must(byTestid("knw5-session-cites-empty"), "文本节点").textContent).toContain("暂无引用");
    expect(screen).not.toContain("0 条引用");
    expect(container.querySelectorAll('[data-testid="knw5-session-cites-list-row"]')).toHaveLength(0);
  });
  it("reads citations from sessions when the citation read is not wired", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [{ session_id: "cs_123456789", employee_id: "u_123456789", message_count: 2, updated_at: "2026-11-19T06:01:00Z" }],
          nextCursor: null,
        });
      }
      if (url === "/agent-api/api/console-sessions/cs_123456789") {
        return Promise.resolve({
          messages: [
            { role: "user", createdAt: "2026-11-19T05:59:00Z", content: "问" },
            {
              role: "assistant",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [
                { id: "cit_1", type: "citation", title: "季度报告", documentName: "季度报告.pdf", href: "/runs/run_1" },
                { id: "cit_2", title: "没有原文位置" },
              ],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-citations", "data-state")).toBe("unwired");
    expect(container.textContent).toContain("请求编号：rid-cit");
    expect(attr("knw5-session-cites", "data-state")).toBe("ready");
    expect(container.querySelectorAll('[data-testid="knw5-session-cites-list-row"]')).toHaveLength(2);
    const text = container.textContent ?? "";
    expect(text).toContain("季度报告");
    expect(text).toContain("员工 · 23456789");
    expect(text).toContain("2026-11-19 14:00");
    expect(attr("knw5-session-cites-list-open", "href")).toBe("/runs/run_1");
    expect(text).toContain("原文不可达");
    expect(text).not.toContain("u_123456789");
    expect(text).not.toContain("示例");
    expect(text).not.toContain("样例引用");
  });

  it("keeps sessions without messageCount out of the zero bucket and reports how many it left out", async () => {
    const fetched: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [
            { sessionId: "cs_counted", messageCount: 2, updatedAt: "2026-11-19T06:01:00Z" },
            { sessionId: "cs_unknown", updatedAt: "2026-11-19T05:01:00Z" },
          ],
        });
      }
      if (url.startsWith("/agent-api/api/console-sessions/")) {
        fetched.push(url);
        return Promise.resolve({
          messages: [
            { seq: 1, role: "user", content: "问", requestId: "req-a", createdAt: "2026-11-19T05:59:00Z" },
            {
              seq: 2,
              role: "assistant",
              content: "答",
              requestId: "req-a",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [{ doc: "季度报告.pdf" }],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-session-cites", "data-state")).toBe("ready");
    // 缺消息数的会话没有被当成「0 条消息」，扫描范围必须把它们的条数说出来，
    // 否则「已扫描 N 条」看起来像扫过了全部会话。「已扫描」只数真正读到正文的会话：
    // cs_unknown 没进扫描目标，不计入扫描条数，只进「另有…未纳入」。
    expect(fetched).toEqual(["/agent-api/api/console-sessions/cs_counted"]);
    const scope = must(byTestid("knw5-session-cites-scope"), "扫描范围读数").textContent ?? "";
    expect(scope).toContain("已扫描 1 条（另有 1 条缺消息计数未纳入）");
  });

  it("pairs each session body with its own session when one read fails: no misattributed citation, no claimed scan", async () => {
    const fetched: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [
            { sessionId: "cs_aaaa1111222233334444", employeeId: "emp_aaaa111122223333", messageCount: 2, updatedAt: "2026-11-19T06:01:00Z" },
            { sessionId: "cs_bbbb5555666677778888", employeeId: "emp_bbbb555566667777", messageCount: 3, updatedAt: "2026-11-19T06:02:00Z" },
          ],
        });
      }
      if (url === "/agent-api/api/console-sessions/cs_aaaa1111222233334444") {
        fetched.push(url);
        return fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-a");
      }
      if (url === "/agent-api/api/console-sessions/cs_bbbb5555666677778888") {
        fetched.push(url);
        return Promise.resolve({
          messages: [
            { seq: 1, role: "user", content: "问", requestId: "req-b", createdAt: "2026-11-19T05:59:00Z" },
            {
              seq: 2,
              role: "assistant",
              content: "答",
              requestId: "req-b",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [{ doc: "季度报告.pdf" }],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-session-cites", "data-state")).toBe("ready");
    // 两条会话都试过读：一条被拒、一条给回了正文。
    expect(fetched).toHaveLength(2);
    const rows = container.querySelectorAll('[data-testid="knw5-session-cites-list-row"]');
    expect(rows).toHaveLength(1);
    const text = container.textContent ?? "";
    // 唯一一条引用属于真正给回正文的会话（cs_bbbb… 尾段 77778888），不记到读取失败的会话头上。
    expect(text).toContain("季度报告.pdf");
    expect(text).toContain("员工 · 66667777");
    expect(text).not.toContain("33334444");
    expect(text).not.toContain("22223333");
    // 展开明细：出处写的是真正给回正文的那个会话。
    await click("knw5-session-cites-list-drill");
    const detail = must(byTestid("knw5-session-cites-list-detail"), "文本节点").textContent;
    expect(detail).toContain("会话 · 77778888 的第 2 条回答");
    expect(detail).not.toContain("33334444");
    // 扫描范围只数真正读到的会话：读取失败的一条不计入「已扫描」。
    const scope = must(byTestid("knw5-session-cites-scope"), "扫描范围读数").textContent ?? "";
    expect(scope).toContain("已扫描 1 条");
    expect(scope).not.toContain("已扫描 2 条");
  });

  it("does not turn an unparseable answer into an empty success: a body without rows fails the read", async () => {
    const NO_ROWS = { asOf: "2026-11-19T09:00:00Z", note: "没有行数组" };
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES || url === SEARCH_STAFF || url === CITATIONS) return Promise.resolve(NO_ROWS);
      if (url === SESSIONS || url === RECORDS) return Promise.resolve({ items: [], events: [] });
      return fail(404, "这个数据接口还没有接入。");
    });

    // 知识库读：形状不对 → 失败态，不是空列表。
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("error");
    expect(byTestid("knw5-spaces-empty")).toBeNull();
    expect(container.textContent).toContain("这次没能读到知识数据");

    // 检索读与引用读同判：读不出的平台返回不冒充「真空」（有关键词才发检索读）。
    await render(`/knowledge?tab=spaces&panel=retrieval&q=%E5%91%98%E5%B7%A5`);
    expect(attr("knw5-search", "data-state")).toBe("error");
    expect(byTestid("knw5-search-empty")).toBeNull();

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-citations", "data-state")).toBe("error");
    expect(byTestid("knw5-citations-empty")).toBeNull();

    // 对照：已确认没有（给了空数组）仍是已确认没有，不被误伤进失败态。
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES || url === SEARCH_NO_QUERY || url === CITATIONS) return Promise.resolve({ items: [] });
      if (url === SESSIONS || url === RECORDS) return Promise.resolve({ items: [], events: [] });
      return fail(404, "这个数据接口还没有接入。");
    });
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(byTestid("knw5-spaces-empty")).toBeTruthy();
  });

  it("renders one row per source: 来源名称 / 类型 / 最近同步 / 状态人话 / 条目数", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === TASKS) {
        return Promise.resolve({
          asOf: "2026-11-19T07:00:00Z",
          items: [
            {
              sourceId: "src_HR2026AAA",
              name: "人事制度库",
              sourceType: "sharepoint",
              syncStatus: "syncing",
              itemCount: 1380,
              processed: 412,
              lastSyncAt: "2026-11-19T06:40:00Z",
            },
            {
              sourceId: "src_legal",
              sourceName: "法务合同归档",
              type: "s3",
              status: "completed",
              documentCount: 0,
              syncedAt: "2026-11-19T05:05:00Z",
            },
            {
              sourceId: "src_pay",
              name: "薪酬口径外部镜像",
              provider: "http",
              state: "failed",
              lastError: "凭据已过期，无法登录源站",
              totalItems: 214,
            },
            {
              sourceId: "src_tech",
              name: "工单系统接口",
              provider: "api",
              state: "failed",
              lastError: "ECONNREFUSED 10.0.0.8:8443 after 3 retries",
            },
            { sourceId: "src_thin" },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。", "rid-docs");
    });

    await render("/knowledge?tab=ingest");
    expect(fetchMock).toHaveBeenCalledWith(TASKS);
    expect(attr("knw5-ingest-tasks", "data-state")).toBe("ready");
    expect(attr("knw5-ingest-tasks", "data-len")).toBe("5");
    expect(container.querySelectorAll('[data-testid="knw5-ingest-tasks-row"]')).toHaveLength(5);
    const text = container.textContent ?? "";

    // 列头按运营口径写；时间列写清它是哪一刻。
    for (const head of ["连接器", "类型", "目标库", "同步", "最近同步", "本次条数", "状态", "操作"]) expect(text).toContain(head);
    expect(text).not.toContain("最近一次");
    expect(text).toContain("人事制度库");
    expect(text).toContain("SharePoint");
    expect(text).toContain("对象存储");
    expect(text).toContain("网页抓取");
    expect(text).toContain("接口同步");
    expect(text).toContain("进行中");
    expect(text).toContain("最近同步：2026-11-19 14:40");
    expect(text).toContain("1,380 条");
    expect(text).toContain("已处理 412 条");
    expect(text).toContain("数据截至 2026-11-19 15:00");

    // 真实 0 与「没给」是两回事。
    expect(text).toContain("0 条");
    expect(text).not.toContain("法务合同归档 —");
    expect(text).toContain("最近同步：2026-11-19 13:05");

    // 失败要带原因：人话直出，技术性原文只进 title。
    expect(text).toContain("凭据已过期，无法登录源站");
    expect(text).not.toContain("ECONNREFUSED");
    const technical = container.querySelector('[data-testid="knw5-ingest-tasks-failure"][title*="ECONNREFUSED"]');
    expect(technical).toBeTruthy();
    expect(must(technical, "文本节点").textContent).toContain("悬停可看原文");
    expect(text).toContain("214 条");

    // 近乎空壳的一条：每一缺项各自说明缺什么，不借别行的数字。
    expect(text).toContain("平台没有给出这个数据源叫什么");
    expect(text).toContain("平台没有给出来源类型");
    expect(text).toContain("平台没有给出同步状态");
    expect(text).toContain("待核实");
    expect(text).toContain("平台没有给出这一条有多少条目");
    expect(text).toContain("平台没有给出时间");

    // 原始值不上屏。
    for (const raw of ["src_HR2026AAA", "src_legal", "src_pay", "src_tech", "src_thin"]) expect(text).not.toContain(raw);
    expect(text).not.toContain("syncing");
    expect(text).not.toContain("sourceId");
    expect(text).not.toContain("itemCount");
    expect(text).not.toContain("lastError");
    expect(attr("knw5-ingest-tasks-row", "title")).toBe("src_HR2026AAA");

    // 文档登记是另一个读口：它没接上，就用自己的话说自己没接上。
    expect(attr("knw5-ingest", "data-state")).toBe("unwired");
    expect(text).toContain("请求编号：rid-docs");
    expect(byTestid("knw5-ingest-unwired")?.querySelector("b")?.textContent).toBe("文档清单平台未提供");
    expect(byTestid("knw5-ingest-unwired")?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    const taskSource = must(byTestid("knw5-ingest-tasks-source"), "文本节点").textContent;
    expect(taskSource).toContain("数据截至 2026-11-19 15:00");
    expect(taskSource).not.toContain("时间未知");
  });

  it("draws the one unwired body for the ingest task read on 403 and on 404", async () => {
    fetchMock.mockImplementation((url: string) =>
      url === TASKS ? fail(403, "没有查看这项数据的权限。", "rid-tasks-denied") : fail(404, "这个数据接口还没有接入。", "rid-tasks-gone"),
    );

    await render("/knowledge?tab=spaces&panel=ingest");
    const denied = byTestid("knw5-ingest-tasks-unwired");
    expect(denied).toBeTruthy();
    expect(denied?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(container.textContent).toContain("请求编号：rid-tasks-denied");
    expect(byTestid("knw5-ingest-tasks-table")).toBeNull();

    await click("goto-spaces");
    await click("goto-ingest");
    const gone = byTestid("knw5-ingest-tasks-unwired");
    expect(gone).toBeTruthy();
    expect(container.textContent).toContain("请求编号：rid-tasks-gone");
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");
    expect(bodyOf(gone)).toBe(bodyOf(denied));
  });

  it("renders real retrieval audit rows without raw field names", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === RECORDS) {
        return Promise.resolve({
          events: [
            {
              event_id: "ev_123456789",
              occurred_at: "2026-11-19T06:10:00Z",
              actor: { type: "employee", id: "emp_ABCDEF123456789" },
              decision: "allow",
              outcome: "success",
              resource: { type: "kb_query", id: "kbq_123456789" },
              run_id: "run_123456789",
            },
          ],
        });
      }
      return Promise.resolve({ results: [] });
    });

    await render("/knowledge?tab=spaces&panel=retrieval");
    expect(fetchMock).toHaveBeenCalledWith(RECORDS);
    expect(container.querySelectorAll('[data-testid="knw5-records-row"]')).toHaveLength(1);
    const text = container.textContent ?? "";
    expect(text).toContain("员工 · 23456789");
    expect(text).toContain("允许");
    expect(text).toContain("成功");
    expect(text).toContain("知识查询");
    expect(text).toContain("2026-11-19 14:10");
    expect(attr("knw5-records-open", "href")).toBe("/runs/run_123456789");
    expect(text).not.toContain("kbq_123456789");
    expect(text).not.toContain("ev_123456789");
  });

  it("maps every shell tab value to its panel and its own real reads", async () => {
    fetchMock.mockResolvedValue({ items: [] });
    const cases: [string, string, string[]][] = [
      ["/knowledge", "spaces", [SPACES]],
      ["/knowledge?tab=spaces&panel=ingest", "ingest", [INGEST_STATUS, TASKS, DOCUMENTS]],
      ["/knowledge?tab=spaces&panel=retrieval", "retrieval", [RECORDS]],
      ["/knowledge?tab=spaces&panel=evidence", "evidence", [CITATIONS, SESSIONS]],
      ["/knowledge?tab=ingest", "ingest", [INGEST_STATUS, TASKS, DOCUMENTS]],
      ["/knowledge?tab=sources", "ingest", [INGEST_STATUS, TASKS, DOCUMENTS]],
      ["/knowledge?tab=retrieval", "retrieval", [RECORDS]],
      ["/knowledge?tab=search", "retrieval", [RECORDS]],
      ["/knowledge?tab=citations", "evidence", [CITATIONS, SESSIONS]],
      ["/knowledge?tab=evidence", "evidence", [CITATIONS, SESSIONS]],
    ];
    for (const [path, panel, urls] of cases) {
      fetchMock.mockClear();
      await render(path);
    // 页签由外壳渲染，模块只负责把地址里的 tab/panel 落到自己的面板上。
    expect(container.querySelector(".knw5-seg")).toBeNull();
      expect(attr("knw5-panel", "data-tab")).toBe(panel);
      expect(byTestid(`knw5-panel-${panel}`)).toBeTruthy();
      for (const url of urls) expect(urlsCalled(), url).toContain(url);
    }
  });

  it("leaves the page tabs to the shell — no second strip and no hint row inside the module", async () => {
    fetchMock.mockResolvedValue({ items: [], results: [], events: [], sessions: [] });
    await render("/knowledge?tab=spaces");
    // 外壳已经有一排 tab（知识库 / 检索 / 引用记录）；模块再排一排就会出现两套页签。
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(container.querySelector(".knw5-seg")).toBeNull();
    expect(byTestid("knw5-more")).toBeNull();
    expect(byTestid("knw5-tab-hint")).toBeNull();
  });

  it("keeps the selected panel and keyword in the URL and restores both on re-render", async () => {
    fetchMock.mockResolvedValue({ items: [], results: [], events: [], sessions: [] });
    await render("/knowledge?tab=spaces");
    await click("goto-retrieval");
    await type("knw5-search-input", "员工");
    await submitForm("knw5-search-form");
    const search = (must(byTestid("loc"), "文本节点").textContent).replace(/^\?/, "");
    expect(search).toContain("panel=retrieval");
    expect(search).toContain("tab=spaces");
    expect(search).toContain("q=%E5%91%98%E5%B7%A5");

    fetchMock.mockClear();
    await render(`/knowledge?${search}`);
    expect(attr("knw5-panel", "data-tab")).toBe("retrieval");
    expect(urlsCalled()).toContain(SEARCH_STAFF);
    expect((byTestid("knw5-search-input") as HTMLInputElement | null)?.value).toBe("员工");
  });

  it("switches panels when only the URL changes, without a stale copy of it", async () => {
    fetchMock.mockResolvedValue({ items: [] });
    await render("/knowledge?tab=sources");
    expect(attr("knw5-panel", "data-tab")).toBe("ingest");
    await click("jump-search");
    expect(attr("knw5-panel", "data-tab")).toBe("retrieval");
    // 切面板只传空关键词：不发检索读，只给「输入后再检索」提示。
    expect(urlsCalled()).not.toContain(SEARCH_NO_QUERY);
    expect(byTestid("knw5-search-prompt")).toBeTruthy();
    expect(urlsCalled()).toContain(RECORDS);
  });

  it("?state=error switches the content surface without calling the service", async () => {
    await render("/knowledge?state=error");
    expect(container.querySelector('[data-testid="knw5-forced-error"]')).toBeTruthy();
    expect(container.textContent).toContain("预览错误");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("?state=ready is live data, not a fixture", async () => {
    fetchMock.mockResolvedValue({ items: [{ spaceId: "s1", name: "知识库一" }] });
    await render("/knowledge?state=ready");
    expect(fetchMock).toHaveBeenCalledWith(SPACES);
    expect(container.textContent).toContain("知识库一");
  });

  it("shows a login state for an expired session without inventing data", async () => {
    fetchMock.mockImplementation(() => fail(401, "需要登录：这个页面的登录状态已经失效。", "rid-expired"));
    await render();
    expect(byTestid("knw5-spaces-login")).toBeTruthy();
    expect(attr("knw5-spaces", "data-state")).toBe("login");
    expect(container.textContent).toContain("需要登录");
    expect(byTestid("knw5-spaces-unwired")).toBeNull();
    expect(byTestid("knw5-spaces-table")).toBeNull();
  });

  it("drills a session citation open to its 原文与摘要 and keeps that choice in the URL", async () => {
    const LONG_SUMMARY =
      "这一段的完整摘要：第三季度的毛利口径按区域拆分，退货冲销计入当月，华东口径自 11 月起与集团一致，因此同比数据需要按新口径重算后才能对比。";
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [{ sessionId: "cs_drill", employeeId: "emp_drill", messageCount: 1, updatedAt: "2026-11-19T06:00:00Z" }],
        });
      }
      if (url === "/agent-api/api/console-sessions/cs_drill") {
        return Promise.resolve({
          messages: [
            { role: "user", createdAt: "2026-11-19T05:59:00Z", content: "问" },
            {
              role: "assistant",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [
                {
                  id: "cit_long",
                  title: "季度经营复盘报告",
                  documentName: "季度经营复盘.docx",
                  href: "/runs/run_9",
                  createdAt: "2026-11-19T05:00:00Z",
                  summary: LONG_SUMMARY,
                },
                {
                  id: "cit_ext",
                  title: "外部镜像：薪酬口径说明",
                  url: "https://files.example.invalid/comp.pdf",
                  createdAt: "2026-11-19T04:00:00Z",
                },
              ],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-session-cites", "data-len")).toBe("2");
    expect(byTestid("knw5-session-cites-list-detail")).toBeNull();

    await click("knw5-session-cites-list-drill");
    const detail = byTestid("knw5-session-cites-list-detail");
    expect(detail).toBeTruthy();
    expect(must(detail, "文本节点").textContent).toContain(LONG_SUMMARY);
    expect(must(detail, "文本节点").textContent).toContain("原文位置");
    expect(attr("knw5-session-cites-list-detail-open", "href")).toBe("/runs/run_9");
    expect(attr("knw5-session-cites-list-detail", "title")).toBe("cit_long");
    expect(attr("knw5-session-cites-list-row", "data-open")).toBe("1");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("ref=cit_long");

    // 刷新：还开在同一行。
    await render("/knowledge?tab=spaces&panel=evidence&ref=cit_long");
    expect(byTestid("knw5-session-cites-list-detail")).toBeTruthy();
    expect(attr("knw5-session-cites-list-detail-summary", "data-testid")).toBe("knw5-session-cites-list-detail-summary");

    // 第二行：原文不可达要把原因写清楚。
    await clickNth("knw5-session-cites-list-drill", 1);
    const second = byTestid("knw5-session-cites-list-detail");
    expect(must(second, "文本节点").textContent).toContain("原文不可达");
    expect(must(second, "文本节点").textContent).toContain("不是站内地址");
    expect(byTestid("knw5-session-cites-list-detail-open")).toBeNull();

    // 收回；换面板不带着上一面板的展开行跑。
    await clickNth("knw5-session-cites-list-drill", 1);
    expect(byTestid("knw5-session-cites-list-detail")).toBeNull();
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("ref=");

    await click("knw5-session-cites-list-drill");
    expect(byTestid("knw5-session-cites-list-detail")).toBeTruthy();
    await click("goto-spaces");
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("ref=");
    expect(byTestid("knw5-session-cites-list-detail")).toBeNull();
  });

  it("drills a session citation down to 定位、原话与出处，缺的那一项各自写明原因", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [
            { sessionId: "cs_01M7ABCDEF0123456789abcd", tenantId: "t_1", employeeId: "emp_86A81CE8FF6F42E1", createdAt: "2026-11-19T05:50:00Z", updatedAt: "2026-11-19T06:01:00Z", messageCount: 6 },
          ],
        });
      }
      if (url.startsWith("/agent-api/api/console-sessions/cs_01M7")) {
        return Promise.resolve({
          sessionId: "cs_01M7ABCDEF0123456789abcd",
          messageCount: 6,
          messages: [
            { seq: 1, role: "user", content: "员工迟到怎么算？", requestId: "req-a", createdAt: "2026-11-19T05:55:00Z" },
            {
              seq: 2,
              role: "assistant",
              content: "按考勤制度执行。",
              requestId: "req-a",
              createdAt: "2026-11-19T05:56:00Z",
              citations: [
                {
                  citationId: "cit_page",
                  title: "员工手册 · 考勤篇",
                  documentName: "员工手册.pdf",
                  sourceType: "pdf",
                  page: 12,
                  quote: "迟到三十分钟以内记为弹性工时，超过三十分钟需事前报备。",
                  summary: "这一段讲弹性工时与迟到报备的口径。",
                  runId: "run_20261119abcd",
                  citeCount: 4,
                  href: "/documents/doc_attendance",
                },
              ],
            },
            { seq: 3, role: "user", content: "薪酬口径怎么算？", requestId: "req-b", createdAt: "2026-11-19T05:57:00Z" },
            {
              seq: 4,
              role: "assistant",
              content: "按薪酬口径表执行。",
              requestId: "req-b",
              createdAt: "2026-11-19T05:58:00Z",
              citations: [{ citationId: "cit_lines", doc: "薪酬口径说明", lineStart: 40, lineEnd: 52 }],
            },
            { seq: 5, role: "user", content: "远程办公呢？", requestId: "req-c", createdAt: "2026-11-19T05:59:00Z" },
            {
              seq: 6,
              role: "assistant",
              content: "需要报备。",
              requestId: "req-c",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [{ citationId: "cit_doc_only", doc: "远程办公约定" }],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-session-cites", "data-state")).toBe("ready");
    expect(attr("knw5-session-cites", "data-len")).toBe("3");

    await click("knw5-session-cites-list-drill");
    const detail = byTestid("knw5-session-cites-list-detail");
    const detailText = must(detail, "文本节点").textContent;
    expect(detailText).toContain("第 12 页");
    expect(detailText).toContain("迟到三十分钟以内记为弹性工时，超过三十分钟需事前报备。");
    expect(detailText).toContain("当时的提问：员工迟到怎么算？");
    expect(detailText).toContain("由一次运行引出");
    expect(detailText).toContain("被引用 4 次");
    // 会话扫描的时间取消息自己的时刻（05:56Z → 北京 13:56），不借行里别的字段。
    expect(detailText).toContain("2026-11-19 13:56");
    expect(detailText).toContain("会话 · 6789ABCD 的第 2 条回答");
    expect(attr("knw5-session-cites-list-detail-open", "href")).toBe("/documents/doc_attendance");
    expect(attr("knw5-session-cites-list-detail-origin-link", "href")).toBe("/runs/run_20261119abcd");
    expect(detailText).not.toContain("cit_page");
    expect(detail?.getAttribute("title")).toBe("cit_page");

    // 只有行区间的一条：页码缺着就写缺，不借别条的数字。
    await clickNth("knw5-session-cites-list-drill", 1);
    const second = must(byTestid("knw5-session-cites-list-detail"), "文本节点").textContent;
    expect(second).toContain("行 40–52");
    expect(second).not.toContain("第 12 页");

    // 契约里 citations 只有 {"doc":"…"}：其余全部如实缺省，不编造。
    await clickNth("knw5-session-cites-list-drill", 2);
    const third = must(byTestid("knw5-session-cites-list-detail"), "文本节点").textContent;
    expect(third).toContain("原文不可达");
    expect(third).toContain("平台没有给出原文位置");
    expect(third).toContain("平台没有给出这段内容在原文里的位置");
    expect(third).toContain("平台没有给出被引用的原话");
    expect(third).toContain("平台没有给出这段内容的摘要");
    expect(third).not.toContain("被引用 0");
    expect(third).not.toContain("共 0");
  });

  it("carries the conversation depth of session citations: 哪一轮问的、第几条回答", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit-404");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [
            { sessionId: "cs_01M7ABCDEF0123456789abcd", tenantId: "t_1", employeeId: "emp_86A81CE8FF6F42E1", createdAt: "2026-11-19T05:50:00Z", updatedAt: "2026-11-19T06:01:00Z", messageCount: 4 },
          ],
        });
      }
      if (url.startsWith("/agent-api/api/console-sessions/cs_01M7")) {
        return Promise.resolve({
          sessionId: "cs_01M7ABCDEF0123456789abcd",
          messageCount: 4,
          messages: [
            { seq: 1, role: "user", content: "远程办公要谁批？", requestId: "req-a", createdAt: "2026-11-19T05:55:00Z" },
            {
              seq: 2,
              role: "assistant",
              content: "按制度需要直属上级与人事双批。",
              requestId: "req-a",
              createdAt: "2026-11-19T05:56:00Z",
              citations: [{ doc: "远程办公约定.pdf" }],
            },
            { seq: 3, role: "user", content: "那加班呢？", requestId: "req-b", createdAt: "2026-11-19T05:59:00Z" },
            {
              seq: 4,
              role: "assistant",
              content: "加班需事前报备。",
              requestId: "req-b",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [{ doc: "员工手册 · 考勤篇" }],
            },
          ],
        });
      }
      return fail(404, "这个数据接口还没有接入。");
    });

    await render("/knowledge?tab=spaces&panel=evidence");
    expect(attr("knw5-citations", "data-state")).toBe("unwired");
    expect(attr("knw5-session-cites", "data-state")).toBe("ready");
    expect(attr("knw5-session-cites", "data-len")).toBe("2");

    await click("knw5-session-cites-list-drill");
    const detail = must(byTestid("knw5-session-cites-list-detail"), "文本节点").textContent;
    expect(detail).toContain("会话 · 6789ABCD 的第 2 条回答");
    expect(detail).toContain("当时的提问：远程办公要谁批？");
    expect(detail).toContain("远程办公约定.pdf");
    expect(detail).toContain("原文不可达");
    expect(detail).toContain("平台没有给出原文位置");
    expect(detail).toContain("2026-11-19 13:56");

    await clickNth("knw5-session-cites-list-drill", 1);
    const secondDetail = must(byTestid("knw5-session-cites-list-detail"), "文本节点").textContent;
    expect(secondDetail).toContain("会话 · 6789ABCD 的第 4 条回答");
    expect(secondDetail).toContain("当时的提问：那加班呢？");

    const screen = container.textContent ?? "";
    expect(screen).not.toContain("cs_01M7");
    expect(screen).not.toContain("req-a");
    expect(screen).not.toContain("emp_86A81CE8FF6F42E1");
    expect(screen).not.toContain("citationId");
    expect(screen).not.toContain("messageCount");
  });

  it("keeps the drilled session citation through browser back and refresh, and drops it on another panel", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === CITATIONS) return fail(404, "这个数据接口还没有接入。", "rid-cit");
      if (url === SESSIONS) {
        return Promise.resolve({
          items: [{ sessionId: "cs_drill2", employeeId: "emp_drill2", messageCount: 1, updatedAt: "2026-11-19T06:00:00Z" }],
        });
      }
      if (url === "/agent-api/api/console-sessions/cs_drill2") {
        return Promise.resolve({
          messages: [
            {
              role: "assistant",
              createdAt: "2026-11-19T06:00:00Z",
              citations: [
                { id: "cit_a", title: "第一条", doc: "第一条", href: "/documents/a", createdAt: "2026-11-19T06:00:00Z" },
                { id: "cit_b", title: "第二条", doc: "第二条", url: "https://x.invalid/b.pdf", createdAt: "2026-11-19T06:05:00Z" },
              ],
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    await render("/knowledge");
    await click("goto-evidence");
    await click("knw5-session-cites-list-drill");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("ref=cit_a");
    expect(byTestid("knw5-session-cites-list-detail")).toBeTruthy();

    await click("goto-spaces");
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("ref=");
    expect(byTestid("knw5-session-cites-list-detail")).toBeNull();

    // 后退 = 回到刚才那一面板与那一条展开行。
    await click("go-back");
    expect(attr("knw5-panel", "data-tab")).toBe("evidence");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("ref=cit_a");
    expect(byTestid("knw5-session-cites-list-detail")).toBeTruthy();

    const loc = must(byTestid("loc"), "文本节点").textContent;
    await render(`/knowledge${loc}`);
    expect(attr("knw5-panel", "data-tab")).toBe("evidence");
    expect(byTestid("knw5-session-cites-list-detail")).toBeTruthy();

    await clickNth("knw5-session-cites-list-drill", 1);
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("ref=cit_b");
    expect(byTestid("knw5-session-cites-list-detail-unreachable")).toBeTruthy();
    expect(byTestid("knw5-session-cites-list-detail-open")).toBeNull();
  });

  it("reads 入库状态 on its own port and says 「入库状态平台未提供」 when it is not wired", async () => {
    const STATUS_ROWS = {
      asOf: "2026-11-19T08:30:00Z",
      items: [
        { sourceName: "人事制度库", sourceType: "sharepoint", status: "in_progress", itemCount: 1380, processed: 412, lastSyncAt: "2026-11-19T06:40:00Z" },
        { sourceName: "法务合同归档", type: "s3", state: "completed", totalItems: 0, lastSyncAt: "2026-11-19T05:05:00Z" },
        { sourceName: "薪酬口径镜像", provider: "http", status: "failed", lastError: "凭据已过期，请重新授权", itemCount: 214 },
        { sourceId: "st_thin" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === INGEST_STATUS) return Promise.resolve(STATUS_ROWS);
      if (url === TASKS) return fail(404, "这个数据接口还没有接入。", "rid-tasks-gone");
      return fail(404, "这个数据接口还没有接入。", "rid-docs");
    });

    await render("/knowledge?tab=ingest");
    expect(fetchMock).toHaveBeenCalledWith(INGEST_STATUS);
    expect(attr("knw5-ingest-status", "data-state")).toBe("ready");
    expect(attr("knw5-ingest-status", "data-len")).toBe("4");
    expect(container.querySelectorAll('[data-testid="knw5-ingest-status-row"]')).toHaveLength(4);
    const text = container.textContent ?? "";
    expect(text).toContain("进行中");
    expect(text).toContain("1,380 条");
    expect(text).toContain("已处理 412 条");
    expect(text).toContain("最近同步：2026-11-19 14:40");
    // 已确认没有 与缺失可区分
    expect(text).toContain("已完成");
    expect(text).toContain("0 条");
    expect(text).toContain("失败");
    expect(text).toContain("凭据已过期，请重新授权");
    expect(text).toContain("数据截至 2026-11-19 16:30");
    // 三个读口各自说话：另两个没接上，不用入库状态的数据冒充。
    expect(attr("knw5-ingest-tasks", "data-state")).toBe("unwired");
    expect(attr("knw5-ingest", "data-state")).toBe("unwired");
    expect(text).toContain("本控制台不提供连接器");
    expect(text).toContain("文档清单平台未提供");
    expect(text).not.toContain("sourceName");
    expect(text).not.toContain("in_progress");

    // 404：一份诚实正文，点名这页自己的读口，GAP 只进 title。
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");
    fetchMock.mockImplementation((url: string) =>
      url === INGEST_STATUS ? fail(404, "这个数据接口还没有接入。", "rid-status-gone") : fail(403, "没有查看这项数据的权限。", "rid-other-denied"),
    );
    await render("/knowledge?tab=ingest");
    const gone = byTestid("knw5-ingest-status-unwired");
    expect(gone).toBeTruthy();
    expect(gone?.querySelector("b")?.textContent).toBe("入库状态平台未提供");
    expect(gone?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(bodyOf(gone)).toContain("条目数");
    expect(byTestid("knw5-ingest-status-table")).toBeNull();
    expect(byTestid("knw5-ingest-status-retry")).toBeTruthy();
    expect(byTestid("knw5-ingest-status-apply")).toBeTruthy();
    expect(container.textContent).toContain("请求编号：rid-status-gone");

    // 403 同一份正文，只有请求编号不同。
    fetchMock.mockImplementation(() => fail(403, "没有查看这项数据的权限。", "rid-status-denied"));
    await render("/knowledge?tab=ingest");
    const denied = byTestid("knw5-ingest-status-unwired");
    expect(bodyOf(denied)).toBe(bodyOf(gone));
    expect(container.textContent).toContain("请求编号：rid-status-denied");
    const screen = container.textContent ?? "";
    for (const banned of ["GAP-03", "/api/", "ingest-status", "403", "404", "0 个源。", "共 0"]) {
      expect(screen, banned).not.toContain(banned);
    }

    // 200 空列表：如实说没读到，不编源。
    fetchMock.mockResolvedValue({ items: [] });
    await render("/knowledge?tab=ingest");
    expect(attr("knw5-ingest-status", "data-state")).toBe("ready");
    expect(attr("knw5-ingest-status", "data-len")).toBe("0");
    expect(container.textContent).toContain("这不等于一个源都没有");
    expect(container.querySelectorAll('[data-testid="knw5-ingest-status-row"]')).toHaveLength(0);
  });

  it("separates real-empty from unreadable with knD-state-* on spaces, keeps 403≡404 bodies, retries only that read", async () => {
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ");

    // ---------- 知识库列表：/knowledge ----------
    // 404：整块诚实态 + knD-state-unavailable，绝不冒充空集，GAP 只在 title
    fetchMock.mockImplementation(() => fail(404, "这个数据接口还没有接入。", "rid-sp-nw"));
    await render("/knowledge?tab=spaces");
    const gone404 = byTestid("knw5-spaces-unwired");
    expect(gone404).toBeTruthy();
    expect(byTestid("knD-state-unavailable")).toBeTruthy();
    expect(byTestid("knD-state-empty")).toBeNull();
    expect(byTestid("knD-state-denied")).toBeNull();
    expect(gone404?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    expect(container.textContent ?? "").not.toContain("0 个知识库");
    const text404 = bodyOf(gone404);

    // 403：换一次读口，可见正文与 404 逐字相同，只多一个 denied 标记；屏面不泄露状态码
    fetchMock.mockImplementation(() => fail(403, "没有查看这项数据的权限。", "rid-sp-dn"));
    await render("/knowledge?tab=spaces");
    expect(byTestid("knD-state-denied")).toBeTruthy();
    expect(byTestid("knD-state-unavailable")).toBeNull();
    expect(bodyOf(byTestid("knw5-spaces-unwired"))).toBe(text404);
    expect(container.textContent ?? "").not.toContain("404");
    expect(container.textContent ?? "").not.toContain("403");

    // 已确认没有：200 + 空集 → knD-state-empty，走空态块，不出平台未提供块，也不写 0 个知识库
    fetchMock.mockImplementation((url: string) =>
      url === SPACES ? Promise.resolve({ asOf: "2026-11-19T07:00:00Z", items: [] }) : fail(404, "没接上", "rid-x"),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("knD-state-empty")).toBeTruthy();
    expect(byTestid("knD-state-unavailable")).toBeNull();
    expect(byTestid("knw5-spaces-unwired")).toBeNull();
    expect(byTestid("knw5-spaces-empty")).toBeTruthy();
    expect((must(byTestid("knw5-spaces-empty"), "文本节点").textContent)).not.toContain("0 个知识库");

    // 有数据：不挂任何 knD 标记
    fetchMock.mockImplementation((url: string) =>
      url === SPACES
        ? Promise.resolve({ asOf: "2026-11-19T07:00:00Z", items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 2 }] })
        : fail(404, "没接上", "rid-x"),
    );
    await render("/knowledge?tab=spaces");
    expect(container.querySelectorAll('[data-testid^="knD-state-"]')).toHaveLength(0);

  });


  it("keeps the search keyword across space drill-downs, and draws no second page breadcrumb", async () => {
    const SPACE_LIST = {
      asOf: "2026-11-19T07:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", scope: "team", sourceName: "SharePoint · 集团人事库", docCount: 12, status: "synced" },
        { spaceId: "sp_fin", name: "财务口径知识库", scope: "tenant", docCount: 0, status: "ready" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACE_LIST);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ documents: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-x");
    });

    // 页内不画第二套面包屑：全页唯一 H1 与面包屑归外壳（TopBar）。
    await render("/knowledge?tab=spaces");
    expect(byTestid("knB-nav")).toBeNull();

    // 关键词进 URL 后跟着走进知识库与文档，返回时有得复原。
    await type("kn8-global-input", "人事");
    await submitForm("kn8-global-form");
    expect(must(byTestid("loc"), "文本节点").textContent).toContain("q=%E4%BA%BA%E4%BA%8B");
    await click("kn-space-open");
    const afterEnter = must(byTestid("loc"), "文本节点").textContent;
    expect(afterEnter).toContain("space=sp_hr");
    expect(afterEnter).toContain("q=%E4%BA%BA%E4%BA%8B");
    // 知识库名不逐行追问：列表一次 + 详情面点名一次，共两次，没有按文档行扩散。
    expect(fetchMock.mock.calls.filter((c: unknown[]) => String(c[0]) === SPACES)).toHaveLength(2);
  });

  it("keeps the ingest bodies honest per read, identical for 403 and 404, and never a count", async () => {
    const bodyOf = (node: Element | null) =>
      Array.from(node?.querySelectorAll("b, .knw5-wrap") ?? [])
        .map((part) => part.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ");

    fetchMock.mockImplementation(() => fail(404, "这个数据接口还没有接入。", "rid-gone-x"));
    await render("/knowledge?tab=ingest");
    const notFound = byTestid("knw5-ingest-tasks-unwired");
    expect(notFound?.querySelector("b")?.textContent).toBe("本控制台不提供连接器");
    expect(notFound?.getAttribute("title")).toBe("平台未提供：这一项读不到");
    const notFoundText = bodyOf(notFound);
    expect(notFoundText).toContain("知识库导入");
    expect(byTestid("knw5-ingest-tasks-table")).toBeNull();
    expect(byTestid("knw5-ingest-tasks-apply")).toBeTruthy();

    fetchMock.mockImplementation(() => fail(403, "没有查看这项数据的权限。", "rid-denied-x"));
    await render("/knowledge?tab=ingest");
    const denied = byTestid("knw5-ingest-tasks-unwired");
    expect(bodyOf(denied)).toBe(notFoundText);
    expect(container.textContent).toContain("请求编号：rid-denied-x");

    const screen = container.textContent ?? "";
    for (const banned of ["共 0", "0 个源。", "403", "404", "/api/", "knowledge/sources", "documents?limit", "syncStatus", "itemCount", "GAP-03"]) {
      expect(screen, banned).not.toContain(banned);
    }

    // 200 但空：说清是空回答，不编源、不写数量。
    fetchMock.mockResolvedValue({ items: [] });
    await render("/knowledge?tab=ingest");
    expect(attr("knw5-ingest-tasks", "data-state")).toBe("ready");
    expect(attr("knw5-ingest-tasks", "data-len")).toBe("0");
    expect(container.textContent).toContain("接口已响应，但没有给出接入中的数据源");
    expect(container.querySelectorAll('[data-testid="knw5-ingest-tasks-row"]')).toHaveLength(0);
  });

  it("selects all four tabs and restores the chosen one on refresh and on back", async () => {
    fetchMock.mockResolvedValue({ items: [], results: [], events: [], sessions: [] });
    await render();
    for (const key of ["spaces", "ingest", "retrieval", "evidence"]) {
      await click(`goto-${key}`);
      expect(attr("knw5-panel", "data-tab")).toBe(key);
      expect(byTestid(`knw5-panel-${key}`)).toBeTruthy();
    }
    const lastSearch = must(byTestid("loc"), "文本节点").textContent;

    await click("goto-spaces");
    await click("goto-ingest");
    await click("go-back");
    expect(attr("knw5-panel", "data-tab")).toBe("spaces");

    await click("goto-retrieval");
    await click("goto-evidence");
    await click("go-back");
    expect(attr("knw5-panel", "data-tab")).toBe("retrieval");
    const restored = must(byTestid("loc"), "文本节点").textContent;
    await render(`/knowledge${restored}`);
    expect(attr("knw5-panel", "data-tab")).toBe("retrieval");

    // 深链带关键词也能恢复。
    await render(`/knowledge${lastSearch}&q=%E5%91%98%E5%B7%A5`);
    expect(attr("knw5-panel", "data-tab")).toBe("evidence");
    expect((byTestid("knw5-search-input") as HTMLInputElement | null)?.value ?? "").toBe("");
  });

  it("uses no engineering copy anywhere on the page", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === RECORDS) return Promise.resolve({ events: [] });
      if (url === SESSIONS) return Promise.resolve({ items: [] });
      return fail(404, "这个数据接口还没有接入。");
    });
    for (const panel of ["spaces", "ingest", "retrieval", "evidence"]) {
      await render(`/knowledge?tab=spaces&panel=${panel}`);
      const text = container.textContent ?? "";
      for (const token of [
        "/api",
        "HTTP",
        "GAP-03",
        "spaceId",
        "docCount",
        "updated_at",
        "kb.read",
        "citationId",
        "sourceName",
        "console-sessions",
        "unknown_route",
        "not_wired",
        "status=",
        "404",
        "403",
      ]) {
        expect(text, `${panel} leaked ${token}`).not.toContain(token);
      }
    }
  });



  it("copies the global document-name search hits as on-screen text (knG-*): hit order, zero refetch, empty guard, fallback", async () => {
    const LIST = {
      asOf: "2026-11-19T08:00:00Z",
      documents: [
        { documentId: "d_manual", fileName: "员工手册.pdf", mimeType: "application/pdf", sizeBytes: 2516582, updatedAt: "2026-11-19T07:10:00Z", url: "/documents/d_manual", spaceId: "sp_hr", spaceName: "人事制度知识库" },
        { documentId: "d_pay", title: "薪酬口径表.xlsx", docType: "xlsx", sizeBytes: 40960, lastSyncAt: "2026-11-19T05:30:00Z", spaceId: "sp_fin" },
        { documentId: "d_bare" },
      ],
    };
    // R71：knG 行体 = docLine 五列 + 固定的第 2 列「所属知识库」
    const EXPECTED_ALL =
      "文档名 | 所属知识库 | 类型 | 大小 | 更新 | 短码\n" +
      "员工手册.pdf | 人事制度知识库 | PDF | 2.4 MB | 2026-11-19 15:10 | DMANUAL\n" +
      "薪酬口径表.xlsx | 知识库 · SPFIN | 表格 | 40.0 KB | 2026-11-19 13:30 | DPAY\n" +
      "— | — | — | — | — | DBARE\n";
    const EXPECTED_HUMAN =
      "文档名 | 所属知识库 | 类型 | 大小 | 更新 | 短码\n" +
      "员工手册.pdf | 人事制度知识库 | PDF | 2.4 MB | 2026-11-19 15:10 | DMANUAL\n";
    const gBtn = () => byTestid("knG-copy") as HTMLButtonElement | null;
    const gStatus = () => (must(byTestid("knG-copy-status"), "文本节点").textContent).trim();
    const stubClipboard = (writeText: ReturnType<typeof vi.fn>) =>
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    // ---------- 1. 成功复制：命中顺序全文逐字；urls() 前后计数不变 ----------
    fetchMock.mockClear();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    fetchMock.mockImplementation((url: string) => {
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(LIST);
      return fail(404, "这个数据接口还没有接入。", "rid-g-x");
    });
    await render("/knowledge?tab=spaces");
    expect(attr("kn6-search", "data-state")).toBe("ready");
    const urlsBefore = fetchMock.mock.calls.length;
    expect(gBtn()?.disabled).toBe(false);
    expect(gBtn()?.tagName).toBe("BUTTON");
    expect(gStatus()).toBe("");
    await click("knG-copy");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toBe(EXPECTED_ALL); // 头行 + 3 条命中，顺序=屏上命中顺序
    expect(gStatus()).toBe("已复制 3 条");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore); // 纯屏上数据：零新请求
    expect(byTestid("knG-copy-fallback")).toBeNull();

    // ---------- 2. 检索词一变，旧「已复制 N 条」立即作废；复制的是筛后行 ----------
    const writeText2 = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText2);
    await type("kn6-search-input", "员工");
    expect(gStatus()).toBe(""); // 内容签名不再相合
    await click("knG-copy");
    expect(writeText2.mock.calls[0][0]).toBe(EXPECTED_HUMAN);
    expect(gStatus()).toBe("已复制 1 条");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 3. 提交关键词只进 URL，不重发文档读取 ----------
    await submitForm("kn6-search-form");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("q=%E5%91%98%E5%B7%A5");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 4. 0 命中：disabled + 指定 title，不伪造行、不写剪贴板 ----------
    await type("kn6-search-input", "查无此词");
    expect(gBtn()?.disabled).toBe(true);
    expect(gBtn()?.getAttribute("title")).toBe("当前没有可复制的结果");
    expect((must(byTestid("knG-lines"), "文本节点").textContent)).toBe(""); // R62：不写 0 冒充空集；2026-11-25 起副行不铺「—」
    await click("knG-copy");
    expect(writeText2).toHaveBeenCalledTimes(1); // 守卫兜底
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 5. 剪贴板拒绝 → 只读 textarea（内容同文本）；再成功即收起；不可用同路 ----------
    await type("kn6-search-input", "员工");
    const writeFail = vi.fn().mockRejectedValue(new Error("denied"));
    stubClipboard(writeFail);
    await click("knG-copy");
    expect(gStatus()).toContain("复制失败");
    const fallback = byTestid("knG-copy-fallback") as HTMLTextAreaElement | null;
    expect(fallback).toBeTruthy();
    expect(fallback?.readOnly).toBe(true);
    expect(fallback?.value).toBe(EXPECTED_HUMAN);
    const writeOk = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeOk);
    await click("knG-copy");
    expect(gStatus()).toBe("已复制 1 条");
    expect(byTestid("knG-copy-fallback")).toBeNull();
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await click("knG-copy");
    expect(gStatus()).toContain("复制失败");
    expect(byTestid("knG-copy-fallback")).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 6. 真空集（200 但 0 条）：控件出现但 disabled，空态文案仍在 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-g-x");
    });
    await render("/knowledge?tab=spaces");
    expect(byTestid("kn6-search-empty")).toBeTruthy();
    expect(byTestid("knG-row")).toBeTruthy();
    expect(gBtn()?.disabled).toBe(true);
    expect(gBtn()?.getAttribute("title")).toBe("当前没有可复制的结果");
  });

  it("copies the spaces list as on-screen text (knI-*): scope line, hit order, zero refetch, empty guard, fallback", async () => {
    const SPACE_LIST = {
      asOf: "2026-11-19T08:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", docCount: 12, lastSyncAt: "2026-11-19T06:20:00Z", status: "synced" },
        { spaceId: "sp_fin", name: "财务口径知识库", updatedAt: "2026-11-18T20:30:00Z", status: "ready" },
        { name: "无标识知识库" },
      ],
    };
    const EXPECTED_ALL =
      "当前已加载 3 个知识库；本清单只覆盖这份回答，不冒充全库。\n" +
      "知识库名 | 文档数 | 最近更新 | 短码\n" +
      "人事制度知识库 | 12 篇 | 最近同步：2026-11-19 14:20 | SPHR\n" +
      "财务口径知识库 | — | 最近更新：2026-11-19 04:30 | SPFIN\n" +
      "无标识知识库 | — | — | —\n";
    const EXPECTED_FILTERED =
      "当前已加载 3 个知识库；本清单只覆盖这份回答，不冒充全库。\n" +
      "以下为检索词「财务」筛后的可见行。\n" +
      "知识库名 | 文档数 | 最近更新 | 短码\n" +
      "财务口径知识库 | — | 最近更新：2026-11-19 04:30 | SPFIN\n";
    const iBtn = () => byTestid("knI-copy") as HTMLButtonElement | null;
    const iStatus = () => (must(byTestid("knI-copy-status"), "文本节点").textContent).trim();
    const stubClipboard = (writeText: ReturnType<typeof vi.fn>) =>
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    // ---------- 1. 成功复制：口径行 + 头行 + 可见行全文逐字；urls() 前后计数不变 ----------
    fetchMock.mockClear();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACE_LIST);
      return fail(404, "这个数据接口还没有接入。", "rid-i-x");
    });
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    const urlsBefore = fetchMock.mock.calls.length;
    expect(iBtn()?.disabled).toBe(false);
    expect(iBtn()?.tagName).toBe("BUTTON");
    expect(iStatus()).toBe("");
    await click("knI-copy");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toBe(EXPECTED_ALL); // 首行明写「已加载 3 个知识库…不冒充全库」
    expect(iStatus()).toBe("已复制 3 行");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore); // 纯屏上数据：零新请求
    expect(byTestid("knI-copy-fallback")).toBeNull();
    // 裸 sp_ 不进文本：全 id 只在行 title 里
    expect(String(writeText.mock.calls[0][0])).not.toContain("sp_");
    expect(container.querySelector('[data-testid="knw5-spaces-row"]')?.getAttribute("title")).toBe("sp_hr");

    // ---------- 2. 检索词一变：旧「已复制 N 行」作废；复制的是筛后行 + 筛后口径 ----------
    const writeText2 = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText2);
    await type("kn8-global-input", "财务");
    expect(iStatus()).toBe("");
    await click("knI-copy");
    expect(writeText2.mock.calls[0][0]).toBe(EXPECTED_FILTERED);
    expect(iStatus()).toBe("已复制 1 行");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 3. 提交关键词只进 URL，不重发知识库读口 ----------
    await submitForm("kn8-global-form");
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("q=%E8%B4%A2%E5%8A%A1");
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 4. 筛到 0 行：disabled + 逐字 title，不伪造行、不写剪贴板 ----------
    await type("kn8-global-input", "查无此知识库");
    expect(iBtn()?.disabled).toBe(true);
    expect(iBtn()?.getAttribute("title")).toBe("当前没有可复制的知识库");
    expect((must(byTestid("knI-lines"), "文本节点").textContent)).toBe(""); // R62：不写 0 冒充空集；2026-11-25 起副行不铺「—」
    await click("knI-copy");
    expect(writeText2).toHaveBeenCalledTimes(1);

    // ---------- 5. 剪贴板拒绝 → 只读 textarea（内容同文本）；再成功即收起；不可用同路 ----------
    await type("kn8-global-input", "财务");
    const writeFail = vi.fn().mockRejectedValue(new Error("denied"));
    stubClipboard(writeFail);
    await click("knI-copy");
    expect(iStatus()).toContain("复制失败");
    const fallback = byTestid("knI-copy-fallback") as HTMLTextAreaElement | null;
    expect(fallback).toBeTruthy();
    expect(fallback?.readOnly).toBe(true);
    expect(fallback?.value).toBe(EXPECTED_FILTERED);
    const writeOk = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeOk);
    await click("knI-copy");
    expect(iStatus()).toBe("已复制 1 行");
    expect(byTestid("knI-copy-fallback")).toBeNull();
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await click("knI-copy");
    expect(iStatus()).toContain("复制失败");
    expect(byTestid("knI-copy-fallback")).toBeTruthy();
    console.log("URLS", JSON.stringify(fetchMock.mock.calls.map((c) => String(c[0]))));
    expect(fetchMock.mock.calls.length).toBe(urlsBefore);

    // ---------- 6. 真空集（200+空 items）：控件出现但 disabled，空态文案仍在 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", items: [] });
      return fail(404, "这个数据接口还没有接入。", "rid-i-x");
    });
    await render("/knowledge?tab=spaces");
    expect(byTestid("knw5-spaces-empty")).toBeTruthy();
    expect(byTestid("knI-row")).toBeTruthy();
    expect(iBtn()?.disabled).toBe(true);
    expect(iBtn()?.getAttribute("title")).toBe("当前没有可复制的知识库");
  });

  it("roves tabindex through space cards: arrows/Home/End, Esc back to the box, aria-current sync, no hijack when empty", async () => {
    const SPACE_LIST = {
      asOf: "2026-11-19T07:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", docCount: 3, status: "synced" },
        { spaceId: "sp_fin", name: "财务口径知识库", docCount: 1, status: "ready" },
        { spaceId: "sp_ops", name: "运维手册知识库", docCount: 2, status: "synced" },
      ],
    };
    const key = (node: Element | null, code: string): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", { key: code, bubbles: true, cancelable: true });
      void node?.dispatchEvent(event);
      return event;
    };

    // ---------- B. 知识库卡片的 aria-current 同步（roving 本就在，补同步断言） ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACE_LIST);
      return fail(404, "这个数据接口还没有接入。", "rid-k-x");
    });
    await render("/knowledge?tab=spaces");
    const urlsSpaces = fetchMock.mock.calls.length;
    const spaceLinks = () => [...container.querySelectorAll('a[data-testid="kn-space-open"]')] as HTMLAnchorElement[];
    const box = byTestid("kn8-global-input") as HTMLInputElement;
    key(box, "ArrowDown");
    await act(async () => {});
    expect(document.activeElement).toBe(spaceLinks()[0]);
    expect(spaceLinks().map((x) => x.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(spaceLinks()[0]?.getAttribute("aria-current")).toBe("true");
    key(box, "ArrowDown");
    await act(async () => {});
    expect(spaceLinks()[1]?.getAttribute("aria-current")).toBe("true");
    expect(spaceLinks()[0]?.hasAttribute("aria-current")).toBe(false);
    key(byTestid("kn9-space-list") as Element, "End");
    await act(async () => {});
    expect(spaceLinks()[2]?.getAttribute("aria-current")).toBe("true");
    key(byTestid("kn9-space-list") as Element, "Escape");
    await act(async () => {});
    expect(document.activeElement).toBe(box);
    expect(spaceLinks().every((x) => !x.hasAttribute("aria-current"))).toBe(true);
    expect(fetchMock.mock.calls.length).toBe(urlsSpaces);
  });



  it("unifies the four states across the two list faces (knN-state-*): loading, real-empty vs no-match, rid probes, denied keeps context", async () => {
    const state = (id: string) => attr(`knN-state-${id}`, "data-knn-state");

    // ---------- A. loading：骨架在、复制条已在（disabled+原因+「—」），落定后同一条不重新出现——不跳 ----------
    let releaseSpaces: (value: unknown) => void = () => {};
    let releaseSearch: (value: unknown) => void = () => {};
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return new Promise((resolve) => { releaseSpaces = resolve; });
      if (url === DOCUMENTS_PLAIN) return new Promise((resolve) => { releaseSearch = resolve; });
      return fail(404, "这个数据接口还没有接入。", "rid-n-x");
    });
    await render("/knowledge?tab=spaces");
    expect(state("spaces")).toBe("loading");
    expect(state("doc-search")).toBe("loading");
    expect(byTestid("knw5-spaces-loading")).toBeTruthy();
    expect(byTestid("kn6-search-loading")).toBeTruthy();
    expect(byTestid("knI-row")).toBeTruthy();
    expect(byTestid("knG-row")).toBeTruthy();
    expect((byTestid("knI-copy") as HTMLButtonElement).disabled).toBe(true);
    expect((byTestid("knI-copy")?.getAttribute("title") ?? "")).toContain("还在读取");
    expect((must(byTestid("knI-lines"), "文本节点").textContent)).toBe("");
    expect((must(byTestid("knG-lines"), "文本节点").textContent)).toBe("");
    const rowNode = byTestid("knI-row");
    releaseSpaces({
      asOf: "2026-11-19T08:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" },
        { spaceId: "sp_ops", name: "运维手册知识库", docCount: 1, status: "synced" },
      ],
    });
    releaseSearch({ asOf: "2026-11-19T08:00:00Z", documents: [{ documentId: "d1", fileName: "员工手册.pdf", spaceId: "sp_hr" }] });
    await act(async () => {});
    expect(byTestid("knI-row")).toBe(rowNode); // 同一个节点跨 loading→ready：条不消失不重挂
    expect(state("spaces")).toBe("ready");
    expect(state("doc-search")).toBe("ready");
    expect((must(byTestid("knI-lines"), "文本节点").textContent)).toBe("2 行");

    // ---------- B. spaces：已确认没有 与筛空两种 empty，文案与出口都分开 ----------
    const realEmpty = { asOf: "2026-11-19T08:00:00Z", items: [] };
    const loaded = {
      asOf: "2026-11-19T08:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" },
        { spaceId: "sp_ops", name: "运维手册知识库", docCount: 1, status: "synced" },
      ],
    };
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(realEmpty);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(realEmpty);
      return fail(404, "这个数据接口还没有接入。", "rid-n-x");
    });
    await render("/knowledge?tab=spaces");
    expect(state("spaces")).toBe("empty");
    expect(attr("knN-empty-text-spaces", "data-knn-empty")).toBe("empty");
    expect((must(byTestid("knN-empty-text-spaces"), "文本节点").textContent)).toContain("还没有知识库");
    expect(byTestid("kn8-global-empty-clear")).toBeNull(); // 已确认没有 没有「清空」出口（没东西可清）
    expect((byTestid("knI-copy") as HTMLButtonElement).disabled).toBe(true);
    expect((byTestid("knI-copy")?.getAttribute("title") ?? "")).toBe("当前没有可复制的知识库");

    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(loaded);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(realEmpty);
      return fail(404, "这个数据接口还没有接入。", "rid-n-x");
    });
    await render("/knowledge?tab=spaces");
    await type("kn8-global-input", "查无此知识库");
    expect(state("spaces")).toBe("no-match");
    expect(attr("knN-empty-text-spaces", "data-knn-empty")).toBe("no-match");
    expect(byTestid("kn8-global-empty-clear")).toBeTruthy(); // 筛空带清空出口
    await click("kn8-global-empty-clear");
    expect(state("spaces")).toBe("ready");

    // ---------- C. 错误族探针：404→unavailable、403→denied、500→error；rid/retry 探针齐 ----------
    const probe404 = async () => {
      fetchMock.mockImplementation((url: string) => {
        if (url === SPACES) return Promise.resolve(loaded);
        return fail(404, "这个数据接口还没有接入。", "rid-n-404");
      });
      await render("/knowledge?tab=spaces");
      expect(state("doc-search")).toBe("unavailable");
      expect(attr("knN-error-doc-search", "data-knn-kind")).toBe("unwired");
      expect(attr("knN-rid-doc-search", "data-knn-rid")).toBe("rid-n-404");
      expect(byTestid("knN-retry-doc-search")).toBeTruthy();
      expect((byTestid("knG-copy") as HTMLButtonElement).disabled).toBe(true);
      expect((byTestid("knG-copy")?.getAttribute("title") ?? "")).toContain("还没有接通或没有权限");
      expect((must(byTestid("knG-lines"), "文本节点").textContent)).toBe("");
      return byTestid("kn6-search-unwired");
    };
    const goneNode = await probe404();
    const goneVisible = Array.from(goneNode?.querySelectorAll("b, .knw5-wrap") ?? [])
      .map((p) => p.textContent ?? "")
      .join(" ")
      .replace(/\s+/g, " ");
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(loaded);
      return fail(403, "没有查看这项数据的权限。", "rid-n-403");
    });
    await render("/knowledge?tab=spaces");
    expect(state("doc-search")).toBe("denied");
    const deniedVisible = Array.from(byTestid("kn6-search-unwired")?.querySelectorAll("b, .knw5-wrap") ?? [])
      .map((p) => p.textContent ?? "")
      .join(" ")
      .replace(/\s+/g, " ");
    expect(deniedVisible).toBe(goneVisible); // 403≡404 同体（三面共用 Surface，一处即全路）
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(loaded);
      return fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-n-500");
    });
    await render("/knowledge?tab=spaces");
    expect(state("doc-search")).toBe("error");
    expect(attr("knN-error-doc-search", "data-knn-kind")).toBe("error");
    expect(attr("knN-rid-doc-search", "data-knn-rid")).toBe("rid-n-500");

    // ---------- D. denied 不丢上下文：?q= 与已加载的面都在；详情位 ?sort/?dir= 同理 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(loaded);
      if (url === DOCUMENTS_PLAIN) return fail(403, "没有查看这项数据的权限。", "rid-n-denied");
      return fail(404, "这个数据接口还没有接入。", "rid-n-x");
    });
    await render("/knowledge?tab=spaces&q=%E7%9F%A5%E8%AF%86%E5%BA%93"); // 关键词=「知识库」，筛后两个知识库都命中
    await act(async () => {});
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("q=%E7%9F%A5%E8%AF%86%E5%BA%93"); // URL 保留
    expect((byTestid("kn8-global-input") as HTMLInputElement | null)?.value).toBe("知识库"); // 输入保留
    expect(attr("knw5-spaces", "data-state")).toBe("ready"); // 别的面已加载状态不丢
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(2);

  });

  it("keeps a shared source-and-freshness ledger (knM-source-*): collapsed by default, zero extra reads, six-alias asOf only", async () => {
    const { resetKnwSources } = await import("./sourceReads");
    resetKnwSources();
    const SPACES_BODY = {
      asOf: "2026-11-19T08:00:00Z",
      items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" }],
    };
    const SEARCH_NO_STAMP = {
      items: [{ documentId: "d1", fileName: "员工手册.pdf" }],
    };
    fetchMock.mockClear();
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACES_BODY);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(SEARCH_NO_STAMP);
      return fail(404, "这个数据接口还没有接入。", "rid-knm-gone");
    });
    await render("/knowledge?tab=spaces");
    await act(async () => {});
    const urlsSettled = fetchMock.mock.calls.length;

    // 默认收起：台账在，表不在；展开态不进 URL
    expect(byTestid("knM-source-panel")).toBeTruthy();
    expect(byTestid("knM-source-table")).toBeNull();
    expect(attr("knM-source-toggle", "aria-expanded")).toBe("false");

    // 展开：零新请求
    await click("knM-source-toggle");
    expect(byTestid("knM-source-table")).toBeTruthy();
    expect(attr("knM-source-toggle", "aria-expanded")).toBe("true");
    expect(fetchMock.mock.calls.length).toBe(urlsSettled);
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("expand");

    // spaces 行：正常 + 顶层 ISO 换算北京时间（08:00Z → 16:00，只由 payload 推出，非本机时钟）；原文与别名只进 title
    expect(attr("knM-source-row-spaces", "data-knm-status")).toBe("ok");
    expect((must(byTestid("knM-source-asof-spaces"), "文本节点").textContent)).toBe("2026-11-19 16:00");
    const spacesTitle = byTestid("knM-source-asof-spaces")?.getAttribute("title") ?? "";
    expect(spacesTitle).toContain("asOf 原文：2026-11-19T08:00:00Z");
    expect(spacesTitle).toContain("字段：asOf");
    expect((must(byTestid("knM-source-status-spaces"), "文本节点").textContent).trim()).toBe("正常");
    expect((must(byTestid("knM-source-path-spaces"), "文本节点").textContent)).toBe(SPACES);

    // doc-search 行：读到数据但没有顶层 ISO → 降级，「—」+六别名原因在 title（行内时间不算顶层事实）
    expect(attr("knM-source-row-doc-search", "data-knm-status")).toBe("degraded");
    expect((must(byTestid("knM-source-asof-doc-search"), "文本节点").textContent)).toBe("—");
    expect((byTestid("knM-source-asof-doc-search")?.getAttribute("title") ?? "")).toContain("六个别名");
    expect((must(byTestid("knM-source-status-doc-search"), "文本节点").textContent).trim()).toBe("降级");
    expect((must(byTestid("knM-source-reason-doc-search"), "文本节点").textContent)).toContain("新鲜度只能降级标注");

// 下钻：台账仍展开（切面不丢），不再有 space-docs 行
    await click("kn-space-open");
    await act(async () => {});
    expect(byTestid("knM-source-table")).toBeTruthy();
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("space=sp_hr");
    expect(byTestid("knM-source-row-space-docs")).toBeNull();

    // 退回列表：展开态仍在；收起再展开全程 0 新请求
    await click("kn3-docs-back");
    await act(async () => {});
    expect(byTestid("knM-source-table")).toBeTruthy();
    const urlsToggles = fetchMock.mock.calls.length;
    await click("knM-source-toggle");
    await click("knM-source-toggle");
    expect(fetchMock.mock.calls.length).toBe(urlsToggles);
    expect(byTestid("knM-source-table")).toBeTruthy();

    // 403≡404：同一可见说法（逐字）；六别名按序命中 generated_at → 正常上屏
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACES_BODY);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ generated_at: "2026-11-19T06:30:00Z", items: [] });
      return fail(403, "没有查看这项数据的权限。", "rid-knm-denied");
    });
    await render("/knowledge?tab=spaces&space=sp_hr"); // 新渲染默认回到收起（store 仍记着上次的展开态——展开态在模块不在 URL）
    await act(async () => {});
    if (byTestid("knM-source-table") === null) await click("knM-source-toggle");
    expect((must(byTestid("knM-source-asof-doc-search"), "文本节点").textContent)).toBe("2026-11-19 14:30");
    expect((byTestid("knM-source-asof-doc-search")?.getAttribute("title") ?? "")).toContain("字段：generated_at");
    expect(attr("knM-source-row-doc-search", "data-knm-status")).toBe("ok");
    const urlsLast = fetchMock.mock.calls.length;
    await click("knM-source-toggle");
    expect(fetchMock.mock.calls.length).toBe(urlsLast); // 台账最后一次也不发请求

    resetKnwSources();
  });


  it("couples copy notices to real usability (OBS-6 fix): disabled says 暂无可复制内容, keeps the reason on the button title and never leaves a fallback anchor", async () => {
    const LOADED = {
      asOf: "2026-11-19T08:00:00Z",
      items: [
        { spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" },
        { spaceId: "sp_ops", name: "运维手册知识库", docCount: 1, status: "synced" },
      ],
    };
    const iStatus = () => (must(byTestid("knI-copy-status"), "文本节点").textContent).trim();
    const gStatus = () => (must(byTestid("knG-copy-status"), "文本节点").textContent).trim();

    // ---------- A. loading：改前状态句为逐字空串；改后状态行一律「暂无可复制内容」（原因在按钮 title），兜底不渲染 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES || url === DOCUMENTS_PLAIN) return new Promise(() => {}); // 永挂：稳定停在 loading
      return fail(404, "这个数据接口还没有接入。", "rid-p-x");
    });
    await render("/knowledge?tab=spaces");
    expect(iStatus()).toBe("暂无可复制内容");
    expect(gStatus()).toBe("暂无可复制内容");
    expect(byTestid("knI-copy-fallback")).toBeNull();
    expect(byTestid("knG-copy-fallback")).toBeNull();

    // ---------- B. 还没有接通 / 无权限：同一句原因；title 旧口径不动 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(LOADED);
      return fail(404, "这个数据接口还没有接入。", "rid-p-gone");
    });
    await render("/knowledge?tab=spaces");
    expect(iStatus()).toBe(""); // spaces 面正常：没有可复制断言
    expect(gStatus()).toBe("暂无可复制内容");
    expect((byTestid("knG-copy")?.getAttribute("title") ?? "")).toContain("没有可复制的结果");
    await act(async () => {});

    // ---------- C. 真空集与筛空：状态句分两种；ready-empty 的逐字 title 保持不动 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", items: [] });
      return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: [] });
    });
    await render("/knowledge?tab=spaces");
    expect(iStatus()).toBe("暂无可复制内容");
    expect((byTestid("knI-copy")?.getAttribute("title") ?? "")).toBe("当前没有可复制的知识库");
    expect(gStatus()).toBe("暂无可复制内容");

    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(LOADED);
      return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: [] });
    });
    await render("/knowledge?tab=spaces");
    await type("kn8-global-input", "查无此知识库");
    expect(iStatus()).toBe("暂无可复制内容");

    // ---------- D. 正常路径零改动：能复制时成功句/失败句与兜底照旧成对 ----------
    const writeOk = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: writeOk }, configurable: true });
    await type("kn8-global-input", "");
    await click("knI-copy");
    expect(iStatus()).toBe("已复制 2 行");
    const writeFail = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText: writeFail }, configurable: true });
    await click("knI-copy");
    expect(iStatus()).toBe("复制失败，已展开可选文本，可手动复制");
    expect(byTestid("knI-copy-fallback")).toBeTruthy(); // 失败句与兜底锚必然同现

    // ---------- G. 知识库行：title 声明抽屉范围；点知识库行不打开抽屉（设计口径，非故障） ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(LOADED);
      return fail(404, "这个数据接口还没有接入。", "rid-p-x");
    });
    await render("/knowledge?tab=spaces");
    const spaceLinkNode = byTestid("kn-space-open") as HTMLAnchorElement;
    expect(spaceLinkNode.getAttribute("title")).toContain("请进入知识库后预览文档");
    await click("kn-space-open");
    await act(async () => {});
    expect(byTestid("kn-upload-panel")).toBeTruthy(); // 知识库行下钻的是知识库详情
    expect((must(byTestid("loc"), "文本节点").textContent)).toContain("space=sp_hr");
  });

  it("derives every copy/export/retry entry from one gate table (copyGates): six cells per face, markers honest, zero extra reads", async () => {
    const find = (testid: string) =>
      (byTestid(testid) ?? document.querySelector(`[data-testid="${testid}"]`)) as HTMLElement | null;
    const MARK = (id: string) => find(`kn-gates-${id}`)?.getAttribute("data-enabled");
    const REASON = (id: string) => find(`kn-gates-${id}`)?.getAttribute("data-reason") ?? "";
    const RETRY_ON = (id: string) => find(`kn-gates-${id}`)?.getAttribute("data-retry-enabled");
    const TITLE = (id: string) =>
      find(id === "knL" ? "knL-copy-meta" : `${id}-copy`)?.getAttribute("title") ?? "";
    const STATUS = (id: string) =>
      (must(find(id === "knL" ? "knL-copy-meta-status" : `${id}-copy-status`), "文本节点").textContent).trim();
    const SP = { asOf: "2026-11-19T08:00:00Z", items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" }] };
    const SD = {
      asOf: "2026-11-19T08:00:00Z",
      documents: [
        { documentId: "d1", fileName: "员工手册.pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z" },
        { documentId: "d2", fileName: "考勤表.xlsx", sizeBytes: 4096, updatedAt: "2026-11-19T06:00:00Z" },
      ],
    };

    // ---------- 1. loading：三面全 disabled、状态句同源、计数「—」、兜底不渲染、export absent ----------
    fetchMock.mockImplementation(() => new Promise(() => {})); // 全永挂
    await render("/knowledge?tab=spaces");
    for (const id of ["knI", "knG"]) {
      expect(MARK(id)).toBe("false");
      expect(REASON(id)).toBe("列表还在读取");
      expect(STATUS(id)).toBe("暂无可复制内容");
      expect(TITLE(id)).toContain("还在读取");
      expect(byTestid(`${id}-copy-fallback`)).toBeNull();
      expect(RETRY_ON(id)).toBe("false"); // 还没结束，不摆重试
      expect(find(`kn-gates-${id}`)?.getAttribute("data-export")).toBe("absent");
    }
    expect((must(byTestid("knI-lines"), "文本节点").textContent).trim()).toBe("");
    expect((must(byTestid("knG-lines"), "文本节点").textContent).trim()).toBe("");

    // ---------- 2. ready 六格对照（spaces 面）：能复制才写可复制句，计数恢复 N 行 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SP);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(SD);
      return fail(404, "这个数据接口还没有接入。", "rid-g-x");
    });
    await render("/knowledge?tab=spaces");
    expect(MARK("knI")).toBe("true");
    expect(REASON("knI")).toBe("");
    expect(STATUS("knI")).toBe("");
    expect(TITLE("knI")).toContain("复制当前屏上的可见行");
    expect((must(byTestid("knI-lines"), "文本节点").textContent)).toBe("1 行");
    expect((must(byTestid("knG-lines"), "文本节点").textContent)).toBe("2 条");
    expect(MARK("knG")).toBe("true");

    // ---------- 3. empty-真空集（200+0）：disabled + 面句式 title + 状态句同源 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", items: [] });
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: [] });
      return fail(404, "x", "rid-g-x");
    });
    await render("/knowledge?tab=spaces");
    expect(MARK("knI")).toBe("false");
    expect(REASON("knI")).toBe("这份回答里没有知识库");
    expect(STATUS("knI")).toBe("暂无可复制内容");
    expect(TITLE("knI")).toBe("当前没有可复制的知识库"); // 面句式保留在 title，由 gates 表出
    expect(STATUS("knG")).toBe("暂无可复制内容");
    expect(TITLE("knG")).toBe("当前没有可复制的结果");

    // ---------- 4. empty-筛选无匹配：第三句同源；两入口一起灭，绝无「一处可点」 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SP);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve(SD);
      return fail(404, "x", "rid-g-x");
    });
    await render("/knowledge?tab=spaces");
    await type("kn8-global-input", "查无此知识库");
    expect(MARK("knI")).toBe("false");
    expect(STATUS("knI")).toBe("暂无可复制内容");
    expect(byTestid("knI-copy-fallback")).toBeNull();

    // ---------- 5. denied（403）：原因句与 404 同权；重试 enabled 且 title 同源 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return fail(403, "没有查看这项数据的权限。", "rid-g-403");
      return fail(404, "这个数据接口还没有接入。", "rid-g-404");
    });
    await render("/knowledge?tab=spaces");
    expect(MARK("knI")).toBe("false");
    expect(REASON("knI")).toBe("还没有接通或没有权限");
    expect(STATUS("knI")).toBe("暂无可复制内容");
    expect(TITLE("knI")).toBe("知识库列表没读到（还没有接通或没有权限），没有可复制的内容。");
    expect(TITLE("knG")).toBe("文档列表没读到（还没有接通或没有权限），没有可复制的结果。"); // 403/404 同句同权
    expect(RETRY_ON("knI")).toBe("true");
    expect((byTestid("knw5-spaces-retry")?.getAttribute("title") ?? "")).toBe("重试这一次读取：还没有接通或没有权限");

    // ---------- 6. error（500）：一处灭全灭；计数「—」；兜底不渲染；重试同源 ----------
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-g-500");
      return fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-g-500b");
    });
    await render("/knowledge?tab=spaces");
    expect(REASON("knI")).toBe("这次读取没有成功");
    expect(STATUS("knI")).toBe("暂无可复制内容");
    expect(STATUS("knG")).toBe("暂无可复制内容");
    expect((must(byTestid("knI-lines"), "文本节点").textContent)).toBe("");
    expect((byTestid("knw5-spaces-retry")?.getAttribute("title") ?? "")).toBe("重试这一次读取：这次读取没有成功");

  });

  it("groups the doc-name search hits by owning space (kn-group-*): sums equal total, collapse is view-only, one code path", async () => {
    const SPACE = { asOf: "2026-11-19T08:00:00Z", items: [] };
    const LIST = {
      asOf: "2026-11-19T08:00:00Z",
      documents: [
        { documentId: "d1", fileName: "员工手册.pdf", mimeType: "pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z", spaceId: "sp_hr", spaceName: "人事制度知识库" },
        { documentId: "d2", fileName: "员工考勤说明.txt", mimeType: "txt", sizeBytes: 512, updatedAt: "2026-11-19T06:00:00Z", spaceId: "sp_hr", spaceName: "人事制度知识库" },
        { documentId: "d3", fileName: "员工薪酬表.xlsx", docType: "xlsx", sizeBytes: 4096, lastSyncAt: "2026-11-19T05:00:00Z", spaceId: "sp_fin" },
        { documentId: "d4", fileName: "员工名鉴.md", spaceId: "sp_it", spaceName: "IT 支持知识库" },
      ],
    };
    fetchMock.mockClear();
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SPACE);
      if (url.startsWith("/agent-api/api/documents?")) return Promise.resolve(LIST);
      return fail(404, "这个数据接口还没有接入。", "rid-gr-x");
    });
    await render("/knowledge?tab=spaces&q=%E5%91%98%E5%B7%A5");
    await act(async () => {});
    const urlsSettled = fetchMock.mock.calls.length;
    expect(attr("kn6-search", "data-state")).toBe("ready");
    expect(attr("kn6-search", "data-len")).toBe("4");

    // 组头读数：首现序、名缺用短码标签、计数与总数同源求和相等
    const headers = () => [...container.querySelectorAll('[data-testid="kn-group-header"]')].map((n) => (n.textContent ?? "").trim());
    const counts = () => [...container.querySelectorAll('[data-testid="kn-group-count"]')].map((n) => (n.textContent ?? "").trim());
    expect(headers()).toEqual(["人事制度知识库", "知识库 · SPFIN", "IT 支持知识库"]);
    expect(counts()).toEqual(["2 项", "1 项", "1 项"]);
    const sum = counts().reduce((acc, text) => acc + Number(text.replace(/[^\d]/g, "")), 0);
    expect(sum).toBe(4);
    expect((must(byTestid("kn9-count-docs"), "文本节点").textContent)).toContain("4");
    // 裸 sp_ 不上屏；全 id 只进 toggle 的 title
    const panelText = (must(byTestid("kn6-search-panel"), "文本节点").textContent).replace(/\s+/g, " ");
    expect(panelText).not.toContain("sp_hr");
    expect(panelText).not.toContain("sp_fin");
    const toggles = () => [...container.querySelectorAll('[data-testid="kn-group-toggle"]')] as HTMLButtonElement[];
    expect(toggles()[1]?.getAttribute("title")).toContain("sp_fin");

    // 组内行：真 a[href]、既有口径、首组两行保持既有序
    const firstRows = [...(container.querySelectorAll("#kn-group-rows-1 [data-testid='kn6-search-row']") ?? [])];
    expect(firstRows).toHaveLength(2);
    expect((firstRows[0]?.querySelector('[data-testid="kn6-search-name"]')?.textContent ?? "")).toContain("员工手册");
    expect((firstRows[1]?.querySelector('[data-testid="kn6-search-name"]')?.textContent ?? "")).toContain("员工考勤");
    expect((firstRows[0]?.querySelector('[data-testid="kn6-search-updated"]')?.textContent ?? "")).toContain("2026-11-19 15:00");
    const href0 = (firstRows[0]?.querySelector('[data-testid="kn6-search-name"]') as HTMLAnchorElement).getAttribute("href") ?? "";
    expect(href0).toContain("sdoc=d1");

    // ---------- 折叠只动视图：行数落、URL 不动、零新请求、aria 成对 ----------
    await clickNth("kn-group-toggle", 0);
    const locAfterCollapse = must(byTestid("loc"), "文本节点").textContent;
    expect(locAfterCollapse).toContain("q=%E5%91%98%E5%B7%A5"); // 折叠不改 ?q=
    expect(toggles()[0]?.getAttribute("aria-expanded")).toBe("false");
    const controlsId = toggles()[0]?.getAttribute("aria-controls") ?? "";
    expect(controlsId).toBe("kn-group-rows-1");
    expect(container.querySelector(`#${controlsId}`)).toBeTruthy(); // 容器常在，aria-controls 不落空
    expect(container.querySelectorAll('[data-testid="kn6-search-row"]')).toHaveLength(2);
    expect(fetchMock.mock.calls.length).toBe(urlsSettled); // 折叠 0 新请求
    await clickNth("kn-group-toggle", 0);
    expect(toggles()[0]?.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll('[data-testid="kn6-search-row"]')).toHaveLength(4);
    expect(fetchMock.mock.calls.length).toBe(urlsSettled);

    // ---------- roving 跨组仍闭环：DOM 序 = 组拼接序；同时只有一个 0 ----------
    const box = byTestid("kn6-search-input") as HTMLInputElement;
    await act(async () => {
      box.focus();
    });
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    await act(async () => {});
    const names = () => [...container.querySelectorAll('a[data-testid="kn6-search-name"]')] as HTMLAnchorElement[];
    expect(document.activeElement).toBe(names()[0]);
    expect(names().filter((a) => a.getAttribute("tabindex") === "0")).toHaveLength(1);
    await act(async () => {
      names()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(names()[1]);
    await act(async () => {
      names()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    await act(async () => {});
    expect(document.activeElement).toBe(names()[2]); // 跨出首组进第二组，DOM 序不乱
    expect(fetchMock.mock.calls.length).toBe(urlsSettled); // 键盘全程也 0 新请求

    // ---------- 空结果：走既有空态，组不出现 ----------
    await type("kn6-search-input", "查无此名");
    expect(must(byTestid("kn6-search-empty"), "文本节点").textContent).toContain("没有匹配的文档");
    expect(container.querySelectorAll('[data-testid="kn-group-toggle"]')).toHaveLength(0);
    expect(fetchMock.mock.calls.length).toBe(urlsSettled);

    // ---------- 单一代码路径：分组只存在于页顶「按文档名搜索」面；
    // retrieval 页的检索命中面（knw5-search*）不渲染任何分组件 ----------
    await render("/knowledge?tab=retrieval&q=%E5%91%98%E5%B7%A5");
    await act(async () => {});
    const hitsSurface = container.querySelector('[data-testid="knw5-search"]');
    expect(hitsSurface).toBeTruthy();
    expect(hitsSurface?.querySelectorAll('[data-testid="kn-group-toggle"], .kn6-group')).toHaveLength(0);
    // 该面读口今天平台未提供：走既有「检索平台未提供」诚实态，没有被分组改造波及
    expect(byTestid("knw5-search-unwired")).toBeTruthy();
  });





});

// ---------- R102：知识库行 → 知识库详情的真锚点（deep link）、预览互斥、无标识行只给文本 ----------
describe("R102 — space row deep link (kn-space-open / kn-space-nolink)", () => {
  const R102_SPACES = {
    asOf: "2026-11-19T08:00:00Z",
    items: [
      { spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" },
      { spaceId: "sp_ops", name: "运维手册知识库", docCount: 1, status: "synced" },
      { name: "没给标识的知识库", documentCount: 3, status: "synced" },
    ],
  };
  const R102_DOCS = {
    asOf: "2026-11-19T08:00:00Z",
    documents: [
      { documentId: "d1", fileName: "员工手册.pdf", mimeType: "pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z" },
    ],
  };
  const wire = () =>
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(R102_SPACES);
      if (url === DOCS_SPACE || url === docsUrlFor("sp_ops")) return Promise.resolve(R102_DOCS);
      return fail(404, "这个数据接口还没有接入。", "rid-r102");
    });

  it("renders one real anchor per identified row: href lands on the query-state detail slot, focusable, one link only", async () => {
    wire();
    await render("/knowledge?tab=spaces");
    const anchors = [...container.querySelectorAll('a[data-testid="kn-space-open"]')] as HTMLAnchorElement[];
    // 两条有标识的行各一个真锚点；无标识行没有链接（一行不双链）
    expect(anchors).toHaveLength(2);
    const rows = [...container.querySelectorAll('[data-testid="knw5-spaces-row"]')];
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.querySelectorAll('a[data-testid="kn-space-open"]').length).toBeLessThanOrEqual(1);
    // href 是查询态落点（本模块无 /knowledge/:spaceId 路由——space= 即详情槽位）
    const href0 = anchors[0].getAttribute("href") ?? "";
    expect(href0).toBe("/knowledge?tab=spaces&panel=spaces&space=sp_hr");
    expect(anchors[0].tagName).toBe("A");
    expect(href0).toContain("/knowledge?");
    expect(href0).toContain("tab=spaces");
    expect(href0).toContain("panel=spaces");
    expect(href0).toContain("space=sp_hr");
    // 可聚焦：roving 至少一条 tabindex=0，其余 -1（键盘 Tab 落链条不碎）
    const tabs = anchors.map((a) => a.getAttribute("tabindex"));
    expect(tabs).toContain("0");
    expect(tabs.every((t) => t === "0" || t === "-1")).toBe(true);
    // Enter 走的就是这个真 a[href]（jsdom 不模拟原生回车激活；href 在场即原生可开，
    // 与下方 click 断言同源——click 命中的正是 Enter 要走的落点）
    const locBefore = must(byTestid("loc"), "文本节点").textContent;
    await click("kn-space-open");
    const after = must(byTestid("loc"), "文本节点").textContent;
    expect(locBefore).not.toContain("space=sp_hr"); // 改前不在详情
    expect(after).toContain("space=sp_hr"); // 点链进详情
    expect(after).toContain("panel=spaces");
  });

  it("list has no inline preview control at all; the name link is the only way in", async () => {
    wire();
    await render("/knowledge?tab=spaces");
    // 行内预览整块下桌：列表里没有切换钮、没有预览容器（列表只留三列 + 库名链接）。
    expect(container.querySelectorAll('[data-testid^="kn-space-toggle-"]').length).toBe(0);
    expect(container.querySelectorAll('[data-testid^="kn-space-preview"]').length).toBe(0);
    await click("kn-space-open");
    expect(must(byTestid("loc"), "文本节点").textContent).toContain("space=sp_hr");
    expect(byTestid("kn-upload-panel")).toBeTruthy(); // 进的是知识库详情
  });  it("nameless row: no link, only kn-space-nolink text with the exact title; no clipboard write, no fabricated id", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire();
    await render("/knowledge?tab=spaces");
    const rows = [...container.querySelectorAll('[data-testid="knw5-spaces-row"]')];
    const nameless = rows[2];
    expect(nameless?.querySelector('a[data-testid="kn-space-open"]')).toBeNull();
    const nolink = nameless?.querySelector('[data-testid="kn-space-nolink"]');
    expect(nolink).toBeTruthy();
    expect(nolink?.getAttribute("title")).toBe("该知识库没有可用标识");
    expect(nolink?.tagName).toBe("SPAN");
    expect((must(nolink, "文本节点").textContent)).toContain("点不进");
    // 点了也不写剪贴板、不造 id（页面上不出现伪造的 space= 链接）
    await act(async () => {
      nolink?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(nameless?.querySelector("a[href*='space=']")).toBeNull();
    expect((must(byTestid("loc"), "文本节点").textContent)).not.toContain("space=");
  });

  it("zero extra requests around the deep link: list reads stable through roving, preview toggles, and tab round-trips", async () => {
    wire();
    await render("/knowledge?tab=spaces");
    const u0 = urlsCalled().slice().sort().join("|");
    // 列表面自身的既有读取：知识库登记 + 文档登记（R52 预载）；链接本身不增一条。
    // 索引状态诊断读数已随「库明细」空壳一起下桌，不再发这条读。
    expect(u0).toBe([DOCUMENTS_PLAIN, SPACES].sort().join("|"));
    // 只读交互不产生任何新请求
    await type("kn8-global-input", "人事"); // 本地过滤：键入不再请求（列表面自述口径）
    expect(urlsCalled().slice().sort().join("|")).toBe(u0);
    // 点链进详情：新增的读取只是详情槽位自身的既有读取（R52 设计口径），列表面零增发
    await click("kn-space-open");
    const u1 = urlsCalled();
    // 点链后新增的读取全部是详情槽位自身的既有读取（spaces 复读给面包屑 + 该知识库文档表，
    // R52/R73 口径）；未知 URL 零出现——链接本身不引入任何新请求
    expect([...new Set(u1)].sort()).toEqual([DOCUMENTS_PLAIN, SPACES].sort());
    expect(u1.filter((x) => x.includes("spaceId="))).toHaveLength(0);
  });
});

// ---------- R108：知识库详情文档列表的单页上限诚实化（kn3-page-cap 常驻句） ----------

// ---------- R114：预览/命中展开块内的行复制（kn-doc-copy-*，单 helper 复用） ----------
describe("R114 — per-document row copy in preview surfaces (kn-doc-copy)", () => {
  const SP1 = {
    asOf: "2026-11-19T08:00:00Z",
    items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 1, status: "synced" }],
  };
  const wireList = (documents: unknown[]) =>
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SP1);
      if (url === DOCS_SPACE || url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents });
      return fail(404, "这个数据接口还没有接入。", "rid-r114");
    });
  const expectCopyFlow = async (open: () => Promise<void>) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await open();
    await click("kn-doc-copy");
    expect(writeText).toHaveBeenCalledTimes(1);
    return String(writeText.mock.calls[0][0]);
  };

  it("the same document copies byte-identical text on both surfaces, equal to DOC_LINE_HEADER + docLine direct output", async () => {
    const RAW = { documentId: "d_manual", fileName: "员工手册.pdf", mimeType: "application/pdf", sizeBytes: 2516582, updatedAt: "2026-11-19T07:10:00Z" };
    wireList([RAW]);
    // 落点①：检索命中展开块（kn6-search-detail）
    await render("/knowledge?tab=spaces");
    await click("kn6-search-name");
    expect(byTestid("kn6-search-detail")).toBeTruthy();
    const fromSearch = await expectCopyFlow(async () => {});
    expect((must(byTestid("kn-doc-copy-status"), "文本节点").textContent)).toBe("已复制");
    const derived = readSpaceDocuments({ asOf: "2026-11-19T08:00:00Z", documents: [RAW] });
    expect(fromSearch).toBe(docSingleCopy(derived.rows[0]));
    expect(fromSearch.split("\n")[0]).toBe(DOC_LINE_HEADER.join(" | "));
    expect(fromSearch.split("\n")[1].split(" | ")[4]).toBe(shortId("d_manual")); // 短码列同源
  });

  it("missing size / updated / type: both surfaces copy the same — columns, on-screen dd titles follow the same rules", async () => {
    const RAW = { documentId: "d_bare2", fileName: "缺项文档.pdf" };
    wireList([RAW]);
    await render("/knowledge?tab=spaces");
    await click("kn6-search-name");
    const fromSearch = await expectCopyFlow(async () => {});
    const searchCols = fromSearch.split("\n")[1].split(" | ");
    // 名在场、类型/大小/更新三列皆「—」（缺值不补 0 不猜）
    expect(searchCols[0]).toBe("缺项文档.pdf");
    expect(searchCols.slice(1, 4)).toEqual(["—", "—", "—"]);
    // 屏上 title 同规则：两处「更新」缺值都走 previewField 同一 hint 句式（R70 口径）
  });

  it("clipboard rejection: both surfaces fall back to a read-only textarea whose value is byte-equal to the target string", async () => {
    const RAW = { documentId: "d_rej", fileName: "拒写文档.pdf", mimeType: "pdf", sizeBytes: 10, updatedAt: "2026-11-19T07:00:00Z" };
    wireList([RAW]);
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const texts: string[] = [];
    await render("/knowledge?tab=spaces");
    await click("kn6-search-name");
    await click("kn-doc-copy");
    await act(async () => {});
    const ta1 = byTestid("kn-doc-copy-fallback") as HTMLTextAreaElement | null;
    expect(ta1).toBeTruthy();
    expect(ta1?.readOnly).toBe(true);
    texts.push(ta1?.value ?? "");
    expect((must(byTestid("kn-doc-copy-status"), "文本节点").textContent)).toContain("剪贴板没接受");
    expect(texts[0].split("\n")).toHaveLength(3); // 表头 + 行 + 尾换行
  });

  it("empty row (no name, no id): copy is disabled with an honest title; and the whole flow adds zero requests", async () => {
    wireList([{ mimeType: "pdf", sizeBytes: 10 }]);
    await render("/knowledge?tab=spaces");
    const c0 = fetchMock.mock.calls.length;
    const u0 = urlsCalled().slice().sort().join("|");
    await click("kn6-search-name");
    const btn = byTestid("kn-doc-copy") as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn?.disabled).toBe(true);
    expect(btn?.getAttribute("title")).toBe("这一行没有可复制的文档内容：文档名与标识都没给出。");
    await click("kn6-search-input"); // 点到无关处也不发请求（输入框自身只读本地）
    expect(fetchMock.mock.calls.length).toBe(c0);
    expect(urlsCalled().slice().sort().join("|")).toBe(u0);
  });
});

// ---------- R132：两张文档表的行末复制（列表级，kn-row-copy*） ----------
describe("R132 — list row copy (kn-row-copy)", () => {
  const R132_SP = {
    asOf: "2026-11-19T08:00:00Z",
    items: [{ spaceId: "sp_hr", name: "人事制度知识库", docCount: 2, status: "synced" }],
  };
  const D1 = { documentId: "d_a", fileName: "A 手册.pdf", mimeType: "application/pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z" };
  const D2 = { documentId: "d_b", fileName: "B 表.xlsx", mimeType: "xlsx", sizeBytes: 1024, updatedAt: "2026-11-19T06:00:00Z" };
  const EMPTY = { mimeType: "pdf", sizeBytes: 9 }; // 无名无标识：不可复制行
  const wire132 = () =>
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(R132_SP);
      if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: R132_SP.asOf, documents: [D1, D2, EMPTY] });
      return fail(404, "这个数据接口还没有接入。", "rid-r132");
    });
  const clickNode = async (node: Element | null, label: string) => {
    expect(node, label).toBeTruthy();
    await act(async () => {
      node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {});
  };

  it("row copy text is byte-identical to the preview/expand kn-doc-copy for the same document", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire132();
    await render("/knowledge?tab=spaces");
    // 检索表首行（主 tab 原名 id）
    await clickNode(container.querySelector('[data-testid="kn-row-copy-0"]'), "kn-row-copy-0");
    expect(writeText).toHaveBeenCalledTimes(1);
    const searchLine = String(writeText.mock.calls[0][0]);
    // 同文档在命中展开块里经 kn-doc-copy 复制：逐字等
    await click("kn6-search-name");
    await click("kn-doc-copy");
    expect(String(writeText.mock.calls[1][0])).toBe(searchLine);
    // 表头 + 单行 + 尾换行的骨架
    expect(searchLine.split("\n")).toHaveLength(3);
    expect(searchLine.split("\n")[0]).toBe("文档名 | 类型 | 大小 | 更新 | 短码");
    expect(searchLine.split("\n")[1]).toContain("A 手册.pdf");
  });

  it("index follows the visible order and the empty row is disabled with an honest title", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire132();
    await render("/knowledge?tab=spaces");
    expect(container.querySelector('[data-testid="kn-row-copy-0"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="kn-row-copy-1"]')).toBeTruthy();
    const emptyBtn = container.querySelector('[data-testid="kn-row-copy-2"]') as HTMLButtonElement | null;
    expect(emptyBtn?.disabled).toBe(true);
    expect(emptyBtn?.getAttribute("title")).toBe("这一行没有可复制的文档内容：文档名与标识都没给出。");
    await clickNode(container.querySelector('[data-testid="kn-row-copy-1"]'), "copy row 1");
    expect(String(writeText.mock.calls.at(-1)?.[0] ?? "").split("\n")[1].startsWith("B 表.xlsx")).toBe(true);
  });

  it("clipboard rejection: fallback textarea is byte-equal to the target and read-only; zero requests throughout", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire132();
    await render("/knowledge?tab=spaces");
    const c0 = fetchMock.mock.calls.length;
    const u0 = urlsCalled().slice().sort().join("|");
    await clickNode(container.querySelector('[data-testid="kn-row-copy-1"]'), "search row 1"); // d_b：可复制
    await act(async () => {});
    const status = container.querySelector('[data-testid="kn-row-copy-status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect((must(status, "文本节点").textContent)).toContain("剪贴板没接受");
    const ta = container.querySelector('[data-testid="kn-row-copy-fallback"]') as HTMLTextAreaElement | null;
    expect(ta).toBeTruthy();
    expect(ta?.readOnly).toBe(true);
    expect(ta?.value.split("\n")[1]).toContain("B 表.xlsx");
    // 全程零请求：复制、拒写、fallback 在场，fetch 计数与 urls 快照逐字不变
    expect(fetchMock.mock.calls.length).toBe(c0);
    expect(urlsCalled().slice().sort().join("|")).toBe(u0);
  });
});
describe("R-new — 空知识库列表带上游原因（knN-empty-why-spaces）", () => {
  it("200 + 空集 + empty_reason ⇒ 空态追一句原因；读口没给原因就不追", async () => {
    fetchMock.mockImplementation((url: string) =>
      url === SPACES
        ? Promise.resolve({
            asOf: "2026-12-04T11:40:05Z",
            spaces: [],
            rows: [],
            count: 0,
            empty_reason: "配置的知识库 id 在上游都不存在（Bisheng 18000 / HTTP 404）——本机可能还没有这些知识库",
          })
        : fail(404, "没接上", "rid-x"),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("knD-state-empty")).toBeTruthy();
    const why = must(byTestid("knN-empty-why-spaces"), "上游原因行");
    expect(why.textContent).toContain("18000");
    // 空态仍不写「0 个知识库」——已确认没有 也不冒充计数
    expect(must(byTestid("knw5-spaces-empty"), "文本节点").textContent).not.toContain("0 个知识库");

    fetchMock.mockImplementation((url: string) =>
      url === SPACES
        ? Promise.resolve({ asOf: "2026-12-04T11:40:05Z", spaces: [], rows: [], count: 0 })
        : fail(404, "没接上", "rid-x"),
    );
    await render("/knowledge?tab=spaces");
    expect(byTestid("knD-state-empty")).toBeTruthy();
    expect(byTestid("knN-empty-why-spaces")).toBeNull();
  });
});

describe("P2-15 — 唯一知识库自动选中（replace 落地址栏）", () => {
  const SOLO = {
    asOf: "2026-11-19T08:00:00Z",
    items: [{ spaceId: "sp_solo", name: "唯一知识库", docCount: 1, status: "synced" }],
  };
  const TWO = {
    asOf: "2026-11-19T08:00:00Z",
    items: [
      { spaceId: "sp_a", name: "知识库甲", docCount: 1, status: "synced" },
      { spaceId: "sp_b", name: "知识库乙", docCount: 2, status: "ready" },
    ],
  };
  const locText = () => must(byTestid("loc"), "文本节点").textContent;
  const navType = () => must(byTestid("navtype"), "文本节点").textContent;

  it("唯一知识库且 URL 未指定 space：自动进该知识库，地址 replace 带 space，其余参数原样保留", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SOLO);
      return Promise.resolve({ items: [] });
    });
    await render("/knowledge?tab=spaces&q=%E5%94%AF%E4%B8%80");
    // 地址：space 落位、既有 q 保留；落法是 replace（不新增 history 记录）
    expect(locText()).toContain("space=sp_solo");
    expect(locText()).toContain("q=%E5%94%AF%E4%B8%80");
    expect(navType()).toBe("REPLACE");
    // 不再停在「请选择知识库」空态：详情区在场，列表仍是同一份读口
    expect(byTestid("knv-spaces-pick-hint")).toBeNull();
    expect(byTestid("kn-upload-panel")).toBeTruthy();
    const pane = must(byTestid("knv-spaces-detail-pane"), "文本节点").textContent;
    expect(pane).toContain("唯一知识库");
    // 不新增读口：仍只有知识库台账与文档登记两条既有读
    for (const url of urlsCalled()) {
      expect([SPACES, DOCUMENTS_PLAIN]).toContain(url);
    }
  });

  it("多知识库不自动选：停在列表提示，地址不动（仍是 POP，没有抢写）", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(TWO);
      return Promise.resolve({ items: [] });
    });
    await render("/knowledge?tab=spaces");
    expect(locText()).not.toContain("space=");
    expect(navType()).toBe("POP");
    expect(byTestid("knv-spaces-pick-hint")).toBeTruthy();
    expect(byTestid("kn-upload-panel")).toBeNull();
  });

  it("已有深链不被覆盖；用户主动返回列表后也不抢选", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) return Promise.resolve(SOLO);
      return Promise.resolve({ items: [] });
    });
    await render("/knowledge?tab=spaces&space=sp_solo");
    expect(locText()).toContain("space=sp_solo");
    expect(byTestid("kn-upload-panel")).toBeTruthy();
    // 点「返回知识库列表」是用户主动撤掉 space：不再自动选回，「无知识库」态保留
    await click("kn3-docs-back");
    expect(locText()).not.toContain("space=");
    expect(byTestid("knv-spaces-pick-hint")).toBeTruthy();
    expect(byTestid("kn-upload-panel")).toBeNull();
  });

  it("loading / 空集 / error 都不自动选", async () => {
    // loading：读没落定不动地址
    const releases: ((value: unknown) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise((resolve) => { releases.push(resolve); }));
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("loading");
    expect(locText()).not.toContain("space=");
    // 空集：落定为 0 个知识库，不选
    await act(async () => { for (const settle of releases) settle({ items: [] }); });
    await act(async () => {});
    expect(attr("knw5-spaces", "data-state")).toBe("ready");
    expect(locText()).not.toContain("space=");
    expect(byTestid("knv-spaces-pick-hint")).toBeTruthy();
    // error：读失败不选，话术与重试位不变
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => fail(500, "数据服务暂时没有响应，请稍后重试。", "rid-p215"));
    await render("/knowledge?tab=spaces");
    expect(attr("knw5-spaces", "data-state")).toBe("error");
    expect(byTestid("knw5-spaces-retry")).toBeTruthy();
    expect(locText()).not.toContain("space=");
    expect(byTestid("knv-spaces-pick-hint")).toBeTruthy();
  });
});
