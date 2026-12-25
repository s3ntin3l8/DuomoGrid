/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { track, isUnreachable, resetReachability } from "../../web/src/reachability";
import { fetchCopy } from "../../web/src/images";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000,
  livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
  latitude: null, longitude: null, description: { object: "Bright flat." },
} as unknown as ListingInput;

const ROW = {
  id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
  cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
  rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
  descriptionFindings: null,
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
};

let host: HTMLDivElement;
let root: Root;
/** How `/listings` and a `PATCH` answer: a status, or "offline". */
let listAnswer: number | "offline";
let patchAnswer: number | "offline";
let listReads: number;

const run = (step: () => void) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

const banner = () => host.querySelector(".unreachable");
const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label)!;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  listAnswer = 200;
  patchAnswer = 200;
  listReads = 0;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const reply = (status: number | "offline", body: unknown) => {
      if (status === "offline") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(body), { status });
    };
    if (init?.method === "PATCH") return reply(patchAnswer, { ...ROW, ...(JSON.parse(String(init.body)) as object) });
    if (path === "/listings") {
      listReads += 1;
      return reply(listAnswer, listAnswer === 200 ? [ROW] : { error: "boom" });
    }
    if (path === "/listings/a") return reply(200, ROW);
    if (path === "/assumptions") {
      return reply(200, { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null, energy: {} } });
    }
    return reply(200, path === "/auth/session" ? { mode: "token" } : path === "/events" ? [] : {});
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetReachability();
  vi.unstubAllGlobals();
});

describe("the unreachable banner", () => {
  it("keeps a token typed offline for the gate when Try again is refused", async () => {
    localStorage.clear();
    listAnswer = "offline";
    await mount("#/");
    const input = host.querySelector<HTMLInputElement>('input[name="token"]')!;
    input.value = "wrong-token";
    await run(() => input.form!.requestSubmit());
    expect(host.querySelector('input[name="token"]')).toBeNull();
    listAnswer = 401;
    await run(() => button("Try again").click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("did not accept this token");
    expect(host.querySelector<HTMLInputElement>('input[name="token"]')!.value).toBe("wrong-token");
  });

  it.each([["offline" as const], [500]])("is raised by a failed image copy (%s), not by an aborted one", async (answer) => {
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
      // As the real fetch does: an aborted request rejects and never has an answer.
      if (init.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      if (answer === "offline") throw new TypeError("Failed to fetch");
      return new Response("", { status: answer });
    });
    const left = new AbortController();
    left.abort();
    await fetchCopy("/listings/a/images/1", "t", left.signal);
    expect(isUnreachable()).toBe(false);
    await fetchCopy("/listings/a/images/1", "t", new AbortController().signal);
    expect(isUnreachable()).toBe(true);
  });

  it.each([["offline" as const], [500]])("shows when the list fails (%s), and Try again repeats the request", async (answer) => {
    listAnswer = answer;
    await mount("#/");
    expect(banner()?.textContent).toContain("Your server is not answering.");
    expect(banner()?.textContent).toContain("Nothing has been loaded yet.");
    expect(host.querySelector(".sk-row")).toBeNull();

    listAnswer = 200;
    const before = listReads;
    await run(() => button("Try again").click());
    expect(listReads).toBe(before + 1);
    expect(banner()).toBeNull();
    expect(host.textContent).toContain("Home a");
  });

  it("keeps the typed note when the save fails, says when the data was loaded, and can send it again", async () => {
    await mount("#/listing/a");
    patchAnswer = "offline";
    const note = () => host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await run(() => {
      note().focus();
      set.call(note(), "Ask about the roof");
      note().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run(() => note().blur());
    expect(note().value).toBe("Ask about the roof");
    expect(banner()?.textContent).toMatch(/loaded at \d\d:\d\d\./);

    patchAnswer = 200;
    await run(() => button("Retry").click());
    expect(note().value).toBe("Ask about the roof");
    expect(banner()).toBeNull();
  });
});

describe("reachability", () => {
  it("ignores a success that was sent before the latest failure, and a model's 502", () => {
    const early = track("/listings");
    track("/assumptions").end(500);
    early.end(200);
    expect(isUnreachable()).toBe(true);
    track("/listings").end(200);
    expect(isUnreachable()).toBe(false);
    track("/ai/test").end(502);
    expect(isUnreachable()).toBe(false);
  });
});
