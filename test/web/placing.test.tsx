/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { App } from "../../web/src/App";
import { AREA_ZOOM, fold, placingView, TOWN_ZOOM } from "../../web/src/mapModel";
import { analyze } from "../../src/domain/analyze.js";
import { fold as serverFold } from "../../src/domain/reference.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { APP_WAIT } from "./app-wait";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// MapLibre needs WebGL. These stand-ins keep the elements and record the calls that move the view.
const fake = vi.hoisted(() => ({
  host: null as HTMLElement | null,
  canvas: null as HTMLCanvasElement | null,
  markers: [] as { element: HTMLElement; draggable: boolean }[],
  jumps: [] as { center: number[]; zoom: number }[],
  pans: [] as number[][],
  fits: 0,
}));

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  NavigationControl: class {},
  Map: class {
    canvas = Object.assign(document.createElement("canvas"), { tabIndex: 0 });
    constructor({ container }: { container: HTMLElement }) {
      fake.host = container;
      fake.canvas = this.canvas;
      container.append(this.canvas);
    }
    addControl() {}
    on() {}
    once() {}
    off() {}
    remove() {
      this.canvas.remove();
    }
    loaded = () => true;
    project = () => ({ x: 100, y: 100 });
    unproject = ([x, y]: number[]) => ({ lng: x, lat: y });
    getBounds = () => ({ contains: () => true });
    getContainer = () => ({ clientHeight: 600 });
    getCanvas = () => this.canvas;
    getCenter = () => ({ lng: 8.6512, lat: 49.8728 });
    panBy = (by: number[]) => fake.pans.push(by);
    panTo() {}
    jumpTo = (to: { center: number[]; zoom: number }) => fake.jumps.push(to);
    fitBounds = () => (fake.fits += 1);
  },
  Marker: class {
    element: HTMLElement;
    draggable: boolean;
    at = { lng: 0, lat: 0 };
    constructor({ element, draggable }: { element: HTMLElement; draggable: boolean }) {
      this.element = element;
      this.draggable = draggable;
      fake.markers.push(this);
    }
    setLngLat([lng, lat]: number[]) {
      this.at = { lng: lng!, lat: lat! };
      return this;
    }
    getLngLat = () => this.at;
    addTo() {
      fake.host?.append(this.element);
      return this;
    }
    getElement = () => this.element;
    getOffset = () => ({ x: 0, y: 0 });
    setOffset() {}
    on() {}
    remove() {
      this.element.remove();
    }
  },
  Popup: class {
    setLngLat() {
      return this;
    }
    setDOMContent() {
      return this;
    }
    addTo() {
      return this;
    }
    remove() {}
  },
  LngLatBounds: class {
    extend() {}
  },
}));

function row(id: string, over: Partial<ListingInput> = {}, status = "open") {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000, livingAreaM2: 90,
    city: "Darmstadt", postalCode: "64283", street: null, state: "HE", propertyType: "apartment", latitude: 49.87,
    longitude: 8.65, locationPrecision: "exact", features: [], images: [], details: [], ...over,
  } as unknown as ListingInput;
  return {
    id, status, notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    offer: null, passReason: null, nextEvent: null,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

const NO_POINT = { latitude: null, longitude: null, locationPrecision: null };
const desk = (over: Partial<ListingInput>, id = "x") => row(id, over) as unknown as DeskListing;

describe("the town the map starts at", () => {
  const target = desk({ ...NO_POINT, city: "Groß-Umstadt", postalCode: "64823" }, "t");

  it("is the mean of the saved listings in the same town, folded like the server does", () => {
    const rows = [
      target,
      desk({ city: "gross umstadt", postalCode: "99999", latitude: 49.8, longitude: 8.9 }, "a"),
      desk({ city: "Groß Umstadt", latitude: 50, longitude: 9.1 }, "b"),
      desk({ city: "Dieburg", postalCode: "64807", latitude: 10, longitude: 10 }, "c"),
    ];
    expect(placingView(target, rows)).toEqual({ latitude: 49.9, longitude: 9, zoom: TOWN_ZOOM });
    for (const value of ["München", "Groß-Umstadt", " Bad Tölz 2 "]) expect(fold(value)).toBe(serverFold(value));
  });

  it("falls back to the same two-digit postal area", () => {
    const rows = [
      target,
      desk({ city: "Dieburg", postalCode: "64807", latitude: 49.9, longitude: 8.8 }, "a"),
      desk({ city: "Leipzig", postalCode: "04109", latitude: 51, longitude: 12 }, "b"),
    ];
    expect(placingView(target, rows)).toEqual({ latitude: 49.9, longitude: 8.8, zoom: AREA_ZOOM });
  });

  it("keeps the view when neither has a saved point", () => {
    const rows = [
      target,
      desk({ ...NO_POINT, city: "Groß-Umstadt", postalCode: "64823" }, "a"),
      desk({ city: "Leipzig", postalCode: "04109" }, "b"),
    ];
    expect(placingView(target, rows)).toBeNull();
    const nameless = desk({ ...NO_POINT, city: "", postalCode: null }, "n");
    expect(placingView(nameless, [desk({ city: "", postalCode: null }, "a")])).toBeNull();
  });
});

let host: HTMLDivElement;
let root: Root;
let writes: Record<string, unknown>[];
let failWrites: boolean;

const run = (step: () => void) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

async function mount(hash = "#/map") {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
  // The map is loaded lazily.
  if (hash === "#/map") await vi.waitFor(() => expect(fake.canvas?.isConnected).toBe(true), APP_WAIT);
  await run(() => {});
}

const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label);
const press = (label: string) => run(() => button(label)!.click());
const bar = () => host.querySelector(".placing-bar");
const pin = (title: string) => [...host.querySelectorAll<HTMLElement>(".map-pin")].find((found) => found.getAttribute("aria-label")!.startsWith(title));
const key = (target: Element, name: string, over: KeyboardEventInit = {}) =>
  run(() => void target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...over })));

