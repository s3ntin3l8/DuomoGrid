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

vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

function row(id: string, prices: number[], extra: Record<string, unknown> = {}) {
  const priceEur = prices.at(-1) ?? null;
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur, livingAreaM2: 90,
    city: "Leipzig", state: "SN", propertyType: "apartment", features: [], images: [], details: [],
  } as unknown as ListingInput;
  const points = prices.map((price, index) => ({ priceEur: price, at: ago(21 - index * 20), source: "saved" }));
  const total = prices.length ? prices[prices.length - 1]! - prices[0]! : null;
  return {
    id, status: "open", notes: "", offer: null, nextEvent: null, coverUrl: null, coverCopyPath: null,
    createdAt: ago(30), updatedAt: ago(1), listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: {
      points, totalChangeEur: total, totalChangePct: null, reductions: 0, increases: 0, daysOnMarket: 30,
      lastChangeAt: points.length > 1 ? points.at(-1)!.at : null, startedBasis: "saved",
    },
    ...extra,
  };
}

const ROWS = [
  row("down", [299000, 289000], { notes: "\n  Balcony faces the courtyard \nSecond line" }),
  row("up", [490000, 498000]),
  row("same", [465000]),
  row("unknown", []),
];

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

const changesButton = () => host.querySelector<HTMLButtonElement>(".sl-changes");
const panel = () => document.querySelector(".changes");
const rowOf = (title: string) => [...host.querySelectorAll(".sl-row")].find((found) => found.textContent?.includes(title))!;

let listed = ROWS;

beforeEach(() => {
  listed = ROWS;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("fetch", async (path: string) => {
    const assumptions = {
      assumptions: { ...DEFAULT_ASSUMPTIONS, interestPercent: 3.6 }, states: [],
      market: { rates: null, energy: null, oil: null, note: null },
      suggestions: { interest: { value: 3.52 }, notary: { value: 9 }, register: null, commission: null, energy: {} },
    };
    const body = path === "/listings" ? listed : path === "/assumptions" ? assumptions : path === "/ai/settings" ? {} : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("changes since the last visit", () => {
  it("shows none on the first visit and starts the count there", async () => {
    await mount();
    expect(changesButton()).toBeNull();
    expect(localStorage.getItem("duomo.lastVisit")).not.toBeNull();
  });

  it.each([
    ["a phone with nothing saved yet", "#/", []],
    ["a screen without the shortlist", "#/settings", ROWS],
  ])("starts the count on %s", async (_, hash, rows) => {
    listed = rows;
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    await mount(hash);
    expect(host.querySelector(".sl-tabs")).toBeNull();
    expect(localStorage.getItem("duomo.lastVisit")).not.toBeNull();
  });

  it("counts, lists and clears them, also after a remount", async () => {
    localStorage.setItem("duomo.lastVisit", JSON.stringify({ at: ago(5), market: {} }));
    await mount();
    expect(changesButton()?.textContent).toBe("3 changes");
    // Looking does not move the mark.
    unmount();
    await mount();
    expect(changesButton()?.textContent).toBe("3 changes");

    await click(changesButton());
    const links = [...panel()!.querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      expect.arrayContaining(["#/listing/down", "#/listing/up", "#/assumptions"]),
    );
    expect(panel()!.textContent).toContain(t("changes.priceDown", { amount: "€10,000" }));
    expect(panel()!.textContent).toContain(t("changes.priceUp", { amount: "€8,000" }));
    expect(panel()!.textContent).toContain(t("changes.market.interest", { value: "3.52 %" }));

    await click([...panel()!.querySelectorAll("button")].find((found) => found.textContent === t("changes.markSeen")));
    expect(changesButton()).toBeNull();
    expect(panel()).toBeNull();
    unmount();
    await mount();
    expect(changesButton()).toBeNull();
  });

  it("draws the trend in a row, with its words and the first line of the note", async () => {
    await mount();
    expect(rowOf("Home down").querySelector(".sl-trend.down")?.textContent).toBe("−€10,000");
    expect(rowOf("Home up").querySelector(".sl-trend.up")?.textContent).toBe("+€8,000");
    expect(rowOf("Home same").querySelector(".sl-trend")?.textContent).toBe("no change in 21 days");
    expect(rowOf("Home down").querySelector(".sl-note")?.textContent).toBe(
      t("row.note", { note: "Balcony faces the courtyard" }),
    );
    expect(rowOf("Home up").querySelector(".sl-note")).toBeNull();
    const unknown = rowOf("Home unknown");
    expect(unknown.querySelector(".sl-trend")).toBeNull();
    expect(unknown.textContent).not.toContain("€0");
  });
});
