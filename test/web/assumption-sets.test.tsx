/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types";
import type { Assumptions, AssumptionSet } from "../../web/src/api";
import { sameValues } from "../../web/src/assumptions/sameValues";
import { mountDesk, resetDevice, run, unmountDesk } from "./desk-mount";

const EVERYDAY = DEFAULT_ASSUMPTIONS as Assumptions;
const CAUTIOUS: Assumptions = { ...EVERYDAY, interestPercent: 5.5 };
const set = (id: string, name: string, assumptions: Assumptions): AssumptionSet => ({
  id, name, assumptions, updatedAt: "2026-12-01", summary: { equityEur: null, interestPercent: assumptions.interestPercent, monthlyBudgetEur: null },
});

/** The server's live values and sets, as far as this row reads and writes them. */
let live: Assumptions;
let sets: AssumptionSet[];
let calls: string[];
let refuseSaves: boolean;

const market = { rates: null, energy: null, oil: null, note: null };
const suggestions = { interest: null, notary: null, register: null, commission: null };
const response = () => ({ assumptions: live, states: [], market, suggestions });

function answer(path: string, method: string, body: Record<string, unknown>): [number, unknown] {
  if (path === "/assumptions" && method === "PUT") {
    if (refuseSaves) return [500, { error: "No." }];
    live = body as unknown as Assumptions;
    return [200, response()];
  }
  if (path === "/assumptions") return [200, response()];
  if (path === "/assumptions/sets" && method === "POST") {
    const name = String(body.name).trim();
    if (sets.some((held) => held.name.toLowerCase() === name.toLowerCase())) return [409, { error: "A set with this name already exists." }];
    sets = [...sets, set(name, name, live)];
    return [201, sets.at(-1)];
  }
  if (path === "/assumptions/sets") return [200, sets];
  const [, id, action] = /^\/assumptions\/sets\/([^/]+)(\/activate)?$/.exec(path) ?? [];
  if (id && action) {
    live = sets.find((held) => held.id === id)!.assumptions;
    return [200, response()];
  }
  if (id && method === "DELETE") {
    sets = sets.filter((held) => held.id !== id);
    return [204, null];
  }
  if (id && method === "PUT") {
    sets = sets.map((held) => (held.id === id ? set(id, String(body.name ?? held.name), body.fromCurrent ? live : held.assumptions) : held));
    return [200, sets.find((held) => held.id === id)];
  }
  if (path === "/listings" || path === "/events" || path === "/places" || path === "/rent-indexes") return [200, []];
  if (path === "/people") return [200, { me: "p1", people: [{ id: "p1", name: "Alex", notify: false }], notifications: null }];
  if (path === "/auth/session") return [200, { mode: "token" }];
  return [200, null];
}

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const button = (text: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === text || found.getAttribute("aria-label") === text);
const chips = () => all(".sets-row .ui-chip").map((chip) => chip.textContent);
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"].ui-dialog:not([inert])');
const click = (target: HTMLElement | undefined | null) => {
  if (!target) throw new Error("Nothing to click");
  return run(() => target.click(), 30);
};
const input = (label: string) =>
  all("label").find((found) => found.textContent?.startsWith(label))!.querySelector("input") as HTMLInputElement;
