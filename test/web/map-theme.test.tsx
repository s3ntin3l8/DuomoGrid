/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListingMap, MAP_STYLES } from "../../web/src/Map";
import { saveThemeChoice } from "../../web/src/theme";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// MapLibre needs WebGL. This stand-in records the styles it is given and what waits for the load.
const fake = vi.hoisted(() => ({
  maps: 0,
  styles: [] as string[],
  waiting: [] as (() => void)[],
}));

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  NavigationControl: class {},
  Map: class {
    constructor({ style }: { style: string }) {
      fake.maps += 1;
      fake.styles.push(style);
    }
    setStyle(style: string) {
      fake.styles.push(style);
    }
    addControl() {}
    on() {}
    off() {}
    once(name: string, handler: () => void) {
      if (name === "load") fake.waiting.push(handler);
    }
    remove() {}
    loaded = () => false;
  },
}));

let host: HTMLDivElement;
let root: Root;

const show = () => act(() => root.render(<ListingMap rows={[]} selectedId={null} onSelect={() => {}} onMove={() => {}} />));

beforeEach(() => {
  localStorage.clear();
  saveThemeChoice("light");
  fake.maps = 0;
  fake.styles = [];
  fake.waiting = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the map's theme", () => {
  it("starts in the current theme and switches the style of the same map", () => {
    saveThemeChoice("dark");
    show();
    expect(fake.styles).toEqual([MAP_STYLES.dark]);
    act(() => saveThemeChoice("light"));
    act(() => saveThemeChoice("dark"));
    expect(fake.styles).toEqual([MAP_STYLES.dark, MAP_STYLES.light, MAP_STYLES.dark]);
    expect(fake.maps).toBe(1);
  });

  it("does not wait for a second load once the map has loaded", () => {
    show();
    act(() => fake.waiting.forEach((done) => done()));
    fake.waiting = [];
    // A new style makes `loaded()` false again, and no second `load` follows.
    act(() => saveThemeChoice("dark"));
    act(() => root.render(<ListingMap rows={[]} selectedId={null} onSelect={() => {}} onMove={() => {}} />));
    expect(fake.waiting).toHaveLength(0);
  });
});
