/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import type { Assumptions, DeskListing, Suggestions } from "../../web/src/api";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { ListingPage } from "../../web/src/listing/ListingPage";
import { Toaster } from "../../web/src/ui/Toast";
import { pageProps } from "./listing-mount";
import { button, complete, estimate, field, mount, rowOf, section, type, unmount } from "./valuation-mount";

const click = (text: string) => act(async () => button(text).click());
function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const calculations = () => section()!.textContent!;

const saleBand = (band: string) => ({
  name: "Musterkreis", stateName: "Bayern", year: 2024, band, kind: "apartment" as const, group: "apartment" as const,
});

describe("the calculations", () => {
  it("shows parking, the owner's own factors and saved rentals in the lines", () => {
    const rows = [1, 2, 3].map((n) => ({
      id: `r${n}`, offer: "rent" as const, city: "Musterstadt", propertyType: "house" as const, livingAreaM2: 140, priceEur: 1500, coldRentEur: null,
    }));
    const { rentEurPerM2: _rent, ...owner } = complete;
    const valuation = estimate(
      {},
      { ...owner, parkingRentEur: 50, outdoorWorksEur: 10_000, costMarketFactor: 1.1, yieldPercent: 14 },
      { rows, parkingEur: 20_000 },
    )!;
    mount(rowOf(valuation));
    expect(calculations()).toContain("monthly parking rent");
    expect(calculations()).toContain("from saved listings");
    expect(calculations()).not.toContain("Not entered");
  });

  it.each([
    ["bis unter 2000", "Up to"],
    ["10000 und mehr", "From"],
  ])("says which end of the sale band %s is open", (band, word) => {
    const valuation = estimate({ propertyType: "apartment" }, {}, { saleBand: saleBand(band), parkingEur: 15_000 })!;
    mount(rowOf(valuation, { propertyType: "apartment" }));
    expect(section()!.querySelector(".estimate-value")!.textContent!.toLowerCase()).toContain(word.toLowerCase());
  });

  it("shows the comparable the owner entered, with the parking added to the asking price", () => {
    const valuation = estimate({ propertyType: "apartment" }, { comparableEurPerM2: 3000 }, { parkingEur: 15_000 })!;
    const row = rowOf(valuation, { propertyType: "apartment" });
    row.analysis = { ...row.analysis, parkingEur: 15_000 };
    mount(row);
    expect(calculations()).toContain("parking");
  });

  it("asks for the homes of a multi-family house", () => {
    mount(rowOf(estimate({ propertyType: "multi" }, {}), { propertyType: "multi" }));
    expect(field("homes")).not.toBeNull();
    expect(field("grossFloorAreaM2")).toBeNull();
  });
});

describe("the form", () => {
  it("fills the level and the points from their helpers, and takes a level away again", async () => {
    mount(rowOf(estimate()));
    await click("Add a level");
    const remove = () => section()!.querySelectorAll<HTMLButtonElement>(".estimate-level button");
    expect(remove()).toHaveLength(2);
    act(() => remove()[1]!.click());
    expect(remove()).toHaveLength(0);

    const helpers = [...section()!.querySelectorAll(".estimate-helper")];
    const [level, points] = [helpers[1]!, helpers[2]!];
    for (const select of level.querySelectorAll("select")) choose(select, "4");
    act(() => level.querySelector("button")!.click());
    expect(field("standardLevel").value).toBe("4");
    choose(level.querySelector("select")!, "");
    expect(level.querySelector("button")!.disabled).toBe(true);

    choose(points.querySelector("select")!, "3");
    act(() => points.querySelector("button")!.click());
    expect(field("modernisationPoints").value).toBe("3");
  });

  it("saves choices and the source note, and clears what was saved", async () => {
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    mount(rowOf(estimate()), { onCorrect });
    await click("Save figures");
    expect(onCorrect).not.toHaveBeenCalled();
    choose(section()!.querySelector<HTMLSelectElement>('[name="valuation.kind"]')!, "end");
    type(field("sourceNote"), "report 2025");
    await click("Save figures");
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { kind: "end", sourceNote: "report 2025" } });
    expect(field("sourceNote").value).toBe("");
  });

  it.each([new Error("No room"), "unknown"])("keeps the figure when saving fails with %s, and retries", async (failure) => {
    const toast = document.body.appendChild(document.createElement("div"));
    const root = createRoot(toast);
    act(() => root.render(<Toaster />));
    const onCorrect = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
    mount(rowOf(estimate()), { onCorrect });
    type(field("rentEurPerM2"), "12");
    await click("Save figures");
    expect(section()!.querySelector('[role="alert"]')!.textContent).toBeTruthy();
    expect(field("rentEurPerM2").value).toBe("12");
    await act(async () => toast.querySelector<HTMLButtonElement>(".ui-toast-action")!.click());
    expect(onCorrect).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });
});

describe("leading to where a figure is entered", () => {
  it("focuses the fact on the Property tab", async () => {
    const row: DeskListing = rowOf(estimate({ plotAreaM2: null }), { plotAreaM2: null });
    function Page() {
      const [tab, setTab] = useState("value");
      return <ListingPage {...pageProps(row)} tab={tab as "value"} onTab={(next) => setTab(next!)} />;
    }
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => root.render(<Page />));
    act(() => [...host.querySelectorAll("button")].find((item) => item.textContent === "the plot area")!.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
    expect((document.activeElement as HTMLInputElement).name).toBe("plotAreaM2");
    act(() => root.unmount());
  });

  it("focuses the price index on the assumptions page", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const offer = { value: 3.5, detail: "", source: "Bundesbank", asOf: null, preliminary: false, lowPercent: null, highPercent: null };
    await act(async () =>
      root.render(
        <AssumptionsForm
          initial={DEFAULT_ASSUMPTIONS as Assumptions}
          states={[]}
          market={{ rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null }}
          suggestions={{ interest: offer, notary: null, register: null, commission: null } as unknown as Suggestions}
          section="market"
          onSave={vi.fn(async () => {})}
          onRefresh={vi.fn(async () => {})}
        />,
      ),
    );
    expect((document.activeElement as HTMLInputElement).name).toBe("constructionCostIndex");
    act(() => root.unmount());
    unmount();
  });
});
