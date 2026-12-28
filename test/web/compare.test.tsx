/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ASSUMPTIONS: Assumptions = { ...DEFAULT_ASSUMPTIONS, equityMode: "eur", equityEur: 60000, monthlyBudgetEur: 1650 };

const PRICES: Record<string, number> = { a: 289000, b: 465000, c: 498000, d: 300000, e: 310000 };

function row(id: string, full: boolean) {
  const { listing: changed, ...rest } = changes[id] ?? {};
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: PRICES[id], livingAreaM2: 78,
    city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 310, energyClass: "C", snippet: "",
    features: [], images: [], details: [], description: null, leasehold: false, ...changed,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", createdAt: "2026-01-01", listing,
    analysis: analyze(listing, ASSUMPTIONS, { nowYear: 2026, worksEur: rest.renovationEur as number | undefined }),
    analysisInputs: full ? { listing, market: { nowYear: 2026 } } : null,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
    placeDistances: null,
    ...rest,
  };
}

let host: HTMLDivElement;
let root: Root;
let writes: string[];
/** What a test changes about a listing, merged over the row the server answers with. */
let changes: Record<string, { listing?: object } & Record<string, unknown>>;
let places: object[];
let wide: boolean;
let details: "answered" | "failing";
let saved: Assumptions;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

const verdict = () => host.querySelector(".cmp-verdict")!.textContent!;
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name)!;
const heads = () => [...host.querySelectorAll(".cmp-title")].map((item) => item.textContent);

/** The values of the row under this label, one per column. */
function values(label: string): string[] {
  const title = [...host.querySelectorAll(".cmp-table th")].find((item) => item.textContent === label);
  const line = title?.parentElement;
  const cells = line?.classList.contains("cmp-label") ? line.nextElementSibling : line;
  return [...(cells?.querySelectorAll("td") ?? [])].map((item) => item.textContent!);
}

async function mount() {
  await run(() => root.render(<App />));
  await run(() => {});
}

beforeEach(() => {
  writes = [];
  changes = {};
  places = [];
  wide = true;
  details = "answered";
  saved = ASSUMPTIONS;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b", "c"]));
  // Wide, so the trial controls stand on the page rather than behind their chips.
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") writes.push(`${init.method} ${path}`);
    const one = /^\/listings\/(\w)$/.exec(path)?.[1];
    if (one && details === "failing") return new Response(JSON.stringify({ error: "no" }), { status: 500 });
    const body = path === "/places" ? { places }
      : path === "/listings" ? Object.keys(PRICES).map((id) => row(id, false))
      : one ? row(one, true)
      : path === "/assumptions" ? { assumptions: saved, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  window.history.replaceState(null, "", "#/compare");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the comparison", () => {
  beforeEach(mount);

  it("gives a renovation budget its own row and says what it does", async () => {
    expect(values("Of that, renovation")).toEqual([]);
    changes = { b: { renovationEur: 80000 } };
    act(() => root.unmount());
    root = createRoot(host);
    await mount();
    expect(values("Of that, renovation")).toEqual(["None entered", "€80,000", "None entered"]);
    expect(host.textContent).toContain("money that does not come back");
  });

  it("tries another equity on every purchase column and the verdict, and saves nothing", async () => {
    const loans = values("Loan payment");
    const before = verdict();
    expect(before).toContain("€1,650 limit");

    const slider = host.querySelector<HTMLInputElement>('.cmp-try input[type="range"]')!;
    await run(() => slider.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));

    const tried = values("Loan payment");
    expect(tried).toHaveLength(3);
    tried.forEach((loan, index) => expect(loan).not.toBe(loans[index]));
    expect(verdict()).not.toBe(before);
    expect(writes).toEqual([]);

    await run(() => button("Back to your assumptions").click());
    expect(values("Loan payment")).toEqual(loans);
    expect(verdict()).toBe(before);
  });

  it("updates the verdict when a column is removed", async () => {
    expect(verdict()).toContain("Home a");
    await run(() => host.querySelector<HTMLButtonElement>('[aria-label="Remove Home a from the comparison"]')!.click());
    expect(heads()).toEqual(["Home b", "Home c"]);
    expect(verdict()).not.toContain("Home a");
  });

  it("hides a row that is equal in every column when only differences show", async () => {
    expect(values("Condo fee")).toHaveLength(3);
    await run(() => button("Only show differences").click());
    expect(values("Condo fee")).toEqual([]);
    expect(values("Asking price")).toHaveLength(3);
  });

  it("adds a saved listing from the picker, up to four", async () => {
    await run(() => button("Add a listing").click());
    const picker = [...document.querySelectorAll<HTMLButtonElement>(".cmp-picker button")];
    expect(picker.map((item) => item.querySelector("strong")!.textContent)).toEqual(["Home d", "Home e"]);
    await run(() => picker[0]!.click());
    expect(heads()).toEqual(["Home a", "Home b", "Home c", "Home d"]);
    expect(button("Add a listing").disabled).toBe(true);
  });
});

