/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { closeInAddress } from "../../web/src/ui/backToClose";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pictures = (kind: "photo" | "floorplan", count: number) =>
  Array.from({ length: count }, (_, index) => ({ kind, url: `https://pictures.immobilienscout24.de/${kind}-${index + 1}.jpg`, copyPath: null, caption: null }));

function row(id: string) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 300000,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], details: [],
    images: [...pictures("photo", 4), ...pictures("floorplan", 2)],
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = async (change: () => void) => {
  await act(async () => {
    change();
    await settle();
  });
  // One traversal may lead to another.
  await act(settle);
};

async function mount(hash: string) {
  window.history.pushState(null, "", "#/");
  window.history.pushState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

const click = (element: Element | null | undefined) =>
  run(() => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).focus();
    (element as HTMLElement).click();
  });
const back = () => run(() => window.history.back());
const escape = () => run(() => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

const viewer = () => document.querySelector(".viewer");
const position = () => document.querySelector(".viewer-position")?.textContent;
const panel = () => document.querySelector(".ask-panel");
const cover = () => host.querySelector(".lp-cover .shot");
const asker = () => host.querySelector(".lp-ask");
const heading = () => host.querySelector(".lp-header h2");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("fetch", async (path: string) => {
    const one = [row("a"), row("b")].find((found) => path === `/listings/${found.id}`);
    const body =
      one ??
      (path === "/auth/session"
        ? { mode: "token" }
        : path === "/listings"
          ? [row("a"), row("b")]
          : path === "/assumptions"
            ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
            : path === "/ai/settings"
              ? { configured: true, provider: "openai", model: "local", baseUrl: "", hasKey: false }
              : null);
    return new Response(JSON.stringify(body));
  });
});

