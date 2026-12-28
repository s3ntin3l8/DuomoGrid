/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { APP_WAIT } from "./app-wait";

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
let configured: boolean;
let chats: Record<string, unknown>[];
let settingsDown: boolean;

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

const escape = () =>
  act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
  });

const panel = () => document.querySelector<HTMLElement>(".ask-panel");
const inPanel = (label: string) => [...(panel()?.querySelectorAll("button, a") ?? [])].find((found) => found.textContent === label);
const opener = () => host.querySelector<HTMLButtonElement>(".lp-ask");
const scope = () => panel()?.querySelector<HTMLSelectElement>(".ask-scope");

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
  configured = true;
  chats = [];
  settingsDown = false;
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
    if (path === "/ai/settings" && settingsDown) return new Response("{}", { status: 500 });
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

describe("the assistant panel", () => {
  it("asks about the listing it was opened from", async () => {
    await mount("#/listing/a");
    await click(opener());
    expect(scope()?.value).toBe("listing");
    await click(inPanel("Is the price fair?"));
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({ listingId: "a", messages: [{ role: "user", content: "Is the price fair?" }] });
    expect(chats[0]).not.toHaveProperty("listingIds");
  });

  it("takes another scope from its header", async () => {
    await mount("#/listing/a");
    await click(opener());
    await act(async () => {
      scope()!.value = "portfolio";
      scope()!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(inPanel("Is the price fair?")).toBeUndefined();
    await click(inPanel("Which open listings are missing an energy certificate or condo fee?"));
    expect(chats[0]).toMatchObject({ listingId: null });
  });

  it("keeps the conversation over a close, a reopen and the full page", async () => {
    await mount("#/listing/a");
    await click(opener());
    await click(inPanel("Is the price fair?"));
    await click(panel()?.querySelector('[aria-label="Close the assistant"]'));
    expect(panel()).toBeNull();
    await click(opener());
    expect(panel()?.textContent).toContain("The heating is old.");

    await click(inPanel("Open as a full page"));
    expect(window.location.hash).toBe("#/ask");
    expect(panel()).toBeNull();
    expect(host.textContent).toContain("The heating is old.");
  });

  it("says that no model is set up, links to the settings and sends nothing", async () => {
    configured = false;
    await mount("#/listing/a");
    await click(opener());
    expect(panel()?.querySelector('a[href="#/settings"]')).not.toBeNull();
    expect(panel()?.querySelector("form")).toBeNull();
    expect(chats).toHaveLength(0);
  });

  it("asks about the compared listings", async () => {
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    await mount("#/compare");
    await click([...host.querySelectorAll("button")].find((found) => found.textContent === "Ask the assistant"));
    expect(scope()?.value).toBe("compare");
    await click(inPanel("Which of these is the best choice?"));
    expect(chats[0]).toMatchObject({ listingId: null, listingIds: ["a", "b"] });
  });

  it.each([
    ["beside the page, without a scrim", true],
    ["over the page, with a scrim", false],
  ])("lies %s, and Escape gives the focus back", async (_name, wide) => {
    width(wide);
    await mount("#/listing/a");
    opener()!.focus();
    await click(opener());
    expect(panel()?.contains(document.activeElement)).toBe(true);
    expect(document.querySelector(".ui-scrim") === null).toBe(wide);
    expect(host.querySelector(".frame")?.hasAttribute("data-asking")).toBe(true);
    await escape();
    expect(panel()).toBeNull();
    // The focus goes back in a timer of its own, after the panel is gone.
    await vi.waitFor(() => expect(document.activeElement).toBe(opener()));
  });

  it("lifts the sheet by what the keyboard covers, but not for a pinch zoom", async () => {
    const view = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", view);
    await mount("#/listing/a");
    await click(opener());
    expect(panel()?.style.getPropertyValue("--ask-keyboard")).toBe("300px");
    await act(async () => {
      view.scale = 2;
      view.dispatchEvent(new Event("resize"));
    });
    expect(panel()?.style.getPropertyValue("--ask-keyboard")).toBe("0px");
  });

  it("closes when the desk goes to another screen", async () => {
    await mount("#/listing/a");
    await click(opener());
    await act(async () => {
      window.location.hash = "#/";
      await settle();
    });
    expect(panel()).toBeNull();
  });

  it("sends a typed question, from the button under the tabs as well", async () => {
    await mount("#/listing/a");
    await click(host.querySelector(".lp-actions button.quiet"));
    const field = panel()!.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "How old is the roof?");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      panel()!.querySelector("form")!.requestSubmit();
      await settle();
    });
    expect(chats[0]).toMatchObject({ listingId: "a", messages: [{ role: "user", content: "How old is the roof?" }] });
    expect(field.value).toBe("");
  });

  it("offers a retry when the model settings did not load", async () => {
    settingsDown = true;
    await mount("#/listing/a");
    await click(opener());
    expect(panel()?.querySelector("form")).toBeNull();
    settingsDown = false;
    await click(inPanel("Try again"));
    expect(panel()?.querySelector("form")).not.toBeNull();
  });

  it("stays open when the page beside it is used", async () => {
    width(true);
    await mount("#/listing/a");
    await click(opener());
    await act(async () => {
      opener()!.focus();
      await settle();
    });
    expect(panel()).not.toBeNull();
  });

  it("changes the scope on the full page too", async () => {
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    await mount("#/listing/a");
    await click(opener());
    await click(inPanel("Open as a full page"));
    const select = () => host.querySelector<HTMLSelectElement>(".assistant-page .ask-scope")!;
    for (const value of ["compare", "portfolio"]) {
      await act(async () => {
        select().value = value;
        select().dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(select().value).toBe(value);
    }
  });
});

describe("the navigation's ask entry", () => {
  const entry = () => host.querySelector<HTMLAnchorElement>('nav a[href="#/ask"]');
  const press = (init: MouseEventInit = {}) =>
    act(async () => {
      entry()!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
      await settle();
    });
  const question = () => panel()?.querySelector<HTMLTextAreaElement>(".composer textarea");

  it("opens the panel over the shortlist, and closes it at a second press", async () => {
    width(true);
    await mount("#/");
    const shortlist = host.querySelector(".sl");
    await press();
    expect(panel()).not.toBeNull();
    expect(window.location.hash).toBe("#/?ask=1");
    expect(host.querySelector(".sl")).toBe(shortlist);
    expect(scope()?.value).toBe("portfolio");
    await press();
    expect(panel()).toBeNull();
    expect(window.location.hash).toBe("#/");
  });

  it("is closed by Back", async () => {
    width(true);
    await mount("#/");
    await press();
    await act(async () => {
      window.history.back();
      await settle();
    });
    await vi.waitFor(() => expect(panel()).toBeNull(), APP_WAIT);
    expect(window.location.hash).toBe("#/");
  });

  it.each(["ctrlKey", "metaKey", "shiftKey"])("leaves a click with %s to the link", async (key) => {
    width(true);
    await mount("#/");
    // jsdom would follow the link; what matters is that the desk let the click through.
    const passed = vi.fn((event: Event) => {
      const left = !event.defaultPrevented;
      event.preventDefault();
      return left;
    });
    window.addEventListener("click", passed, { once: true });
    await press({ [key]: true });
    expect(passed).toHaveReturnedWith(true);
    expect(panel()).toBeNull();
  });

  it("asks about the listing on screen", async () => {
    width(true);
    await mount("#/listing/a");
    await press();
    expect(scope()?.value).toBe("listing");
    await click(inPanel("Is the price fair?"));
    expect(chats[0]).toMatchObject({ listingId: "a" });
  });

  it("asks about the compared listings", async () => {
    width(true);
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    await mount("#/compare");
    await press();
    expect(scope()?.value).toBe("compare");
    expect(question()).not.toBeNull();
  });

  it.each(["#/settings", "#/assumptions", "#/upcoming", "#/map", "#/compare"])("asks about all saved listings on %s", async (address) => {
    width(true);
    await mount(address);
    await press();
    expect(window.location.hash).toBe(`${address}?ask=1`);
    expect(scope()?.value).toBe("portfolio");
  });

  it("goes to the full page on a phone", async () => {
    width(false);
    await mount("#/");
    await press();
    await act(settle);
    expect(window.location.hash).toBe("#/ask");
    expect(panel()).toBeNull();
  });

  it("stays the current page on the full page", async () => {
    width(true);
    await mount("#/ask");
    await press();
    expect(entry()?.getAttribute("aria-current")).toBe("page");
    expect(panel()).toBeNull();
  });
});
