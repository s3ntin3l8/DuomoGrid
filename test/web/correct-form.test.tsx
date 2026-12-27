/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { energySourceOf } from "../../src/domain/ingest.js";
import type { DeskListing } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { FUEL_OPTIONS, Property } from "../../web/src/listing/Property";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function row(listing: object, extra: object = {}): DeskListing {
  return {
    id: "a",
    listing: { offer: "buy", propertyType: "apartment", city: "Darmstadt", details: [], images: [], ...listing },
    analysis: { subscores: [] },
    descriptionFindings: null,
    analysisInputs: null,
    ...extra,
  } as unknown as DeskListing;
}

function mount(listing: DeskListing, onCorrect = vi.fn(async () => {})) {
  act(() => root.render(<Property row={listing} states={[]} onCorrect={onCorrect} />));
  return onCorrect;
}

const control = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`);

function type(name: string, text: string) {
  const element = control(name)!;
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, text);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

const save = () => act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("the correction form", () => {
  it("sends only the fields that were typed", async () => {
    const onCorrect = mount(row({ condoFeeEur: 200, energySource: "Gas", street: "Testweg 1" }));
    type("condoFeeEur", "320,5");
    type("commissionPercent", "0");
    type("postalCode", " 80331 ");
    type("energySource", "");
    await save();
    expect(onCorrect).toHaveBeenCalledWith({ condoFeeEur: 320.5, commissionPercent: 0, postalCode: "80331", energySource: null });
  });

  it("leaves a field filled from the description empty and names the value in its hint", async () => {
    const onCorrect = mount(
      row({}, {
        descriptionFindings: { items: [], filledFields: ["condoFeeEur", "energySource"] },
        analysisInputs: { listing: { condoFeeEur: 240, energySource: "Pellets" }, market: {} },
      }),
    );
    for (const [name, value] of [["condoFeeEur", "240"], ["energySource", "Pellets"]]) {
      expect(control(name)!.value).toBe("");
      const hint = host.querySelector(`#${control(name)!.getAttribute("aria-describedby")}`);
      expect(hint?.textContent).toBe(t("correct.fromDescription", { value }));
    }
    await save();
    expect(onCorrect).not.toHaveBeenCalled();
  });

  it("keeps a stored fuel outside the list", () => {
    mount(row({ energySource: "Kohle" }));
    expect(control("energySource")!.value).toBe("Kohle");
  });

  it("offers exactly labels the server keeps as they are", () => {
    for (const label of FUEL_OPTIONS) expect(energySourceOf(label)).toBe(label);
  });

  it("shows no condo fee or commission for a rental, and no heating or energy for a plot", () => {
    mount(row({ offer: "rent" }));
    expect(control("condoFeeEur")).toBeNull();
    expect(control("commissionPercent")).toBeNull();
    expect(control("energySource")).not.toBeNull();
    mount(row({ propertyType: "land" }));
    for (const name of ["energySource", "heatingSystem", "energyKwh", "energyClass", "yearRefurbished"]) expect(control(name)).toBeNull();
    expect(control("commissionPercent")).not.toBeNull();
  });
});
