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
import { landSourceFor } from "../../src/domain/land-services.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000,
  livingAreaM2: 140, plotAreaM2: null, rooms: null, city: "Potsdam", district: null, postalCode: "14467", state: "BB",
  propertyType: "house", features: [], snippet: "", leasehold: false, images: [], details: [], description: null,
} as unknown as ListingInput;

describe("land value block", () => {
  it("shows the attribution a service requires", () => {
    const service = landSourceFor("BB");
    if (!service) throw new Error("service missing");
    const row = {
      id: "l1", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing,
      analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
      cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
      rentComparison: null, maxOffer: null, districtSaleBand: null, observations: [], descriptionFindings: null,
      bodenrichtwert: { status: "published", zone: "Zone", eurPerM2: 900, stichtag: "2026-01-01" },
      bodenrichtwertService: { name: service.name, attribution: service.attribution },
      priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
    } as unknown as DeskListing;
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() =>
      root.render(
        <Detail row={row} states={[]} onBack={vi.fn()} onStatus={vi.fn()} onNotes={vi.fn()} onCorrect={vi.fn()} onRemove={vi.fn()} onClearPoint={vi.fn()} landPending={false} landMiss={false} />,
      ),
    );
    expect(host.textContent).toContain(service.attribution);
    act(() => root.unmount());
  });
});
