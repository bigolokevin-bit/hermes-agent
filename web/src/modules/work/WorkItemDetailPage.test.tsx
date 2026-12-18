// @vitest-environment jsdom
/**
 * 工作项详情短链（wave-4B）契约：
 * - 只读三路代理，样本标「部分 · 冒烟样本」，不出现任何写按钮/写动作；
 * - 六阶段条按现网证据快照标标签（提需=部分，其余=未验端到端）；
 * - 证据/来源计数/gaps 照实上屏；404 说明断点，不冒充“工作项不存在”。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkItemDetailPage } from "./WorkItemDetailPage";

const ID = "01MA44XGGS4AWV9YKVP4BA313G";
const WF = {
  workflowId: ID,
  tenantId: "t_seakoi_pilot",
  title: "W10c 部署冒烟建单",
  state: "requested",
  createdAt: "2026-12-18T08:39:52.601Z",
  updatedAt: "2026-12-18T08:39:52.601Z",
  sourceChannel: "smoke",
  sourceRef: "smoke-w10c-1797583192",
};
const EVIDENCE = {
  workflow: WF,
  evidence: [
    { eventId: "wfe_1", eventType: "intake_created", actor: "w10c-deploy", occurredAt: "2026-12-18T08:39:52.601Z", source: { table: "workflow_event" } },
  ],
  sources: { workflow_event: 1, delegation: 0, approval: 0, audit_event: 0 },
  gaps: [{ source: "approval", status: "no_linked_rows", note: "no rows in approval carry this workflowId" }],
};
const ARTIFACTS = { workflowId: ID, artifacts: [{ artifactId: "art_1", artifactType: "prd", title: "W10c 部署冒烟建单", version: 1 }] };

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(handler: (url: string) => Response) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => handler(url)));
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/work/items/${ID}`]}>
        <Routes>
          <Route path="/work/items/:workflowId" element={<WorkItemDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

const text = () => container.textContent ?? "";

describe("工作项详情 · 六阶段与证据", () => {
  it("读三路代理，展示标题/阶段/证据/gaps/产物，且标冒烟样本与只读", async () => {
    await mount((url) => {
      if (url.endsWith("/evidence")) return new Response(JSON.stringify(EVIDENCE), { status: 200 });
      if (url.endsWith("/artifacts")) return new Response(JSON.stringify(ARTIFACTS), { status: 200 });
      return new Response(JSON.stringify(WF), { status: 200 });
    });
    expect(text()).toContain("W10c 部署冒烟建单");
    expect(text()).toContain("部分 · 冒烟样本");
    expect(text()).toContain("只读 · 不接写动作");
    expect(container.querySelector('[data-testid="wi-current"]')?.textContent).toContain("已提需");
    // 六阶段全在，当前阶段高亮提需；其余照实标未验端到端。
    const stages = container.querySelectorAll('[data-testid^="wi-stage-"]');
    expect(stages).toHaveLength(6);
    expect(container.querySelector('[data-testid="wi-stage-intake"]')?.textContent).toContain("部分");
    expect(container.querySelector('[data-testid="wi-stage-release"]')?.textContent).toContain("未验端到端");
    expect(container.querySelector('[data-testid="wi-evidence-row"]')?.textContent).toContain("intake_created");
    // P2-15：原始键与计数收进「来源与原始读数」折叠；默认正文不再露英文键。
    expect(container.querySelector('[data-testid="wi-sources"]')?.textContent).toContain("流程事件 1");
    expect(container.querySelector('[data-testid="wi-sources"]')?.textContent).toContain("workflow_event");
    expect(container.querySelector('[data-testid="wi-gaps"]')?.textContent).toContain("approval");
    expect(text()).toContain("W10c 部署冒烟建单");
    // 只读：没有可点的写/发布/派发控件。
    expect(container.querySelectorAll('button:not([type="button"])')).toHaveLength(0);
    expect(text()).not.toMatch(/发起需求|新建工作项|批准|派发/);
  });

  it("404 说明断点与请求编号，不冒充不存在，并可重读", async () => {
    await mount(() => new Response(JSON.stringify({ code: "console.unknown_route", message: "unknown console API route" }), { status: 404, headers: { "X-Console-Request-Id": "req-404" } }));
    expect(container.querySelector('[data-testid="wi-error"]')?.textContent).toContain("unknown console API route");
    expect(text()).toContain("req-404");
    expect(text()).toContain("只读代理未开启");
    expect(text()).not.toContain("这个工作项不存在");
    expect(container.querySelector('button')?.textContent).toContain("重新读取");
  });
});
