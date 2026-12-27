// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import { AssumptionsForm } from "../../web/src/Assumptions";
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

  it("offers a step of one decimal, and describes the field with its hint", async () => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    const form = { draft: { ...DEFAULT_ASSUMPTIONS, constructionCostIndex: 200.2 }, suggestions: { constructionCostIndex: SUGGESTION } };
    const market = { rates: null, energy: null, oil: null, construction: null, note: null };
    await act(async () =>
      root.render(<Market form={form as never} onClearIndex={vi.fn()} market={market as never} refreshing={false} failure={null} onRefresh={vi.fn()} />),
    );
    expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toContain("Use 200.1");
    const described = host.querySelector('input[name="constructionCostIndex"]')!.getAttribute("aria-describedby")!;
    expect(document.getElementById(described)!.textContent).toBeTruthy();
  });

  it("saves an emptied index as none, with no origin of the owner's", async () => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    const onSave = vi.fn(async () => {});
    const market = { rates: null, energy: null, oil: null, construction: null, note: null, fetchedAt: "2026-12-27T10:00:00.000Z" };
    await act(async () =>
      root.render(
        <AssumptionsForm
          initial={{ ...DEFAULT_ASSUMPTIONS, constructionCostIndex: 170 } as never}
          states={[]}
          market={market as never}
          suggestions={{ constructionCostIndex: null } as never}
          onSave={onSave}
          onRefresh={vi.fn(async () => {})}
        />,
      ),
    );
    const head = [...host.querySelectorAll<HTMLButtonElement>(".ui-disclosure-head")].find((found) => found.textContent?.startsWith("Market today"))!;
    await act(async () => head.click());
    const input = host.querySelector<HTMLInputElement>('input[name="constructionCostIndex"]')!;
    await act(async () => input.focus());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.blur());
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ constructionCostIndex: null, constructionCostIndexProvenance: { source: "builtin", asOf: null, note: null } }),
      expect.anything(),
    );
  });
});