const slider = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>('input[type="range"]')].find((item) => document.querySelector(`label[for="${item.id}"]`)?.textContent === label)!;
const press = (input: HTMLInputElement, key: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

describe("the comparison's trial", () => {
  it("tries another interest rate and repayment", async () => {
    await mount();
    const saved = values("Loan payment");
    await run(() => press(slider("Interest rate"), "End"));
    const dearer = values("Loan payment");
    expect(dearer).not.toEqual(saved);
    await run(() => button("4%").click());
    expect(values("Loan payment")).not.toEqual(dearer);
  });

  it("tries a special repayment, and saves nothing", async () => {
    await mount();
    const payments = values("Loan payment");
    const field = () => [...host.querySelectorAll(".cmp-try label")].find((found) => found.textContent === "Special repayment, euro per year")!.parentElement!.querySelector("input")!;
    await run(() => {
      field().focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), "5000");
      field().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run(() => field().blur());
    expect(field().value).toBe("5000");
    expect(button("Back to your assumptions")).toBeDefined();
    expect(values("Loan payment")).toEqual(payments);
    expect(writes).toEqual([]);
  });

  it("puts the controls behind chips on a phone, and scrolls from four columns on", async () => {
    wide = false;
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b", "c", "d"]));
    await mount();
    expect(host.querySelector(".cmp-scrolls table")!.getAttribute("style")).toContain("min-width: 512px");
    expect(values("Asking price")).toHaveLength(4);
    expect(host.querySelector(".cmp-try-head")).toBeNull();
    const chip = [...host.querySelectorAll<HTMLButtonElement>(".cmp-try .ui-chip")].find((item) => item.textContent!.includes("%"))!;
    await run(() => chip.click());
    await run(() => press(slider("Interest rate"), "End"));
    expect(button("Back to your assumptions")).toBeDefined();
  });

  it("keeps the list's figures and offers no trial while the details cannot be read", async () => {
    details = "failing";
    await mount();
    expect(values("Asking price")).toHaveLength(3);
    expect(host.querySelector(".cmp-try")).toBeNull();
  });
});

describe("the comparison's table", () => {
  const band = (value: string) => ({ districtSaleBand: { name: "Mitte", stateName: "Hessen", year: 2025, band: value, kind: "apartment", group: "apartment" } });

  it("sets the price per m² against the district, however its band is written", async () => {
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b", "c", "d"]));
    changes = { a: band("3000 bis unter 4000"), b: band("7000 und mehr"), c: band("bis unter 5000"), d: band("keine Angabe") };
    await mount();
    const [inside, below, above, raw] = values("Against the district");
    expect(inside).toContain("Inside");
    expect(below).toContain("Below");
    expect(above).toContain("Above");
    expect(raw).toBe("keine Angabe");
  });

  it("states a rental's own figures and leaves a purchase's out", async () => {
    changes = { b: { listing: { offer: "rent", priceEur: 900, coldRentEur: 900, warmRentEur: 1100, depositEur: 2700 } } };
    await mount();
    expect(values("Loan payment")[1]).toBe("—");
    expect(values("Cash to close")[1]).toContain("€2,700");
    expect(values("Against the district")[1]).toBe("—");
    expect(values("Rent or buy")[1]).toBe("—");
    expect(values("Asking price")[1]).toContain("€900");
    expect(host.querySelector(".cmp-try")!.getAttribute("aria-label")).toContain("2");
  });

  it("says what a listing does not state", async () => {
    changes = {
      a: { listing: { offer: "rent", priceEur: null, coldRentEur: null, warmRentEur: null, depositEur: null, energyClass: null, energyKwh: 92 } },
      b: { listing: { energyClass: null, energyKwh: null, livingAreaM2: null, condoFeeEur: null } },
      c: { listing: { leasehold: true, groundRentEur: null, propertyType: "house" } },
    };
    await mount();
    expect(values("Asking price")[0]).toBe("not stated");
    expect(values("Cash to close")[0]).toBe("not stated");
    expect(values("Energy").slice(0, 2)).toEqual(["92 kWh/m²", "not stated"]);
    expect(values("Living area")[1]).toBe("not stated");
    expect(values("Running costs")[2]).toContain("known");
  });

  it("gives each important place a distance row, and names a home without a point", async () => {
    places = [{ id: "work", name: "Work", latitude: 49.87, longitude: 8.65 }];
    changes = {
      a: { placeDistances: [{ placeId: "work", meters: 900 }] },
      b: { placeDistances: [{ placeId: "work", meters: 4200 }] },
    };
    await mount();
    const [near, far, none] = values("Work");
    expect(near).toContain("Nearest");
    expect(far).not.toContain("Nearest");
    expect(none).not.toBe(near);
  });

  it("says when nothing differs, and when there is nothing left to add", async () => {
    const all = ["a", "b", "c", "d", "e"];
    changes = Object.fromEntries(all.map((id) => [id, { listing: { priceEur: 300000, title: "Twin" } }]));
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    await mount();
    await run(() => button("Only show differences").click());
    expect(host.textContent).toContain("Nothing differs");
    await run(() => button("Add a listing").click());
    await run(() => document.querySelectorAll<HTMLButtonElement>(".cmp-picker button")[0]!.click());
    expect(heads()).toHaveLength(3);
  });
});

describe("the comparison's other figures", () => {
  it("starts the slider at a home's own equity while a percentage is saved", async () => {
    saved = { ...ASSUMPTIONS, equityMode: "percent", equityPercent: 20 };
    await mount();
    expect(host.querySelector(".cmp-try")!.textContent).toContain("20%");
    await run(() => press(slider("Equity"), "End"));
    expect(host.querySelector(".cmp-try")!.textContent).toContain("€");
  });

  it("tries one purchase beside a rental, with covers, ranks and both rent-or-buy answers", async () => {
    changes = {
      a: { coverUrl: "https://example.test/a.jpg", listing: { rooms: 2.5, energyClass: "Z" } },
      b: { rentComparison: { horizon: { horizonYears: 10, buyAdvantageEur: 5 }, medianColdRentEur: 1000, rentCount: 3 } },
      c: { listing: { offer: "rent", priceEur: 900, coldRentEur: null, warmRentEur: 1100 } },
    };
    sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "c"]));
    await mount();
    expect(host.querySelector(".cmp-try")!.textContent).toContain("Try other numbers");
    expect(host.querySelector(".cmp-try")!.textContent).not.toContain("all");
    expect(host.querySelector("img.cmp-thumb")).not.toBeNull();
    expect(values("Rooms")[0]).toContain("2.5");
    expect(values("Energy")[0]).toBe("Z");
  });

  it("says which of renting and buying is ahead", async () => {
    const horizon = (buyAdvantageEur: number) => ({ rentComparison: { horizon: { horizonYears: 10, buyAdvantageEur }, medianColdRentEur: null, rentCount: 0 } });
    changes = { a: horizon(5), b: horizon(-5) };
    await mount();
    const [ahead, behind, unknown] = values("Rent or buy");
    expect(ahead).toContain("Buying");
    expect(behind).toContain("Renting");
    expect(unknown).toBe("not known");
  });
});

