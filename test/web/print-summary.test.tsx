/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";
import type { DeskListing } from "../../web/src/api";
import { saveLanguage } from "../../web/src/i18n";
import { ListingPage } from "../../web/src/listing/ListingPage";
import { PrintSummary } from "../../web/src/listing/PrintSummary";
import { pageProps } from "./listing-mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The longest title among the fixtures in `test/`.
const TITLE = "Bauplatz Testweg Haus-Nr. 07 - Baugebiet '„Am Musterhang“'";
const SAVED: Assumptions = { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 1650 };
const BASE = {
  source: "manual", sourceUrl: "", externalId: null, title: TITLE, offer: "buy", priceEur: 289000, livingAreaM2: 78,
  rooms: 3, city: "Darmstadt", postalCode: "64283", street: "Musterweg 1", state: "HE", propertyType: "apartment",
  condoFeeEur: 310, yearBuilt: 1908, energyClass: "D", energyKwh: 118, snippet: "", features: [], images: [],
  details: [], description: null, leasehold: false,
} as unknown as ListingInput;

function row(extra: Partial<ListingInput> = {}): DeskListing {
  const listing = { ...BASE, ...extra };
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, createdAt: "2026-11-07T10:00:00.000Z",
    updatedAt: "2026-11-07T10:00:00.000Z", listing, analysis: analyze(listing, SAVED, { nowYear: 2026 }),
    analysisInputs: { listing, market: { nowYear: 2026 } }, observations: [], reactions: [], events: [], attachments: [],
    comments: [], nextEvent: null, eventCount: 0, photoCount: 0, floorPlanCount: 0, attachmentCount: 0, commentCount: 0,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null }, rentComparison: null, maxOffer: null,
    bodenrichtwert: null, districtSaleBand: null, descriptionFindings: null, valuation: null, travelTimes: null,
    placeDistances: [], nearby: null, offer: null, passReason: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;
let print: ReturnType<typeof vi.fn>;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

beforeEach(() => {
  localStorage.clear();
  print = vi.fn();
  window.print = print;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  saveLanguage("en");
  vi.unstubAllGlobals();
});

const summary = () => document.querySelector<HTMLElement>(".print-summary");

/** The figure beside a label in the summary. */
function printed(label: string | RegExp, within = summary()!): string {
  const line = [...within.querySelectorAll("tr")].find((tr) => {
    const text = tr.querySelector("th")!.textContent!;
    return typeof label === "string" ? text === label : label.test(text);
  });
  if (!line) throw new Error(`No line ${label}`);
  return line.querySelector("td")!.textContent!;
}

/** The figure beside a label on the Costs tab. */
function onTab(label: string): string {
  const line = [...host.querySelectorAll(".calc .line")].find((item) => item.querySelector("dt")!.firstChild!.textContent === label);
  if (!line) throw new Error(`No line ${label}`);
  return line.querySelector("dd")!.textContent!;
}

/** A figure in the band above the Costs tab. */
function inBand(label: string): string {
  const figure = [...host.querySelectorAll(".calc-band dl > div")].find((item) => item.querySelector("dt")!.textContent === label);
  if (!figure) throw new Error(`No figure ${label}`);
  return figure.querySelector("dd")!.textContent!;
}

const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name || item.getAttribute("aria-label") === name);

async function show(data: DeskListing) {
  await run(() => root.render(<ListingPage {...pageProps(data)} assumptions={SAVED} tab="costs" />));
}

async function choosePrint() {
  await run(() => button("More actions")!.click());
  await run(() => button("Print summary")!.click());
  // The print timer is scheduled by an effect that may only run when `act` ends.
  await run(() => {});
  expect(print).toHaveBeenCalledTimes(1);
}

