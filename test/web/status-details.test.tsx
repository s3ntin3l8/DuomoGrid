/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { ShortlistRow } from "../../web/src/ShortlistRow";
import type { DeskListing, ListingPatch } from "../../web/src/api";
import { eur } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { readAmount } from "../../web/src/listing/StatusDetails";
import { monthlyAtPrice } from "../../web/src/whatIf";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ASSUMPTIONS = { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 2500 };

function input(offer: "buy" | "rent", priceEur: number): ListingInput {
  return {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer, priceEur, livingAreaM2: 100, city: "Darmstadt",
    state: "HE", propertyType: "apartment", condoFeeEur: 300, energyKwh: 80, energySource: "Gas", features: [], images: [], details: [], description: null,
  } as unknown as ListingInput;
}

function row(offer: "buy" | "rent") {
  const listing = input(offer, offer === "buy" ? 300000 : 1200);
  return {
    id: "a", status: "open", notes: "Old line.", offer: null, passReason: null, agreedPriceEur: null, agreedOn: null, coverUrl: null, coverCopyPath: null,
    updatedAt: "2026-01-01", listing, analysis: analyze(listing, ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null }, rentComparison: null, maxOffer: null, bodenrichtwert: null,
    districtSaleBand: null, nextEvent: null, observations: [], descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: {
      points: [], totalChangeEur: null, totalChangePct: null, firstKnownPriceEur: null, reductions: 0, increases: 0,
      daysOnMarket: 1, lastChangeAt: null, startedBasis: "saved", startedAt: "2026-01-01T00:00:00.000Z",
    },
  };
}

let host: HTMLDivElement;
let root: Root;
let current: ReturnType<typeof row>;
let patches: ListingPatch[];
let failing: boolean;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** The server's way of writing a patch, as far as the desk reads it back. */
function apply(body: ListingPatch) {
  const offer = { eur: null, madeOn: null, answer: null, counterEur: null, ...(current.offer as object | null) };
  if ("offerEur" in body) Object.assign(offer, { eur: body.offerEur });
  if ("offerMadeOn" in body) Object.assign(offer, { madeOn: body.offerMadeOn });
  if ("offerAnswer" in body) Object.assign(offer, { answer: body.offerAnswer });
  if ("counterEur" in body) Object.assign(offer, { counterEur: body.counterEur });
  current = {
    ...current,
    ...("agreedPriceEur" in body ? { agreedPriceEur: body.agreedPriceEur } : {}),
    ...("agreedOn" in body ? { agreedOn: body.agreedOn } : {}),
    status: body.status ?? current.status,
    notes: body.notes ?? current.notes,
    passReason: "passReason" in body ? (body.passReason as never) : current.passReason,
    offer: (Object.values(offer).some((value) => value != null) ? offer : null) as never,
  };
}

async function mount() {
  window.history.replaceState(null, "", "#/listing/a");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const card = () => host.querySelector(".lp-card")!;
const button = (label: string) => [...card().querySelectorAll("button")].find((found) => found.textContent === label);
const press = (label: string) =>
  act(async () => {
    const found = button(label);
    if (!found) throw new Error(`No button ${label}`);
    found.click();
    await settle();
  });

function field(label: string): HTMLInputElement | HTMLTextAreaElement | null {
  const found = [...card().querySelectorAll("label")].find((item) => item.textContent === label);
  return found ? (document.getElementById(found.htmlFor) as HTMLInputElement) : null;
}

/** Type into a field and leave it. */
const enter = (label: string, text: string) =>
  act(async () => {
    const found = field(label);
    if (!found) throw new Error(`No field ${label}`);
    found.focus();
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(found), "value")!.set!;
    setter.call(found, text);
    found.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    found.blur();
    await settle();
  });

