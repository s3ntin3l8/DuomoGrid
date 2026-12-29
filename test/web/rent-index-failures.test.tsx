/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_WAIT } from "./app-wait";
import { button, estimate, host as page, mount, rowOf } from "./valuation-mount";
import { App } from "../../web/src/App";
import { RentIndexSettings } from "../../web/src/RentIndexSettings";
import { filledIn, summarizeRentIndex } from "../../web/src/rentIndexModel";
import { Toaster } from "../../web/src/ui/Toast";
import { rentIndexEstimate } from "../../src/domain/valuation/rent-index.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import { testhausen } from "../fixtures/rent-index.js";

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
const click = async (element: Element) => {
  act(() => (element as HTMLElement).click());
  await settle();
};
const named = (label: string, within = "") =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find((item) => item.textContent === label)!;
// For what arrives with a request: a loaded runner can take longer than one settle().
const until = <T,>(check: () => T) =>
  vi.waitFor(async () => {
    await settle();
    return check();
  }, APP_WAIT);
const present = (selector: string) =>
  until(() => {
    const element = document.querySelector(selector);
    expect(element).not.toBeNull();
    return element!;
  });

function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function estimateFor(options: string[], city = "Testhausen") {
  return rentIndexEstimate({
    indexes: [testhausen],
    place: { city, state: "HE", postalCode: null },
    home: { livingAreaM2: 95, yearBuilt: 1995, propertyType: "house" },
    choice: { id: testhausen.id, options },
    point: null,
    censusTable: null,
    now: new Date("2026-10-01T00:00:00Z"),
  })!;
}

function listing(options: string[], city?: string) {
  const owner = { rentIndex: { id: testhausen.id, options } };
  return rowOf(estimate({}, owner, { rentIndex: estimateFor(options, city) }), { livingAreaM2: 95, yearBuilt: 1995 });
}

describe("choices on a listing", () => {
  let toaster: Root | undefined;

  function withToasts() {
    toaster = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => toaster!.render(<Toaster />));
  }

  afterEach(() => {
    act(() => toaster?.unmount());
    toaster = undefined;
  });

  it("replaces a chosen location and lets it go again", async () => {
    const onCorrect = vi.fn(async () => {});
    mount(listing(["good"]), { rentIndexes: [testhausen], onCorrect });
    const select = () => page.querySelector<HTMLSelectElement>(".rent-index select")!;
    choose(select(), "simple");
    await settle();
    expect(onCorrect).toHaveBeenLastCalledWith({ valuation: { rentIndex: { id: testhausen.id, options: ["simple"] } } });
    choose(select(), "");
    await settle();
    expect(onCorrect).toHaveBeenLastCalledWith({ valuation: { rentIndex: { id: testhausen.id, options: [] } } });
  });

  it("takes a checked feature off", async () => {
    const onCorrect = vi.fn(async () => {});
    mount(listing(["lift"]), { rentIndexes: [testhausen], onCorrect });
    await click(page.querySelector(".rent-index input[type=checkbox]")!);
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { rentIndex: { id: testhausen.id, options: [] } } });
  });

  it("stops using a borrowed index, and offers to try again when that fails", async () => {
    withToasts();
    const onCorrect = vi.fn(async () => {
      throw new Error("offline");
    });
    mount(listing([], "Nebendorf"), { rentIndexes: [testhausen], onCorrect });
    await click(button("Stop using this Mietspiegel"));
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { rentIndex: null } });
    onCorrect.mockImplementation(async () => {});
    await click(named("Retry"));
    expect(onCorrect).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain("Saved");
  });

  it("offers to try again when borrowing fails", async () => {
    withToasts();
    const onCorrect = vi.fn(async () => {
      throw new Error("offline");
    });
    mount(rowOf(estimate({}, {})), { rentIndexes: [testhausen], onCorrect });
    choose(page.querySelector<HTMLSelectElement>(".rent-index select")!, testhausen.id);
    await click(button("Use it"));
    await click(named("Retry"));
    expect(onCorrect).toHaveBeenCalledTimes(2);
  });
});