describe("print summary", () => {
  it("prints the figures of the Costs tab and asks the browser to print", async () => {
    await show(row());
    expect(summary()).toBeNull();
    await choosePrint();
    expect(summary()!.textContent).toContain(TITLE);
    expect(summary()!.textContent).toContain("Musterweg 1, 64283 Darmstadt");
    const [buying, financing, month] = [...summary()!.querySelectorAll(".ps-cols section")] as HTMLElement[];
    expect(printed(/^Property transfer tax/, buying)).toBe(onTab("Transfer tax"));
    expect(printed(/^Agent's commission/, buying)).toBe(onTab("Commission"));
    const money = (text: string) => Number(text.replace(/[^\d]/g, ""));
    expect(money(printed(/^Notary/, buying))).toBe(money(onTab("Notary")) + money(onTab("Land register")));
    expect(printed("Loan", financing)).toBe(onTab("Loan"));
    expect(printed(/^Loan payment/, financing)).toBe(`${onTab("Loan payment")} a month`);
    expect(printed("Condo fee", month)).toBe(onTab("Condo fee"));
    expect(printed("Heating, estimated", month)).toBe(onTab("Heating"));
    expect(printed(/^Still owed after 10 years, at/)).toBe(onTab("Still owed after 10 years"));
    expect(printed("Total", buying)).toBe(inBand("Price with buying costs"));
    expect(printed("All in", month)).toBe(inBand("Each month, all in"));
    expect(summary()!.textContent).toContain("saved on 7 Nov 2026");
    expect(summary()!.textContent).not.toContain("being tried");
  });

  it("prints the figures of a multi-family house's Costs tab", async () => {
    await show(row({ propertyType: "multi", condoFeeEur: null, coldRentEur: 2400 } as Partial<ListingInput>));
    await choosePrint();
    const [buying, financing, month] = [...summary()!.querySelectorAll(".ps-cols section")] as HTMLElement[];
    expect(printed("Total", buying)).toBe(inBand("Cash to close"));
    expect(printed("Loan", financing)).toBe(onTab("Loan"));
    for (const label of ["Maintenance", "Property tax", "Insurance", "Heating"]) {
      const line = [...month.querySelectorAll("th")].find((th) => th.textContent!.startsWith(label));
      expect(line, label).toBeDefined();
    }
    expect(printed("Whole building", month)).toBe(onTab("Whole building"));
  });

  it("lists only warnings and bad news as open points", async () => {
    const data = row();
    data.analysis.flags = (["bad", "warn", "info", "good"] as const).map((severity) => ({ severity, title: `A ${severity} flag`, detail: "" }));
    await run(() => root.render(<PrintSummary row={data} assumptions={SAVED} trial={null} onDone={() => {}} />));
    expect([...summary()!.querySelectorAll(".ps-open li")].map((item) => item.textContent)).toEqual(["A bad flag", "A warn flag"]);
  });

  it("prints the trial figures and says so", async () => {
    await show(row());
    await run(() => button("3%")!.click());
    await choosePrint();
    const financing = summary()!.querySelectorAll(".ps-cols section")[1] as HTMLElement;
    expect(printed(/^Loan payment/, financing)).toBe(`${onTab("Loan payment")} a month`);
    expect(printed(/^Loan payment/, financing)).not.toContain(String(row().analysis.monthlyDebt));
    expect(summary()!.textContent).toContain("Repayment 4% instead of 3%");
    expect(summary()!.textContent).toContain("Includes figures being tried");
  });

  it("says what is not stated", async () => {
    await run(() => root.render(<PrintSummary row={row({ priceEur: null, condoFeeEur: null, energyClass: null, energyKwh: null, yearBuilt: null })} assumptions={null} trial={null} onDone={() => {}} />));
    expect(printed("Built")).toBe("not stated");
    expect(printed("Energy")).toBe("not stated");
    expect(printed("Condo fee", summary()!.querySelector(".ps-lead")!)).toBe("not stated");
    expect(printed("Asking price")).toBe("not stated");
    expect(printed("Total")).toBe("not stated");
    expect(printed("Loan")).toBe("not stated");
    expect(printed("Repayment one point higher")).toBe("not stated");
  });

  it("follows the language of the desk", async () => {
    saveLanguage("de");
    await run(() => root.render(<PrintSummary row={row()} assumptions={SAVED} trial={null} onDone={() => {}} />));
    expect(summary()!.textContent).toContain("Gewünschte Finanzierung");
  });

  it("leaves the screen alone again after the next thing done there", async () => {
    await show(row());
    await choosePrint();
    await run(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "p" })));
    expect(summary()).toBeNull();
  });

  it("waits for the cover photo", async () => {
    const photo = { url: "https://pictures.example/a.jpg", caption: null, kind: "photo" as const, copyPath: null };
    await run(() => root.render(<PrintSummary row={row({ images: [photo] } as Partial<ListingInput>)} assumptions={SAVED} trial={null} onDone={() => {}} />));
    expect(print).not.toHaveBeenCalled();
    await run(() => summary()!.querySelector("img")!.dispatchEvent(new Event("load")));
    // The effect that prints runs when `act` ends; its timer fires after that.
    await run(() => {});
    expect(print).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a rental", { offer: "rent" }],
    ["a plot", { propertyType: "land" }],
  ])("has no menu entry for %s", async (_name, extra) => {
    await show(row(extra as Partial<ListingInput>));
    await run(() => button("More actions")!.click());
    expect(button("Remove")).toBeDefined();
    expect(button("Print summary")).toBeUndefined();
  });
});
