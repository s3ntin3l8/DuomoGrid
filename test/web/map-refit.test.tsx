/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { ListingMap } from "../../web/src/Map";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fake = vi.hoisted(() => ({ fits: 0, loaded: true, bounds: 0, pending: [] as (() => void)[], handlers: new Map<string, (event: unknown) => void>() }));

/** jsdom has no WebGL, so the map is a stand-in that counts the fits. */
vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  NavigationControl: class {},
  Map: class {
    addControl() {}
    on(name: string, handler: (event: unknown) => void) {
      fake.handlers.set(name, handler);
    }
    once(_name: string, handler: () => void) {
      fake.pending.push(handler);
    }
    off() {}
    remove() {}
    resize() {}
    loaded = () => fake.loaded;
    project = () => ({ x: 0, y: 0 });
    jumpTo() {
      fake.fits += 1;
    }
    fitBounds() {
      fake.bounds += 1;
    }
  },
  Marker: class {
    element: HTMLElement;
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
    }
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
    getElement = () => this.element;
    setOffset() {}
    on() {}
    remove() {}
  },
  LngLatBounds: class {
    extend() {}
  },
}));

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 90,
  city: "Leipzig", state: "SN", propertyType: "apartment", latitude: 51.3, longitude: 12.3, features: [], images: [], details: [],
} as unknown as ListingInput;
const ROWS = [{ id: "a", listing, analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }) } as unknown as DeskListing];

afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(fake, { fits: 0, loaded: true, bounds: 0, pending: [] });
});

describe("a map whose box changes size", () => {
  it("fits the listings again until the person moves it", () => {
    let resized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<ListingMap rows={ROWS} selectedId={null} onSelect={() => {}} onMove={() => {}} />));
    expect(fake.fits).toBe(1);
    expect(host.querySelector<HTMLElement>(".map-canvas")!.dataset.synced).toBe("true");

    resized();
    expect(fake.fits).toBe(2);

    // A move the desk or the map makes itself carries no event of the person's.
    fake.handlers.get("movestart")!({});
    resized();
    expect(fake.fits).toBe(3);

    fake.handlers.get("movestart")!({ originalEvent: new Event("wheel") });
    resized();
    expect(fake.fits).toBe(3);
    act(() => root.unmount());
  });
});

describe("a map whose pins are all gone", () => {
  it("does not fit them again when its box changes size, until they are back", () => {
    let resized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const host = document.createElement("div");
    const root = createRoot(host);
    const show = (rows: DeskListing[]) => act(() => root.render(<ListingMap rows={rows} selectedId={null} onSelect={() => {}} onMove={() => {}} />));
    show(ROWS);
    show([]);
    resized();
    expect(fake.fits).toBe(1);

    show(ROWS);
    resized();
    expect(fake.fits).toBe(2);
    act(() => root.unmount());
  });
});

describe("a map that is not loaded yet", () => {
  it("says the pins are on it only once they are, and fits several of them together", () => {
    fake.loaded = false;
    const rows = [ROWS[0]!, { ...ROWS[0]!, id: "b", listing: { ...listing, longitude: 12.4 } }];
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<ListingMap rows={rows} selectedId={null} onSelect={() => {}} onMove={() => {}} />));
    const canvas = host.querySelector<HTMLElement>(".map-canvas")!;
    expect(canvas.dataset.synced).toBeUndefined();
    expect(fake.bounds).toBe(0);

    act(() => fake.pending.forEach((load) => load()));
    expect(canvas.dataset.synced).toBe("true");
    expect(fake.bounds).toBe(1);
    act(() => root.unmount());
  });
});
