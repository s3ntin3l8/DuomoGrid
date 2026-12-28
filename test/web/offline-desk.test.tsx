/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import type { DeskListing, ListingPatch } from "../../web/src/api";
import { splitOffline } from "../../web/src/filters";
import { eur, monthDay } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SINCE = "2026-09-19T08:00:00.000Z";

function row(id: string, over: Record<string, unknown> = {}, priceEur: number | null = 362000): DeskListing {
  const listing = {
    source: "immobilienscout24", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur, livingAreaM2: 94, city: "Leipzig",
    district: "Connewitz", state: "SN", propertyType: "apartment", features: [], images: [], details: [], description: null,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", offer: null, passReason: null, offlineSince: null, coverUrl: null, coverCopyPath: null,
    createdAt: "2026-01-01", updatedAt: "2026-01-01", listing, analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null }, rentComparison: null, maxOffer: null, bodenrichtwert: null,
    districtSaleBand: null, nextEvent: null, observations: [], descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: {
      points: [], totalChangeEur: null, totalChangePct: null, firstKnownPriceEur: null, reductions: 0, increases: 0,
      daysOnMarket: 1, lastChangeAt: null, startedBasis: "saved", startedAt: "2026-01-01T00:00:00.000Z",
    },
    ...over,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root | null = null;
let rows: DeskListing[];
let patches: [string, ListingPatch][];
/** How many of the next writes the server refuses. */
let failing: number;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(() => {
  localStorage.setItem("duomo.token", "secret");
  sessionStorage.clear();
  rows = [row("gone", { offlineSince: SINCE }), row("here")];
  patches = [];
  failing = 0;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    const id = /^\/listings\/([^/?]+)/.exec(path)?.[1];
    if (init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as ListingPatch;
      patches.push([id!, body]);
      if (failing-- > 0) return new Response("{}", { status: 500 });
      rows = rows.map((item) =>
        item.id !== id
          ? item
          : { ...item, status: body.status ?? item.status, offlineSince: "offline" in body ? (body.offline ? SINCE : null) : item.offlineSince },
      );
      return json(rows.find((item) => item.id === id));
    }
    if (path === "/auth/session") return json({ mode: "token" });
    if (path === "/listings") return json(rows);
    if (id) return json(rows.find((item) => item.id === id));
    if (path === "/assumptions") return json({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: {}, suggestions: {} });
    if (path.startsWith("/events")) return json([]);
    return json({});
  });
});

afterEach(async () => {
  // Not every test mounts the desk.
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root!.render(<App />);
    await settle();
  });
}

const press = (text: string, within: ParentNode = document) =>
  act(async () => {
    const found = [...within.querySelectorAll("button")].find((button) => button.textContent === text);
    if (!found) throw new Error(`No button ${text}`);
    found.click();
    await settle();
  });

const openMenu = () =>
  act(async () => {
    host.querySelector<HTMLButtonElement>(".lp-more")!.click();
    await settle();
  });

const tagText = () => t("offline.tag", { date: monthDay(SINCE) });

describe("splitOffline", () => {
  it("takes out what has left the portal, but not what is passed, and keeps the order", () => {
    const all = [row("a", { offlineSince: SINCE }), row("b"), row("c", { offlineSince: SINCE, status: "pass" }), row("d", { offlineSince: SINCE })];
    const { listed, offline } = splitOffline(all);
    expect(listed.map((item) => item.id)).toEqual(["b", "c"]);
    expect(offline.map((item) => item.id)).toEqual(["a", "d"]);
  });
});

