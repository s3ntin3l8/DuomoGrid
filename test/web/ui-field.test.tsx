/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { Field } from "../../web/src/ui/Field";
import { mount } from "./ui-mount";

describe("Field", () => {
  it("ties the label, the hint and the error to the input", async () => {
    const host = await mount(<Field label="Equity" hint="In euro" error="Enter a number" />);
    const input = host.querySelector("input")!;
    expect(input.labels?.[0]?.textContent).toBe("Equity");
    const described = input.getAttribute("aria-describedby")!.split(" ");
    expect(described.map((id) => document.getElementById(id)?.textContent)).toEqual(["In euro", "Enter a number"]);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("is not marked invalid or described without them", async () => {
    const host = await mount(<Field label="Equity" />);
    const input = host.querySelector("input")!;
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });
});
