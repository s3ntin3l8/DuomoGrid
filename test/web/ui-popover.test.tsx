/**
 * @vitest-environment jsdom
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Popover } from "../../web/src/ui/Popover";
import { mount, press, step } from "./ui-mount";

beforeAll(() => {
  // jsdom has none, and the popover measures its arrow and anchor with it.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe("Popover", () => {
  it("opens beside its trigger and returns focus on Escape", async () => {
    const host = await mount(
      <Popover trigger={<button type="button">Sort</button>} label="Sort by">
        <button type="button">Price</button>
      </Popover>,
    );
    const trigger = host.querySelector("button")!;
    await step(() => {
      trigger.focus();
      trigger.click();
    });
    const panel = document.querySelector('[role="dialog"]')!;
    expect(panel.getAttribute("aria-label")).toBe("Sort by");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await step(() => press("Escape"));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
