/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { Card } from "../../web/src/ui/Card";
import { mount } from "./ui-mount";

describe("Card", () => {
  it("is a section that keeps the caller's class and name", async () => {
    const host = await mount(
      <Card className="extra" aria-label="Energy">
        Class B
      </Card>,
    );
    const card = host.querySelector("section")!;
    expect(card.className).toBe("ui-card extra");
    expect(card.getAttribute("aria-label")).toBe("Energy");
    expect(card.textContent).toBe("Class B");
  });
});
