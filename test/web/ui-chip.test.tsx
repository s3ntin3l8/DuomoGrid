/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { describe, expect, it } from "vitest";
import { Chip } from "../../web/src/ui/Chip";
import { mount } from "./ui-mount";

function Toggle() {
  const [on, setOn] = useState(false);
  return (
    <Chip pressed={on} onPressedChange={setOn}>
      Buy
    </Chip>
  );
}

describe("Chip", () => {
  it("toggles aria-pressed", async () => {
    const host = await mount(<Toggle />);
    const chip = host.querySelector("button")!;
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    act(() => chip.click());
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    act(() => chip.click());
    expect(chip.getAttribute("aria-pressed")).toBe("false");
  });
});
