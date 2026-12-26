/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

// jsdom has no WebGL, and the real map throws if it loads before the test moves on.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The pictures come with the list already, so the viewer and the panel mount in one go. */
const images = [1, 2, 3].map((n) => ({ url: `https://img.example/${n}.jpg`, copyPath: null, caption: null, kind: "photo" }));

function row() {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 300000,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images, details: [],
  } as unknown as ListingInput;
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

let host: HTMLDivElement;
let root: Root;

/** jsdom traverses a task later, and one traversal may lead to another. */
const rest = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
const run = async (change: () => void) => {
  await act(async () => change());
  await rest();
  await rest();
};
const back = () => run(() => window.history.back());
const escape = () => run(() => void document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

const panel = () => document.querySelector(".ask-panel");
const viewer = () => document.querySelector(".viewer");
/** Of two layers with one z-index, the later one is on top. */
const viewerOnTop = () => Boolean(panel()!.compareDocumentPosition(viewer()!) & Node.DOCUMENT_POSITION_FOLLOWING);

async function mount(hash: string) {
  window.history.pushState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

/** A window of 1200 px or more when `wide`. */
function width(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: wide && query.includes("min-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("fetch", async (path: string) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body));
    if (path === "/auth/session") return ok({ mode: "token" });
    if (path === "/listings") return ok([row()]);
    if (path.startsWith("/listings/")) return ok({ ...row(), descriptionFindings: { items: [] } });
    if (path === "/assumptions") {
      return ok({
        assumptions: DEFAULT_ASSUMPTIONS, states: [],
        market: { rates: null, energy: null, oil: null, note: null },
        suggestions: { interest: null, notary: null, register: null, commission: null },
      });
    }
    if (path === "/ai/settings") return ok({ configured: true, provider: "openai", model: "llama3.1" });
    if (path === "/people") return ok({ people: [], me: "x" });
    if (path === "/places") return ok({ places: [] });
    return ok([]);
  });
});

afterEach(async () => {
  await run(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe.each([
  ["at desktop width", true],
  ["below 1200 px", false],
])("a link that names the viewer and the assistant, %s", (_name, wide) => {
  beforeEach(async () => {
    width(wide);
    await mount("#/listing/a?ask=1&photo=3");
    expect(panel()).not.toBeNull();
    expect(viewer()).not.toBeNull();
  });

  it("draws the viewer on top and closes it first on Back", async () => {
    expect(viewerOnTop()).toBe(true);
    await back();
    expect(viewer()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(window.location.hash).toBe("#/listing/a?ask=1");
    await back();
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a");
  });

  it("closes the viewer first on Escape, too", async () => {
    await escape();
    expect(viewer()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(window.location.hash).toBe("#/listing/a?ask=1");
    await escape();
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe("#/listing/a");
  });
});

it("orders them the same when the link is opened in a desk already showing the listing", async () => {
  width(true);
  await mount("#/listing/a");
  await run(() => (window.location.hash = "#/listing/a?ask=1&photo=3"));
  expect(viewerOnTop()).toBe(true);
  await back();
  expect(viewer()).toBeNull();
  expect(panel()).not.toBeNull();
  expect(window.location.hash).toBe("#/listing/a?ask=1");
  await back();
  expect(panel()).toBeNull();
  expect(window.location.hash).toBe("#/listing/a");
});

// A closed viewer stays mounted so that it can leave; the next opening still has to mount after the panel.
it("orders them the same after the viewer has been open and closed before", async () => {
  width(false);
  await mount("#/listing/a");
  await run(() => (window.location.hash = "#/listing/a?photo=1"));
  await run(() => (window.location.hash = "#/listing/a"));
  expect(viewer()).toBeNull();
  await run(() => (window.location.hash = "#/listing/a?ask=1&photo=3"));
  expect(viewerOnTop()).toBe(true);
  await back();
  expect(viewer()).toBeNull();
  expect(panel()).not.toBeNull();
  expect(window.location.hash).toBe("#/listing/a?ask=1");
});
