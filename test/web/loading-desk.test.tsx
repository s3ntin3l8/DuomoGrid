/**
 * @vitest-environment jsdom
 *
 * Every screen while its data is on the way, and after it failed to come.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { resetReachability } from "../../web/src/reachability";
import { Market } from "../../web/src/assumptions/Market";
import { ChatPanel } from "../../web/src/Chat";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The map's code does not load.
vi.mock("../../web/src/Map", () => {
  throw new Error("chunk failed");
});

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000,
  livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
  latitude: null, longitude: null, description: null,
} as unknown as ListingInput;

const row = (id: string) => ({
  id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing: { ...listing, title: `Home ${id}` },
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
  cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
  rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [], events: [], comments: [],
  descriptionFindings: { source: "regex", items: [], filledFields: [] },
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
});
const ROWS = [row("a"), row("b")];

let host: HTMLDivElement;
let root: Root;
let answer: "pending" | "fail" | "ok";

const run = (step: () => void, ms = 200) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
  // The placeholders are due 150 ms after the request starts, which is after the first render.
  await run(() => {});
}

const card = (title: string) => [...host.querySelectorAll(".load-failed")].find((found) => found.textContent!.includes(title));
const tryAgain = (title: string) => run(() => card(title)!.querySelector("button")!.click());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
  answer = "pending";
  vi.stubGlobal("fetch", async (path: string) => {
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === "/listings" || path === "/assumptions") {
      if (answer === "pending") return new Promise<Response>(() => {});
      if (answer === "fail") return reply({ error: "boom" }, 500);
    }
    if (path === "/listings") return reply(ROWS);
    if (path.startsWith("/listings/")) return reply(ROWS.find((item) => path === `/listings/${item.id}`) ?? {});
    if (path === "/assumptions") {
      return reply({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null, energy: {} } });
    }
    return reply(path === "/auth/session" ? { mode: "token" } : path === "/events" ? [] : {});
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetReachability();
  vi.unstubAllGlobals();
});

const SCREENS = [
  { name: "shortlist", hash: "#/", title: "The listings did not load", frame: '[role="tablist"]', data: "Home a" },
  { name: "listing", hash: "#/listing/a", title: "The listing did not load", frame: ".sk-tabs", data: "Home a" },
  { name: "compare", hash: "#/compare", title: "The comparison did not load", frame: ".cmp-group", data: "Home b" },
  { name: "assumptions", hash: "#/assumptions", title: "The assumptions did not load", frame: ".ui-disclosure-head", data: "Your money" },
];

describe.each(SCREENS)("the $name screen", ({ hash, title, frame, data }) => {
  it("has its frame and placeholders while the request is pending", async () => {
    await mount(hash);
    expect(host.querySelector(".desk-nav")).not.toBeNull();
    expect(host.querySelector(frame)).not.toBeNull();
    expect(host.querySelector(".skeleton")).not.toBeNull();
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("shows the failed card, and Try again leads to the data", async () => {
    answer = "fail";
    await mount(hash);
    expect(host.querySelector(".desk-nav")).not.toBeNull();
    expect(card(title)).toBeDefined();
    answer = "ok";
    await tryAgain(title);
    expect(card(title)).toBeUndefined();
    expect(host.querySelector("main")!.textContent).toContain(data);
  });
});

describe("the map's code failing to load", () => {
  it("leaves the tabs working and shows its own retry in the map box", async () => {
    answer = "ok";
    ROWS[0]!.listing = { ...ROWS[0]!.listing, latitude: 49.87, longitude: 8.65 } as ListingInput;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await mount("#/listing/a/location");
    const failed = () => card("The map did not load");
    expect(failed()?.querySelector("button")?.textContent).toBe("Try again");
    await run(() => {
      const tab = [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((found) => found.textContent === "Overview")!;
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(host.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe("Overview");
    quiet.mockRestore();
  });
});

describe("the land value failing to load", () => {
  it("asks for the lookup to be started over on Try again", async () => {
    answer = "ok";
    const unknown = { ...row("a"), bodenrichtwert: { status: "unknown" } };
    const paths: string[] = [];
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", async (path: string) => {
      if (path === "/listings") return new Response(JSON.stringify([unknown]));
      if (!path.startsWith("/listings/a")) return answered(path);
      paths.push(path);
      return new Response(JSON.stringify(unknown));
    });
    await mount("#/listing/a/location");
    await tryAgain("The land value could not be loaded");
    expect(paths.at(-1)).toBe("/listings/a?retry=lookups");
  });
});

describe("a waiting button", () => {
  it("is disabled, busy and unchanged in text while its request is on the way", async () => {
    // From 1200 px the suggestions stay beside the conversation.
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await run(() => root.render(<ChatPanel token="t" active={null} aiConfigured onOpenAiSettings={vi.fn()} />), 0);
    const chip = host.querySelector<HTMLButtonElement>(".assistant-starter")!;
    const send = host.querySelector<HTMLButtonElement>(".composer-send")!;
    // jsdom lays nothing out: an unchanged text is what keeps the width, and `ui.css` draws the spinner over it.
    const text = chip.textContent;
    await run(() => chip.click(), 0);
    expect(chip.disabled).toBe(true);
    expect(chip.getAttribute("aria-busy")).toBe("true");
    expect(chip.textContent).toBe(text);
    // Only the pressed button shows that it waits.
    expect(send.getAttribute("aria-label")).toBe("Stop");
    expect(send.disabled).toBe(false);
    expect(send.getAttribute("aria-busy")).toBeNull();
  });
});

describe("market figures that could not be read", () => {
  it("say so in their own box, with a way to read them again", async () => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    const onRefresh = vi.fn();
    const market = { rates: null, energy: null, oil: null, note: "The market data is not available right now." };
    await run(() => root.render(<Market form={{ draft: DEFAULT_ASSUMPTIONS, suggestions: { constructionCostIndex: null } } as never} onClearIndex={vi.fn()} market={market as never} refreshing={false} failure={null} onRefresh={onRefresh} />), 0);
    const box = card("not available right now")!;
    await run(() => box.querySelector("button")!.click(), 0);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