beforeEach(() => {
  localStorage.setItem("duomo.token", "secret");
  sessionStorage.clear();
  current = row("buy");
  patches = [];
  failing = false;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as ListingPatch;
      patches.push(body);
      if (failing) return json({ error: "No." }, 500);
      apply(body);
      return json(current);
    }
    if (path === "/auth/session") return json({ mode: "token" });
    if (path === "/listings") return json([current]);
    if (path === "/listings/a") return json(current);
    if (path === "/assumptions") return json({ assumptions: ASSUMPTIONS, states: [], market: {}, suggestions: {} });
    if (path.startsWith("/events")) return json([]);
    return json({});
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const monthlyAt = (price: number) => eur(analyze(input("buy", price), ASSUMPTIONS, { nowYear: 2026 }).monthlyTotal);

describe("what a status holds", () => {
  it("saves an offer and shows how it compares and what it costs a month", async () => {
    current.status = "offer";
    await mount();
    await enter(t("decide.yourOffer"), "270.000");
    expect(patches).toEqual([{ offerEur: 270000 }]);
    expect(card().textContent).toContain(t("decide.underAsking", { percent: "10.0%" }));
    expect(card().querySelector(".lp-at-offer")!.textContent).toContain(monthlyAt(270000));
    expect(card().querySelector(".lp-at-offer")!.textContent).toContain("€2,500");
    expect(card().textContent).toContain(t("decide.shownAs", { text: t("row.offer", { amount: eur(270000) }) }));
    expect(field(t("decide.yourOffer"))!.value).toBe(eur(270000));
  });

  it.each([
    ["under", 5000, "decide.shareUnderLimit"],
    ["over", 500, "decide.shareOverLimit"],
  ] as const)("checks a multi-family house's offer with the owner's share, %s the limit", async (_side, coldRentEur, key) => {
    const listing = { ...input("buy", 900000), propertyType: "multi", condoFeeEur: null, coldRentEur } as ListingInput;
    current = {
      ...current, status: "offer", listing, analysis: analyze(listing, ASSUMPTIONS, { nowYear: 2026 }),
      analysisInputs: { listing, market: { nowYear: 2026 } },
    } as typeof current;
    await mount();
    await enter(t("decide.yourOffer"), "800000");
    const offered = analyze({ ...listing, priceEur: 800000 }, ASSUMPTIONS, { nowYear: 2026 });
    const share = offered.monthlyOwnShareEur!;
    // The whole building costs more than the limit either way.
    expect(offered.monthlyTotal!).toBeGreaterThan(2500);
    expect(share > 2500).toBe(key === "decide.shareOverLimit");
    const line = card().querySelector(".lp-at-offer")!.textContent;
    expect(line).toContain(eur(offered.monthlyTotal));
    expect(line).toContain(t(key, { share: eur(share), amount: eur(Math.abs(2500 - share)), limit: eur(2500) }));
  });

  it("saves the date on leaving it", async () => {
    current.status = "offer";
    await mount();
    await enter(t("decide.madeOn"), "2026-01-12");
    expect(patches).toEqual([{ offerMadeOn: "2026-01-12" }]);
  });

  it("opens in place when the status is chosen", async () => {
    await mount();
    expect(field(t("decide.yourOffer"))).toBeNull();
    await press(t("status.offer"));
    expect(field(t("decide.yourOffer"))).not.toBeNull();
    expect(patches).toEqual([{ status: "offer" }]);
  });

  it("reveals the counter-offer with Countered and removes it with another answer", async () => {
    current.status = "offer";
    current.offer = { eur: 270000, madeOn: null, answer: null, counterEur: null } as never;
    await mount();
    expect(field(t("decide.counter"))).toBeNull();
    await press(t("decide.answer.countered"));
    await enter(t("decide.counter"), "280000");
    expect(patches).toEqual([{ offerAnswer: "countered" }, { counterEur: 280000 }]);
    expect(card().textContent).toContain(t("decide.aboveOffer", { amount: eur(10000) }));
    expect(card().textContent).toContain(monthlyAt(280000));
    await press(t("decide.answer.declined"));
    expect(patches.at(-1)).toEqual({ offerAnswer: "declined", counterEur: null });
    expect(field(t("decide.counter"))).toBeNull();
  });

  it("keeps the typed amount when the server refuses it, and saves it on the next leave", async () => {
    current.status = "offer";
    await mount();
    failing = true;
    await enter(t("decide.yourOffer"), "270000");
    expect(field(t("decide.yourOffer"))!.value).toBe("270000");
    expect(card().textContent).toContain(t("toast.failed"));
    failing = false;
    await act(async () => {
      field(t("decide.yourOffer"))!.focus();
      field(t("decide.yourOffer"))!.blur();
      await settle();
    });
    expect(patches).toEqual([{ offerEur: 270000 }, { offerEur: 270000 }]);
    expect(card().textContent).not.toContain(t("toast.failed"));
  });

  it("sends nothing for what is not an amount", async () => {
    current.status = "offer";
    await mount();
    await enter(t("decide.yourOffer"), "275,5");
    expect(patches).toEqual([]);
    expect(card().textContent).toContain(t("decide.amountInvalid"));
  });

  it("sends a reason chip and appends the note to the notes", async () => {
    current.status = "pass";
    await mount();
    await press(t("decide.reason.condition"));
    expect(patches).toEqual([{ passReason: "condition" }]);
    expect(button(t("decide.reason.condition"))!.getAttribute("aria-pressed")).toBe("true");
    await enter(t("decide.note"), "Roof is due.");
    expect(patches.at(-1)).toEqual({ notes: "Old line.\nRoof is due." });
    expect(field(t("decide.note"))!.value).toBe("");
  });

  it("keeps a pass note that could not be saved", async () => {
    current.status = "pass";
    await mount();
    failing = true;
    await enter(t("decide.note"), "Roof is due.");
    expect(field(t("decide.note"))!.value).toBe("Roof is due.");
    expect(card().textContent).toContain(t("toast.failed"));
  });

  it("gives a rental the reasons and no offer fields", async () => {
    current = row("rent");
    current.status = "offer";
    await mount();
    expect(field(t("decide.yourOffer"))).toBeNull();
    await press(t("status.pass"));
    expect(button(t("decide.reason.location"))).toBeDefined();
    expect(field(t("decide.yourOffer"))).toBeNull();
  });

  it("points a visit to the viewings", async () => {
    current.status = "visit";
    await mount();
    await press(t("decide.visitOpen"));
    expect(host.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe(t("listing.tab.visit"));
  });
});

describe("the shortlist row", () => {
  async function shown(extra: Record<string, unknown>) {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    const listed = { ...row("buy"), ...extra } as unknown as DeskListing;
    await act(async () => root.render(<ShortlistRow row={listed} selected={false} picked={false} onPick={() => {}} onChoose={() => {}} />));
    return host.textContent;
  }

  it("says where the offer stands", async () => {
    const offer = { eur: 275000, madeOn: null, answer: "countered", counterEur: 284000 };
    expect(await shown({ status: "offer", offer })).toContain(`${t("row.offer", { amount: eur(275000) })}, ${t("row.answer.countered")}`);
  });

  it("says why it was passed over, only while it is", async () => {
    expect(await shown({ status: "pass", passReason: "condition" })).toContain(t("row.passed", { reason: t("row.reason.condition") }));
    await act(async () => root.unmount());
    host.remove();
    expect(await shown({ status: "open", passReason: "condition" })).not.toContain(t("row.reason.condition"));
  });
});

describe("readAmount", () => {
  it("reads whole euros in either language's grouping", () => {
    expect(["275000", "275.000", "€275,000", "275 000 €"].map(readAmount)).toEqual([275000, 275000, 275000, 275000]);
    expect([" ", "275,5", "0", "abc"].map(readAmount)).toEqual([null, undefined, undefined, undefined]);
  });
});

describe("the monthly cost at another price", () => {
  const at = (listing: ListingInput, seen = listing) =>
    monthlyAtPrice(
      { ...row("buy"), listing: seen, analysis: analyze(listing, ASSUMPTIONS, { nowYear: 2026 }) } as unknown as DeskListing,
      270000,
      ASSUMPTIONS,
    );
  const total = (listing: ListingInput) => analyze({ ...listing, priceEur: 270000 }, ASSUMPTIONS, { nowYear: 2026 }).monthlyTotal;

  it("is complete without an asking price when every running cost is known", () => {
    const listing = { ...input("buy", 0), priceEur: null };
    expect(at(listing)).toEqual({ eur: total(listing), complete: true });
  });

  it("is only what is known so far when a running cost is unknown", () => {
    expect(at({ ...input("buy", 300000), condoFeeEur: null })!.complete).toBe(false);
  });

  it("keeps a parking space the server read from the description", () => {
    const analysed = { ...input("buy", 300000), parkingPriceEur: 20000 };
    expect(at(analysed, input("buy", 300000))).toEqual({ eur: total(analysed), complete: true });
  });

  it("keeps a parking space from the description when there is no asking price", () => {
    const analysed = { ...input("buy", null), parkingPriceEur: 20000 };
    expect(at(analysed, input("buy", null))).toEqual({ eur: total({ ...analysed, priceEur: 300000 }), complete: true });
  });
});

describe("what was agreed", () => {
  it("suggests an accepted offer, saves it only when asked, and shows it on the row", async () => {
    current.status = "won";
    current.offer = { eur: 270000, madeOn: null, answer: "accepted", counterEur: null } as never;
    await mount();
    expect(field(t("decide.agreedPrice"))!.value).toBe(eur(270000));
    expect(patches).toEqual([]);
    await press(t("decide.saveSuggestion", { amount: eur(270000) }));
    await enter(t("decide.agreedOn"), "2026-02-03");
    expect(patches).toEqual([{ agreedPriceEur: 270000 }, { agreedOn: "2026-02-03" }]);
    expect(card().textContent).not.toContain(t("decide.fromOffer"));
  });

  it("asks a rental for the cold rent, with nothing suggested", async () => {
    current = { ...row("rent"), status: "won" };
    await mount();
    expect(field(t("decide.agreedRent"))!.value).toBe("");
    await enter(t("decide.agreedRent"), "1150");
    expect(patches).toEqual([{ agreedPriceEur: 1150 }]);
  });
});
