/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import type { ListingProposal } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { estimate } from "./valuation-mount";

// jsdom has no WebGL, and the real map throws if it loads before the test moves on.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

type Changes = Record<string, unknown>;

const NOTE = '<img src=x onerror="alert(1)"> page 3';

/** What the fake server holds of the one listing. */
let held: { rooms: number; yearBuilt: number | null; status: string; offer: "buy" | "rent"; landEurPerM2: number | null };
let patches: Changes[];
let chats: { messages: { content: string }[] }[];
let failPatch: boolean;
let configured: boolean;
let proposals: ListingProposal[];

function row(full: boolean) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: held.offer, priceEur: 300000,
    livingAreaM2: 100, rooms: held.rooms, yearBuilt: held.yearBuilt, city: "Darmstadt", district: null, state: "HE",
    propertyType: "house", features: [], images: [], details: [],
  } as unknown as ListingInput;
  return {
    id: "a", status: held.status, notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
    descriptionFindings: full ? { items: [] } : null,
    valuation: full ? estimate({}, held.landEurPerM2 == null ? {} : { landEurPerM2: held.landEurPerM2 }) : null,
  };
}

const field = (name: string, before: unknown, after: unknown, note = "") => ({ field: name, before, after, source: "description" as const, note });

function proposal(fields: ListingProposal["fields"], changes: Changes): ListingProposal {
  return { id: "p1", listingId: "a", title: "Home a", fields, changes };
}

