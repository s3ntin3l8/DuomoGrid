/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { saveLanguage } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

// jsdom has no WebGL, and the real map throws if it loads before the test moves on.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 300000,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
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
let chats: Record<string, unknown>[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** A window of `width` px. */
function width(px: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: px >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function mount() {
  window.history.replaceState(null, "", "#/ask");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const run = (work: () => void) =>
  act(async () => {
    work();
    await settle();
  });

const field = () => host.querySelector<HTMLTextAreaElement>(".composer textarea")!;
const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label);
const radios = () => [...host.querySelectorAll<HTMLInputElement>('[role="radiogroup"] input[type="radio"]')];
const select = () => host.querySelector<HTMLSelectElement>(".assistant-page select");

async function ask(text: string) {
  await run(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await run(() => field().form!.requestSubmit());
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
  chats = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body));
    if (path === "/ai/chat") {
      chats.push(JSON.parse(String(init?.body)));
      return ok({ reply: "The heating is old.", toolCalls: [] });
    }
    if (path === "/auth/session") return ok({ mode: "token" });
    if (path === "/listings") return ok([row("a"), row("b")]);
    if (path.startsWith("/listings/")) return ok({ ...row(path.split("/")[2]!.split("?")[0]!), descriptionFindings: { items: [] } });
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

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  saveLanguage("en");
  vi.unstubAllGlobals();
});

describe("the assistant's full page", () => {
  it("chooses the scope with radios beside the conversation from 1200 px", async () => {
    width(1360);
    await mount();
    expect(host.querySelector("h1")?.textContent).toBe("Ask the assistant");
    expect(select()).toBeNull();
    expect(radios().map((radio) => radio.value)).toEqual(["listing", "compare", "portfolio"]);
    await ask("First?");
    expect(chats.at(-1)).toMatchObject({ listingId: "a" });
    await run(() => radios()[1]!.click());
    expect(radios()[1]!.checked).toBe(true);
    await ask("Second?");
    expect(chats.at(-1)).toMatchObject({ listingId: null, listingIds: ["a", "b"] });
    await run(() => radios()[2]!.click());
    await ask("Third?");
    expect(chats.at(-1)).toMatchObject({ listingId: null });
    expect(chats.at(-1)).not.toHaveProperty("listingIds");
    // The model line is only on an empty conversation.
    expect(host.querySelector('a[href="#/settings/model"]')).toBeNull();
    await run(() => button("Start a new conversation")!.click());
    expect(host.querySelector('a[href="#/settings/model"]')).not.toBeNull();
    expect(host.textContent).toContain("Answers on llama3.1.");
  });

  it.each([
    [390, "Ask"],
    [880, "Ask the assistant"],
  ])("chooses the scope with a select at %i px", async (px, heading) => {
    width(px);
    await mount();
    expect(host.querySelector("h1")?.textContent).toBe(heading);
    expect(radios()).toHaveLength(0);
    await run(() => {
      select()!.value = "compare";
      select()!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await ask("Which?");
    expect(chats.at(-1)).toMatchObject({ listingId: null, listingIds: ["a", "b"] });
  });

  it("sends from the field and from a suggestion", async () => {
    width(390);
    await mount();
    await ask("How old is the roof?");
    expect(chats[0]).toMatchObject({ messages: [{ role: "user", content: "How old is the roof?" }] });
    expect(field().value).toBe("");
    await run(() => host.querySelector<HTMLButtonElement>(".composer-bulb")!.click());
    await run(() => [...document.querySelectorAll("button")].find((found) => found.textContent === "Is the price fair?")!.click());
    expect(chats[1]).toMatchObject({ messages: expect.arrayContaining([{ role: "user", content: "Is the price fair?" }]) });
  });

  it.each([390, 1360])("starts a new conversation, once there is one, at %i px", async (px) => {
    width(px);
    await mount();
    const clear = () => (px < 1200 ? host.querySelector<HTMLButtonElement>(".assistant-new") : button("Start a new conversation"));
    expect(clear()?.disabled ?? true).toBe(true);
    await ask("First?");
    await run(() => clear()!.click());
    expect(host.querySelector(".chat-log")).toBeNull();
    expect(clear()?.disabled ?? true).toBe(true);
  });

  it("is in German too", async () => {
    saveLanguage("de");
    width(1360);
    await mount();
    expect(host.querySelector("h1")?.textContent).toBe("Assistent fragen");
    expect(host.querySelector('[role="radiogroup"]')?.textContent).toContain("2 Angebote");
  });
});
