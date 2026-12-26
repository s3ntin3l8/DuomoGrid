/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, estimate, host as page, mount, rowOf } from "./valuation-mount";
import { RentIndexSettings } from "../../web/src/RentIndexSettings";
import { saveLanguage } from "../../web/src/i18n";
import { rentIndexEstimate } from "../../src/domain/valuation/rent-index.js";
import { testhausen } from "../fixtures/rent-index.js";

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

function indexFor(options: string[], over: { city?: string; area?: number } = {}) {
  return rentIndexEstimate({
    indexes: [testhausen],
    place: { city: over.city ?? "Testhausen", state: "HE", postalCode: null },
    home: { livingAreaM2: over.area ?? 95, yearBuilt: 1995, propertyType: "house" },
    choice: { id: testhausen.id, options },
    point: null,
    censusTable: null,
    now: new Date("2026-10-01T00:00:00Z"),
  });
}

function listing(options: string[], over: { city?: string; area?: number } = {}) {
  const rentIndex = indexFor(options, over);
  const owner = { rentIndex: { id: testhausen.id, options } };
  return rowOf(estimate({}, owner, { rentIndex }), { livingAreaM2: over.area ?? 95, yearBuilt: 1995 });
}

const panel = () => page.querySelector<HTMLElement>(".rent-index")!;

afterEach(() => {
  saveLanguage("en");
  vi.unstubAllGlobals();
});

describe("the Mietspiegel on a listing", () => {
  it("shows what the listing decides, what is not chosen and the result line by line", () => {
    mount(listing([]), { rentIndexes: [testhausen] });
    const text = panel().textContent!;
    expect(text).toContain("From the Mietspiegel of Testhausen, valid until 31 Dec 2099.");
    expect(text).toContain("filled in: built 1995");
    expect(text).toContain("filled in: the listing says: House");
    expect(text).toContain("not chosen, counted as 0");
    expect(text).toContain("Base rent€8.00 / m²");
    expect(text).toContain("Comparative rent€9.20 / m²");
    expect(text).toContain("Per month€874");
    expect(panel().querySelector("select[aria-label=Location]")).not.toBeNull();
  });

  it("saves a chosen option at once", async () => {
    const onCorrect = vi.fn(async () => {});
    mount(listing([]), { rentIndexes: [testhausen], onCorrect });
    act(() => panel().querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
    await settle();
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { rentIndex: { id: testhausen.id, options: ["lift"] } } });
  });

  it("shows a stored choice again", () => {
    mount(listing(["good", "lift"]), { rentIndexes: [testhausen] });
    expect(panel().querySelector<HTMLSelectElement>("select")!.value).toBe("good");
    expect(panel().querySelector<HTMLInputElement>("input[type=checkbox]")!.checked).toBe(true);
  });

  it("says a home is too large and opens the field for an own rent", () => {
    mount(listing([], { area: 200 }), { rentIndexes: [testhausen] });
    expect(panel().textContent).toContain("too large for the index, which covers 25 to 160 m²");
    act(() => button("Enter your own rent figure").click());
    expect(document.activeElement?.getAttribute("name")).toBe("valuation.rentEurPerM2");
  });

  it("gives a multi-family house the server's reason and no choices", () => {
    const home = { livingAreaM2: 400, yearBuilt: 1995, propertyType: "multi" as const };
    const rentIndex = rentIndexEstimate({
      indexes: [testhausen], place: { city: "Testhausen", state: "HE", postalCode: null }, home,
      choice: null, point: null, censusTable: null, now: new Date("2026-10-01T00:00:00Z"),
    });
    mount(rowOf(estimate(home, {}, { rentIndex }), home), { rentIndexes: [testhausen] });
    expect(panel().textContent).toContain("whole building's");
    expect(panel().textContent).not.toContain("too large");
    expect(panel().querySelector("fieldset")).toBeNull();
  });

  it("names a borrowed index, in German too", () => {
    saveLanguage("de");
    mount(listing([], { city: "Nebendorf" }), { rentIndexes: [testhausen] });
    expect(panel().textContent).toContain("Für diesen Ort ist keiner hinterlegt");
    expect(panel().textContent).toContain("Die Mietniveaus ließen sich nicht vergleichen.");
  });

  it("offers the loaded ones where none applies, and takes none by itself", async () => {
    const onCorrect = vi.fn(async () => {});
    mount(rowOf(estimate({}, {})), { rentIndexes: [testhausen], onCorrect });
    expect(panel().textContent).toContain("Use the Mietspiegel of a neighbouring town");
    expect(onCorrect).not.toHaveBeenCalled();
    const select = panel().querySelector("select")!;
    act(() => {
      select.value = testhausen.id;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() => button("Use it").click());
    await settle();
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { rentIndex: { id: testhausen.id, options: [] } } });
  });

  it("shows nothing new for a rental or a plot", () => {
    mount(rowOf(null), { rentIndexes: [testhausen] });
    expect(page.querySelector(".rent-index")).toBeNull();
  });
});

describe("the rent index card", () => {
  let root: Root;
  let host: HTMLElement;
  const calls: { method: string; path: string }[] = [];
  let answer = () => Response.json(testhausen);

  async function card(indexes = [testhausen]) {
    calls.length = 0;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", path });
      return answer();
    });
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () => root.render(<RentIndexSettings token="t" indexes={indexes} onChanged={async () => {}} />));
  }

  async function load(text: string) {
    const input = host.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File([text], "index.json")] });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await settle();
    await settle();
  }

  const press = async (label: string) => {
    act(() => [...document.querySelectorAll("button")].find((item) => item.textContent === label)!.click());
    await settle();
  };

  afterEach(() => {
    act(() => root.unmount());
    answer = () => Response.json(testhausen);
  });

  it("shows name, towns and validity, and a summary before anything is stored", async () => {
    await card([]);
    await load(JSON.stringify(testhausen));
    expect(host.textContent).toContain("Base rows: 3, from €7.00 to €9.00 per m²");
    expect(host.textContent).toContain("Good location: +7%");
    expect(host.textContent).toContain("Simple location: −5%");
    expect(calls).toEqual([]);
    await press("Save rent index");
    expect(calls).toEqual([{ method: "PUT", path: "/rent-indexes/testhausen-2025" }]);
  });

  it("says that it replaces a stored one", async () => {
    await card();
    expect(host.textContent).toContain("Valid from 1 Jan 2025 to 31 Dec 2099");
    await load(JSON.stringify(testhausen));
    expect(host.textContent).toContain("Saving replaces");
  });

  it("shows the server's message for a refused file and sends nothing for one that is no JSON", async () => {
    await card();
    await load("{");
    expect(host.querySelector("[role=alert]")?.textContent).toBe("This file is not valid JSON.");
    expect(calls).toEqual([]);
    answer = () => Response.json({ error: "base: gap: no row covers 90 to 100 m²." }, { status: 400 });
    await load(JSON.stringify({ ...testhausen, base: "none" }));
    expect(host.querySelector("[role=alert]")?.textContent).toBe("base: gap: no row covers 90 to 100 m².");
  });

  it("removes only after a confirmation", async () => {
    await card();
    await press("Remove");
    expect(calls).toEqual([]);
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find((item) => item.textContent === "Remove")!;
    act(() => confirm.click());
    await settle();
    expect(calls).toEqual([{ method: "DELETE", path: "/rent-indexes/testhausen-2025" }]);
  });
});
