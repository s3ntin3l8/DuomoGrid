// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import { Market } from "../../web/src/assumptions/Market";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SUGGESTION = { value: 200.1, asOf: "2026-Q3", source: "Statistisches Bundesamt", lowPercent: null, highPercent: null, preliminary: false, detail: "" };

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("the construction price index in Market today", () => {
  it("offers the published figure with its quarter and source", async () => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    const accept = vi.fn();
    const form = { draft: DEFAULT_ASSUMPTIONS, suggestions: { constructionCostIndex: SUGGESTION }, accept };
    const market = { rates: null, energy: null, oil: null, construction: null, note: null };
    await act(async () =>
      root.render(<Market form={form as never} onClearIndex={vi.fn()} market={market as never} refreshing={false} failure={null} onRefresh={vi.fn()} />),
    );
    expect(host.textContent).toContain("Source: Statistisches Bundesamt, 2026-Q3.");
    const use = [...host.querySelectorAll("button")].find((button) => button.textContent === "Use 200.1")!;
    await act(async () => use.click());
    expect(accept).toHaveBeenCalledWith("constructionCostIndex", SUGGESTION);
    // An empty field has no figure of its own to keep.
    expect(host.textContent).not.toContain("Keep mine");
  });
});
