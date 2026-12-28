/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, ListingPatch } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { MultiCosts } from "../../web/src/listing/KindCosts";

type Unit = NonNullable<DeskListing["units"]>[number];

const unit = (label: string, coldRentEur: number | null, more: Partial<Unit> = {}): Unit => ({
  label, areaM2: 50, coldRentEur, vacant: false, origin: "text", ...more,
});
const fields = ({ label, areaM2, coldRentEur, vacant }: Unit) => ({ label, areaM2, coldRentEur, vacant });

function row(units: Unit[] | null, coldRentSource: DeskListing["coldRentSource"] = "listing", listingRent: number | null = 2000): DeskListing {
  const listing = {
    offer: "buy", propertyType: "multi", priceEur: 800000, livingAreaM2: 200, plotAreaM2: null, rooms: null,
    city: "Darmstadt", postalCode: "64283", state: "HE", yearBuilt: 1970, energyClass: "D", condoFeeEur: null,
    coldRentEur: listingRent, features: [], images: [], details: [],
  } as unknown as ListingInput;
  return {
    id: "l1", listing, analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }), units, coldRentSource,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (listing: DeskListing, onPatch?: (body: ListingPatch) => Promise<unknown>) =>
  act(() => root.render(<MultiCosts row={listing} budget={null} onPatch={onPatch} />));
const block = () => host.querySelector(".calc-units") as HTMLElement;
const cells = () => [...block().querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
const button = (name: string) =>
  [...block().querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent) === name)!;
const press = (name: string) => act(async () => button(name).click());
const input = (name: string) => {
  const label = [...block().querySelectorAll("label")].find((item) => item.textContent?.startsWith(name))!;
  return label.querySelector("input") ?? label.parentElement!.querySelector("input")!;
};

function type(label: string, value: string) {
  const field = input(label);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const two = [unit("Left", 600), unit("Right", 700)];

describe("the units of a multi-family house", () => {
  it("shows a vacant unit as vacant and an unknown rent as not stated, with no figure per m²", () => {
    render(row([unit("Left", 600), unit("Empty", null, { vacant: true }), unit("Right", null)]));
    expect(cells()).toEqual([
      ["Left", "50 m²", "€600", "€12.00"],
      ["Empty", "50 m²", "vacant", "—"],
      ["Right", "50 m²", "not stated", "—"],
    ]);
    expect(block().textContent).toContain("From the seller's text.");
    expect(block().textContent).not.toContain("€0");
  });

  it("says which units lack a rent and which figure stands in", () => {
    render(row([unit("Left", 600), unit("Right", null), unit("", null)]));
    expect(block().textContent).toContain("No cold rent is stated for Right, Unit 3, so the listing's own figure is used.");
    render(row([unit("Right", null)], "listing", null));
    expect(block().textContent).toContain("and the listing states none either.");
  });

  it("says how many rented units the rent comes from", () => {
    render(row([...two, unit("Empty", null, { vacant: true })], "units"));
    expect(host.querySelector(".calc-band")!.textContent).toContain("a month, cold, 2 rented units");
    expect(block().textContent).not.toContain("No cold rent is stated");
  });

  it("marks only the seller's units once the user has one of their own", () => {
    render(row([unit("Left", 600), unit("Mine", 700, { origin: "user" })]));
    expect(block().textContent).not.toContain("From the seller's text.");
    expect(cells().map((cell) => cell[0])).toEqual(["Leftfrom the seller's text", "Mine"]);
  });

  it("sends the whole list when a unit is added", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Add a unit");
    type("Name", "Attic");
    type("Size in m²", "40");
    type("Cold rent", "450");
    await press("Save unit");
    expect(onPatch).toHaveBeenCalledWith({
      units: [...two.map(fields), { label: "Attic", areaM2: 40, coldRentEur: 450, vacant: false }],
    });
    expect(document.activeElement).toBe(button("Add a unit"));
  });

  it("sends the whole list when a unit is edited or marked vacant", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Edit Right");
    act(() => input("Vacant").click());
    await press("Save unit");
    expect(onPatch).toHaveBeenCalledWith({
      units: [fields(two[0]), { label: "Right", areaM2: 50, coldRentEur: null, vacant: true }],
    });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Edit Right");
  });

  it("sends nothing for a unit saved as it was", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Edit Left");
    await press("Save unit");
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("sends the rest when a unit is removed", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Edit Left");
    await press("Remove unit");
    expect(onPatch).toHaveBeenCalledWith({ units: [fields(two[1])] });
  });

  it("edits and removes the row that was opened when two units are identical", async () => {
    const onPatch = vi.fn(async (_body: ListingPatch) => {});
    const twins = [unit("", 600), unit("", 600)];
    render(row(twins), onPatch);
    await press("Edit Unit 2");
    type("Cold rent", "650");
    await press("Save unit");
    expect(onPatch).toHaveBeenLastCalledWith({ units: [fields(twins[0]), { ...fields(twins[1]), coldRentEur: 650 }] });
    render(row(twins), onPatch);
    await press("Edit Unit 2");
    await press("Remove unit");
    expect(onPatch).toHaveBeenLastCalledWith({ units: [fields(twins[0])] });
  });

  it("closes the form on Escape or Cancel and goes back to the unit's button", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Edit Right");
    act(() => {
      input("Name").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(block().querySelector("form")).toBeNull();
    expect(document.activeElement).toBe(button("Edit Right"));
    await press("Edit Left");
    await press("Cancel");
    expect(document.activeElement).toBe(button("Edit Left"));
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("goes back to the server's list on Discard after a failed save", async () => {
    const onPatch = vi.fn(async () => {
      throw new Error("offline");
    });
    render(row(two), onPatch);
    await press("Edit Left");
    await press("Remove unit");
    await press("Discard");
    expect(cells().map((cell) => cell[0])).toEqual(["Left", "Right"]);
    expect(block().textContent).not.toContain("The units are not saved.");
  });

  it("refuses a rent of 0 and keeps the form open", async () => {
    const onPatch = vi.fn(async () => {});
    render(row(two), onPatch);
    await press("Edit Left");
    type("Cold rent", "0");
    await press("Save unit");
    expect(onPatch).not.toHaveBeenCalled();
    expect(block().textContent).toContain("Enter a number above 0");
  });

  it("keeps a change that did not arrive and sends it again", async () => {
    const onPatch = vi.fn(async (_body: ListingPatch) => {});
    onPatch.mockRejectedValueOnce(new Error("offline"));
    render(row(two), onPatch);
    await press("Edit Left");
    await press("Remove unit");
    expect(cells().map((cell) => cell[0])).toEqual(["Right"]);
    expect(block().textContent).toContain("The units are not saved.");
    await press("Save again");
    expect(onPatch).toHaveBeenLastCalledWith({ units: [fields(two[1])] });
    expect(block().textContent).not.toContain("The units are not saved.");
  });

  it("offers the first unit when there is none, and shows no block on the list's row", () => {
    render(row([]), vi.fn());
    expect(button("Add a unit")).toBeDefined();
    render(row(null, null), vi.fn());
    expect(host.querySelector(".calc-units")).toBeNull();
  });
});
