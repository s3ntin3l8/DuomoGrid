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
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000, livingAreaM2: 100,
  city: "Darmstadt", street: "Musterweg 4", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
} as unknown as ListingInput;

const row = {
  id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2027-01-01", listing,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2027 }),
  cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
  rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [], offer: null,
  descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  events: [], nextEvent: null,
};

const question = { id: null, key: "all.noise", group: "all", text: "Noise", state: "open", note: "", updatedAt: null };
let writes: string[];
let aiConfigured: boolean;

async function server(path: string, init?: RequestInit) {
  const method = init?.method ?? "GET";
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  const json = (value: unknown) => new Response(JSON.stringify(value));
  if (path.startsWith("/listings/a/checklist")) {
    if (method !== "GET") writes.push(`${method} ${path}`);
    if (method === "GET") return json({ items: [question] });
    if (method === "PATCH" && path === "/listings/a/checklist") return json({ items: [{ ...question, state: "ok" }], added: [] });
    if (method === "PUT") return json({ ...question, id: "row", ...body });
    if (method === "DELETE") return json({ deleted: true });
    return json({ ...question, id: "own", key: null, group: "own", text: "Hall", ...body });
  }
  if (path === "/listings") return json([row]);
  if (path === "/listings/a") return json(row);
  if (path.startsWith("/events?")) return json([]);
  if (path === "/assumptions") return json({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null });
  if (path === "/ai/settings") return json(aiConfigured ? { configured: true } : null);
  if (path === "/ai/chat") {
    const answer = {
      key: "all.noise", itemId: null, text: "Noise", before: { state: "open", note: "" }, after: { state: "ok", note: "" },
      source: "user", note: "",
    };
    return json({ reply: "Here.", toolCalls: [], checklistProposals: [{ id: "p", listingId: "a", title: "Home a", answers: [answer], add: [] }] });
  }
  return json({ mode: "token" });
}

let host: HTMLDivElement;
let root: Root;
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const click = (node: Element) =>
  act(async () => {
    (node as HTMLElement).click();
    await settle();
  });
const button = (label: string, within: ParentNode = document.body) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === label)!;

async function mount() {
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

beforeEach(async () => {
  localStorage.setItem("duomo.token", "test-token");
  writes = [];
  aiConfigured = false;
  vi.stubGlobal("fetch", server);
  window.history.replaceState(null, "", "#/listing/a/visit");
  host = document.body.appendChild(document.createElement("div"));
  await mount();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("checklist requests of the desk", () => {
  it("loads, answers, adds, changes and deletes", async () => {
    await click(host.querySelector(".cl .ui-disclosure-head")!);
    await click(button("OK", host.querySelector(".cl-item")!));
    const field = host.querySelector<HTMLInputElement>(".cl-add input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "Hall");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Add", host.querySelector(".cl-add")!));
    await click(button("Problem", host.querySelectorAll(".cl-item")[1]!));
    await click(host.querySelector(".cl-delete")!);
    await click(button("Delete", document.querySelector('[role="dialog"]')!));
    expect(writes).toEqual([
      "PUT /listings/a/checklist/all.noise",
      "POST /listings/a/checklist",
      "PATCH /listings/a/checklist/own",
      "DELETE /listings/a/checklist/own",
    ]);
  });

  it("asks for the viewing notes and applies the proposed answers in one request", async () => {
    aiConfigured = true;
    act(() => root.unmount());
    await mount();
    // The checklist stays open from the test before it, as it does in the desk.
    const head = host.querySelector(".cl .ui-disclosure-head")!;
    if (head.getAttribute("aria-expanded") !== "true") await click(head);
    await click(button("Fill in my viewing notes", host.querySelector(".cl")!));
    await click(button("Apply"));
    expect(writes).toEqual(["PATCH /listings/a/checklist"]);
  });
});
