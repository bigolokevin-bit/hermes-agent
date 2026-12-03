// @vitest-environment jsdom
// The shell's status poll must not paint a stale reading: when the gateway stops
// answering, the sidebar version line and the pressure / multiplex banners read
// "unknown" instead of last tick's "still fine".

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { StatusResponse } from "@/lib/api";

const getStatus = vi.fn();

vi.mock("@/lib/api", () => ({
  api: { getStatus: (...args: unknown[]) => getStatus(...args) },
}));

import { useSidebarStatus } from "./useSidebarStatus";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function Probe() {
  const status = useSidebarStatus();
  return createElement(
    "div",
    { "data-testid": "status-version" },
    status?.version ?? "none",
  );
}

let root: Root | null = null;
let host: HTMLDivElement;

const shown = () =>
  host.querySelector("[data-testid='status-version']")?.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  getStatus.mockReset();
  host = document.createElement("div");
  document.body.replaceChildren(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("useSidebarStatus", () => {
  it("drops the last reading once a poll rejects", async () => {
    getStatus.mockResolvedValue({ version: "9.9.9" } as StatusResponse);
    await act(async () => {
      root!.render(createElement(Probe));
    });
    expect(shown()).toBe("9.9.9");

    getStatus.mockRejectedValue(new Error("gateway down"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(shown(), "a stale version must not survive the failed poll").toBe(
      "none",
    );
  });
});
