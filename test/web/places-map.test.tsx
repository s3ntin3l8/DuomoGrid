/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { Place } from "../../web/src/api";
import { ListingMap } from "../../web/src/Map";
import { DeskPlaces } from "../../web/src/places";

/** jsdom has no WebGL, so the map is a stand-in that keeps its markers in a box of their own. */
const fake = vi.hoisted(() => ({ canvas: null as HTMLElement | null, click: null as ((event: unknown) => void) | null }));
vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  NavigationControl: class {},
  Map: class {
    constructor() {
      const box = document.createElement("div");
      fake.canvas = box.appendChild(document.createElement("canvas"));
    }
    getCanvas() {
      return fake.canvas;
    }
    addControl() {}
    on(type: string, listener: (event: unknown) => void) {
      if (type === "click") fake.click = listener;
    }
    off() {}
    once() {}
    loaded = () => false;
    remove() {}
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
      fake.canvas!.parentElement!.append(this.element);
      return this;
    }
    getElement() {
      return this.element;
    }
    remove() {
      this.element.remove();
    }
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const places: Place[] = [{ id: "a", name: "Work", latitude: 48.3, longitude: 10.9 }];

describe("the household's places on the map", () => {
  it("draws a square under the pins that cannot be focused, and takes it away again", async () => {
    const host = document.createElement("div");
    const onSelect = vi.fn();
    const root = createRoot(host);
    const show = (list: Place[]) =>
      act(async () =>
        root.render(
          <DeskPlaces.Provider value={list}>
            <ListingMap rows={[]} selectedId={null} onSelect={onSelect} onMove={() => {}} />
          </DeskPlaces.Provider>,
        ),
      );

    await show(places);
    const square = fake.canvas!.nextElementSibling as HTMLElement;
    expect(square.className).toBe("map-place");
    expect(square.getAttribute("aria-label")).toBe("Your place: Work");
    expect(square.tabIndex).toBe(-1);
    expect(host.textContent).toContain("Square: one of your places");

    // A click on the square does not close the open card; one on the bare map does.
    fake.click!({ originalEvent: { target: square } });
    expect(onSelect).not.toHaveBeenCalled();
    fake.click!({ originalEvent: { target: fake.canvas } });
    expect(onSelect).toHaveBeenCalledWith(null);

    await show([]);
    expect(square.isConnected).toBe(false);
    act(() => root.unmount());
  });
});
