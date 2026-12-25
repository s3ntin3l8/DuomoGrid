/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { t } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The real map needs a canvas. This stands in for it: a button per pin, and one that drags a pin.
vi.mock("../../web/src/Map", () => ({
  ListingMap: (props: {
    rows: { id: string }[];
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    onMove: (id: string, latitude: number, longitude: number) => void;
    children?: ReactNode;
  }) => (
    <div className="fake-map">
      {props.rows.map((row) => (
        <button key={row.id} type="button" className="pin" data-id={row.id} aria-pressed={props.selectedId === row.id} onClick={() => props.onSelect(row.id)}>
          {row.id}
        </button>
      ))}
      {props.children}
      <button type="button" className="drag" onClick={() => props.onMove("a", 49.8, 8.6)}>drag</button>
    </div>
  ),
}));

function row(id: string, status: string, over: Partial<ListingInput> = {}, extra: Record<string, unknown> = {}) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000, livingAreaM2: 90,
    rooms: 3, city: "Leipzig", district: "Plagwitz", state: "SN", propertyType: "apartment", latitude: 51.3, longitude: 12.3,
    features: [], images: [], details: [], ...over,
  } as unknown as ListingInput;
  return {
    id, status, notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    offer: null, passReason: null, nextEvent: null,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
    ...extra,
  };
}

const ROWS = [
  row("a", "open"),
  row("b", "open", { latitude: undefined, longitude: undefined }),
  row("r", "open", { offer: "rent", priceEur: 780, warmRentEur: 960 }),
  row("p", "visit", { propertyType: "land", plotAreaM2: 640, livingAreaM2: null, rooms: null }, {
    nextEvent: { kind: "viewing", startsAt: "2026-10-03T09:00:00.000Z", allDay: false, title: null },
    offer: { eur: 275000, madeOn: null, answer: "countered", counterEur: null },
  }),
  row("o", "offer"),
  row("x", "pass"),
];

