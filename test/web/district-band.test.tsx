/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { Detail } from "../../web/src/Detail";
import type { DeskListing } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

const EXCLUDED = "Terraced and semi-detached houses are not in this figure.";

type Band = NonNullable<DeskListing["districtSaleBand"]>;

function renderBand(kind: "house" | "apartment", group: Band["group"] = kind === "house" ? "detached" : "apartment"): string {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000,
    livingAreaM2: 100, plotAreaM2: null, rooms: null, city: "Kiel", district: null, postalCode: "24103", state: "SH",
    propertyType: kind, features: [], snippet: "", leasehold: false, images: [], details: [], description: null,
  } as unknown as ListingInput;
  const row = {
    id: "l1", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, observations: [], descriptionFindings: null,
    districtSaleBand: { name: "Kiel", band: "3000 bis unter 3500", year: 2024, kind, group },
    bodenrichtwert: null, bodenrichtwertService: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  } as unknown as DeskListing;
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <Detail row={row} states={[]} onBack={vi.fn()} onStatus={vi.fn()} onNotes={vi.fn()} onCorrect={vi.fn()} onRemove={vi.fn()} onClearPoint={vi.fn()} landPending={false} landMiss={false} />,
    ),
  );
  const text = host.textContent ?? "";
  act(() => root.unmount());
  return text;
}

describe("district sale band wording", () => {
  it("says which houses the house band leaves out", () => {
    const text = renderBand("house");
    expect(text).toContain("Published sale band for detached one- and two-family houses");
    expect(text).toContain(EXCLUDED);
  });

  it("names the terraced group and does not say it is left out", () => {
    const text = renderBand("house", "terraced");
    expect(text).toContain("Published sale band for terraced and semi-detached houses");
    expect(text).not.toContain(EXCLUDED);
  });

  it("leaves that sentence off an apartment band", () => {
    const text = renderBand("apartment");
    expect(text).toContain("Published sale band for used apartments");
    expect(text).not.toContain(EXCLUDED);
  });
});
