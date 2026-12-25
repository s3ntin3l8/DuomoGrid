/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { ScoreRing } from "../../web/src/ui/ScoreRing";
import { mount } from "./ui-mount";

describe("ScoreRing", () => {
  it("shows the number, the verdict words and the band", async () => {
    const host = await mount(<ScoreRing score={72} verdict="worth a look" />);
    expect(host.textContent).toBe("72worth a look");
    expect(host.firstElementChild!.classList.contains("ui-score-worth-a-look")).toBe(true);
  });

  it("keeps a score of 0 as a score", async () => {
    const host = await mount(<ScoreRing score={0} verdict="careful" />);
    expect(host.textContent).toBe("0careful");
  });

  it("says not scored, without a number, when given no score", async () => {
    const host = await mount(<ScoreRing score={null} />);
    expect(host.textContent).toBe("Not scored");
    expect(host.textContent).not.toMatch(/\d/);
  });
});
