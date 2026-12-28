/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { PinCard } from "../../web/src/PinCard";
import { ShortlistRow } from "../../web/src/ShortlistRow";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(over: Partial<ListingInput> = {}, extra: Record<string, unknown> = {}): DeskListing {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 90,
    rooms: 3, city: "Leipzig", district: "Plagwitz", state: "SN", propertyType: "apartment", latitude: 51.3, longitude: 12.3,
    features: [], images: [], details: [], ...over,
  } as unknown as ListingInput;
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing, offer: null, nextEvent: null,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
    ...extra,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const none = () => {};

function showRow(of: DeskListing): string {
  act(() => root.render(<ul><ShortlistRow row={of} selected={false} picked={false} onPick={none} onChoose={none} /></ul>));
  return host.textContent ?? "";
}

describe("a shortlist row", () => {
  it("says what is not stated and leaves out what it does not have", () => {
    expect(showRow(row({ priceEur: undefined }))).toContain(t("row.priceNotStated"));
    expect(showRow(row({ offer: "rent", priceEur: undefined }))).toContain(t("row.priceNotStated"));
    expect(showRow(row({ propertyType: "land", plotAreaM2: undefined, livingAreaM2: undefined }))).not.toContain("m² land");
    expect(showRow(row({ livingAreaM2: undefined, rooms: undefined, district: undefined }))).not.toContain("rooms");
  });

  it("marks what is only partly known of the monthly cost", () => {
    const partial = row();
    partial.analysis = { ...partial.analysis, monthlyTotal: null, monthlyPartial: 900 };
    expect(showRow(partial)).toContain(t("row.knownSoFar", { amount: "€900" }));
    partial.analysis = { ...partial.analysis, monthlyPartial: null };
    expect(showRow(partial)).not.toContain("month");
  });

  it("names a deadline, an appointment and an offer without an answer", () => {
    const event = (kind: string, title: string | null) => ({ kind, title, startsAt: "2026-10-03", allDay: true });
    expect(showRow(row({}, { nextEvent: event("deadline", null) }))).toContain("Deadline Sat 3 Oct");
    expect(showRow(row({}, { nextEvent: event("other", "Notary") }))).toContain("Notary Sat 3 Oct");
    expect(showRow(row({}, { nextEvent: event("other", null) }))).toContain("Appointment Sat 3 Oct");
    const offered = showRow(row({}, { offer: { eur: 300000, answer: null } }));
    expect(offered).toContain("Offer €300,000");
    expect(offered).not.toContain("Offer €300,000,");
    expect(showRow(row({}, { offer: { eur: null, answer: null } }))).not.toContain("Offer");
  });

  it("says what a home was bought or rented for, once the price is set", () => {
    const won = { status: "won", agreedPriceEur: 340000 };
    expect(showRow(row({}, won))).toContain(t("row.bought", { amount: "€340,000" }));
    expect(showRow(row({ offer: "rent" }, { ...won, agreedPriceEur: 1150 }))).toContain(t("row.rented", { amount: "€1,150" }));
    const unpriced = { ...won, agreedPriceEur: null };
    expect(showRow(row({}, unpriced))).not.toContain(t("row.bought", { amount: "" }));
    expect(showRow(row({ offer: "rent" }, unpriced))).not.toContain(t("row.rented", { amount: "" }));
  });

  it("colours a price that moved", () => {
    const priceHistory = { points: [], totalChangeEur: -10000, totalChangePct: -3, reductions: 1, increases: 0, daysOnMarket: 20 };
    showRow(row({}, { priceHistory }));
    expect(host.querySelector(".sl-move")?.classList.length).toBe(2);
  });
});

describe("the pin card", () => {
  it("shows the cover, an approximate point and a full comparison", () => {
    const of = row({ locationPrecision: "approximate" }, { coverUrl: "https://example.test/a.jpg" });
    act(() => root.render(<PinCard row={of} picked={false} full onPick={none} onOpen={none} onClose={none} />));
    expect(host.querySelector("img")).not.toBeNull();
    expect(host.textContent).toContain(t("map.approximate"));
    expect(host.querySelector<HTMLButtonElement>("[aria-pressed]")?.disabled).toBe(true);
  });

  it("leaves out the verdict of a plot and what a bare rental does not state", () => {
    const of = row({ offer: "rent", priceEur: undefined, livingAreaM2: undefined, district: undefined });
    act(() => root.render(<PinCard row={of} picked full onPick={none} onOpen={none} onClose={none} />));
    expect(host.querySelectorAll("small")).toHaveLength(1);
    act(() => root.render(<PinCard row={row({ propertyType: "land", livingAreaM2: undefined })} picked={false} full={false} onPick={none} onOpen={none} onClose={none} />));
    expect(host.querySelector(".sl-score [aria-hidden]")?.textContent).toBe("—");
  });
});
