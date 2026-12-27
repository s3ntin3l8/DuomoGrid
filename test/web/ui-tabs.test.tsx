/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tabs } from "../../web/src/ui/Tabs";
import { mount, press, step } from "./ui-mount";

afterEach(() => vi.restoreAllMocks());

describe("Tabs", () => {
  it("keeps the open tab in the middle of a row that scrolls", async () => {
    // jsdom lays nothing out: a row 200 px wide with tabs of 100 px each.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return [...this.parentElement!.children].indexOf(this) * 100;
    });
    // A pressed tab is drawn smaller, which must not move the row.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 1 } as DOMRect);
    const tabs = ["a", "b", "c", "d"].map((id) => ({ id, label: id, content: id }));
    const host = await mount(<Tabs label="Listing" defaultValue="c" tabs={tabs} />);
    const list = host.querySelector('[role="tablist"]')!;
    expect(list.scrollLeft).toBe(150);
    await step(() => host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[3]!.focus());
    expect(list.scrollLeft).toBe(250);
  });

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
