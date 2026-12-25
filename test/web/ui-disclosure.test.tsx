/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { describe, expect, it } from "vitest";
import { Disclosure } from "../../web/src/ui/Disclosure";
import { mount } from "./ui-mount";

describe("Disclosure", () => {
  it("shows the summary only while closed", async () => {
    const host = await mount(
      <Disclosure title="Heating" summary="12 ct/kWh">
        <input aria-label="Gas" />
      </Disclosure>,
    );
    const head = host.querySelector("button")!;
    const body = host.querySelector<HTMLElement>(".ui-disclosure-body")!;
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(head.textContent).toContain("12 ct/kWh");
    expect(body.hidden).toBe(true);
    act(() => head.click());
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(head.textContent).not.toContain("12 ct/kWh");
    expect(body.hidden).toBe(false);
  });
});
