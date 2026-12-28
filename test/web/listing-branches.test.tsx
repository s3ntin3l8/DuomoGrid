/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageProps } from "./listing-mount";
import { ListingPage, type ListingPageProps } from "../../web/src/listing/ListingPage";
import { t } from "../../web/src/i18n";
import { eventWhen } from "../../web/src/format";
import type { DeskListing } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 100,
  city: "Potsdam", state: "BB", propertyType: "house", features: [], images: [], details: [], description: { object: "Bright." },
  portalMarketEurPerM2: 3000,
} as unknown as ListingInput;

function row(extra: Partial<DeskListing> = {}): DeskListing {
  return {
    id: "l1", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
    ...extra,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

async function render(node: ReactNode) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(node));
}

const show = (shown: DeskListing, tab?: string, props: Partial<ListingPageProps> = {}) =>
  render(<ListingPage {...pageProps(shown)} {...props} tab={tab} />);

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to press");
    (element as HTMLElement).click();
  });
const button = (label: string) => [...document.body.querySelectorAll("button")].find((found) => found.textContent === label);

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the listing page's rarer states", () => {
  it("shows the next viewing on the verdict card", async () => {
    const startsAt = "2026-02-03T10:00:00.000Z";
    await show(row({ nextEvent: { kind: "viewing", title: "", startsAt, allDay: false } as DeskListing["nextEvent"] }));
    expect(host.querySelector(".lp-next")?.textContent).toBe(`${t("event.viewing")} · ${eventWhen({ startsAt, allDay: false })}`);
  });

  it("keeps the listing when the removal is called off", async () => {
    const onRemove = vi.fn();
    await show(row(), undefined, { onRemove });
    await click(host.querySelector(".lp-more"));
    await click(button(t("detail.remove")));
    await click(button(t("detail.keep")));
    expect(button(t("detail.removeListing"))).toBeUndefined();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it.each([
    [900.5, "900.5"],
    [900.25, "900.25"],
  ])("shows the land value %s with its cents, and says the point is approximate", async (eurPerM2, shown) => {
    await show(
      row({
        listing: { ...listing, locationPrecision: "approximate" } as DeskListing["listing"],
        bodenrichtwert: { status: "published", zone: "Zone", eurPerM2, stichtag: null } as DeskListing["bodenrichtwert"],
      }),
      "location",
    );
    expect(host.textContent).toContain(shown);
    expect(host.textContent).toContain(t("land.approximate"));
  });

  it("says when a zone has no published value", async () => {
    await show(row({ bodenrichtwert: { status: "unpublished", zone: "Zone" } as DeskListing["bodenrichtwert"] }), "location");
    expect(host.textContent).toContain(t("land.unpublishedNote"));
  });

  it("makes no rent comparison while the cost of owning is incomplete", async () => {
    await show(
      row({
        cohort: { count: 3, medianEurPerM2: 3500, deltaPct: null },
        rentComparison: { rentCount: 2, medianColdRentEur: 1100, horizon: null } as DeskListing["rentComparison"],
      }),
      "value",
    );
    expect(host.textContent).toContain(t("cohort.incomplete"));
  });

  it("puts the portal's estimate and an empty history where they belong", async () => {
    await show(row(), "property");
    expect(host.textContent).toContain(t("facts.estimateNote"));
    act(() => root.unmount());
    host.remove();
    await show(row({ observations: [{ seenAt: "2026-01-01T00:00:00.000Z", priceEur: 350000 }] as DeskListing["observations"] }), "history");
    expect(host.textContent).toContain(t("history.observations"));
  });
});
