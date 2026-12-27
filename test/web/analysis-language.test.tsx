/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { saveNumberStyle } from "../../web/src/format";
import { saveLanguage } from "../../web/src/i18n";
import { Overview } from "../../web/src/listing/Overview";
import { ScoreRing } from "../../web/src/ui/ScoreRing";
import { CASES, run } from "../domain/text-fixtures.js";
import { mount } from "./ui-mount";

const analysis = run(CASES.find((item) => item.name === "old gas flat")!);
const row = { analysis, maxOffer: null, listing: { offer: "buy" } } as unknown as DeskListing;

afterEach(() => {
  act(() => {
    saveLanguage("en");
    saveNumberStyle("en");
  });
});

describe("the analysis in the desk's language", () => {
  it("shows a flag and a verdict in German", async () => {
    saveLanguage("de");
    saveNumberStyle("de");
    const host = await mount(
      <>
        <Overview row={row} notes="" onNotes={() => undefined} />
        <ScoreRing score={analysis.score} verdict={analysis.verdict} />
      </>,
    );
    expect(host.textContent).toContain("Hohes Hausgeld");
    expect(host.textContent).toContain("4,89 EUR/m² im Monat.");
    expect(host.querySelector(".ui-score-verdict")?.textContent).toBe("Vorsicht");
    // The colour still follows the server's English verdict.
    expect(host.querySelector(".ui-score-careful")).not.toBeNull();
    expect(host.textContent).not.toContain("High condo fee");
  });

  it("shows them in English with the device's number format", async () => {
    saveNumberStyle("de");
    const host = await mount(<Overview row={row} notes="" onNotes={() => undefined} />);
    expect(host.textContent).toContain("High condo fee");
    expect(host.textContent).toContain("4,89 EUR/m2 per month.");
  });
});
