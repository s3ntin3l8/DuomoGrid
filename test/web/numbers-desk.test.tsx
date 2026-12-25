/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import type { Assumptions, MarketSnapshot, Suggestions } from "../../web/src/api";
import { App } from "../../web/src/App";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { NUMBER_SAMPLES, saveNumberStyle } from "../../web/src/format";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 289000, livingAreaM2: 90,
  city: "Leipzig", state: "SN", propertyType: "apartment", features: [], images: [], details: [],
} as unknown as ListingInput;
const ROW = {
  id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing, offer: null, nextEvent: null,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
};
const AI = { provider: "none", baseUrl: "", model: "", hasApiKey: false, autoExtractOnSave: false, configured: false };

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(node: React.ReactNode = <App />) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(node);
    await settle();
  });
}

function unmount() {
  act(() => root.unmount());
  host.remove();
}

const go = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    await settle();
  });

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

const price = (of: string) => of.replaceAll("\u00a0", " ");
const shown = () => price(host.textContent ?? "");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saveNumberStyle("en");
  window.history.replaceState(null, "", "#/");
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("fetch", async (path: string) => {
    const body =
      path === "/listings"
        ? [ROW]
        : path === "/ai/settings"
          ? AI
          : path === "/assumptions"
            ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
            : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("the desk's numbers and dates", () => {
  it("changes a price without a reload, and is kept across a remount", async () => {
    await mount();
    expect(shown()).toContain("€289,000");

    await go("#/settings");
    expect(button(NUMBER_SAMPLES.en).getAttribute("aria-pressed")).toBe("true");
    await act(async () => button(NUMBER_SAMPLES.de).click());
    expect(button(NUMBER_SAMPLES.de).getAttribute("aria-pressed")).toBe("true");
    expect(button(NUMBER_SAMPLES.en).getAttribute("aria-pressed")).toBe("false");

    await go("#/");
    expect(shown()).toContain("289.000 €");
    expect(shown()).not.toContain("€289,000");

    unmount();
    await mount();
    expect(shown()).toContain("289.000 €");
  });

  it("reads a broken stored value as English", async () => {
    localStorage.setItem("duomo.numberStyle", "fr");
    // The style is read when the module loads, as on a page load.
    vi.resetModules();
    const fresh = await import("../../web/src/App");
    await mount(<fresh.App />);
    expect(shown()).toContain("€289,000");
  });
});

describe.each(["en", "de"] as const)("an assumptions percentage, %s style", (style) => {
  it("is shown in the style, and 3,6 is sent as 3.6", async () => {
    saveNumberStyle(style);
    const onSave = vi.fn(async (_next: Assumptions) => {});
    await mount(
      <AssumptionsForm
        initial={{ ...(DEFAULT_ASSUMPTIONS as Assumptions), interestPercent: 4.25 }}
        states={[]}
        market={{ rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null } as MarketSnapshot}
        suggestions={{ interest: null, notary: null, register: null, commission: null } as unknown as Suggestions}
        onSave={onSave}
        onRefresh={async () => {}}
      />,
    );
    const field = [...host.querySelectorAll("label")].find((label) => label.textContent?.startsWith("Interest"))!.querySelector("input")!;
    expect(field.value).toBe(style === "de" ? "4,25" : "4.25");

    await act(async () => field.focus());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "3,6");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      field.blur();
      await settle();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]![0].interestPercent).toBe(3.6);
  });
});