const usual = () =>
  proposal(
    [field("rooms", 3, 4, NOTE), field("yearBuilt", null, 1998), field("valuation.landEurPerM2", null, 700)],
    { rooms: 4, yearBuilt: 1998, valuation: { landEurPerM2: 700 } },
  );

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const button = (label: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button, a")].find((found) => found.textContent === label);
const panel = () => document.querySelector<HTMLElement>(".ask-panel")!;
const card = () => document.querySelector<HTMLElement>(".chat-proposal")!;
const boxes = () => [...card().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
const toast = () => document.querySelector<HTMLElement>(".ui-toast");

async function ask() {
  await mount("#/listing/a");
  await click(host.querySelector(".lp-ask"));
  await click(button("Is the price fair?", panel()));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  held = { rooms: 3, yearBuilt: null, status: "open", offer: "buy", landEurPerM2: null };
  patches = [];
  chats = [];
  failPatch = false;
  configured = true;
  proposals = [usual()];
  // From 1200 px the panel stands beside the page, so the page stays usable with it open.
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width"), addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body));
    if (path === "/ai/chat") {
      chats.push(JSON.parse(String(init?.body)));
      return ok({ reply: "Here is what I found.", toolCalls: [], proposals });
    }
    if (path === "/auth/session") return ok({ mode: "token" });
    if (path === "/listings") return ok([row(false)]);
    if (path === "/listings/a" && init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as Changes;
      patches.push(body);
      if (failPatch) return new Response(JSON.stringify({ error: "The database is busy." }), { status: 500 });
      const { valuation, ...rest } = body;
      held = { ...held, ...rest, ...(valuation as object | undefined) };
      return ok(row(true));
    }
    if (path.startsWith("/listings/a")) return ok(row(true));
    if (path === "/assumptions") {
      return ok({
        assumptions: DEFAULT_ASSUMPTIONS, states: [],
        market: { rates: null, energy: null, oil: null, note: null },
        suggestions: { interest: null, notary: null, register: null, commission: null },
      });
    }
    if (path === "/ai/settings") return ok({ configured, provider: "openai", model: "llama3.1" });
    if (path === "/people") return ok({ people: [], me: "x" });
    if (path === "/places") return ok({ places: [] });
    return ok([]);
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("a proposal of the assistant", () => {
  it("shows a row per field and sends nothing before Apply", async () => {
    await ask();
    expect(card().querySelector("h3")?.textContent).toBe("Proposed changes to Home a");
    const rows = [...card().querySelectorAll("li")].map((item) => item.textContent);
    expect(rows[0]).toContain("Rooms");
    expect(rows[0]).toContain("Now: 3");
    expect(rows[0]).toContain("New: 4");
    expect(rows[1]).toContain("Now: empty");
    expect(rows[2]).toContain("Standard land value (Bodenrichtwert), € per m²");
    expect(rows[2]).toContain("from the description");
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(patches).toEqual([]);
  });

  it("sends the checked fields in one request, and Undo sends what was there before", async () => {
    await ask();
    await click(boxes()[1]);
    await click(button("Apply", card()));
    expect(patches).toEqual([{ rooms: 4, valuation: { landEurPerM2: 700 } }]);
    expect(card().textContent).toBe("Home a: 2 values saved");
    // The open listing has the new figure without a reload.
    expect(host.querySelector(".lp-header")?.textContent).toContain("4.0 rooms");
    await click(button("Undo", toast()!));
    expect(patches[1]).toEqual({ rooms: 3, valuation: { landEurPerM2: null } });
    expect(card().textContent).toBe("Home a: Undone");
  });

  it("cannot be applied with nothing checked", async () => {
    await ask();
    for (const box of boxes()) await click(box);
    expect((button("Apply", card()) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the card when the save fails, and offers Retry", async () => {
    await ask();
    failPatch = true;
    await click(button("Apply", card()));
    expect(boxes()).toHaveLength(3);
    expect(card().querySelector('[role="alert"]')?.textContent).toBe("The database is busy.");
    expect(button("Retry", toast()!)).toBeDefined();
    failPatch = false;
    await click(button("Retry", card()));
    expect(patches).toHaveLength(2);
    expect(patches[1]).toEqual(patches[0]);
    expect(card().textContent).toBe("Home a: 3 values saved");
  });

  it("retries from the toast with what is checked then", async () => {
    await ask();
    failPatch = true;
    await click(button("Apply", card()));
    failPatch = false;
    await click(boxes()[1]);
    await click(button("Retry", toast()!));
    expect(patches[1]).toEqual({ rooms: 4, valuation: { landEurPerM2: 700 } });
    expect(card().textContent).toBe("Home a: 2 values saved");
  });

  it("sends nothing on the toast's Retry once nothing is checked", async () => {
    await ask();
    failPatch = true;
    await click(button("Apply", card()));
    for (const box of boxes()) await click(box);
    await click(button("Retry", toast()!));
    expect(patches).toHaveLength(1);
    expect(boxes()).toHaveLength(3);
  });

  it("unchecks a value that has changed since it was proposed", async () => {
    proposals = [proposal([field("status", "open", "pass"), field("rooms", 3, 4)], { status: "pass", rooms: 4 })];
    await ask();
    await click(button("Visit", host.querySelector(".listing-page")!));
    patches = [];
    expect(card().textContent).toContain("Changed since the proposal, which expected: Open");
    expect(card().textContent).toContain("Now: Visit");
    expect(boxes().map((box) => box.checked)).toEqual([false, true]);
    await click(button("Apply", card()));
    expect(patches).toEqual([{ rooms: 4 }]);
  });

  it("shows a note that holds HTML as plain text", async () => {
    await ask();
    expect(card().textContent).toContain(NOTE);
    expect(card().querySelector("img")).toBeNull();
  });

  it("has native boxes and buttons with names, so the keyboard works them", async () => {
    await ask();
    expect(boxes().map((box) => box.labels?.[0]?.textContent)).toEqual(["Rooms", "Year built", "Standard land value (Bodenrichtwert), € per m²"]);
    for (const name of ["Apply", "Dismiss"]) {
      const found = button(name, card()) as HTMLButtonElement;
      expect(found.tagName).toBe("BUTTON");
      expect(document.getElementById(found.getAttribute("aria-describedby")!)?.textContent).toBe("Proposed changes to Home a");
    }
  });

  it("says that it was dismissed, survives the panel closing and goes with the conversation", async () => {
    await ask();
    await click(panel().querySelector('[aria-label="Close the assistant"]'));
    await click(host.querySelector(".lp-ask"));
    expect(boxes()).toHaveLength(3);
    await click(button("Dismiss", card()));
    expect(card().textContent).toBe("Home a: Dismissed");
    expect(patches).toEqual([]);
    await click(button("Open as a full page", panel()));
    expect(card().textContent).toBe("Home a: Dismissed");
    await click(button("Start a new conversation"));
    expect(card()).toBeNull();
  });
});

describe("filling in the value estimate", () => {
  const FILL = "Fill in the value estimate";

  it("is a starter for a listing that is for sale", async () => {
    await mount("#/listing/a");
    await click(host.querySelector(".lp-ask"));
    expect(button(FILL, panel())).toBeDefined();
  });

  it("is no starter for a rental", async () => {
    held.offer = "rent";
    await mount("#/listing/a");
    await click(host.querySelector(".lp-ask"));
    expect(button("Is the price fair?", panel())).toBeDefined();
    expect(button(FILL, panel())).toBeUndefined();
  });

  it("opens the panel from the Value tab and asks", async () => {
    await mount("#/listing/a/value");
    await click(button(FILL, host.querySelector(".estimate")!));
    expect(panel()).not.toBeNull();
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({ listingId: "a", messages: [{ role: "user", content: FILL }] });
  });

  it("is not offered while no AI model is set up", async () => {
    configured = false;
    await mount("#/listing/a/value");
    expect(host.querySelector(".estimate")).not.toBeNull();
    expect(button(FILL)).toBeUndefined();
  });
});
