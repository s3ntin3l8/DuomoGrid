/**
 * @vitest-environment jsdom
 *
 * The "Try again" of each part that loads by itself.
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { ChatPanel } from "../../web/src/Chat";
import { Gallery } from "../../web/src/Gallery";
import { LazyMap } from "../../web/src/LazyMap";
import { Upcoming } from "../../web/src/Upcoming";
import { resetReachability } from "../../web/src/reachability";
import type { DeskListing } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const drawn = vi.hoisted(() => ({ fail: false }));

// The first map that is drawn can be made to fail, and a click on it stands for dragging its pin.
vi.mock("../../web/src/Map", () => ({
  ListingMap: ({ onMove }: { onMove: (id: string, latitude: number, longitude: number) => void }) => {
    if (drawn.fail) throw new Error("cannot draw");
    return <div className="fake-map" onClick={() => onMove("a", 50, 9)} />;
  },
}));

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000,
  livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
  latitude: 49.87, longitude: 8.65, description: null,
} as unknown as ListingInput;

const row = {
  id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
  cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
  rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [], events: [], comments: [],
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
};
const full = { ...row, descriptionFindings: { source: "regex", items: [], filledFields: [] } };

let host: HTMLDivElement;
let root: Root;
/** Paths that answer with a server error. */
let broken: Set<string>;
let asked: string[];
let detail: unknown;
let rows: unknown[];

const run = (step: () => void, ms = 200) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

async function render(node: ReactNode) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(node));
  await run(() => {});
}

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  await render(<App />);
}

const card = (title: string) => [...host.querySelectorAll(".load-failed")].find((found) => found.textContent!.includes(title));
const tryAgain = (title: string) => run(() => card(title)!.querySelector("button")!.click());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  drawn.fail = false;
  broken = new Set();
  asked = [];
  detail = full;
  rows = [row];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    asked.push(path);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (broken.has(path.split("?")[0]!)) return reply({ error: "boom" }, 500);
    const answers: Record<string, unknown> = {
      "/auth/session": { mode: "token" },
      "/listings": rows,
      "/listings/a": detail,
      "/assumptions": { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null, energy: {} } },
      "/events": [],
      "/events/feed": { enabled: false },
      "/people": { people: [], me: null },
      "/places": { places: [] },
      "/assumptions/sets": [],
      "/rent-indexes": [],
      "/ai/chat": { reply: "Yes.", toolCalls: [] },
      "/ai/models": { models: [] },
      "/ai/settings": { configured: false, provider: "openai", baseUrl: "", model: "", hasApiKey: false },
    };
    if (path === "/events/feed" && init?.method === "POST") return reply({ path: "/calendar/abc.ics" });
    return reply(answers[path.split("?")[0]!] ?? {});
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetReachability();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a settings card that did not load", () => {
  it("reads the calendar feed again", async () => {
    broken.add("/events/feed");
    await mount("#/settings");
    broken.clear();
    await tryAgain("Could not read the calendar feed");
    expect(host.textContent).toContain("Calendar feed is off");
  });

  it.each([
    ["/people", "People"],
    ["/places", "Places"],
    ["/ai/settings", "Language model"],
  ])("reads %s again", async (path, name) => {
    broken.add(path);
    await mount("#/settings");
    expect(card(name)).toBeDefined();
    broken.clear();
    await tryAgain(name);
    expect(card(name)).toBeUndefined();
  });
});

describe("the assistant and the upcoming list", () => {
  it.each([
    ["#/ask", "/ai/settings", "Assistant"],
    ["#/upcoming", "/events", "did not load"],
  ])("%s asks again", async (hash, path, title) => {
    broken.add(path);
    await mount(hash);
    broken.clear();
    const before = asked.filter((found) => found.startsWith(path)).length;
    await tryAgain(title);
    expect(asked.filter((found) => found.startsWith(path)).length).toBeGreaterThan(before);
    expect(card(title)).toBeUndefined();
  });
});

describe("the listing page", () => {
  it("asks for the details again", async () => {
    broken.add("/listings/a");
    await mount("#/listing/a");
    const title = card("")!.querySelector("strong")!.textContent!;
    broken.clear();
    await tryAgain(title);
    expect(card(title)).toBeUndefined();
  });

  it("starts the places and travel times lookups again", async () => {
    detail = { ...full, nearby: { status: "failed", categories: null, fetchedAt: null }, travelTimes: { status: "failed", places: [] } };
    await mount("#/listing/a/location");
    const before = () => asked.filter((path) => path === "/listings/a?retry=lookups").length;
    await tryAgain("Travel times could not be read");
    expect(before()).toBe(1);
    await tryAgain("Could not look up the places");
    expect(before()).toBe(2);
  });

  it("starts the lookup again for places that could not be refreshed", async () => {
    detail = { ...full, nearby: { status: "failed", categories: [], fetchedAt: "2026-01-01T00:00:00Z" } };
    await mount("#/listing/a/location");
    await tryAgain("Could not refresh");
    expect(asked).toContain("/listings/a?retry=lookups");
  });
});

