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

const INITIAL = DEFAULT_ASSUMPTIONS as Assumptions;
const STATES = [{ id: "SN", name: "Saxony", tax: 5.5 }];
const MARKET = { rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null } as MarketSnapshot;
const offer = { value: 3.52, detail: "", source: "Bundesbank", asOf: null, preliminary: false, lowPercent: null, highPercent: null };
const SUGGESTIONS = { interest: offer, notary: null, register: null, commission: null } as unknown as Suggestions;

let root: Root;
let host: HTMLDivElement;

const form = (initial: Assumptions, onSave = vi.fn(async () => {})) => (
  <AssumptionsForm initial={initial} states={STATES} market={MARKET} suggestions={SUGGESTIONS} onSave={onSave} onRefresh={vi.fn(async () => {})} />
);
const render = (node: React.ReactNode) => act(async () => root.render(node));
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const button = (text: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === text);
const click = (target: Element | undefined | null) =>
  act(async () => {
    if (!target) throw new Error("Nothing to click");
    (target as HTMLElement).click();
    await settle();
  });
/** The head of a section, found by its title. */
const head = (title: string) =>
  [...host.querySelectorAll<HTMLButtonElement>(".ui-disclosure-head")].find((found) => found.querySelector(".ui-disclosure-title")?.textContent === title);
const input = (label: string) =>
  [...host.querySelectorAll("label")].find((found) => found.textContent?.startsWith(label))?.querySelector("input") as HTMLInputElement;
const type = (target: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
/** Type a new figure and leave the field, which saves it. */
const typeAndLeave = async (target: HTMLInputElement, value: string) => {
  await act(async () => target.focus());
  await type(target, value);
  await act(async () => {
    target.blur();
    await settle();
  });
};

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the assumptions page", () => {
  it("opens the two that change often and shows a key figure on each closed section", async () => {
    await render(form({ ...INITIAL, defaultState: "SN" }));

    expect(head("Your money")?.getAttribute("aria-expanded")).toBe("true");
    expect(head("Financing")?.getAttribute("aria-expanded")).toBe("true");
    for (const [title, figure] of [
      ["Buying costs", "11.07 % in Saxony"],
      ["Heating", "6 fuels"],
      ["Owning and renting", "7 figures"],
      ["Market today", "not available"],
      ["Where you look", "Saxony"],
    ] as const) {
      expect(head(title)?.getAttribute("aria-expanded")).toBe("false");
      expect(head(title)?.querySelector(".ui-disclosure-summary")?.textContent).toBe(figure);
    }
    await click(head("Your money"));
    expect(head("Your money")?.textContent).toContain("20 %");
  });

  it("counts no transfer tax while no state is chosen", async () => {
    await render(form(INITIAL));
    expect(head("Buying costs")?.textContent).toContain("5.57 % plus transfer tax");
  });

  it("saves a change at once, and accepting a suggestion says so to the server", async () => {
    const onSave = vi.fn(async () => {});
    await render(form(INITIAL, onSave));

    await typeAndLeave(input("Term, years"), "25");
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ termYears: 25 }), { accept: undefined, pin: undefined });

    await click(button("Use 3.52 %"));
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ interestPercent: 3.52, interestProvenance: expect.objectContaining({ source: "market" }) }),
      { accept: ["interest"], pin: undefined },
    );
    expect(host.querySelector(".save-bar")).toBeNull();
  });

  it("keeps a section open, and a typed figure, when newer values arrive", async () => {
    await render(form(INITIAL));
    await click(head("Market today"));
    await type(input("Term, years"), "25");
    await render(form({ ...INITIAL, interestPercent: 3.52 }));
    expect(head("Market today")?.getAttribute("aria-expanded")).toBe("true");
    expect(input("Interest rate").value).toBe("3.52");
    expect(input("Term, years").value).toBe("25");
  });
});
