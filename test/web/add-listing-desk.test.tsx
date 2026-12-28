/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { plural, t } from "../../web/src/i18n";
import { Property } from "../../web/src/listing/Property";
import { PriceHistoryBlock } from "../../web/src/PriceHistory";
import { mountDesk, resetDevice, ROWS, run, stubServer, unmountDesk } from "./desk-mount";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div /> }));

beforeEach(resetDevice);

afterEach(() => {
  unmountDesk();
  vi.unstubAllGlobals();
});

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((found) => (found.getAttribute("aria-label") ?? found.textContent) === name)!;

function type(name: string, value: string) {
  const element = document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  act(() => {
    setter.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

describe("adding a listing from the shortlist", () => {
  it("posts it, reports it and opens its page", async () => {
    const added = { ...ROWS[0]!, id: "new", listing: { ...ROWS[0]!.listing, title: "Private sale", sourceUrl: "" } };
    const posted: unknown[] = [];
    stubServer();
    const served = fetch;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (path === "/listings" && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ ...added, created: true }));
      }
      if (path === "/listings/new") return new Response(JSON.stringify(added));
      return served(path, init);
    });
    await mountDesk("#/");

    await run(() => button(t("add.button")).click());
    type("propertyType", "house");
    type("title", "Private sale");
    type("price", "350000");
    type("city", "Darmstadt");
    await run(() => button(t("add.submit")).click(), 100);
    await run(() => {}, 100);

    expect(posted).toEqual([expect.objectContaining({ source: "manual", title: "Private sale" })]);
    expect(window.location.hash).toBe("#/listing/new");
    expect(document.body.textContent).toContain(t("add.done"));
  });
});

/** Renders one part of a listing's page and returns its text. */
function textOf(part: React.ReactNode): string {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => root.render(part));
  const text = host.textContent!;
  act(() => root.unmount());
  host.remove();
  return text;
}

describe("a listing typed by hand", () => {
  const typed = {
    id: "a",
    listing: { source: "manual", sourceUrl: "", offer: "buy", propertyType: "house", city: "Darmstadt", details: [], images: [] },
    analysis: { subscores: [] },
    descriptionFindings: null,
    analysisInputs: null,
    corrections: { livingAreaM2: { portal: 82 }, condoFeeEur: { portal: null } },
    priceHistory: {
      points: [{ seenAt: "2026-01-01", priceEur: 350000 }], totalChangeEur: null, totalChangePct: null, firstKnownPriceEur: 350000,
      reductions: 0, increases: 0, daysOnMarket: 3, lastChangeAt: null, startedBasis: "saved", startedAt: "2026-01-01T00:00:00.000Z",
    },
  } as unknown as DeskListing;

  it("names its earlier values as typed, not as the portal's", () => {
    const text = textOf(<Property row={typed} states={[]} onCorrect={async () => {}} />);
    expect(text).toContain(t("add.before", { value: "82 m²" }));
    expect(text).toContain(t("add.beforeNone"));
    expect(text).toContain(t("add.useBefore"));
    expect(text).toContain(t("add.correctNote"));
  });

  it("keeps that wording when a link was typed with it", () => {
    const linked = { ...typed, listing: { ...typed.listing, sourceUrl: "https://example.test/house" } };
    const text = textOf(<Property row={linked} states={[]} onCorrect={async () => {}} />);
    expect(text).toContain(t("add.correctNote"));
    expect(text).toContain(t("add.useBefore"));
    expect(textOf(<PriceHistoryBlock row={linked} />)).toContain(plural(3, "add.inList.one", "add.inList.other"));
  });

  it("counts its days in the list without a portal", () => {
    expect(textOf(<PriceHistoryBlock row={typed} />)).toContain(plural(3, "add.inList.one", "add.inList.other"));
    const portal = { ...typed, listing: { ...typed.listing, source: "immowelt" as const } };
    expect(textOf(<PriceHistoryBlock row={portal} />)).toContain(plural(3, "history.inList.one", "history.inList.other"));
  });
});
