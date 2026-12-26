/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListingMap } from "../../web/src/Map";

const seen = vi.hoisted(() => ({ resized: 0, broken: false }));

/** jsdom has no WebGL, so the map is a stand-in. */
vi.mock("maplibre-gl", () => {
  class FakeMap {
    constructor() {
      if (seen.broken) throw new Error("no WebGL");
    }
    addControl() {}
    on() {}
    once() {}
    off() {}
    loaded() {
      return true;
    }
    resize() {
      seen.resized += 1;
    }
    remove() {}
  }
  return { setWorkerUrl: () => {}, Map: FakeMap, NavigationControl: class {} };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

describe("one listing's own map", () => {
  it("follows its box", async () => {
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
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<ListingMap single rows={[]} selectedId={null} onSelect={vi.fn()} onMove={vi.fn()} />));
    expect(seen.resized).toBe(1);

    act(() => root.unmount());
    expect(disconnect).toHaveBeenCalled();
  });
});

describe("a map that cannot draw", () => {
  it("says so and asks to be made again", async () => {
    seen.broken = true;
    const onRetry = vi.fn();
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<ListingMap rows={[]} selectedId={null} onSelect={vi.fn()} onMove={vi.fn()} onRetry={onRetry} />));
    expect(host.textContent).toContain("no WebGL");
    act(() => host.querySelector("button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
    seen.broken = false;
    act(() => root.unmount());
  });
});
