/** The whole desk on a stubbed server, for the tests that look at every screen (structure and keyboard). */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string, over: Partial<ListingInput> = {}) {
  const listing = {
    source: "manual", sourceUrl: "https://example.test/expose", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000,
    livingAreaM2: 100, rooms: 3, city: "Darmstadt", state: "HE", propertyType: "apartment", yearBuilt: 1990, features: [],
    details: [], description: null,
    images: [1, 2].map((number) => ({ kind: "photo", url: `https://pictures.immobilienscout24.de/${number}.jpg`, copyPath: null, caption: null })),
    ...over,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null,
    observations: [{ seenAt: "2026-01-01", priceEur: 350000 }],
    descriptionFindings: null, events: [], nextEvent: null, attachments: [],
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

export const ROWS = [row("a"), row("b", { title: "Home b", priceEur: 420000 })];

const market = { rates: null, energy: null, oil: null, note: null };
const suggestions = { interest: null, notary: null, register: null, commission: null };
const BODIES: Record<string, unknown> = {
  "/auth/session": { mode: "token" },
  "/listings": ROWS,
  "/assumptions": { assumptions: DEFAULT_ASSUMPTIONS, states: [], market, suggestions },
  "/assumptions/sets": [],
  "/ai/settings": { configured: true, provider: "openai", model: "local", baseUrl: "", hasApiKey: false, autoExtractOnSave: false },
  "/people": { me: "p1", people: [{ id: "p1", name: "Alex", notify: false }], notifications: null },
  "/places": [],
  "/rent-indexes": [],
  "/events": [],
  "/events/feed": { enabled: false },
};

/** What the server does with a path. "never" leaves the read waiting, "broken" fails it. */
export type Server = (path: string) => "never" | "broken" | undefined;

export function stubServer(server: Server = () => undefined): void {
  vi.stubGlobal("fetch", async (path: string) => {
    const how = server(path);
    if (how === "never") return new Promise<Response>(() => {});
    if (how === "broken") return new Response(JSON.stringify({ error: "Could not read the database." }), { status: 500 });
    const body = ROWS.find((found) => path === `/listings/${found.id}`) ?? BODIES[path.split("?")[0]!] ?? null;
    return new Response(JSON.stringify(body));
  });
}

let root: Root | null = null;
let host: HTMLElement | null = null;

/** jsdom fires `hashchange` a task later, and Radix moves the focus in timers. */
export async function run(change: () => void = () => {}, wait = 10): Promise<void> {
  await act(async () => {
    change();
    await new Promise((resolve) => setTimeout(resolve, wait));
  });
}

export async function mountDesk(hash: string): Promise<void> {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root!.render(<App />));
  await run();
}

export function unmountDesk(): void {
  act(() => root?.unmount());
  host?.remove();
  root = host = null;
  document.body.innerHTML = "";
}

export function resetDevice(): void {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  localStorage.setItem("duomo.person", "p1");
}

/** What a screen reader and the keyboard are not given. A stylesheet's hiding is for the visual check. */
export const unexposed = (element: Element) => element.closest('[aria-hidden="true"], [inert], [hidden]') !== null;

export function accessibleName(element: Element): string {
  const label = element.getAttribute("aria-label");
  if (label?.trim()) return label.trim();
  const by = element.getAttribute("aria-labelledby");
  const referred = by?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
  if (referred?.trim()) return referred.trim();
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  const text = copy.textContent?.trim() || [...copy.querySelectorAll("img")].map((image) => image.alt).join(" ").trim();
  return text || element.getAttribute("title")?.trim() || "";
}