describe("the comparison with figures missing", () => {
  it("shows the district band without an area, a dash for an unmeasured place and a warm rent alone", async () => {
    places = [{ id: "work", name: "Work", latitude: 49.87, longitude: 8.65 }];
    changes = {
      a: { listing: { livingAreaM2: null }, placeDistances: [], districtSaleBand: { name: "Mitte", stateName: "Hessen", year: 2025, band: "3000 bis unter 4000", kind: "apartment", group: "apartment" } },
      b: { listing: { offer: "rent", priceEur: null, coldRentEur: null, warmRentEur: 1100 } },
      c: { listing: { leasehold: true, groundRentEur: 1200 } },
    };
    await mount();
    expect(values("Against the district")[0]).not.toContain("Inside");
    expect(values("Against the district")[0]).toContain("€3,000");
    expect(values("Work")[0]).toBe("—");
    expect(values("Running costs")[2]).not.toContain("known");
  });
});

describe("the comparison's wording for what a home lacks", () => {
  it("says a house has no condo fee, and does not call a rental's month a loan", async () => {
    changes = {
      a: { listing: { propertyType: "house", condoFeeEur: null } },
      b: { listing: { propertyType: "multi", condoFeeEur: null } },
      c: { listing: { offer: "rent", priceEur: 900, coldRentEur: 900, warmRentEur: 1100 } },
    };
    await mount();
    expect(values("Condo fee")).toEqual(["None, it is a house", "None, it is a whole building", "€310 / month"]);
    expect(host.querySelector(".cmp-legend")!.textContent).toContain("loan or cold rent");
  });

  it("sets the owner's share of a house with rents against the limit", async () => {
    changes = { b: { listing: { propertyType: "multi", condoFeeEur: null, coldRentEur: 1000 } } };
    await mount();
    const [flat, multi] = values("All in, against your limit");
    const share = row("b", true).analysis.monthlyOwnShareEur!;
    expect(multi).toContain(`€${share.toLocaleString("en-US")}`);
    expect(multi).toContain("your share after the rents");
    expect(flat).not.toContain("your share after the rents");
  });

  it("shows a fee the analysis read from the description", async () => {
    const read = { propertyType: "house", offer: "buy", priceEur: 289000, livingAreaM2: 78, city: "Darmstadt", state: "HE", condoFeeEur: 310, features: [], details: [] } as unknown as ListingInput;
    changes = { a: { listing: { propertyType: "house", condoFeeEur: null }, analysis: analyze(read, ASSUMPTIONS, { nowYear: 2026 }) } };
    await mount();
    expect(values("Condo fee")[0]).toBe("€310 / month");
  });

  it("ranks a house's lack of a fee as the lowest", async () => {
    changes = { a: { listing: { propertyType: "house", condoFeeEur: null } }, b: { listing: { condoFeeEur: 250 } } };
    await mount();
    expect(values("Condo fee")).toEqual(["None, it is a house Lowest", "€250 / month", "€310 / month"]);
  });

  it("asks for no detail of a rental", async () => {
    const asked: string[] = [];
    const answer = globalThis.fetch;
    vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
      asked.push(path);
      return answer(path, init);
    });
    changes = { a: { listing: { offer: "rent", warmRentEur: 1100 } }, b: { listing: { offer: "rent", warmRentEur: 1200 } }, c: { listing: { offer: "rent", warmRentEur: 1300 } } };
    await mount();
    expect(host.querySelector(".cmp-legend")!.textContent).toContain("cold rent");
    expect(host.querySelector(".cmp-legend")!.textContent).not.toContain("loan");
    expect(asked.filter((path) => /^\/listings\/[abc]$/.test(path))).toEqual([]);
  });
});
