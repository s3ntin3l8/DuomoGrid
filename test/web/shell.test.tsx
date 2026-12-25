/**
 * @vitest-environment jsdom
 */
import fs from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000,
    livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  };
}

const ROWS = [row("a"), row("b")];
const ASSUMPTIONS = { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null };

let host: HTMLDivElement;
let root: Root;

async function mount() {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<App />));
}

function unmount() {
  act(() => root.unmount());
  host.remove();
}

/** jsdom fires `hashchange` and `popstate` a task later. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const item = (title: string) => [...host.querySelectorAll("button.item")].find((found) => found.textContent?.includes(title));
const nav = (screen: string) => host.querySelector(`nav a[href="#/${screen}"]`);
const heading = () => host.querySelector(".detail h2")?.textContent;
const current = () => [...host.querySelectorAll('nav [aria-current="page"]')].map((link) => link.getAttribute("href"));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  window.history.replaceState(null, "", "#/");
  vi.stubGlobal("fetch", async (path: string) => {
    const one = ROWS.find((found) => path === `/listings/${found.id}`);
    const body = one ?? (path === "/listings" ? ROWS : path === "/assumptions" ? ASSUMPTIONS : path === "/ai/settings" ? null : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("the desk's addresses", () => {
  it("puts an opened listing in the address, and back returns to the shortlist", async () => {
    await mount();
    expect(host.querySelector(".shell.reading")).toBeNull();
    await click(item("Home b"));
    expect(window.location.hash).toBe("#/listing/b");
    expect(heading()).toBe("Home b");
    expect(current()).toEqual(["#/"]);

    await act(async () => {
      window.history.back();
      await settle();
    });
    expect(window.location.hash).toBe("#/");
    expect(host.querySelector(".shell.reading")).toBeNull();
  });

  it("shows the listing an address names when it is loaded directly", async () => {
    window.history.replaceState(null, "", "#/listing/b");
    await mount();
    expect(heading()).toBe("Home b");
  });

  it("shows no other listing for an address that names none", async () => {
    window.history.replaceState(null, "", "#/listing/gone");
    await mount();
    expect(host.querySelector(".detail")).toBeNull();
    expect(host.textContent).toContain("Listing not found.");
  });

  it("says an address is unknown when nothing is saved", async () => {
    vi.stubGlobal("fetch", async (path: string) => {
      const body = path === "/listings" ? [] : path === "/assumptions" ? ASSUMPTIONS : path === "/ai/settings" ? null : { mode: "token" };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    window.history.replaceState(null, "", "#/listing/gone");
    await mount();
    expect(host.textContent).toContain("Listing not found.");
  });

  it.each([
    ["address", "#/listing/a"],
    ["storage", "#/"],
  ])("never returns to an unknown id from the %s after saving the assumptions", async (from, back) => {
    const market = { rates: null, energy: null, oil: null, note: null };
    const suggestions = { interest: null, notary: null, register: null, commission: null };
    const fetched = window.fetch;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
      path === "/assumptions" ? new Response(JSON.stringify({ ...ASSUMPTIONS, market, suggestions }), { status: 200 }) : fetched(path, init),
    );
    if (from === "storage") sessionStorage.setItem("duomo.open", "gone");
    window.history.replaceState(null, "", from === "address" ? "#/listing/gone" : "#/");
    await mount();

    await click(nav("assumptions"));
    await act(async () => {
      host.querySelector("main form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await settle();
    });
    expect(window.location.hash).toBe(back);
  });

  it("keeps the picks and the open listing over navigation and a reload", async () => {
    await mount();
    for (const box of host.querySelectorAll('.pick input[type="checkbox"]')) await click(box);
    await click(item("Home b"));
    await click(nav("compare"));
    expect(host.querySelector(".compare")?.textContent).toContain("Home b");
    expect(current()).toEqual(["#/compare"]);

    unmount();
    await mount();
    expect(host.querySelector(".compare")?.textContent).toContain("Home a");
    await click(nav(""));
    expect(heading()).toBe("Home b");
  });

  it("asks for picks on an empty comparison", async () => {
    window.history.replaceState(null, "", "#/compare");
    await mount();
    expect(host.textContent).toContain("Pick two or three listings");
  });

  it("reaches the assumptions and locks from the settings, and keeps the address over the sign-in", async () => {
    await mount();
    await click(nav("settings"));
    expect(current()).toEqual(["#/settings"]);
    expect(host.querySelector('.settings-links a[href="#/assumptions"]')).not.toBeNull();

    await click([...host.querySelectorAll("button")].find((button) => button.textContent === "Lock"));
    expect(host.querySelector('input[name="token"]')).not.toBeNull();
    expect(window.location.hash).toBe("#/settings");
    const input = host.querySelector<HTMLInputElement>('input[name="token"]');
    if (input) input.value = "again";
    await act(async () => {
      input?.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await settle();
    });
    expect(current()).toEqual(["#/settings"]);
  });
});

describe("the navigation at each width", () => {
  const css = fs.readFileSync("web/src/shell.css", "utf8");

  /** The shell's rules that apply at this width, as a plain stylesheet: jsdom ignores media queries. */
  function rulesAt(width: number): string {
    const media = /@media ([^{]+)\{((?:[^{}]*\{[^}]*\})*)\s*\}/g;
    let out = css.replace(media, "");
    for (const [, query, body] of css.matchAll(media)) {
      const min = Number(/min-width: (\d+)px/.exec(query!)?.[1] ?? 0);
      const max = Number(/max-width: (\d+)px/.exec(query!)?.[1] ?? Infinity);
      if (width >= min && width <= max) out += body;
    }
    return out;
  }

  async function shown(width: number) {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = rulesAt(width);
    await mount();
    const links = [...host.querySelectorAll("nav a")]
      .filter((link) => getComputedStyle(link).display !== "none")
      .map((link) => link.getAttribute("href")!.slice(2) || "shortlist");
    const bar = getComputedStyle(host.querySelector(".desk-bar")!);
    const frame = getComputedStyle(host.querySelector(".frame")!);
    const result = { links, position: bar.position, frame: frame.flexDirection };
    style.remove();
    return result;
  }

  it("is a bottom bar at 375 px", async () => {
    expect(await shown(375)).toEqual({ links: ["shortlist", "map", "compare", "ask", "settings"], position: "fixed", frame: "column" });
  });

  it("is a rail at 880 px", async () => {
    expect(await shown(880)).toEqual({ links: ["shortlist", "compare", "ask", "settings"], position: "sticky", frame: "row" });
  });

  it("is a top bar at 1360 px", async () => {
    const result = await shown(1360);
    expect(result.links).toEqual(["shortlist", "compare", "assumptions", "ask", "settings"]);
    expect(result.frame).toBe("column");
    expect(result.position).not.toMatch(/fixed|sticky/);
  });
});
