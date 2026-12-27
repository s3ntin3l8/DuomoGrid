/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { complete, estimate, field, mount, rowOf, section } from "./valuation-mount";

const { modernisationPoints: _points, ...owner } = complete;
const LINE = "Modernisation points are not needed: built in 2026.";

describe("the points of a new house", () => {
  it("has no field for them and says why, in the form and in the calculations", () => {
    mount(rowOf(estimate({ yearBuilt: 2026 }, owner), { yearBuilt: 2026 }));
    expect(field("modernisationPoints")).toBeNull();
    expect(section()!.querySelector("form")!.textContent).toContain(LINE);
    expect(section()!.querySelector("form")!.textContent).not.toContain("Work out the modernisation points");
    const steps = [...section()!.querySelectorAll(".estimate-step")].filter((step) => step.textContent!.includes("Modernisation points"));
    // Once in the cost calculation and once in the income one.
    expect(steps.map((step) => step.querySelector("dd")!.textContent)).toEqual([LINE, LINE]);
  });

  it("has the field for an older one", () => {
    mount(rowOf(estimate({ yearBuilt: 2000 }, owner), { yearBuilt: 2000 }));
    expect(field("modernisationPoints")).not.toBeNull();
    expect(section()!.textContent).not.toContain("are not needed");
  });
});
