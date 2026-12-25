/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListingMap } from "../../web/src/Map";
import { t } from "../../web/src/i18n";

const seen = vi.hoisted(() => ({ click: null as null | ((event: unknown) => void), resized: 0 }));

/** jsdom has no WebGL, so the map is a stand-in that keeps the click handler. */
vi.mock("maplibre-gl", () => {
  class FakeMap {
    addControl() {}
    on(name: string, handler: (event: unknown) => void) {
      if (name === "click") seen.click = handler;
    }
    once() {}
    off(name: string) {
      if (name === "click") seen.click = null;
    }
    loaded() {
      return true;
    }
    resize() {
      seen.resized += 1;
    }
    getCenter() {
      return { lat: 50, lng: 9 };
    }
    remove() {}
  }
  return { setWorkerUrl: () => {}, Map: FakeMap, NavigationControl: class {} };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

describe("a map in placing mode", () => {
  it("names a point by a click or by its centre, and follows its box", async () => {
    let observe = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          observe = callback;
        }
        observe() {
          observe();
        }
        disconnect = disconnect;
      },
    );
    const onPlace = vi.fn();
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<ListingMap single rows={[]} onOpen={vi.fn()} onMove={vi.fn()} onPlace={onPlace} />));
    expect(seen.resized).toBe(1);
    expect(host.textContent).toContain(t("location.placeHint"));

    seen.click?.({ lngLat: { lat: 49.87, lng: 8.65 } });
    expect(onPlace).toHaveBeenLastCalledWith(49.87, 8.65);
    act(() => host.querySelector("button")?.click());
    expect(onPlace).toHaveBeenLastCalledWith(50, 9);

    act(() => root.unmount());
    expect(disconnect).toHaveBeenCalled();
    expect(seen.click).toBeNull();
  });
});
