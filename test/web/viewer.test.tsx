/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { Gallery, ListingViewer } from "../../web/src/Gallery";
import { Viewer } from "../../web/src/listing/Viewer";
import { t } from "../../web/src/i18n";
import type { DeskListing } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pictures = (kind: "photo" | "floorplan", count: number) =>
  Array.from({ length: count }, (_, index) => ({ kind, url: `https://pictures.immobilienscout24.de/${kind}-${index + 1}.jpg`, copyPath: null, caption: null }));

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function render(node: React.ReactNode) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(node);
    await settle();
  });
}

const press = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to press");
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    (element as HTMLElement).click();
    await settle();
  });

const key = (name: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
    await settle();
  });

const button = (label: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === label);
const viewer = () => document.querySelector(".viewer");
const position = () => document.querySelector(".viewer-position")?.textContent;
const tabNames = () => [...document.querySelectorAll('.viewer [role="tab"]')].map((tab) => tab.textContent);
const shownImage = () => document.querySelector('.viewer-slide[data-current="true"] img')?.getAttribute("src");
/** Every picture the viewer asks for, the thumbnails included. */
const loaded = () => new Set([...document.querySelectorAll(".viewer img")].map((img) => img.getAttribute("src")));

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the viewer", () => {
  const row = (images: unknown[]) => ({ coverUrl: null, listing: { title: "Home", images } }) as unknown as DeskListing;
  /** The viewer follows the address, so the listing page shows it beside the gallery. */
  const withViewer = (listing: DeskListing, part: "cover" | "floorplans") => (
    <>
      <Gallery row={listing} part={part} />
      <ListingViewer row={listing} />
    </>
  );
  beforeEach(() => window.history.replaceState(null, "", "#/"));

  async function open(images: unknown[]) {
    await render(withViewer(row(images), "cover"));
    await press(host.querySelector(".shot"));
  }

  it("moves with the arrow keys, stops at the ends and loads only the neighbours", async () => {
    await open(pictures("photo", 6));
    expect(position()).toBe("1 of 6");
    expect(loaded().size).toBe(2);
    await key("ArrowLeft");
    expect(position()).toBe("1 of 6");
    await key("ArrowRight");
    await key("ArrowRight");
    expect(position()).toBe("3 of 6");
    expect(shownImage()).toContain("photo-3");
    // The first stays in its thumbnail, the fourth is next.
    expect(loaded().size).toBe(4);
    for (let step = 0; step < 6; step += 1) await key("ArrowRight");
    expect(position()).toBe("6 of 6");
  });

  it("opens on the third floor plan with its position", async () => {
    await render(withViewer(row(pictures("floorplan", 4)), "floorplans"));
    await press(host.querySelectorAll(".shot")[2]);
    expect(position()).toBe("3 of 4");
    expect(tabNames()).toEqual([t("viewer.plans", { count: 4 })]);
  });

  it("opens on the third photo with its position", async () => {
    await render(<Viewer title="Home" images={pictures("photo", 4)} start={{ kind: "photo", index: 2 }} onClose={() => undefined} returnFocus={{ current: null }} />);
    expect(position()).toBe("3 of 4");
    expect(shownImage()).toContain("photo-3");
  });

  it("has no floor plans tab without floor plans", async () => {
    await open(pictures("photo", 3));
    expect(tabNames()).toEqual([t("viewer.photos", { count: 3 })]);
  });

  it("switches to the floor plans", async () => {
    await open([...pictures("photo", 3), ...pictures("floorplan", 2)]);
    expect(tabNames()).toEqual([t("viewer.photos", { count: 3 }), t("viewer.plans", { count: 2 })]);
    await press(document.querySelectorAll('.viewer [role="tab"]')[1]);
    expect(position()).toBe("1 of 2");
    expect(shownImage()).toContain("floorplan-1");
  });

  it("moves with a swipe", async () => {
    await open(pictures("photo", 3));
    const swipe = (from: number, to: number) =>
      act(async () => {
        const stage = document.querySelector(".viewer-stage")!;
        const at = (type: string, field: string, x: number) =>
          stage.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { [field]: [{ clientX: x, clientY: 0 }] }));
        at("touchstart", "touches", from);
        at("touchend", "changedTouches", to);
      });
    await swipe(200, 80);
    expect(position()).toBe("2 of 3");
    await swipe(80, 200);
    expect(position()).toBe("1 of 3");
    await swipe(100, 90);
    expect(position()).toBe("1 of 3");
  });

  it("closes on Escape and returns the focus to the cover", async () => {
    await open(pictures("photo", 3));
    await key("Escape");
    expect(viewer()).toBeNull();
    // Radix gives the focus back a timer after the viewer has gone, so a busy runner can be between the two here.
    await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector(".shot")));
  });
});

