/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types";
import type { Assumptions, MarketSnapshot, Suggestions } from "../../web/src/api";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { AssumptionsSections } from "../../web/src/AssumptionsSkeleton";
import { useRoute } from "../../web/src/route";

const INITIAL = DEFAULT_ASSUMPTIONS as Assumptions;
const MARKET = { rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null } as MarketSnapshot;
const SUGGESTIONS = { interest: null, notary: null, register: null, commission: null } as unknown as Suggestions;
const TITLES = ["Your money", "Financing", "Buying costs", "Heating", "Owning and renting", "Building a house", "Market today", "Where you look"];

let root: Root;
let host: HTMLDivElement;
let width: number;
let changed: Set<() => void>;
const scrolled = vi.fn();

function Page() {
  const { route } = useRoute();
  return (
    <AssumptionsForm section={route.section} initial={INITIAL} states={[]} market={MARKET} suggestions={SUGGESTIONS} onSave={async () => {}} onRefresh={async () => {}} />
  );
}

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));
async function mount(hash = "#/assumptions") {
  window.history.replaceState(null, "", hash);
  await act(async () => root.render(<Page />));
}
const links = () => [...host.querySelectorAll<HTMLAnchorElement>(".settings-nav a")];
const link = (title: string) => links().find((found) => found.firstElementChild?.textContent === title)!;
const heads = () => [...host.querySelectorAll<HTMLButtonElement>(".ui-disclosure-head")];
const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const shown = (element: Element) => element.closest("[hidden]") == null;

beforeEach(() => {
  localStorage.clear();
  width = 1360;
  changed = new Set();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return width >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity);
    },
    addEventListener: (_: string, listener: () => void) => changed.add(listener),
    removeEventListener: (_: string, listener: () => void) => changed.delete(listener),
  }));
  vi.stubGlobal("scrollTo", scrolled);
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled(this.id);
  };
  scrolled.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
});

describe("the assumptions as cards", () => {
  it("shows every section open beside a list of them at 1360 px", async () => {
    await mount();
    expect(heads()).toHaveLength(0);
    expect([...host.querySelectorAll(".settings-card > h2")].map((found) => found.textContent)).toEqual(TITLES);
    expect(links().map((found) => found.firstElementChild?.textContent)).toEqual(TITLES);
    expect(link("Heating").querySelector(".meta")?.textContent).toBe("6 fuels");
    expect(link("Heating").getAttribute("href")).toBe("#/assumptions/heating");
    for (const name of ["interest", "notary", "electric", "buildEurPerM2", "constructionCostIndex"]) expect(shown(field(name))).toBe(true);
    expect([...host.querySelectorAll(".settings-card")].every((card) => card.querySelector("input, select") && shown(card.querySelector("input, select")!))).toBe(true);
  });

  it("is collapsible without a list at 390 px", async () => {
    width = 390;
    await mount();
    expect(links()).toHaveLength(0);
    expect(heads().map((head) => head.getAttribute("aria-expanded"))).toEqual(["true", "true", "false", "false", "false", "false", "false", "false"]);
  });

  it("goes to the section a click in the list names, and marks it", async () => {
    await mount();
    await act(async () => link("Heating").click());
    await settle();
    expect(window.location.hash).toBe("#/assumptions/heating");
    expect(link("Heating").getAttribute("aria-current")).toBe("true");
    expect(links().filter((found) => found.hasAttribute("aria-current"))).toHaveLength(1);
    expect(scrolled).toHaveBeenLastCalledWith("assumptions-heating");
  });

  it("shows the top for a section it does not have", async () => {
    await mount("#/assumptions/nothing");
    expect(scrolled).toHaveBeenCalledWith(0, 0);
    expect(links().some((found) => found.hasAttribute("aria-current"))).toBe(false);
  });

  it("keeps a figure that was typed and not saved, through a link and a narrower window", async () => {
    await mount();
    const term = [...host.querySelectorAll("label")].find((found) => found.textContent?.startsWith("Term, years"))!.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(term, "abc");
      term.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => link("Heating").click());
    await settle();
    expect(term.value).toBe("abc");
    width = 390;
    await act(async () => changed.forEach((listener) => listener()));
    expect(heads()).toHaveLength(8);
    expect(term.isConnected).toBe(true);
    expect(term.value).toBe("abc");
  });

  it.each([390, 1360])("puts the focus where the two links to a field point, at %i px", async (at) => {
    width = at;
    await mount("#/assumptions/market");
    expect(document.activeElement).toBe(field("constructionCostIndex"));
    expect(shown(field("constructionCostIndex"))).toBe(true);
    await act(async () => {
      window.location.hash = "#/assumptions/building";
    });
    await settle();
    expect(document.activeElement).toBe(field("buildEurPerM2"));
    expect(shown(field("buildEurPerM2"))).toBe(true);
  });

  it("has all eight placeholders as cards while loading", async () => {
    await act(async () => root.render(<AssumptionsSections />));
    expect([...host.querySelectorAll(".settings-card > h2")].map((found) => found.textContent)).toEqual(TITLES);
  });
});
