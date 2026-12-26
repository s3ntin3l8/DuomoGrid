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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The real map needs a canvas. This stand-in shows which rows it was given.
vi.mock("../../web/src/Map", () => ({
  ListingMap: (props: { rows: { id: string }[] }) => <div className="fake-map">{props.rows.map((row) => row.id).join(",")}</div>,
}));

function row(id: string, over: Partial<ListingInput> = {}) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000, livingAreaM2: 90,
    rooms: 3, city: "Leipzig", district: null, state: "SN", propertyType: "apartment", features: [], images: [], details: [], ...over,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", listing,
    offer: null, passReason: null, nextEvent: null,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

const said = (personId: string, value: string) => ({ personId, value, updatedAt: "2026-01-01" });

const ROWS = [
  { ...row("a"), reactions: [said("ann", "like"), said("ben", "like")] },
  { ...row("b"), reactions: [said("ann", "like")] },
  { ...row("c"), reactions: [] },
];

const PEOPLE = [{ id: "ann", name: "Ann", login: null }, { id: "ben", name: "Ben", login: null }];
let me: { id: string; basis: string } | null;

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash = "#/") {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

function unmount() {
  act(() => root.unmount());
  host.remove();
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const titles = () => [...host.querySelectorAll(".sl-row .sl-title")].map((title) => title.textContent);
const map = () => host.querySelector(".fake-map")?.textContent;
const button = () => host.querySelector(".sl-filters");
const view = () => document.querySelector('select[name="view"]') as HTMLSelectElement;
const choose = (value: string) =>
  act(async () => {
    view().value = value;
    view().dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  me = { id: "ann", basis: "device" };
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (path: string) => {
    const body = ROWS.find((found) => path === `/listings/${found.id}`) ?? (path === "/listings" ? ROWS
      : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
      : path === "/places" ? { places: PLACES }
      : path === "/people" ? { people: PEOPLE, me, proxyLogin: null }
      : path === "/ai/settings" ? null : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("Our view on the desk", () => {
  it("changes the list and the map together", async () => {
    await mount();
    expect(map()?.split(",").sort()).toEqual(["a", "b", "c"]);
    await click(button());
    await choose("bothLike");
    expect(titles()).toEqual(["Home a"]);
    expect(map()).toBe("a");
    expect(button()?.textContent).toBe(t("filters.buttonCount", { count: 1 }));
  });

  it("holds the waiting choices until somebody is chosen, and reads a stored one as Any", async () => {
    me = null;
    localStorage.setItem("duomo.filters", JSON.stringify({ view: "waitingMe" }));
    await mount();
    expect(titles()).toHaveLength(3);
    await click(button());
    expect(view().value).toBe("any");
    const disabled = [...view().options].filter((option) => option.disabled).map((option) => option.value);
    expect(disabled).toEqual(["waitingMe", "waitingOther"]);
    expect(document.querySelector(".filters")?.textContent).toContain(t("filters.viewNeedsPerson"));
  });
});