describe("the shortlist", () => {
  it("lists a listing that is gone at the end, with its date and last price", async () => {
    await mount("#/");
    expect([...host.querySelectorAll(".sl-title")].map((title) => title.textContent)).toEqual(["Home here", "Home gone"]);
    expect(host.querySelector(".sl-gone-title")!.textContent).toBe(t("offline.group"));
    const card = host.querySelector(".sl-gone")!;
    expect(card.textContent).toContain(tagText());
    expect(card.textContent).toContain(t("offline.lastPrice", { price: eur(362000) }));
    expect(card.textContent).toContain(t("offline.kept"));
  });

  it("leaves no empty list above the group when every listing is gone", async () => {
    rows = [row("gone", { offlineSince: SINCE })];
    await mount("#/");
    expect(host.querySelectorAll("ul.sl-rows")).toHaveLength(1);
  });

  it("shows no price and no 0 for an unknown one", async () => {
    rows = [row("gone", { offlineSince: SINCE }, null)];
    await mount("#/");
    const card = host.querySelector(".sl-gone")!;
    expect(card.textContent).not.toContain(t("offline.lastPrice", { price: "" }).trim());
    expect(card.textContent).not.toContain("€");
    expect(card.textContent).toContain("Connewitz, Leipzig");
  });

  it("moves it to Passed from the row, with Undo", async () => {
    await mount("#/");
    await press(t("offline.toPassed"));
    expect(patches).toEqual([["gone", { status: "pass" }]]);
    expect(host.querySelector(".sl-gone")).toBeNull();
    await press(t("toast.undo"));
    expect(patches.at(-1)).toEqual(["gone", { status: "open" }]);
    expect(host.querySelector(".sl-gone")).not.toBeNull();
  });

  it("gives a rental's last price as cold rent, and opens nothing when the keyboard reaches it", async () => {
    const rental = row("gone", { offlineSince: SINCE }, 900);
    rows = [{ ...rental, listing: { ...rental.listing, offer: "rent" } }];
    localStorage.setItem("duomo.filters", JSON.stringify({ offer: "rent" }));
    await mount("#/");
    const price = t("offline.lastPrice", { price: t("row.cold", { amount: eur(900) }) });
    expect(host.querySelector(".sl-gone")!.textContent).toContain(price);
    await act(async () => {
      host.querySelector<HTMLAnchorElement>(".sl-gone a")!.focus();
      await settle();
    });
    expect(window.location.hash).toBe("#/");
  });

  it.each([
    ["opens it on a phone", false],
    ["selects it beside the map", true],
  ])("takes a press on a card beside its links: %s", async (_, wide) => {
    vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
    await mount("#/");
    await act(async () => {
      host.querySelector<HTMLElement>(".sl-gone small")!.click();
      await settle();
    });
    expect(window.location.hash).toBe(wide ? "#/" : "#/listing/gone");
    if (wide) expect(host.querySelector(".sl-gone")!.classList.contains("on")).toBe(true);
  });

  it("lets a pick made earlier be taken back", async () => {
    sessionStorage.setItem("duomo.picks", JSON.stringify(["gone"]));
    await mount("#/");
    const box = () => host.querySelector<HTMLInputElement>(".sl-gone input");
    expect(box()!.checked).toBe(true);
    await act(async () => {
      box()!.click();
      await settle();
    });
    expect(box()).toBeNull();
  });

  it("offers to try again when passing fails", async () => {
    failing = 1;
    await mount("#/");
    await press(t("offline.toPassed"));
    expect(host.querySelector(".sl-gone")).not.toBeNull();
    await press(t("toast.retry"));
    expect(patches).toEqual([["gone", { status: "pass" }], ["gone", { status: "pass" }]]);
    expect(host.querySelector(".sl-gone")).toBeNull();
  });

  it("reports what went offline since the last visit", async () => {
    localStorage.setItem("duomo.lastVisit", JSON.stringify({ at: "2026-09-12T00:00:00.000Z", market: {} }));
    await mount("#/");
    await act(async () => {
      host.querySelector<HTMLButtonElement>(".sl-changes")!.click();
      await settle();
    });
    const entry = document.querySelector(".changes li")!;
    expect(entry.textContent).toContain(t("changes.offline"));
    expect(entry.textContent).toContain(`Home gone · ${t("changes.lastSeen", { date: monthDay(SINCE) })}`);
  });

  it("keeps a passed one among the passed rows, still marked", async () => {
    rows = [row("gone", { offlineSince: SINCE, status: "pass" })];
    localStorage.setItem("duomo.filters", JSON.stringify({ status: "pass" }));
    await mount("#/");
    expect(host.querySelector(".sl-gone")).toBeNull();
    expect(host.querySelector(".sl-row .sl-marks")!.textContent).toContain(tagText());
  });
});

describe("the listing page", () => {
  it("says since when in a banner and passes from it", async () => {
    await mount("#/listing/gone");
    const banner = () => host.querySelector(".lp-offline")!;
    expect(banner().textContent).toContain(t("offline.since", { date: monthDay(SINCE) }));
    await press(t("offline.toPassed"), banner());
    expect(patches).toEqual([["gone", { status: "pass" }]]);
    expect(banner().querySelector("button")).toBeNull();
  });

  it("marks it from the menu, and Undo takes the mark off", async () => {
    await mount("#/listing/here");
    expect(host.querySelector(".lp-offline")).toBeNull();
    await openMenu();
    await press(t("offline.mark"));
    expect(patches).toEqual([["here", { offline: true }]]);
    expect(host.querySelector(".lp-offline")).not.toBeNull();
    await press(t("toast.undo"));
    expect(patches.at(-1)).toEqual(["here", { offline: false }]);
    expect(host.querySelector(".lp-offline")).toBeNull();
  });

  it("offers to try again when marking fails", async () => {
    failing = 1;
    await mount("#/listing/here");
    await openMenu();
    await press(t("offline.mark"));
    expect(host.querySelector(".lp-offline")).toBeNull();
    await press(t("toast.retry"));
    expect(patches).toEqual([["here", { offline: true }], ["here", { offline: true }]]);
    expect(host.querySelector(".lp-offline")).not.toBeNull();
  });

  it("clears the mark from the menu without Undo, as the date cannot come back", async () => {
    await mount("#/listing/gone");
    await openMenu();
    await press(t("offline.unmark"));
    expect(patches).toEqual([["gone", { offline: false }]]);
    expect(host.querySelector(".lp-offline")).toBeNull();
    expect(document.querySelector(".ui-toast")!.textContent).toContain(t("toast.saved"));
    expect(document.querySelector(".ui-toast-action")).toBeNull();
  });
});
