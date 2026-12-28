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

type Pending = { body: { messages: { content: string }[]; listingId: string | null }; signal: AbortSignal; answer: (reply: string) => void };

let host: HTMLDivElement;
let root: Root;
let pending: Pending[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (work: () => void) =>
  act(async () => {
    work();
    await settle();
  });

/** A window of `px` with a mouse, or a touch screen. */
function device(px: number, pointer: "fine" | "coarse") {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: fine)" ? pointer === "fine" : px >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function mount(hash = "#/ask") {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

const field = () => document.querySelector<HTMLTextAreaElement>(".composer textarea")!;
const send = () => document.querySelector<HTMLButtonElement>(".composer-send")!;
const lines = () => [...document.querySelectorAll<HTMLButtonElement>(".chat-empty .chat-suggestion")];
const bulb = () => document.querySelector<HTMLButtonElement>(".composer-bulb");
const questions = () => [...document.querySelectorAll(".chat-bubble.user .prose")].map((node) => node.textContent);

const type = (text: string) =>
  run(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });

/** Presses Enter and says whether the desk kept the field from starting a new line. */
async function enter(init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init });
  await run(() => void field().dispatchEvent(event));
  return event.defaultPrevented;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  pending = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const ok = (body: unknown) => new Response(JSON.stringify(body));
    if (path === "/ai/chat") {
      // It answers whatever happens to the signal, as an answer already on the wire would.
      return new Promise<Response>((resolve) => {
        pending.push({ body: JSON.parse(String(init?.body)), signal: init!.signal!, answer: (reply) => resolve(ok({ reply, toolCalls: [] })) });
      });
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
  vi.unstubAllGlobals();
});

describe.each(["#/ask", "#/listing/a?ask=1"])("Enter in the field on %s", (hash) => {
  it("sends with a fine pointer, but not with Shift or while composing", async () => {
    device(390, "fine");
    await mount(hash);
    await type("How old is the roof?");
    expect(await enter({ shiftKey: true })).toBe(false);
    expect(await enter({ isComposing: true })).toBe(false);
    expect(await enter({ keyCode: 229 })).toBe(false);
    expect(pending).toHaveLength(0);
    expect(await enter()).toBe(true);
    expect(pending.map((call) => call.body.messages.at(-1)!.content)).toEqual(["How old is the roof?"]);
    expect(field().value).toBe("");
  });

  it("starts a new line on a touch device", async () => {
    device(390, "coarse");
    await mount(hash);
    await type("How old is the roof?");
    expect(await enter()).toBe(false);
    expect(pending).toHaveLength(0);
    await run(() => send().click());
    expect(pending).toHaveLength(1);
  });
});

describe("the suggestions", () => {
  it.each(["#/ask", "#/listing/a?ask=1"])("are lines on an empty conversation and behind the button later (%s)", async (hash) => {
    device(880, "fine");
    await mount(hash);
    expect(bulb()).toBeNull();
    expect(document.body.textContent).toContain("What would you like to know?");
    await run(() => lines()[0]!.click());
    expect(pending).toHaveLength(1);
    expect(lines()).toHaveLength(0);
    await run(() => pending[0]!.answer("Yes."));
    await run(() => bulb()!.click());
    const offered = [...document.querySelectorAll<HTMLButtonElement>(".composer-suggestions button")];
    expect(offered.length).toBeGreaterThan(1);
    await run(() => offered[1]!.click());
    expect(pending[1]!.body.messages.at(-1)!.content).toBe(offered[1]!.textContent);
    expect(document.querySelector(".composer-suggestions")).toBeNull();
  });

  it("are not repeated beside the column from 1200 px, which has the scope too", async () => {
    device(1360, "fine");
    await mount();
    expect(lines()).toHaveLength(0);
    expect(document.querySelector(".composer select")).toBeNull();
    await type("First?");
    await run(() => send().click());
    expect(bulb()).toBeNull();
  });
});

it.each(["#/ask", "#/listing/a?ask=1"])("sends the scope chosen in the composer (%s)", async (hash) => {
  device(390, "fine");
  sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
  await mount(hash);
  const select = document.querySelector<HTMLSelectElement>(".composer select")!;
  await run(() => {
    select.value = "portfolio";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await type("Which?");
  await enter();
  expect(pending[0]!.body.listingId).toBeNull();
  expect(pending[0]!.body).not.toHaveProperty("listingIds");
});

describe.each(["#/ask", "#/listing/a?ask=1"])("stopping an answer on %s", (hash) => {
  it("restores the question without an error, drops the late answer and takes a new one", async () => {
    device(880, "fine");
    await mount(hash);
    await type("First?");
    expect(send().disabled).toBe(false);
    await enter();
    expect(document.querySelector('.composer')!.closest(".assistant-page, .ask-panel")!.querySelector('p[role="status"]')?.textContent).toBe("Working it out…");
    expect(document.querySelector(".chat-waiting")?.getAttribute("aria-hidden")).toBe("true");
    expect(send().getAttribute("aria-label")).toBe("Stop");
    await run(() => send().click());
    expect(pending[0]!.signal.aborted).toBe(true);
    expect(field().value).toBe("First?");
    expect(questions()).toEqual([]);
    await run(() => pending[0]!.answer("Late."));
    expect(document.body.textContent).not.toContain("Late.");
    expect(document.body.textContent).not.toContain("failed");
    expect(document.body.textContent).not.toContain("cannot be reached");
    expect(pending).toHaveLength(1);
    await run(() => send().click());
    await run(() => pending[1]!.answer("**Yes.**"));
    expect(questions()).toEqual(["First?"]);
    expect(document.querySelector(".chat-bubble.assistant strong")?.textContent).toBe("Yes.");
  });

  it("keeps what was typed meanwhile", async () => {
    device(880, "fine");
    await mount(hash);
    await type("First?");
    await enter();
    await type("Something else");
    await run(() => send().click());
    expect(field().value).toBe("Something else");
  });
});

it("hides the navigation while the keyboard is open, until the height is back", async () => {
  device(390, "coarse");
  const full = window.innerHeight;
  const view = Object.assign(new EventTarget(), { height: full, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", view);
  await mount();
  const page = () => document.querySelector<HTMLElement>(".assistant-page")!;
  const resize = (height: number) =>
    run(() => {
      view.height = height;
      view.dispatchEvent(new Event("resize"));
    });
  await run(() => field().focus());
  await resize(full - 300);
  expect(page().hasAttribute("data-keyboard")).toBe(true);
  expect(page().style.getPropertyValue("--ask-keyboard")).toBe("300px");
  // A press on Send takes the focus before the keyboard is gone.
  await run(() => field().blur());
  await resize(full - 299);
  expect(page().hasAttribute("data-keyboard")).toBe(true);
  await resize(full);
  expect(page().hasAttribute("data-keyboard")).toBe(false);
});