afterEach(async () => {
  await run(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the viewer in the address", () => {
  it("opens on the picture a link names, and closing takes the name out without a new entry", async () => {
    await mount("#/listing/a/overview?photo=3");
    expect(position()).toBe("3 of 4");
    const length = window.history.length;
    const pushes = vi.spyOn(window.history, "pushState");
    await escape();
    expect(viewer()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a/overview");
    expect(window.history.length).toBe(length);
    expect(pushes).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(heading());
  });

  it("counts the floor plans after the photos", async () => {
    await mount("#/listing/a?photo=6");
    expect(position()).toBe("2 of 2");
  });

  it.each(["99", "0", "x", "1.5"])("opens nothing for ?photo=%s", async (value) => {
    await mount(`#/listing/a/overview?photo=${value}`);
    expect(heading()?.textContent).toBe("Home a");
    expect(viewer()).toBeNull();
  });

  it("is in the address while open, and each way of closing gives the opener the focus back", async () => {
    await mount("#/listing/a");
    const ways = [back, escape, () => click(document.querySelector('.viewer [aria-label="Close"]'))];
    for (const close of ways) {
      await click(cover());
      expect(window.location.hash).toBe("#/listing/a?photo=1");
      expect(viewer()).not.toBeNull();
      await close();
      expect(viewer()).toBeNull();
      expect(window.location.hash).toBe("#/listing/a");
      expect(document.activeElement).toBe(cover());
    }
  });
});

describe("the assistant panel in the address", () => {
  it("gives the opener the focus back after each way of closing", async () => {
    await mount("#/listing/a");
    for (const close of [back, escape, () => click(panel()?.querySelector(".ui-close"))]) {
      await click(asker());
      expect(window.location.hash).toBe("#/listing/a?ask=1");
      expect(panel()).not.toBeNull();
      await close();
      expect(panel()).toBeNull();
      expect(window.location.hash).toBe("#/listing/a");
      expect(document.activeElement).toBe(asker());
    }
  });

  it("opens from a link and closes onto the listing without a new entry", async () => {
    await mount("#/listing/a?ask=1");
    expect(panel()).not.toBeNull();
    const pushes = vi.spyOn(window.history, "pushState");
    await click(panel()?.querySelector(".ui-close"));
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a");
    expect(pushes).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(heading());
    // No entry is left that back would spend on nothing.
    await back();
    expect(window.location.hash).toBe("#/");
  });

  it("stays closed for an unknown value", async () => {
    await mount("#/listing/a?ask=yes");
    expect(panel()).toBeNull();
  });

  it("keeps a tab chosen beside it, also when back closes it", async () => {
    await mount("#/listing/a");
    await click(asker());
    const costs = [...host.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Costs");
    await run(() => costs?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
    expect(window.location.hash).toBe("#/listing/a/costs?ask=1");
    await back();
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a/costs");
  });

  it("closes when the desk goes to another route, and one back returns to the listing", async () => {
    await mount("#/listing/a");
    await click(asker());
    await run(() => (window.location.hash = "#/settings"));
    expect(panel()).toBeNull();
    expect(host.querySelector("h1, h2")?.textContent).toBe("Settings");
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    expect(panel()).toBeNull();
  });
});

describe("back and forward around the overlays", () => {
  const settings = () => [...host.querySelectorAll<HTMLAnchorElement>("a[href='#/settings']")][0];
  const forward = () => run(() => window.history.forward());

  it.each(["?ask=1", "?photo=3"])("closes an overlay a link opened and stays on the listing (%s)", async (query) => {
    await mount(`#/listing/a${query}`);
    await back();
    expect(panel() ?? viewer()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a");
  });

  it("takes an entry when it opens over an address with a value that opened nothing", async () => {
    await mount("#/listing/a?ask=yes");
    await click(asker());
    await back();
    expect(panel()).toBeNull();
    expect(window.location.hash.split("?")[0]).toBe("#/listing/a");

    await run(() => (window.location.hash = "#/listing/a?photo=99"));
    await click(cover());
    await back();
    expect(viewer()).toBeNull();
    expect(window.location.hash.split("?")[0]).toBe("#/listing/a");
  });

  it("keeps the viewer over a closed panel when the entry underneath names a picture there is not", async () => {
    await mount("#/listing/a?photo=99");
    await click(asker());
    await click(cover());
    await run(() => closeInAddress("ask"));
    expect(panel()).toBeNull();
    expect(viewer()).not.toBeNull();
    expect(window.location.hash).toBe("#/listing/a?photo=1");
    await back();
    expect(viewer()).toBeNull();
    expect(window.location.hash.split("?")[0]).toBe("#/listing/a");
    expect(host.querySelector(".lp-header")).not.toBeNull();
  });

  it("leaves nothing behind for a link followed over the panel, so forward works", async () => {
    await mount("#/listing/a");
    await click(asker());
    await click(settings());
    expect(window.location.hash).toBe("#/settings");
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    expect(panel()).toBeNull();
    await forward();
    expect(window.location.hash).toBe("#/settings");
  });

  it("goes forward past an entry that another kind of navigation left behind", async () => {
    await mount("#/listing/a");
    await click(asker());
    await run(() => (window.location.hash = "#/settings"));
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    await forward();
    expect(window.location.hash).toBe("#/settings");
    expect(panel()).toBeNull();
  });

  it("stays on an address opened while its own way back is under way", async () => {
    await mount("#/listing/a");
    await click(asker());
    await run(() => {
      (panel()?.querySelector(".ui-close") as HTMLElement).click();
      window.location.hash = "#/settings";
    });
    // jsdom drops the desk's own way back; the desk gives it a moment before it stops waiting.
    await run(() => {});
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(window.location.hash).toBe("#/settings");
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    expect(panel()).toBeNull();
  });

  it("reads a back before it has stopped waiting as the user's", async () => {
    await mount("#/listing/a");
    await click(asker());
    await run(() => {
      (panel()?.querySelector(".ui-close") as HTMLElement).click();
      window.location.hash = "#/settings";
    });
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(window.location.hash).toBe("#/listing/a");
    expect(panel()).toBeNull();
  });

  it("gives the heading the focus after a viewer that a link opened on the same page", async () => {
    await mount("#/listing/a");
    await click(cover());
    await escape();
    (asker() as HTMLElement).focus();
    await run(() => (window.location.hash = "#/listing/a?photo=2"));
    await escape();
    expect(document.activeElement).toBe(heading());
  });
});

describe("after a reload with the panel open", () => {
  it("still takes its entry back for a link", async () => {
    await mount("#/listing/a");
    await click(asker());
    await run(() => root.unmount());
    host.remove();
    vi.resetModules();
    const { App: Reloaded } = await import("../../web/src/App");
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await run(() => root.render(<Reloaded />));
    expect(panel()).not.toBeNull();
    await click(host.querySelector("a[href='#/settings']"));
    await back();
    expect(window.location.hash).toBe("#/listing/a");
    expect(panel()).toBeNull();
  });
});
