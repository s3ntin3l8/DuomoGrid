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

const ROWS = [row("a"), row("b", { city: "Halle" }), row("c", { city: "Halle", livingAreaM2: null })];

const PLACES = [{ id: "work", name: "Work", latitude: 51.3, longitude: 12.4 }];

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

const type = (input: Element | null, value: string) =>
  act(async () => {
    if (!input) throw new Error("Nothing to type into");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  });

const titles = () => [...host.querySelectorAll(".sl-row .sl-title")].map((title) => title.textContent);
const map = () => host.querySelector(".fake-map")?.textContent;
const search = () => host.querySelector(".sl-search") as HTMLInputElement;
const counted = () => host.querySelector(".sl-head p")?.textContent;
const panel = () => document.querySelector(".filters");
const button = () => host.querySelector(".sl-filters");
const chip = (label: string) => [...document.querySelectorAll(".ui-chip")].find((found) => found.textContent === label);
const clear = () => [...(panel()?.querySelectorAll("button") ?? [])].find((found) => found.textContent === t("filters.clear"));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (path: string) => {
    const body = ROWS.find((found) => path === `/listings/${found.id}`) ?? (path === "/listings" ? ROWS
      : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
      : path === "/places" ? { places: PLACES }
      : path === "/ai/settings" ? null : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("the filters on the desk", () => {
  it("survive a remount, reach the map, and Clear all resets them", async () => {
    await mount();
    expect(counted()).toBe("3 saved");
    await type(search(), "halle");
    await click(button());
    await type(document.querySelector('input[name="living-min"]'), "50");
    expect(titles()).toEqual(["Home b"]);
    expect(map()).toBe("b");
    expect(counted()).toBe("1 of 3 saved");
    expect(button()?.textContent).toBe("Filters (2)");
    expect(panel()?.textContent).toContain("1 listing left out because a value is unknown.");

    unmount();
    await mount();
    expect(search().value).toBe("halle");
    expect(map()).toBe("b");
    await click(button());
    expect((document.querySelector('input[name="living-min"]') as HTMLInputElement).value).toBe("50");
    await click(clear());
    expect(search().value).toBe("");
    expect((document.querySelector('input[name="living-min"]') as HTMLInputElement).value).toBe("");
    expect(map()?.split(",").sort()).toEqual(["a", "b", "c"]);
    expect(counted()).toBe("3 saved");
    expect(button()?.textContent).toBe("Filters");
  });

  it("counts a status tab other than Open as a filter", async () => {
    ROWS[0]!.status = "visit";
    try {
      await mount();
      expect(counted()).toBe("3 saved");
      const tab = [...host.querySelectorAll('[role="tab"]')].find((found) => found.textContent?.startsWith(t("tab.visit")));
      await act(async () => {
        tab!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        await settle();
      });
      expect(titles()).toEqual(["Home a"]);
      expect(counted()).toBe("1 of 3 saved");
      expect(button()?.textContent).toBe("Filters");
    } finally {
      ROWS[0]!.status = "open";
    }
  });

  it("offers the saved towns, and holds the price fields until Buy or Rent is chosen", async () => {
    await mount();
    await click(button());
    const min = () => document.querySelector('input[name="price-min"]') as HTMLInputElement;
    expect(min().disabled).toBe(true);
    expect(panel()?.textContent).toContain(t("filters.priceNeedsOffer"));
    await click(chip("Halle"));
    expect(map()).toBe("b,c");
    await click(chip(t("offer.buy")));
    await click(button());
    if (!panel()) await click(button());
    expect(min().disabled).toBe(false);
  });

  it("keeps the open listing and the picks when a filter hides them", async () => {
    await mount();
    for (const id of ["a", "b"]) await click(host.querySelector(`input[aria-label="Compare Home ${id}"]`));
    await type(search(), "nothing like it");
    expect(titles()).toEqual([]);
    expect(host.querySelector(".sl-picks")?.textContent).toContain("Home a, Home b");
    await act(async () => {
      window.location.hash = "#/listing/a";
      await settle();
    });
    expect(host.querySelector(".detail h1")?.textContent).toBe("Home a");
    await act(async () => {
      window.location.hash = "#/";
      await settle();
    });
    expect(search().value).toBe("nothing like it");
    expect(host.querySelector(".sl-picks")?.textContent).toContain("Home a, Home b");
  });

  it("sorts by the distance to a place and keeps the choice", async () => {
    Object.assign(ROWS[0]!, { placeDistances: [{ placeId: "work", meters: 9000 }] });
    Object.assign(ROWS[2]!, { placeDistances: [{ placeId: "work", meters: 500 }] });
    try {
      await mount();
      await click(button());
      const select = () => document.querySelector('select[name="sort"]') as HTMLSelectElement;
      expect([...select().options].at(-1)?.textContent).toBe("Distance to Work (straight line)");
      await act(async () => {
        select().value = "place:work";
        select().dispatchEvent(new Event("change", { bubbles: true }));
        await settle();
      });
      expect(titles()).toEqual(["Home c", "Home a", "Home b"]);

      unmount();
      await mount();
      expect(titles()).toEqual(["Home c", "Home a", "Home b"]);
    } finally {
      for (const found of ROWS) delete (found as { placeDistances?: unknown }).placeDistances;
    }
  });
});