/** The Open tab hides the listing that is to be visited, so its entry shows under Everything. */
async function startPlacing() {
  await mount();
  await run(() => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].at(-1)!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  await press("Place on map");
}

describe("placing a listing on the map", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("duomo.token", "test-token");
    fake.markers.length = 0;
    fake.jumps.length = 0;
    fake.pans.length = 0;
    fake.fits = 0;
    fake.canvas = null;
    writes = [];
    failWrites = false;
    // A phone, where the map screen is the map alone.
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const rows = [row("a"), row("b", { ...NO_POINT, street: "Parkweg 2" }, "visit")];
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        writes.push(body);
        if (failWrites) return new Response(JSON.stringify({ error: "Server is busy" }), { status: 500 });
        const listing = body.clearPoint ? { ...rows[1]!.listing, ...NO_POINT } : { ...rows[1]!.listing, ...body, locationPrecision: "exact" };
        rows[1] = { ...rows[1]!, listing: listing as ListingInput };
        return new Response(JSON.stringify(rows[1]), { status: 200 });
      }
      const answer = path === "/listings" ? rows
        : path === "/listings/b" ? rows[1]
        : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
        : path === "/ai/settings" ? { configured: false }
        : { mode: "token" };
      return new Response(JSON.stringify(answer), { status: 200 });
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("names the listing, starts at its town, and locks the pins", async () => {
    await startPlacing();
    expect(bar()!.textContent).toContain("Home b");
    expect(bar()!.textContent).toContain("Parkweg 2, Darmstadt");
    expect(host.querySelector(".map-crosshair")).not.toBeNull();
    expect(host.querySelector(".unplaced")).toBeNull();
    expect(fake.jumps.at(-1)).toEqual({ center: [8.65, 49.87], zoom: TOWN_ZOOM });
    expect(document.activeElement).toBe(fake.canvas);

    expect(fake.markers.at(-1)!.draggable).toBe(false);
    expect(pin("Home a")!.tabIndex).toBe(-1);
    await run(() => void pin("Home a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 })));
    await key(pin("Home a")!, "ArrowUp");
    expect(host.querySelector(".pin-card")).toBeNull();
    expect(writes).toEqual([]);
  });

  it("cancels by button and by Escape, and writes nothing", async () => {
    await startPlacing();
    await press("Cancel");
    expect(bar()).toBeNull();
    expect(fake.markers.at(-1)!.draggable).toBe(true);

    await press("Place on map");
    await key(fake.canvas!, "Escape");
    expect(bar()).toBeNull();
    expect(writes).toEqual([]);
  });

  it("moves the map with the arrow keys in small steps, and saves the centre", async () => {
    await startPlacing();
    await key(fake.canvas!, "ArrowRight");
    await key(fake.canvas!, "ArrowUp", { shiftKey: true });
    expect(fake.pans).toEqual([[10, 0], [0, -100]]);
    // A modified arrow is the browser's.
    await key(fake.canvas!, "ArrowLeft", { altKey: true });
    await key(fake.canvas!, "ArrowLeft", { ctrlKey: true });
    await key(fake.canvas!, "ArrowLeft", { metaKey: true });
    expect(fake.pans).toHaveLength(2);

    const fits = fake.fits;
    await press("Set point here");
    expect(writes).toEqual([{ latitude: 49.8728, longitude: 8.6512 }]);
    expect(bar()).toBeNull();
    expect(pin("Home b")!.classList.contains("on")).toBe(true);
    expect(host.querySelector(".pin-card")!.textContent).toContain("Home b");
    expect(host.querySelector(".unplaced")).toBeNull();
    // The new pin does not move the view the person chose.
    expect(fake.fits).toBe(fits);

    await press("Undo");
    expect(writes.at(-1)).toEqual({ clearPoint: true });
    expect(pin("Home b")).toBeUndefined();
  });

  it("keeps placing and shows the error when the save fails", async () => {
    await startPlacing();
    failWrites = true;
    await press("Set point here");
    expect(bar()!.querySelector('[role="alert"]')!.textContent).toBe("Server is busy");
    expect(button("Set point here")!.disabled).toBe(false);
    expect(host.querySelector(".ui-toast-text")!.textContent).toBe("Could not save");
    expect(pin("Home b")).toBeUndefined();
  });

  it("ends when the map goes out of view", async () => {
    await startPlacing();
    await run(() => window.location.assign("#/compare"));
    await run(() => window.location.assign("#/map"));
    expect(bar()).toBeNull();
  });

  it("starts from the detail of a listing without a point, and switches to the map", async () => {
    await mount("#/listing/b/location");
    await press("Place on map");
    expect(window.location.hash).toBe("#/map");
    await vi.waitFor(() => expect(bar()?.textContent).toContain("Home b"), APP_WAIT);
    // The Open tab would hide its pin after saving.
    expect(host.querySelector('[role="tab"][data-state="active"]')!.textContent).toContain("Everything");
  });

  it("offers no button on a listing that has a point", async () => {
    await mount("#/listing/a/location");
    expect(button("Place on map")).toBeUndefined();
  });
});
