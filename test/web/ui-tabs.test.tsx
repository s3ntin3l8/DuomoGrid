/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { Tabs } from "../../web/src/ui/Tabs";
import { mount, press, step } from "./ui-mount";

describe("Tabs", () => {
  it("moves with the arrow keys", async () => {
    const host = await mount(
      <Tabs
        label="Listing"
        tabs={[
          { id: "overview", label: "Overview", content: "Reasons" },
          { id: "costs", label: "Costs", content: "Calculator" },
        ]}
      />,
    );
    const [overview, costs] = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(host.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Listing");
    await step(() => overview!.focus());
    await step(() => press("ArrowRight"));
    expect(document.activeElement).toBe(costs);
    expect(costs!.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toBe("Calculator");
    await step(() => press("ArrowLeft"));
    expect(document.activeElement).toBe(overview);
    expect(overview!.getAttribute("aria-selected")).toBe("true");
  });
});
