/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { Toaster } from "../../web/src/ui/Toast";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { Compare } from "../../web/src/Compare";
import { EveryTab } from "./listing-mount";
import { PriceHistoryBlock } from "../../web/src/PriceHistory";
import type { DeskListing } from "../../web/src/api";
import { saveLanguage } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

// The real map needs a canvas. This stands in for dragging a pin.
let drags = 0;
vi.mock("../../web/src/Map", () => ({
  // Each press drags the pin a little further.
  ListingMap: ({ onMove }: { onMove: (id: string, latitude: number, longitude: number) => void }) => (
    <button type="button" onClick={() => onMove("a", 49.8 + ++drags / 100, 8.6)}>pin</button>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string, over: Partial<ListingInput> = {}, extra: Partial<DeskListing> = {}): DeskListing {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000,
    livingAreaM2: 100, plotAreaM2: null, rooms: 3, city: "Darmstadt", district: null, postalCode: "64283", state: "HE",
    propertyType: "apartment", yearBuilt: 1990, yearRefurbished: null, energyClass: "C", energyKwh: 90,
    energyCert: "demand", heating: null, heatingSystem: null, energySource: null, condoFeeEur: 300, coldRentEur: null,
    warmRentEur: null, commissionPercent: null, features: [], snippet: "", leasehold: false, groundRentEur: null,
    images: [], details: [], description: null, parkingSpaces: 1, parkingType: "garage", parkingPriceEur: 20000,
    rentContract: null, ...over,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
    ...extra,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

/** The dialog is outside the desk's own element. */
const render = (node: ReactNode) => act(async () => root.render(node));

/** Type into a controlled input, so React's own onChange runs. */
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

const press = (name: string) => act(async () => button(name).click());

/** Follow a navigation link. jsdom fires `hashchange` a task later. */
const follow = (name: string) =>
  act(async () => {
    const found = [...host.querySelectorAll<HTMLAnchorElement>("nav a")].find((item) => item.textContent?.includes(name));
    if (!found) throw new Error(`No link "${name}"`);
    found.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

/** Radix tabs choose on mousedown. jsdom fires `hashchange` a task later. */
const openTab = (name: string) =>
  act(async () => {
    const found = [...host.querySelectorAll('[role="tab"]')].find((item) => item.textContent === name);
    if (!found) throw new Error(`No tab "${name}"`);
    found.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

/** Removing sits in the header's menu, which is drawn outside the desk. */
const remove = async () => {
  const inBody = (name: string) =>
    act(async () => {
      const found = [...document.body.querySelectorAll("button")].find((item) => item.textContent === name);
      if (!found) throw new Error(`No button "${name}"`);
      found.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  await act(async () => {
    host.querySelector<HTMLButtonElement>(".lp-more")?.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await inBody("Entfernen");
  await inBody("Entfernen");
};

const submit = (form: HTMLFormElement | null) =>
  act(async () => {
    form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "#/");
  saveLanguage("de");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  saveLanguage("en");
  vi.unstubAllGlobals();
});

describe("the price history in German", () => {
  const history = (points: [string | null, number][], totalChangeEur: number, startedBasis = "list") =>
    ({
      points: points.map(([at, priceEur]) => ({ at, priceEur })),
      startedBasis,
      startedAt: "2026-01-02",
      daysOnMarket: 3,
      firstKnownPriceEur: points[0][1],
      totalChangeEur,
      totalChangePct: (totalChangeEur / points[0][1]) * 100,
      reductions: totalChangeEur < 0 ? 1 : 0,
      increases: totalChangeEur > 0 ? 2 : 0,
    }) as unknown as DeskListing["priceHistory"];

  it("describes a cut that started on the portal", async () => {
    const priceHistory = history([[null, 400000], ["2026-01-05", 380000]], -20000, "portal");
    await render(<PriceHistoryBlock row={row("a", {}, { priceHistory })} />);
    expect(host.textContent).toContain("Preisverlauf");
    expect(host.textContent).toContain("Seit 3 Tagen auf dem Portal");
    expect(host.textContent).toContain("gesunken");
    expect(host.textContent).toContain("Früher, laut Portal");
    expect(host.querySelector("svg")?.getAttribute("aria-label")).toContain("dann");
  });

  it("describes a raise and an unchanged price", async () => {
    const raised = history([["2026-01-02", 380000], ["2026-01-05", 400000]], 20000);
    await render(<PriceHistoryBlock row={row("a", {}, { priceHistory: raised })} />);
    expect(host.textContent).toContain("gestiegen");
    const once = history([["2026-01-02", 900]], 0);
    await render(<PriceHistoryBlock row={row("a", { offer: "rent" }, { priceHistory: once })} />);
    expect(host.textContent).toContain("Kaltmiete");
    expect(host.textContent).toContain("unverändert");
  });
});

describe("the comparison in German", () => {
  it("labels every row", async () => {
    const rows = [row("a"), row("b", { offer: "rent", priceEur: 1200 })];
    await render(<Compare rows={rows} saved={rows} assumptions={null} onAdd={vi.fn()} onRemove={vi.fn()} />);
    const labels = [...host.querySelectorAll("tbody th[scope=row]")].map((cell) => cell.textContent);
    expect(labels).toHaveLength(18);
    expect(labels).toContain("Art");
    expect(labels).toContain("Hausgeld");
    expect(host.querySelector("h1")?.textContent).toBe("Vergleich");
  });
});

/** Types into a field as a person does, so the form hears of it. */
async function typeInto(field: HTMLInputElement | null | undefined, value: string) {
  await act(async () => {
    if (!field) throw new Error("Nothing to type into");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("the listing page in German", () => {
  const detail = (listing: DeskListing, onCorrect = vi.fn(async () => {}), onRemove = vi.fn(async () => {})) => (
    <EveryTab row={listing} onCorrect={onCorrect} onRemove={onRemove} aiConfigured={true} onExtractAi={vi.fn(async () => Promise.reject("no"))} onLoadInquiry={vi.fn(async () => Promise.reject("no"))} />
  );

  it("names the facts, the highest price and the cohort", async () => {
    const listing = row("a", {}, {
      maxOffer: { budgetPriceEur: 300000, scorePriceEur: 400000, scoreTarget: 70 },
      cohort: { count: 3, medianEurPerM2: 3000, deltaPct: 12 },
      rentComparison: {
        rentCount: 2,
        medianColdRentEur: 1100,
        horizon: {
          horizonYears: 10, unrecoverableBuyMonthlyEur: 900, averageRentMonthlyEur: 1200,
          netWealthBuyEur: 100000, netWealthRentEur: 90000, buyAdvantageEur: 10000,
        },
      },
    } as unknown as Partial<DeskListing>);
    await render(detail(listing));
    expect(host.textContent).toContain("Bedarfsausweis");
    expect(host.textContent).toContain("Garage");
    expect(host.textContent).toContain("unter dem Angebotspreis");
    expect(host.textContent).toContain("über dem Angebotspreis");
    expect(host.textContent).toContain("Median");
  });

  it("labels the portal's own figures and a contract", async () => {
    const listing = row("a", {
      offer: "rent", priceEur: 1200, rentContract: "indexed", bedrooms: 2, listedAt: "2026-01-02",
      portalPreviousPriceEur: 1300, portalMarketEurPerM2: 12, portalMarketLowEurPerM2: 10, portalMarketHighEurPerM2: 14,
      heatingSystem: "Fernwärme",
    } as never, { cohort: { count: 3, medianEurPerM2: 11, deltaPct: null } });
    await render(detail(listing));
    expect(host.textContent).toContain("Fernwärme");
    expect(host.textContent).toContain("Schlafzimmer");
    expect(host.textContent).toContain("Früherer Preis laut Portal");
    expect(host.textContent).toContain("Indexmiete");
    expect(host.textContent).toContain("bis");
    await render(detail(row("b", { offer: "rent", priceEur: 900, rentContract: null } as never)));
    // A contract the exposé does not state gets no line.
    expect(host.textContent).not.toContain("Vertrag:");
  });

  it("says while a land value is looked up and when there is none", async () => {
    const block = (pending: boolean, miss: boolean) => (
      <EveryTab row={row("a", { city: "" }, { status: "parked" })} landPending={pending} landMiss={miss} />
    );
    await render(block(true, false));
    expect(host.textContent).toContain("nachgeschlagen");
    expect(host.textContent).toContain("parked");
    await render(block(false, true));
    expect(host.textContent).toContain("Bodenrichtwert");
  });

  it("says in German why a correction and an AI request failed", async () => {
    const onCorrect = vi.fn(() => Promise.reject("no"));
    await render(detail(row("a", { description: { object: "Ruhige Lage." } as never }), onCorrect));
    const form = host.querySelector<HTMLInputElement>('input[name="rooms"]')?.closest("form") ?? null;
    const rooms = form?.querySelector<HTMLInputElement>('input[name="rooms"]');
    await typeInto(rooms, "viele");
    await submit(form);
    expect(host.textContent).toContain("Zimmer muss eine Zahl oder leer sein.");
    await typeInto(rooms, "4");
    await submit(form);
    expect(host.textContent).toContain("Speichern nicht möglich.");
    expect(onCorrect).toHaveBeenCalledTimes(1);

    const extract = [...host.querySelectorAll("button")].find((item) => item.className === "chip");
    await act(async () => extract?.click());
    expect(host.textContent).toContain("Die KI-Auswertung ist fehlgeschlagen.");
    await press("Fragen entwerfen");
    expect(host.textContent).toContain("Die Fragen konnten nicht erstellt werden.");
  });
});

describe("the assumptions in German", () => {
  it("saves what was typed into a field", async () => {
    const onSave = vi.fn(async () => {});
    await render(
      <>
        <AssumptionsForm initial={DEFAULT_ASSUMPTIONS} states={[]} market={{} as never} suggestions={{} as never} onSave={onSave} onRefresh={vi.fn(async () => {})} />
        <Toaster />
      </>,
    );
    // Every section open, so each field can be typed into.
    for (const head of host.querySelectorAll<HTMLButtonElement>('.ui-disclosure-head[aria-expanded="false"]')) await act(async () => head.click());
    const fields = () => host.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]');
    for (let index = 0; index < fields().length; index++) {
      await act(async () => fields()[index]!.focus());
      await type(fields()[index]!, fields()[index]!.getAttribute("value") === "" ? "150" : "7");
      await act(async () => fields()[index]!.blur());
    }
    const fixed = host.querySelectorAll<HTMLInputElement>('input[name="equityMode"]')[1]!;
    await act(async () => fixed.click());
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ equityMode: "eur", termYears: 7, horizonYears: 7, rentGrowthPercent: 7, interestProvenance: expect.objectContaining({ source: "user" }) }),
      { accept: undefined, pin: undefined },
    );
    expect(host.textContent).toContain("Gespeichert");
  });

  it("asks for a market figure at once and says when the market was read again", async () => {
    const suggestion = { value: 9.5, detail: "", source: "Bundesbank", asOf: null, preliminary: false };
    const onSave = vi.fn(async () => {});
    await render(
      <>
        <AssumptionsForm
          initial={DEFAULT_ASSUMPTIONS}
          states={[]}
          market={{} as never}
          suggestions={{ interest: suggestion, notary: suggestion, register: suggestion, commission: suggestion, energy: { gas: suggestion } } as never}
          onSave={onSave}
          onRefresh={vi.fn(async () => {})}
        />
        <Toaster />
      </>,
    );
    for (const pin of [...host.querySelectorAll("button")].filter((item) => item.textContent === "Eigenen Wert behalten")) {
      await act(async () => pin.click());
    }
    for (const use of [...host.querySelectorAll("button")].filter((item) => item.textContent?.endsWith("verwenden"))) {
      await act(async () => use.click());
    }
    for (const field of ["interest", "notary", "register", "commission", "gas"]) {
      expect(onSave).toHaveBeenCalledWith(expect.anything(), { accept: undefined, pin: [field] });
      expect(onSave).toHaveBeenCalledWith(expect.anything(), { accept: [field], pin: undefined });
    }
    await press("Markt neu lesen");
    expect(host.textContent).toContain("Die Marktdaten wurden neu gelesen.");
  });
});

describe("the desk's messages in German", () => {
  const AI = { provider: "none", baseUrl: "", model: "", hasApiKey: false, autoExtractOnSave: false, configured: false };
  const ASSUMPTIONS = { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null };

  function serve(mode: string, fail: (path: string, init?: RequestInit) => number | null, rows = [row("a"), row("b")]) {
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      const status = fail(path, init);
      if (status) return new Response("<html></html>", { status });
      const one = rows.find((item) => path === `/listings/${item.id}`);
      const body = one ? one : path === "/listings" ? rows : path === "/ai/settings" ? AI : path === "/assumptions" ? ASSUMPTIONS : { mode };
      return new Response(JSON.stringify(body), { status: 200 });
    });
  }

  it("says the session expired behind a proxy", async () => {
    serve("proxy", (path) => (path === "/listings" ? 401 : null));
    await render(<App />);
    expect(host.textContent).toContain("Die Sitzung ist beendet");
  });

  it("returns to the token form when the token is refused, and takes a new one", async () => {
    localStorage.setItem("duomo.token", "old");
    let refuse = true;
    serve("token", (path) => (refuse && path === "/listings" ? 401 : null));
    await render(<App />);
    const input = host.querySelector<HTMLInputElement>('input[name="token"]');
    expect(input).not.toBeNull();
    refuse = false;
    if (input) input.value = "new";
    await submit(input?.closest("form") ?? null);
    expect(localStorage.getItem("duomo.token")).toBe("new");
  });

  it("saves a status and notes, and tests an AI connection", async () => {
    localStorage.setItem("duomo.token", "test-token");
    const writes: string[] = [];
    let answer: object = { ok: true, model: "m", latencyMs: 5 };
    const rows = [row("a")];
    const ai = { ...AI, provider: "openai", baseUrl: "http://localhost:11434/v1", model: "m", configured: true };
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (init?.method === "PATCH") writes.push(String(init.body));
      const body = path.startsWith("/listings/") ? rows[0] : path === "/listings" ? rows : path === "/assumptions" ? ASSUMPTIONS : path === "/ai/settings" ? ai : path === "/ai/test" ? answer : path === "/ai/models" ? { models: [] } : { mode: "token" };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    window.history.replaceState(null, "", "#/listing/a");
    await render(<App />);
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".lp-status button")].find((item) => item.textContent === "Besichtigung")?.click());
    const notes = host.querySelector("textarea")!;
    await act(async () => notes.focus());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(notes, "Ruhig");
      notes.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => notes.blur());
    expect(writes).toHaveLength(2);

    await follow("Einstellungen");
    await press("Verbindung testen");
    expect(host.textContent).toContain("Verbunden");
    answer = { ok: false };
    await press("Verbindung testen");
    expect(host.querySelector(".error")?.textContent).toBe("Der Verbindungstest ist fehlgeschlagen.");
  });

  it("moves a pin, corrects and removes a listing", async () => {
    localStorage.setItem("duomo.token", "test-token");
    let broken = false;
    serve("token", (_path, init) => (broken && init?.method === "PATCH" ? 502 : null), [row("a", { latitude: 49.8, longitude: 8.6 } as never), row("b")]);
    window.history.replaceState(null, "", "#/listing/a");
    await render(<App />);
    await openTab("Objekt");
    await submit(host.querySelector<HTMLInputElement>('input[name="rooms"]')?.closest("form") ?? null);
    expect(host.textContent).not.toContain("Anfrage fehlgeschlagen");

    await follow("Karte");
    await press("pin");
    expect(host.textContent).toContain("Gespeichert");
    broken = true;
    await press("pin");
    expect(host.textContent).toContain("Speichern nicht möglich");

    broken = false;
    await follow("Merkliste");
    const open = [...host.querySelectorAll<HTMLAnchorElement>("a.sl-title")].find((item) => item.textContent?.includes("Home a"));
    await act(async () => {
      open?.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    await remove();
    // The desk goes back over the confirm dialog's history entry before it moves to the shortlist.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(host.textContent).toContain("Angebot entfernt.");
  });

  it("reports on saving the AI settings and on its models", async () => {
    localStorage.setItem("duomo.token", "test-token");
    let saved: object = { ...AI, provider: "openai", model: "m", configured: true };
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (path === "/ai/test") return Promise.reject("no");
      if (path === "/ai/models") return new Response(JSON.stringify({ message: "kaputt" }), { status: 502 });
      const body = path === "/listings" ? [] : path === "/assumptions" ? ASSUMPTIONS : path === "/ai/settings" ? (init?.method === "PUT" ? saved : { ...AI, provider: "openai", baseUrl: "http://localhost:11434/v1", model: "m" }) : { mode: "token" };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    await render(<App />);
    await follow("Einstellungen");
    await press("Verbindung testen");
    expect(host.textContent).toContain("Der Verbindungstest ist fehlgeschlagen.");

    const manual = host.querySelector<HTMLSelectElement>('option[value="__manual__"]')?.closest("select");
    await act(async () => {
      if (manual) manual.value = "__manual__";
      manual?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const custom = [...host.querySelectorAll("label")].find((item) => item.textContent?.startsWith("Eigene"))?.querySelector("input");
    if (custom) await type(custom, "other");
    expect(custom?.value).toBe("other");

    await press("KI-Einstellungen speichern");
    expect(host.textContent).toContain("Gespeichert (");
    saved = { ...AI };
    await press("KI-Einstellungen speichern");
    expect(host.textContent).toContain("Gespeichert (KI ausgeschaltet oder unvollständig).");
  });

  it("says in German that the assistant failed", async () => {
    localStorage.setItem("duomo.token", "test-token");
    const rows = [row("a")];
    vi.stubGlobal("fetch", async (path: string) => {
      if (path === "/ai/chat") return Promise.reject("no");
      const body = path.startsWith("/listings/") ? rows[0] : path === "/listings" ? rows : path === "/assumptions" ? ASSUMPTIONS : path === "/ai/settings" ? { ...AI, configured: true } : { mode: "token" };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    await render(<App />);
    // The full page: from 760 px the navigation's entry opens the panel instead.
    await act(async () => {
      window.location.hash = "#/ask";
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    const prompt = [...host.querySelectorAll<HTMLButtonElement>(".assistant-starter")].at(-1);
    await act(async () => prompt?.click());
    expect(host.textContent).toContain("Die Chat-Anfrage ist fehlgeschlagen.");
  });

  it("keeps the choice when the device cannot store it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    saveLanguage("en");
    expect(document.documentElement.lang).toBe("en");
    vi.restoreAllMocks();
  });

  it("compares two listings and reports a failed removal", async () => {
    localStorage.setItem("duomo.token", "test-token");
    serve("token", (_path, init) => (init?.method === "DELETE" || init?.method === "PATCH" ? 502 : null));
    await render(<App />);
    for (const box of host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      await act(async () => box.click());
    }
    await follow("Vergleich");
    expect(host.querySelector("h1")?.textContent).toBe("Vergleich");

    await follow("Merkliste");
    const open = [...host.querySelectorAll("button")].find((item) => item.textContent?.includes("Home a"));
    await act(async () => open?.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    await openTab("Objekt");
    const form = host.querySelector<HTMLInputElement>('input[name="rooms"]')?.closest("form") ?? null;
    await typeInto(form?.querySelector('input[name="rooms"]'), "4");
    await submit(form);
    expect(host.textContent).toContain("Anfrage fehlgeschlagen (502).");
    await remove();
    expect(host.textContent).toContain("Anfrage fehlgeschlagen (502).");
  });
});