let host: HTMLDivElement;
let root: Root;
let listings: () => Promise<unknown>;
let calls: string[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function width(wide: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
}

async function mount(hash = "#/") {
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

const tab = (label: string) => [...host.querySelectorAll('[role="tab"]')].find((found) => found.textContent?.startsWith(label))!;
/** Radix tabs act on the press, not on the click. */
const choose = (label: string) =>
  act(async () => {
    tab(label).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    await settle();
  });
const rows = () => [...host.querySelectorAll(".sl-row")];
const titles = () => rows().map((item) => item.querySelector(".sl-title")?.textContent).sort();
const pins = () => [...host.querySelectorAll(".pin")].map((pin) => `Home ${pin.textContent}`).sort();
const item = (title: string) => rows().find((found) => found.querySelector(".sl-title")?.textContent === title)!;
const chip = (label: string) => [...host.querySelectorAll(".ui-chip")].find((found) => found.textContent === label);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  width(true);
  calls = [];
  listings = async () => ROWS;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path}`);
    const one = ROWS.find((found) => path === `/listings/${found.id}`);
    const body = one ?? (path === "/listings" ? await listings()
      : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
      : path === "/ai/settings" ? null : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the status tabs", () => {
  it("count the rows each one shows, and filter the list and the map together", async () => {
    await mount();
    expect(tab("Open").getAttribute("aria-selected")).toBe("true");
    for (const label of ["Open", "Visit planned", "Offer made", "Passed", "Everything"]) {
      await choose(label);
      expect(tab(label).textContent).toBe(`${label} ${rows().length}`);
      expect(pins()).toEqual(titles());
    }
    expect(rows()).toHaveLength(ROWS.length);
    const map = host.querySelector(".fake-map");
    await choose("Visit planned");
    // The same map, filtered: a new one would fetch its tiles and lose its view.
    expect(host.querySelector(".fake-map")).toBe(map);
    expect(titles()).toEqual(["Home p"]);
  });

  it("count within the buy or rent filter", async () => {
    await mount();
    await click(chip(t("offer.rent")));
    expect(titles()).toEqual(["Home r"]);
    expect(tab("Everything").textContent).toBe("Everything 1");
    await choose("Passed");
    expect(host.textContent).toContain(t("app.nothingInFilter"));
  });
});

describe("a row", () => {
  it("shows no score for a rental and a dash for a plot", async () => {
    await mount();
    expect(item("Home r").querySelector(".sl-score")?.textContent).toBe(t("offer.rent"));
    expect(item("Home r").textContent).toContain("€780 cold · €960 warm");
    expect(item("Home a").querySelector(".sl-score")?.textContent).toMatch(/^\d+/);
    expect(item("Home a").textContent).toContain("Plagwitz, Leipzig · Apartment · 90 m² · 3 rooms");
    expect(item("Home a").textContent).toContain("month");
    expect(item("Home a").querySelector(".sl-marks")).toBeNull();

    await choose("Visit planned");
    const plot = item("Home p");
    expect(plot.querySelector(".sl-score [aria-hidden]")?.textContent).toBe("—");
    expect(plot.textContent).toContain("640 m² land");
    expect([...plot.querySelectorAll(".sl-marks span")].map((mark) => mark.textContent)).toEqual([
      "Viewing Sat 3 Oct, 11:00",
      "Offer €275,000, countered",
    ]);
  });

  it("opens the listing from its title", async () => {
    await mount();
    await click(item("Home a").querySelector(".sl-title"));
    expect(window.location.hash).toBe("#/listing/a");
  });
});

describe("the list and the map", () => {
  it("are linked both ways, and the card opens the listing", async () => {
    await mount();
    await click(item("Home a").querySelector(".sl-text"));
    expect(window.location.hash).toBe("#/");
    expect(host.querySelector('.pin[data-id="a"]')?.getAttribute("aria-pressed")).toBe("true");

    await click(host.querySelector('.pin[data-id="r"]'));
    expect(item("Home r").classList.contains("on")).toBe(true);
    expect(host.querySelector(".pin-card")?.textContent).toContain("Home r");

    await click([...host.querySelectorAll(".pin-card button")].find((button) => button.textContent === t("card.compare")));
    expect(item("Home r").querySelector("input")?.checked).toBe(true);

    await click([...host.querySelectorAll(".pin-card button")].find((button) => button.textContent === t("map.openListing")));
    expect(window.location.hash).toBe("#/listing/r");
  });

  it("highlights the pin of a row whose title takes the focus", async () => {
    await mount();
    await act(async () => {
      item("Home a").querySelector<HTMLAnchorElement>(".sl-title")?.focus();
      await settle();
    });
    expect(host.querySelector('.pin[data-id="a"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(window.location.hash).toBe("#/");
  });

  it("scrolls the row of a chosen pin into view", async () => {
    const scrolled: Element[] = [];
    // jsdom has no scrollIntoView of its own.
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
    try {
      await mount();
      // Not for a row chosen in the list: moving it mid-press would lose the click on its title.
      await act(async () => {
        item("Home a").querySelector<HTMLAnchorElement>(".sl-title")?.focus();
        await settle();
      });
      expect(scrolled).toEqual([]);
      await click(host.querySelector('.pin[data-id="r"]'));
      expect(scrolled).toEqual([item("Home r")]);
    } finally {
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it("lists what has no point under the list, and saves a dragged pin", async () => {
    await mount();
    expect(host.querySelector(".sl-list .unplaced")?.textContent).toContain("Home b");
    await click(host.querySelector(".drag"));
    expect(calls).toContain("PATCH /listings/a");
  });
});

describe("comparing", () => {
  it("shows the bar from two picks and takes them to the comparison", async () => {
    await mount();
    await click(item("Home a").querySelector("input"));
    expect(host.querySelector(".sl-picks")).toBeNull();
    await click(item("Home r").querySelector("input"));
    expect(host.querySelector(".sl-picks")?.textContent).toContain("2 picked");

    await click(host.querySelector(".sl-picks-go"));
    expect(window.location.hash).toBe("#/compare");
    const compared = host.querySelector(".compare")?.textContent;
    expect(compared).toContain("Home a");
    expect(compared).toContain("Home r");
  });

  it("clears the picks", async () => {
    await mount();
    await click(item("Home a").querySelector("input"));
    await click(item("Home r").querySelector("input"));
    await click(host.querySelector(".sl-picks-clear"));
    expect(host.querySelector(".sl-picks")).toBeNull();
    expect(item("Home a").querySelector("input")?.checked).toBe(false);
  });
});

describe("the card of a chosen pin", () => {
  it("closes from its button and with Escape", async () => {
    await mount();
    await click(host.querySelector('.pin[data-id="a"]'));
    await click(host.querySelector(".pin-card .ui-close"));
    expect(host.querySelector(".pin-card")).toBeNull();

    await click(host.querySelector('.pin[data-id="a"]'));
    const press = (key: string) =>
      act(async () => {
        host.querySelector(".pin-card")?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        await settle();
      });
    await press("Tab");
    expect(host.querySelector(".pin-card")).not.toBeNull();
    await press("Escape");
    expect(host.querySelector(".pin-card")).toBeNull();
  });
});

describe("on a phone", () => {
  beforeEach(() => width(false));

  it("leaves the map to its own address", async () => {
    await mount();
    expect(host.querySelector(".fake-map")).toBeNull();
    expect(rows().length).toBeGreaterThan(0);
  });

  it("opens a listing from anywhere on its row", async () => {
    await mount();
    await click(item("Home a").querySelector(".sl-text"));
    expect(window.location.hash).toBe("#/listing/a");
  });

  it("shows the map with its tabs on #/map", async () => {
    await mount("#/map");
    expect(host.querySelector(".sl-rows")).toBeNull();
    expect(pins()).toContain("Home a");
    expect(tab("Open").textContent).toBe("Open 3");
  });
});

describe("with nothing saved", () => {
  it("says how to save the first listing, but not while the list is loading", async () => {
    let answer: (value: unknown) => void = () => {};
    listings = () => new Promise((resolve) => (answer = resolve));
    await mount();
    expect(host.querySelector(".sl-empty")).toBeNull();
    await act(async () => {
      answer([]);
      await settle();
    });
    expect(host.querySelector(".sl-empty")?.textContent).toContain(t("empty.step1"));
    expect(host.querySelector(".fake-map")).toBeNull();
  });

  it("speaks of the app on a phone", async () => {
    width(false);
    listings = async () => [];
    await mount();
    expect(host.querySelector(".sl-empty")?.textContent).toContain(t("empty.phone2"));
    expect(host.querySelector('[role="tablist"]')).toBeNull();
  });
});
