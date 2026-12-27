/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { ListingMap } from "../../web/src/Map";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// MapLibre needs WebGL. These stand-ins keep the elements, the handlers and the calls that move the view.
const fake = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown) => void>(),
  markers: [] as { element: HTMLElement }[],
  host: null as HTMLElement | null,
  panned: [] as unknown[],
  /** Where every point lands on a screen 600 px tall. */
  y: 100,
  inView: true,
}));

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  NavigationControl: class {},
  Map: class {
    constructor({ container }: { container: HTMLElement }) {
      fake.host = container;
    }
    addControl() {}
    on(name: string, handler: (event: unknown) => void) {
      fake.handlers.set(name, handler);
    }
    once() {}
    off() {}
    remove() {}
    loaded = () => true;
    project = () => ({ x: 100, y: fake.y });
    unproject = ([x, y]: number[]) => ({ lng: x, lat: y });
    getBounds = () => ({ contains: () => fake.inView });
    getContainer = () => Object.defineProperty(fake.host!, "clientHeight", { value: 600, configurable: true });
    panTo = (at: unknown) => fake.panned.push(at);
    jumpTo() {}
    fitBounds() {}
  },
  Marker: class {
    element: HTMLElement;
    at = { lng: 0, lat: 0 };
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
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

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 90,
  city: "Leipzig", state: "SN", propertyType: "apartment", latitude: 51.3, longitude: 12.3, features: [], images: [], details: [],
} as unknown as ListingInput;
const ROWS = [{ id: "a", listing, analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }) } as unknown as DeskListing];

let host: HTMLDivElement;
let root: Root;
let chosen: (string | null)[];

function show(selectedId: string | null) {
  act(() =>
    root.render(
      <ListingMap rows={ROWS} selectedId={selectedId} onSelect={(id) => chosen.push(id)} onMove={() => {}}>
        <div className="over">card</div>
      </ListingMap>,
    ),
  );
}

const pin = () => fake.markers[0]!.element;
const mapClick = (target: Node) => fake.handlers.get("click")!({ originalEvent: { target } });
const key = (name: string, over: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...over });
  pin().dispatchEvent(event);
  return event;
};

beforeEach(() => {
  fake.handlers.clear();
  fake.markers.length = 0;
  fake.panned.length = 0;
  fake.y = 100;
  fake.inView = true;
  chosen = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("choosing on the map", () => {
  it("floats its children over the map", () => {
    show(null);
    expect(host.querySelector(".map-stage .over")).not.toBeNull();
  });

  it("chooses a clicked pin, lets go on a second click and on the bare map", () => {
    show(null);
    mapClick(pin().firstChild!);
    show("a");
    expect(pin().classList.contains("on")).toBe(true);
    mapClick(pin());
    mapClick(document.body);
    expect(chosen).toEqual(["a", null, null]);
  });

  it("chooses from the keyboard without the map counting it twice", () => {
    show(null);
    const outer = vi.fn();
    host.addEventListener("click", outer);
    pin().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(chosen).toEqual(["a"]);
    expect(outer).not.toHaveBeenCalled();
    pin().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(chosen).toEqual(["a"]);
  });

  it("ignores a held key and closes with Escape", () => {
    show(null);
    expect(key("Enter", { repeat: true }).defaultPrevented).toBe(true);
    key("Escape");
    expect(chosen).toEqual([]);
    show("a");
    key("Escape");
    expect(chosen).toEqual([null]);
  });

  it("previews a pin on hover unless it is the chosen one", () => {
    show(null);
    pin().dispatchEvent(new MouseEvent("mouseenter"));
    pin().dispatchEvent(new MouseEvent("mouseleave"));
    show("a");
    pin().dispatchEvent(new MouseEvent("mouseenter"));
  });

  it("moves the view only when the card would cover the pin or it is out of view", () => {
    show("a");
    expect(fake.panned).toHaveLength(0);
    show(null);
    fake.y = 500;
    show("a");
    show(null);
    fake.y = 100;
    fake.inView = false;
    show("a");
    expect(fake.panned).toEqual([[12.3, 51.3], [12.3, 51.3]]);
  });

  it("brings a pin the keyboard reaches into view", () => {
    show(null);
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom }) as DOMRect;
    const map = fake.host!;
    const stage = vi.spyOn(map, "getBoundingClientRect").mockReturnValue(box(0, 0, 800, 600));
    const at = vi.spyOn(pin(), "getBoundingClientRect");
    // jsdom does not tell a keyboard focus from a pointer one.
    const visible = vi.spyOn(pin(), "matches").mockReturnValue(false);
    const focus = () => pin().dispatchEvent(new FocusEvent("focus"));

    at.mockReturnValue(box(100, 700, 130, 740));
    focus();
    expect(fake.panned).toEqual([]);

    visible.mockReturnValue(true);
    at.mockReturnValue(box(100, 100, 130, 140));
    focus();
    expect(fake.panned).toEqual([]);

    for (const off of [box(100, -10, 130, 30), box(100, 580, 130, 620), box(-10, 100, 20, 140), box(790, 100, 820, 140)]) {
      at.mockReturnValue(off);
      focus();
    }
    expect(fake.panned).toHaveLength(4);
    stage.mockRestore();
  });
});

describe("modified arrows on a pin", () => {
  it.each(["altKey", "ctrlKey", "metaKey"])("leaves an arrow with %s to the browser", (modifier) => {
    const moved: unknown[] = [];
    act(() => root.render(<ListingMap rows={ROWS} selectedId={null} onSelect={() => {}} onMove={(...args) => moved.push(args)} />));
    const at = () => (fake.markers[0] as unknown as { getLngLat: () => unknown }).getLngLat();
    const before = at();
    const event = key("ArrowLeft", { [modifier]: true });
    pin().dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true, [modifier]: true }));
    expect(event.defaultPrevented).toBe(false);
    expect(at()).toEqual(before);
    expect(moved).toEqual([]);
  });
});