describe("the remove dialog", () => {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Bright flat", offer: "buy", priceEur: 350000, livingAreaM2: 100,
    city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: pictures("photo", 18), details: [], description: {},
  } as unknown as ListingInput;
  const saved = {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    photoCount: 18, floorPlanCount: 0, eventCount: 0, events: null,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], totalChangeEur: null, totalChangePct: null, firstKnownPriceEur: null, reductions: 0, increases: 0 },
  };
  let writes: { method: string; path: string; body: unknown }[];

  /** Opens the dialog; without `detailLoads` the desk only ever has the list's row, which carries no images. */
  async function openDialog(detailLoads = true, extra: Partial<DeskListing> = {}) {
    writes = [];
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("duomo.token", "test-token");
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (init?.method) writes.push({ method: init.method, path, body: init.body ? JSON.parse(String(init.body)) : null });
      if (path === "/listings/a" && !detailLoads && !init?.method) return new Response("{}", { status: 500 });
      const summary = { ...saved, coverUrl: listing.images[0].url, listing: { ...listing, images: [] } };
      const body = path === "/listings/a" ? { ...saved, ...extra, status: writes.length ? "pass" : "open" }
        : path === "/listings" ? [{ ...(detailLoads ? saved : summary), ...extra }]
        : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
        : path === "/ai/settings" ? null
        : { mode: "token" };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    window.history.replaceState(null, "", "#/listing/a");
    await render(<App />);
    await press(document.querySelector(".lp-more"));
    await press(button(t("detail.remove")));
  }

  const dialog = () => document.querySelector('[role="dialog"]');

  it("still names the photos when the detail did not load", async () => {
    await openDialog(false);
    expect(dialog()?.textContent).toContain("Bright flat, with its 18 photos, your notes and its price history.");
  });

  it("names the floor plans too", async () => {
    await openDialog(false, { floorPlanCount: 2 });
    expect(dialog()?.textContent).toContain("Bright flat, with its 18 photos, its 2 floor plans, your notes and its price history.");
  });

  it("names events that are all over when the detail did not load", async () => {
    await openDialog(false, { eventCount: 1, nextEvent: null });
    expect(dialog()?.textContent).toContain("your notes, your viewings and deadlines and its price history.");
  });

  it("names the viewings and deadlines, from the list's count when the detail did not load", async () => {
    const nextEvent = { id: "e", listingId: "a", kind: "viewing", title: null, startsAt: "2027-01-09T13:30:00.000Z", allDay: false, durationMinutes: null, note: null };
    await openDialog(false, { nextEvent, eventCount: 1 } as unknown as Partial<DeskListing>);
    expect(dialog()?.textContent).toContain("Bright flat, with its 18 photos, your notes, your viewings and deadlines and its price history.");
  });

  describe("with the detail loaded", () => {
    beforeEach(() => openDialog());

    it("names what goes and starts on Keep it", () => {
      expect(dialog()?.textContent).toContain("Bright flat, with its 18 photos, your notes and its price history.");
      expect(document.activeElement).toBe(button(t("detail.keep")));
    });

    it("keeps the listing and returns the focus to the menu", async () => {
      await press(button(t("detail.keep")));
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(document.querySelector(".lp-more"));
      expect(writes).toEqual([]);
    });

    it("moves to Passed instead, without a removal", async () => {
      await press(button(t("detail.toPassed")));
      expect(writes).toEqual([{ method: "PATCH", path: "/listings/a", body: { status: "pass" } }]);
      expect(dialog()).toBeNull();
    });

    it("removes once", async () => {
      await press(button(t("detail.removeListing")));
      expect(writes.map((write) => [write.method, write.path])).toEqual([["DELETE", "/listings/a"]]);
    });
  });
});