describe("other parts of the desk", () => {
  it("keeps the other rows when the lookups are read again", async () => {
    rows = [row, { ...row, id: "b" }];
    detail = { ...full, travelTimes: { status: "failed", places: [] } };
    await mount("#/listing/a/location");
    await tryAgain("Travel times could not be read");
    expect(asked).toContain("/listings/a?retry=lookups");
  });

  it("asks again for a land value whose read failed, with the details already there", async () => {
    rows = [{ ...full, bodenrichtwert: { status: "unknown" } }];
    broken.add("/listings/a");
    await mount("#/listing/a/location");
    await tryAgain("The land value could not be loaded");
    expect(asked).toContain("/listings/a?retry=lookups");
  });

  it("saves a pin that was dragged on the listing's own map", async () => {
    const written: string[] = [];
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (init?.method === "PATCH") written.push(String(init.body));
      return answered(path, init);
    });
    await mount("#/listing/a/location");
    await run(() => host.querySelector<HTMLDivElement>(".fake-map")!.click(), 1000);
    expect(written.join()).toContain('"latitude":50');
  });

  it("opens a listing when its row is pressed on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    await mount("#/");
    await run(() => host.querySelector<HTMLElement>(".sl-title")!.parentElement!.click());
    expect(window.location.hash).toBe("#/listing/a");
  });

  it("turns the calendar feed on", async () => {
    await mount("#/settings");
    const create = [...host.querySelectorAll("button")].find((button) => button.textContent === "Create the address")!;
    await run(() => create.click());
    expect(host.textContent).toContain("Calendar feed is on");
  });

  it("keeps the events on screen beside the box for a later read that failed", async () => {
    const onRetry = vi.fn();
    await render(<Upcoming events={[]} failed onRetry={onRetry} />);
    await tryAgain("did not load");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("draws the comparison's frame while it loads, wide: %s", async (wide) => {
    vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => (path === "/listings" ? new Promise<Response>(() => {}) : answered(path, init)));
    await mount("#/compare");
    expect(host.querySelector(".cmp-group")).not.toBeNull();
  });
});

describe("the map on a phone", () => {
  it("says itself that the listings did not load, and tries again", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    broken.add("/listings");
    await mount("#/map");
    broken.clear();
    await tryAgain("The listings did not load");
    expect(host.querySelector(".fake-map")).not.toBeNull();
  });
});

describe("market figures", () => {
  it("say that reading them again failed, and try once more", async () => {
    broken.add("/assumptions/refresh");
    await mount("#/assumptions");
    const section = [...host.querySelectorAll<HTMLButtonElement>(".ui-disclosure-head")].find((head) => head.textContent!.includes("Market today"))!;
    await run(() => section.click());
    const again = [...host.querySelectorAll("button")].find((button) => button.textContent === "Read the market again")!;
    await run(() => again.click());
    expect(host.querySelector(".load-failed")).not.toBeNull();
    broken.clear();
    await run(() => host.querySelector<HTMLButtonElement>(".load-failed button")!.click());
    expect(host.querySelector(".load-failed")).toBeNull();
  });
});

describe("a chat question that failed", () => {
  it("is asked again", async () => {
    broken.add("/ai/chat");
    await render(<ChatPanel token="t" active={null} aiConfigured onOpenAiSettings={vi.fn()} />);
    await run(() => host.querySelector<HTMLButtonElement>(".assistant-starter")!.click());
    broken.clear();
    await tryAgain("Chat request failed");
    expect(asked.filter((path) => path === "/ai/chat")).toHaveLength(2);
    expect(card("Chat request failed")).toBeUndefined();
  });
});

describe("a picture that neither address gave", () => {
  it("is loaded again from the box under the cover", async () => {
    const url = "https://pictures.immobilienscout24.de/a.jpg";
    const gallery = { ...full, listing: { ...listing, images: [{ url, copyPath: null, kind: "photo", caption: null }] } } as unknown as DeskListing;
    await render(<Gallery row={gallery} part="cover" />);
    await run(() => void host.querySelector("img")!.dispatchEvent(new Event("error")));
    expect(host.querySelector("img")).toBeNull();
    await tryAgain("Image no longer available");
    expect(host.querySelector("img")?.getAttribute("src")).toBe(url);
  });
});

describe("a map that cannot start", () => {
  it("is loaded anew on Try again", async () => {
    drawn.fail = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await render(<LazyMap rows={[]} selectedId={null} onSelect={vi.fn()} onMove={vi.fn()} />);
    drawn.fail = false;
    await tryAgain("The map did not load");
    expect(host.querySelector(".fake-map")).not.toBeNull();
  });
});
