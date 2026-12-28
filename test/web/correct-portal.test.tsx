/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, ListingPatch } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { Property } from "../../web/src/listing/Property";
import { Toaster } from "../../web/src/ui/Toast";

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

function row(listing: object, corrections: object | null, extra: object = {}): DeskListing {
  return {
    id: "a",
    listing: { offer: "buy", propertyType: "apartment", city: "Darmstadt", details: [], images: [], ...listing },
    analysis: { subscores: [] },
    descriptionFindings: null,
    analysisInputs: null,
    corrections,
    ...extra,
  } as unknown as DeskListing;
}

const saving = () => vi.fn<(body: ListingPatch) => Promise<void>>(async () => {});

function mount(listing: DeskListing, onCorrect = saving()) {
  act(() =>
    root.render(
      <>
        <Property row={listing} states={[{ id: "BY", name: "Bavaria" } as never]} onCorrect={onCorrect} />
        <Toaster />
      </>,
    ),
  );
  return onCorrect;
}

const control = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const described = (name: string) =>
  (control(name).getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => host.querySelector(`#${id}`)?.textContent);
const portalButtons = () => [...host.querySelectorAll("button")].filter((button) => button.textContent === t("corrections.usePortal"));
const press = (button: Element) => act(async () => (button as HTMLButtonElement).click());

function type(name: string, text: string) {
  const element = control(name);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, text);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a corrected fact", () => {
  it("has a line and a button under its own field only, and saves the portal's value alone", async () => {
    const onCorrect = mount(row({ livingAreaM2: 90, rooms: 3 }, { livingAreaM2: { portal: 82 } }));
    expect(described("livingAreaM2")).toEqual([t("corrections.portalSays", { value: "82 m²" })]);
    expect(portalButtons()).toHaveLength(1);
    expect(portalButtons()[0].getAttribute("aria-label")).toContain(t("correct.livingAreaName"));
    type("rooms", "4");
    await press(portalButtons()[0]);
    expect(onCorrect.mock.calls).toEqual([[{ livingAreaM2: 82 }]]);
    expect(control("rooms").value).toBe("4");

    mount(row({ livingAreaM2: 82, rooms: 3 }, {}), onCorrect);
    expect(portalButtons()).toHaveLength(0);
    expect(control("livingAreaM2").value).toBe("82");
    expect(control("rooms").value).toBe("4");
  });

  it("offers Undo, which sends the corrected value again", async () => {
    const onCorrect = mount(row({ livingAreaM2: 90 }, { livingAreaM2: { portal: 82 } }));
    await press(portalButtons()[0]);
    const undo = [...host.querySelectorAll("button")].find((button) => button.textContent === t("toast.undo"))!;
    await press(undo);
    expect(onCorrect.mock.calls).toEqual([[{ livingAreaM2: 82 }], [{ livingAreaM2: 90 }]]);
  });

  it("says that the portal states none, and empties the field", async () => {
    const onCorrect = mount(row({ condoFeeEur: 200 }, { condoFeeEur: { portal: null } }));
    expect(described("condoFeeEur")).toEqual([t("corrections.portalNone")]);
    await press(portalButtons()[0]);
    expect(onCorrect).toHaveBeenCalledWith({ condoFeeEur: null });
  });

  it("writes a type and a state by their name, and shows nothing for the point", () => {
    mount(
      row(
        { propertyType: "house", state: "BY" },
        { propertyType: { portal: "apartment" }, state: { portal: "BY" }, point: { portal: null } },
      ),
    );
    expect(described("propertyType")).toEqual([t("corrections.portalSays", { value: t("property.apartment") })]);
    expect(described("state")).toEqual([t("corrections.portalSays", { value: "Bavaria" })]);
    expect(portalButtons()).toHaveLength(2);
  });

  it.each([
    ["plotAreaM2", 400, "400 m²"],
    ["priceEur", 450000, "450000 euro"],
    ["commissionPercent", 3.57, "3.57 percent"],
    ["energyKwh", 120, "120 kWh/m²·a"],
    ["rooms", 3.5, "3.5"],
  ])("writes the portal's %s with its unit", (name, portal, value) => {
    mount(row({ [name]: 1 }, { [name]: { portal } }));
    expect(described(name)).toEqual([t("corrections.portalSays", { value })]);
  });

  it("names both the description's value and the correction", () => {
    mount(
      row({}, { condoFeeEur: { portal: 210 } }, {
        descriptionFindings: { items: [], filledFields: ["condoFeeEur"] },
        analysisInputs: { listing: { condoFeeEur: 240 }, market: {} },
      }),
    );
    expect(described("condoFeeEur")).toEqual([
      t("correct.fromDescription", { value: "240" }),
      t("corrections.portalSays", { value: "210 euro" }),
    ]);
  });

  it.each([{}, null])("has no line when the corrections are %j", (corrections) => {
    mount(row({ livingAreaM2: 90 }, corrections));
    expect(portalButtons()).toHaveLength(0);
    expect(control("livingAreaM2").hasAttribute("aria-describedby")).toBe(false);
  });
});