describe("the rent index card when something goes wrong", () => {
  let root: Root;
  let host: HTMLElement;
  let answer: () => Response;
  const onChanged = vi.fn(async () => {});

  async function card() {
    answer = () => Response.json(testhausen);
    vi.stubGlobal("fetch", async () => answer());
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () =>
      root.render(
        <>
          <RentIndexSettings token="t" indexes={[testhausen]} onChanged={onChanged} />
          <Toaster />
        </>,
      ),
    );
  }

  const input = () => host.querySelector<HTMLInputElement>("input[type=file]")!;

  async function load(value: unknown) {
    Object.defineProperty(input(), "files", { configurable: true, value: value ? [new File([JSON.stringify(value)], "i.json")] : [] });
    await act(async () => void input().dispatchEvent(new Event("change", { bubbles: true })));
    await settle();
    await settle();
  }

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("refuses to replace one index with a file for another", async () => {
    await card();
    await click(named("Replace"));
    await load({ ...testhausen, id: "elsewhere" });
    expect(host.querySelector("[role=alert]")?.textContent).toContain('the id "elsewhere", not "testhausen-2025"');
    // A cancelled file dialog changes nothing.
    await load(null);
    expect(named("Save rent index")).toBeUndefined();
  });

  it("keeps the summary when saving fails, until it is cancelled", async () => {
    await card();
    await load(testhausen);
    answer = () => Response.json({ error: "No room left." }, { status: 500 });
    await click(named("Replace", ".rent-index-preview"));
    expect(host.querySelector("[role=alert]")?.textContent).toBe("No room left.");
    await click(named("Cancel"));
    expect(host.querySelector(".rent-index-preview")).toBeNull();
    expect(host.querySelector(".error")).toBeNull();
  });

  it("says that removing failed, and leaves the dialog alone on cancel", async () => {
    await card();
    await click(named("Remove"));
    await click(named("Cancel", "[role=dialog]"));
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await click(named("Remove"));
    await click(document.querySelector('[role=dialog] button[aria-label="Close"]')!);
    expect(document.querySelector("[role=dialog]")).toBeNull();
    answer = () => Response.json({}, { status: 500 });
    await click(named("Remove"));
    await click(named("Remove", "[role=dialog]"));
    expect(document.querySelector(".ui-toaster [role=alert]")?.textContent).not.toBe("");
  });
});

describe("rent indexes on the desk's settings screen", () => {
  let root: Root;
  let host: HTMLDivElement;
  let reads: { indexes: number; listings: number };
  let works: { indexes: boolean; listings: boolean };

  async function open() {
    reads = { indexes: 0, listings: 0 };
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
      if (path.startsWith("/rent-indexes")) {
        if (init?.method === "DELETE") return json({});
        reads.indexes += 1;
        return works.indexes ? json([testhausen]) : json({}, 500);
      }
      if (path === "/listings") {
        reads.listings += 1;
        return works.listings ? json([]) : json({}, 500);
      }
      if (path === "/assumptions") return json({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null });
      if (path === "/places") return json({ places: [] });
      if (path.startsWith("/events")) return json([]);
      if (path === "/ai/settings") return json(null);
      return json({ mode: "token" });
    });
    localStorage.setItem("duomo.token", "test-token");
    // The dialogs closed above go back through history a task later, which would undo the address set here.
    await until(() => expect(window.history.state?.duomoDepth ?? 0).toBe(0));
    window.history.replaceState(null, "", "#/settings");
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () => root.render(<App />));
  }

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("reads indexes and listings again after a removal, even when the listings fail", async () => {
    works = { indexes: true, listings: true };
    await open();
    const remove = await present(`button[aria-label="Remove ${testhausen.name}"]`);
    const before = { ...reads };
    works.listings = false;
    await click(remove);
    await click(
      await until(() => {
        const confirm = named("Remove", "[role=dialog]");
        expect(confirm).toBeDefined();
        return confirm;
      }),
    );
    await until(() => expect(reads).toEqual({ indexes: before.indexes + 1, listings: before.listings + 1 }));
  });

  it("says in the card that they cannot be read, and offers to try again", async () => {
    works = { indexes: false, listings: true };
    await open();
    const card = await present("#settings-rent-indexes .load-failed");
    expect(reads.indexes).toBeGreaterThan(0);
    expect(card.textContent).toContain("Rent indexes (Mietspiegel) did not load");
    const before = reads.indexes;
    works.indexes = true;
    await click(card.querySelector("button")!);
    await until(() => {
      expect(reads.indexes).toBeGreaterThan(before);
      expect(host.querySelector("#settings-rent-indexes .load-failed")).toBeNull();
    });
  });
});

describe("what a file and an option say", () => {
  it("summarizes nothing for a group or an option that cannot be read", () => {
    expect(summarizeRentIndex({ ...testhausen, groups: [{ label: "Lift", choose: "some", options: [] }] })).toBeNull();
    expect(summarizeRentIndex({ ...testhausen, groups: [{ label: "Lift", choose: "any", options: [{ label: "Lift" }] }] })).toBeNull();
  });

  it("gives no year as a reason when the year is unknown", () => {
    const [age, type] = testhausen.groups;
    const home = { yearBuilt: null, propertyType: "house" };
    const applied = estimateFor([]);
    expect(filledIn(age!, applied, home)[0]!.reasons).toEqual([]);
    expect(filledIn(type!, applied, home)[0]!.reasons).toEqual([{ kind: "type", propertyType: "house" }]);
  });
});
