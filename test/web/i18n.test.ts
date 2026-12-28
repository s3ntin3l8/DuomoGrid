/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest";
import { de } from "../../web/src/i18n/de";
import { en } from "../../web/src/i18n/en";
import { loadLanguage, plural, saveLanguage, t } from "../../web/src/i18n";

/** Messages that read the same in German: names, and German words or plain figures already used in English. */
const SAME_IN_BOTH = [
  "checklist.state.ok", "checklist.state.problem",
  "app.name", "app.monogram", "sets.name",
  "detail.status",
  "desk.exportTitle",
  "corrections.squareMetres", "corrections.energyKwh",
  "facts.perM2",
  "heritage.source",
  "intro.appName",
  "land.zone",
  "nearby.kindergarten",
  "row.warm", "shortlist.statusTabs",
  "band.source",
  "broadband.title", "broadband.source",
  "ai.presetAnthropic",
  "field.gas",
  "summary.buyingIn",
  "theme.system",
  "thisPhone.server",
];

beforeEach(() => localStorage.clear());

describe("desk messages", () => {
  it("fills placeholders and leaves an unknown one in place", () => {
    expect(t("app.savedCount", { count: 3 })).toBe("3 saved");
    expect(t("ai.saved", { provider: "openai", model: "m" })).toBe("Saved (openai · m).");
    expect(t("app.savedCount")).toBe("{count} saved");
  });

  it("reads a missing or broken stored value as English", () => {
    expect(loadLanguage()).toBe("en");
    localStorage.setItem("duomo.language", "fr");
    expect(loadLanguage()).toBe("en");
    expect(t("nav.settings")).toBe("Settings");
  });

  it("stores the choice and marks the document", () => {
    saveLanguage("de");
    expect(localStorage.getItem("duomo.language")).toBe("de");
    expect(document.documentElement.lang).toBe("de");
    expect(t("nav.settings")).toBe("Einstellungen");
    saveLanguage("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it.each([
    ["en", ["0 cuts", "1 cut", "2 cuts"]],
    ["de", ["0 Preissenkungen", "1 Preissenkung", "2 Preissenkungen"]],
  ] as const)("picks the plural form in %s", (language, expected) => {
    saveLanguage(language);
    expect([0, 1, 2].map((count) => plural(count, "history.listCuts.one", "history.listCuts.other"))).toEqual(expected);
  });

  it("has a German text of its own for every message that is not a name", () => {
    const same = Object.keys(en).filter((key) => en[key as keyof typeof en] === de[key as keyof typeof en]);
    expect(same.sort()).toEqual([...SAME_IN_BOTH].sort());
  });

  it("uses the same placeholders in both languages", () => {
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(en) as (keyof typeof en)[]) expect(names(de[key]), key).toEqual(names(en[key]));
  });
});
