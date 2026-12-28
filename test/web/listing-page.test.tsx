/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { t, type MessageKey } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string, offer: "buy" | "rent", extra: Record<string, unknown> = {}, monthlyBudgetEur: number | null = null) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer, priceEur: offer === "buy" ? 350000 : 1200,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
    description: { object: "Bright flat." },
    ...extra,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur }, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null,
    observations: [{ seenAt: "2026-01-01T00:00:00.000Z", priceEur: 350000 }],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: {
      points: [{ priceEur: 360000, at: "2025-12-01T00:00:00.000Z", source: "saved" }, { priceEur: 350000, at: "2026-01-01T00:00:00.000Z", source: "saved" }],
      totalChangeEur: -10000, totalChangePct: -3, firstKnownPriceEur: 360000, reductions: 1, increases: 0, daysOnMarket: 1,
      lastChangeAt: "2026-01-01T00:00:00.000Z", startedBasis: "saved", startedAt: "2025-12-01T00:00:00.000Z",
    },
  };
}

const ROWS = [row("a", "buy"), row("r", "rent")];
/** One home over its monthly limit and one exactly at it. */
const PRICED = { condoFeeEur: 300, priceEur: 250000, energyClass: "C" };
const TOTAL = row("priced", "buy", PRICED).analysis.monthlyTotal!;
const LIMITED = [row("over", "buy", PRICED, TOTAL - 1), row("at", "buy", PRICED, TOTAL)];

let host: HTMLDivElement;
let root: Root;
let patches: { path: string; body: unknown }[];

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

/** Radix tabs choose on mousedown. */
const press = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to press");
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    (element as HTMLElement).click();
    await settle();
  });

const tabs = () => [...host.querySelectorAll('[role="tab"]')];
const tabNamed = (id: string) => tabs().find((tab) => tab.textContent === t(`listing.tab.${id}` as MessageKey));
const openTab = () => host.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const panel = () => host.querySelector('[role="tabpanel"][data-state="active"]')?.textContent ?? "";
const button = (label: string, within: ParentNode = host) => [...within.querySelectorAll("button")].find((found) => found.textContent === label);

/** Something only that tab shows. */
const SHOWS: Record<string, MessageKey> = {
  overview: "detail.notes",
  costs: "detail.eachMonth",
  property: "detail.correct",
  text: "description.title",
  visit: "events.title",
  location: "listing.tab.location",
  value: "value.similar",
  history: "history.title",
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  patches = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") patches.push({ path, body: JSON.parse(String(init.body)) });
    const found = [...ROWS, ...LIMITED].find((item) => path === `/listings/${item.id}`);
    const body = found ?? (path === "/listings" ? [...ROWS, ...LIMITED]
      : path === "/assumptions" ? { assumptions: { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 1650 }, states: [], market: null, suggestions: null }
      : path === "/ai/settings" ? null
      : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(async () => {
  // A dialog left open takes its history entry back a task later, which must not reach the next test's address.
  await act(async () => {
    root.unmount();
    await settle();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe.each([["a", "a purchase"], ["r", "a rental"]])("the tabs of %s (%s)", (id) => {
  it("shows the tab the address names, for every tab", async () => {
    for (const [tab, heading] of Object.entries(SHOWS)) {
      await mount(`#/listing/${id}/${tab}`);
      expect(openTab()).toBe(t(id === "r" && tab === "text" ? "listing.tab.landlordText" : (`listing.tab.${tab}` as MessageKey)));
      expect(panel()).toContain(t(heading));
      act(() => root.unmount());
      host.remove();
    }
    await mount(`#/listing/${id}`);
    expect(openTab()).toBe(t("listing.tab.overview"));
    // Always there: files can be added to any listing.
    expect(tabs().map((tab) => tab.textContent)).toContain(t("listing.tab.visit"));
  });

  it("changes the address when a tab is chosen", async () => {
    await mount(`#/listing/${id}`);
    await press(tabNamed("costs"));
    expect(window.location.hash).toBe(`#/listing/${id}/costs`);
    expect(panel()).toContain(t("detail.eachMonth"));
    await press(tabNamed("overview"));
    expect(window.location.hash).toBe(`#/listing/${id}`);
  });
});

describe("the verdict card", () => {
  it("sends the chosen status", async () => {
    await mount("#/listing/a");
    await press(button(t("status.offer")));
    expect(patches).toEqual([{ path: "/listings/a", body: { status: "offer" } }]);
  });

  it("shows the price with its last change and the monthly figure against the limit", async () => {
    await mount("#/listing/a");
    const card = host.querySelector(".lp-card")?.textContent ?? "";
    expect(card).toContain("€350,000");
    expect(card).toContain("−€10,000 on 1 Jan 2026");
    expect(card).toContain("your limit €1,650");
  });

  it("names the cap on a score over the monthly limit, and only there", async () => {
    const line = (score: number) => t("listing.scoreCappedByBudget", { score });
    expect(LIMITED[0].analysis.scoreCappedByBudget).toBe(true);
    await mount("#/listing/over");
    expect(host.querySelector(".lp-card .lp-capped")?.textContent).toBe(line(LIMITED[0].analysis.score!));
    act(() => root.unmount());
    host.remove();
    await mount("#/listing/at");
    expect(host.querySelector(".lp-card")).not.toBeNull();
    expect(host.querySelector(".lp-card .lp-capped")).toBeNull();
  });

  it("says a rental is not scored and gives no number", async () => {
    await mount("#/listing/r");
    const ring = host.querySelector(".lp-card .lp-unscored");
    expect(ring?.textContent).toBe(t("kind.rentNotScored"));
    expect(ring?.textContent).not.toMatch(/\d/);
  });

  it("opens the questions from the card and the phone's bar", async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const sections = () => scrolled.filter((element) => element.classList.contains("lp-questions")).length;
    await mount("#/listing/a");
    await press(button(t("listing.draftQuestions")));
    expect(window.location.hash).toBe("#/listing/a/questions");
    expect(openTab()).toBe(t("listing.tab.visit"));
    expect(sections()).toBe(1);
    // Pressed again, the address does not change, and the page still goes to the section.
    await press(button(t("listing.draftQuestions")));
    expect(sections()).toBe(2);
    await press(tabNamed("overview"));
    await press(button(t("inquiry.title"), host.querySelector(".lp-actions")!));
    expect(window.location.hash).toBe("#/listing/a/questions");
    expect(sections()).toBe(3);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });
});

describe("the old address of the questions", () => {
  it.each(["a", "r"])("is the Visit tab, with the section above the checklist: %s", async (id) => {
    await mount(`#/listing/${id}/questions`);
    expect(openTab()).toBe(t("listing.tab.visit"));
    const shown = panel();
    expect(shown).toContain(t("inquiry.title"));
    expect(shown.indexOf(t("inquiry.title"))).toBeLessThan(shown.indexOf(t("checklist.title")));
    expect(tabs()).toHaveLength(8);
  });
});

describe("the header's menu and the location", () => {
  it("asks before removing", async () => {
    await mount("#/listing/a");
    await press(host.querySelector(".lp-more"));
    await press(button(t("detail.remove"), document.body));
    expect(button(t("detail.keep"), document.body)).toBeDefined();
    expect(button(t("detail.removeListing"), document.body)).toBeDefined();
  });

  it("sends a listing that has no point to the map to be placed", async () => {
    await mount("#/listing/a/location");
    expect(host.querySelector(".fake-map")).toBeNull();
    await press(button(t("map.place")));
    expect(window.location.hash).toBe("#/map");
    expect(patches).toEqual([]);
  });
});
