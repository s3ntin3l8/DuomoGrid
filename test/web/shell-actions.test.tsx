/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { t } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

// jsdom has no WebGL, and the real map throws if it loads before the test moves on.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string, offer: "buy" | "rent", extra: Record<string, unknown> = {}) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer, priceEur: 1200,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
    ...extra,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

const FLAT = row("a", "buy", { latitude: 49.87, longitude: 8.65, description: { object: "Bright flat." } });
const RENTAL = { ...row("r", "rent"), coverUrl: "https://example.org/a.jpg" };
const MARKET = { rates: null, energy: null, oil: null, note: null };
const SUGGESTIONS = { interest: null, notary: null, register: null, commission: null };

let host: HTMLDivElement;
let root: Root;
let calls: string[];
let mode: "token" | "proxy";

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const goTo = (tab: string) =>
  act(async () => {
    window.location.hash = `#/listing/a/${tab}`;
    await settle();
  });

const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  calls = [];
  mode = "token";
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${path}`);
    const assumptions = { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: MARKET, suggestions: SUGGESTIONS };
    const inquiry = { source: "template", model: null, checklist: [], messageGerman: "Guten Tag" };
    const body = path === "/listings" ? [FLAT, RENTAL]
      : path.startsWith("/listings/") ? (path.endsWith("/r") ? RENTAL : FLAT)
      : path.startsWith("/assumptions") ? assumptions
      : path === "/ai/settings" ? { configured: true }
      : path.startsWith("/ai/extract/") ? FLAT
      : path.startsWith("/ai/inquiry/") ? inquiry
      : { mode };
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the listing page inside the shell", () => {
  it("saves, asks the AI and goes back to the shortlist", async () => {
    await mount("#/listing/a");

    await click(button(t("status.visit")));
    const notes = host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!;
    await act(async () => {
      notes.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(notes, "Quiet street");
      notes.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      notes.blur();
      await settle();
    });
    await goTo("location");
    await click(button(t("detail.clearPoint")));
    expect(calls.filter((call) => call === "PATCH /listings/a")).toHaveLength(3);

    await goTo("text");
    await click(button(t("findings.extract")));
    expect(calls).toContain("POST /ai/extract/a");
    await goTo("questions");
    await click(button(t("inquiry.draft")));
    expect(calls).toContain("POST /ai/inquiry/a");

    await click(host.querySelector(".detail button.lp-back"));
    expect(window.location.hash).toBe("#/");
  });

  it("lists a rental with its cover and no score", async () => {
    await mount("#/");
    const item = [...host.querySelectorAll(".sl-row")].find((found) => found.textContent?.includes("Home r"));
    expect(item?.querySelector(".sl-thumb")).not.toBeNull();
    expect(item?.querySelector(".sl-score")?.textContent).toBe(t("offer.rent"));
  });
});

describe("the other screens inside the shell", () => {
  it("reads the market rates again under the assumptions", async () => {
    await mount("#/assumptions");
    await click(button(t("settings.readAgain")));
    expect(calls).toContain("POST /assumptions/refresh");
  });

  it("offers no lock behind a sign-in proxy", async () => {
    mode = "proxy";
    await mount("#/settings");
    expect(host.querySelector(".settings-links a")).not.toBeNull();
    expect(button(t("desk.forget"))).toBeUndefined();
  });

  it.each(['{"a":1}', "not json"])("starts without picks when the stored ones read %s", async (stored) => {
    sessionStorage.setItem("duomo.picks", stored);
    await mount("#/compare");
    expect(host.textContent).toContain(t("compare.pickTwo"));
  });
});
