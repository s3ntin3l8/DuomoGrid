/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000,
  livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
  latitude: 49.87, longitude: 8.65, locationPrecision: "exact",
  description: { object: "Bright flat." },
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
/** The bodies of every write, and the answers that are still owed. */
let writes: { call: string; body: Record<string, unknown> }[];
let held: (() => void)[];
let hold: boolean;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

const toasted = () => host.querySelector(".ui-toast-text")?.textContent ?? null;
const status = () => host.querySelector('.lp-status button[aria-pressed="true"]')?.textContent;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  writes = [];
  held = [];
  hold = false;
  let stored: Record<string, unknown> = ROW;
  let assumptions = DEFAULT_ASSUMPTIONS;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      writes.push({ call: `${method} ${path}`, body });
      if (hold) await new Promise<void>((resolve) => held.push(resolve));
      if (path === "/listings/a") stored = { ...stored, ...body };
      if (path === "/assumptions") assumptions = body as typeof assumptions;
    }
    if (path === "/ai/extract/a") return new Response("{}", { status: 500 });
    const answer = path === "/listings" ? [stored]
      : path === "/listings/a" ? stored
      : path === "/assumptions" ? { assumptions, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? { configured: true }
      : { mode: "token" };
    return new Response(JSON.stringify(answer), { status: 200 });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the listing page", () => {
  it("shows a new status before the response, and Undo sends the old one", async () => {
    await mount("#/listing/a");
    hold = true;
    await run(() => [...host.querySelectorAll<HTMLButtonElement>(".lp-status button")].find((found) => found.textContent === "Visit")!.click());
    expect(writes).toEqual([{ call: "PATCH /listings/a", body: { status: "visit" } }]);
    expect(status()).toBe("Visit");
    expect(toasted()).toBeNull();

    hold = false;
    await run(() => held.shift()!());
    expect(toasted()).toBe("Saved");

    await run(() => [...host.querySelectorAll("button")].find((found) => found.textContent === "Undo")!.click());
    expect(writes[1]).toEqual({ call: "PATCH /listings/a", body: { status: "open" } });
    expect(status()).toBe("Open");
  });
});

describe("the AI extraction", () => {
  const press = (label: string) =>
    run(() => [...host.querySelectorAll("button")].find((found) => found.textContent === label)!.click());

  it("toasts a failure, and Retry asks again", async () => {
    await mount("#/listing/a/text");
    await press("Extract with AI");
    expect(toasted()).toBe("Could not save");

    await press("Retry");
    expect(writes.map((write) => write.call)).toEqual(["POST /ai/extract/a", "POST /ai/extract/a"]);
  });
});

describe("the shared note", () => {
  const note = () => host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!;
  const press = (init: KeyboardEventInit) =>
    run(() => void note().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init })));

  it("saves on Enter, and not on Shift with Enter", async () => {
    await mount("#/listing/a");
    await run(() => {
      note().focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(note(), "Quiet street");
      note().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press({ shiftKey: true });
    expect(writes).toEqual([]);

    await press({});
    expect(writes).toEqual([{ call: "PATCH /listings/a", body: { notes: "Quiet street" } }]);
    expect(toasted()).toBe("Saved");
  });
});

describe("the assumptions page", () => {
  const field = (label: string) =>
    [...host.querySelectorAll("label")].find((found) => found.textContent === label)!.querySelector("input")!;

  /** Leave a field, after typing into it when a value is given. */
  async function leave(input: HTMLInputElement, value?: string) {
    await run(() => {
      input.focus();
      if (value === undefined) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run(() => input.blur());
  }

  it("saves a changed number on blur, and neither an unchanged nor an invalid one", async () => {
    await mount("#/assumptions");
    const term = () => field("Term, years");

    await leave(term());
    await leave(term(), String(DEFAULT_ASSUMPTIONS.termYears));
    expect(writes).toEqual([]);

    await leave(term(), "-3");
    expect(writes).toEqual([]);
    expect(term().getAttribute("aria-invalid")).toBe("true");
    expect(host.textContent).toContain("Enter a number above 0.");

    await leave(term(), "25");
    expect(writes).toHaveLength(1);
    expect(writes[0]!.body.termYears).toBe(25);
    expect(term().getAttribute("aria-invalid")).toBeNull();
    expect(toasted()).toBe("Saved");
  });

  it("saves on Enter", async () => {
    await mount("#/assumptions");
    await run(() => {
      const input = field("Term, years");
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "20");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run(() => void field("Term, years").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(writes.map((write) => write.body.termYears)).toEqual([20]);
  });
});