const type = (target: HTMLInputElement, value: string) =>
  run(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
const typeAndLeave = async (label: string, value: string) => {
  const target = input(label);
  await run(() => target.focus());
  await type(target, value);
  await run(() => target.blur(), 30);
};

beforeEach(() => {
  resetDevice();
  live = EVERYDAY;
  sets = [set("e", "Everyday", EVERYDAY), set("c", "Cautious", CAUTIOUS)];
  calls = [];
  refuseSaves = false;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") calls.push(`${method} ${path}`);
    const [status, body] = answer(path, method, init?.body ? JSON.parse(String(init.body)) : {});
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
});

afterEach(() => {
  unmountDesk();
  vi.unstubAllGlobals();
});

describe("named sets of assumptions", () => {
  it("marks the matching set, and says when none matches", async () => {
    await mountDesk("#/assumptions");
    expect(chips()).toEqual(["Everyday · in use", "Cautious", "New set"]);
    expect(button("Everyday · in use")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).not.toContain("not saved as a set");

    await typeAndLeave("Term, years", "25");
    expect(chips()).toEqual(["Everyday", "Cautious", "New set"]);
    expect(document.body.textContent).toContain("The current values are not saved as a set.");
  });

  it("asks before it activates, then shows the set's values", async () => {
    await mountDesk("#/assumptions");
    await click(button("Cautious"));
    expect(dialog()?.textContent).toContain("Use Cautious?");
    expect(dialog()?.textContent).toContain("Every listing is recalculated.");
    expect(calls).toEqual([]);

    await click(button("Cancel", dialog()!));
    expect(calls).toEqual([]);

    await click(button("Cautious"));
    await click(button("Use", dialog()!));
    expect(calls).toEqual(["POST /assumptions/sets/c/activate"]);
    expect(input("Interest rate").value).toBe("5.5");
    expect(chips()).toEqual(["Everyday", "Cautious · in use", "New set"]);
    await run(() => {}, 200);
    expect(document.activeElement).toBe(button("Cautious · in use"));
  });

  it("asks to save or discard a change that did not reach the server", async () => {
    await mountDesk("#/assumptions");
    refuseSaves = true;
    await typeAndLeave("Term, years", "25");

    await click(button("Cautious"));
    expect(dialog()?.textContent).toContain("Unsaved changes");
    refuseSaves = false;
    await click(button("Save", dialog()!));
    expect(live.termYears).toBe(25);
    expect(dialog()?.textContent).toContain("Use Cautious?");
  });

  it("discards a refused figure before it activates", async () => {
    await mountDesk("#/assumptions");
    await typeAndLeave("Term, years", "many");

    await click(button("Cautious"));
    expect(dialog()?.textContent).toContain("cannot be saved");
    expect(button("Save", dialog()!)).toBeUndefined();
    await click(button("Discard", dialog()!));
    expect(input("Term, years").value).toBe(String(EVERYDAY.termYears));
    expect(dialog()?.textContent).toContain("Use Cautious?");
  });

  it("asks again about a refused figure that is left after the save", async () => {
    await mountDesk("#/assumptions");
    refuseSaves = true;
    await typeAndLeave("Term, years", "25");
    await typeAndLeave("Interest rate", "many");

    await click(button("Cautious"));
    refuseSaves = false;
    await click(button("Save", dialog()!));
    expect(live.termYears).toBe(25);
    expect(dialog()?.textContent).toContain("cannot be saved");
    expect(button("Discard", dialog()!)).toBeDefined();
  });

  it("shows the server's message for a name that is taken and keeps the input", async () => {
    await mountDesk("#/assumptions");
    await click(button("New set"));
    await type(input("Name"), "cautious");
    await click(button("Save", dialog()!));
    expect(dialog()?.textContent).toContain("A set with this name already exists.");
    expect(input("Name").value).toBe("cautious");

    await type(input("Name"), "Family help");
    await click(button("Save", dialog()!));
    expect(dialog()).toBeNull();
    expect(chips()).toEqual(["Everyday · in use", "Cautious", "Family help · in use", "New set"]);
  });

  it("renames a set and overwrites it with the current values", async () => {
    await mountDesk("#/assumptions");
    await click(button("Options for Cautious"));
    await click(button("Rename"));
    await type(input("Name"), "Careful");
    await click(button("Save", dialog()!));
    expect(chips()).toEqual(["Everyday · in use", "Careful", "New set"]);

    await click(button("Options for Careful"));
    await click(button("Update with current values"));
    expect(chips()).toEqual(["Everyday · in use", "Careful · in use", "New set"]);
  });

  it("asks before it deletes a set", async () => {
    await mountDesk("#/assumptions");
    await click(button("Options for Cautious"));
    await click(button("Delete"));
    expect(dialog()?.textContent).toContain("Delete Cautious?");
    expect(calls).toEqual([]);
    await click(button("Delete", dialog()!));
    expect(calls).toEqual(["DELETE /assumptions/sets/c"]);
    expect(chips()).toEqual(["Everyday · in use", "New set"]);
  });

  it("ignores where a figure came from when it compares", () => {
    const followed = { ...EVERYDAY, interestProvenance: { source: "market", asOf: "2026-12-01", note: null } };
    expect(sameValues(EVERYDAY, followed)).toBe(true);
    expect(sameValues(EVERYDAY, { ...EVERYDAY, energyRates: { ...EVERYDAY.energyRates, gas: 9 } })).toBe(false);
  });
});
