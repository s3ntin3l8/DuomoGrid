import { describe, expect, it } from "vitest";
import { FLAG_CODES, NOTE_CODES, SUBSCORE_KEYS, VERDICTS, flagText, subscoreText, verdictText, type FormatNumber } from "../../src/domain/messages.js";
import { CASES, run } from "./text-fixtures.js";

const format: FormatNumber = (value) => String(value);
const LANGUAGES = ["en", "de"] as const;
const results = CASES.map(run);
const flags = results.flatMap((result) => result.flags);
const subscores = results.flatMap((result) => result.subscores);

describe("the sentences of the analysis", () => {
  it("has fixtures for every code", () => {
    expect([...new Set(flags.map((flag) => flag.code))].sort()).toEqual([...FLAG_CODES].sort());
    expect([...new Set(subscores.map((part) => part.noteCode))].sort()).toEqual([...NOTE_CODES].sort());
    expect([...new Set(subscores.map((part) => part.key))].sort()).toEqual([...SUBSCORE_KEYS].sort());
  });

  it.each(LANGUAGES)("fills every template in %s", (language) => {
    for (const flag of flags) {
      // An empty fallback, so a template that could not be filled shows.
      const text = flagText({ ...flag, title: "", detail: "" }, language, format);
      for (const sentence of [text.title, text.detail]) {
        expect(sentence, flag.code).not.toBe("");
        expect(sentence, flag.code).not.toMatch(/\{\w+(:\w+)?\}|undefined|NaN/);
      }
    }
    for (const part of subscores) {
      const text = subscoreText({ ...part, label: "", note: "" }, language, format);
      for (const sentence of [text.label, text.note]) {
        expect(sentence, part.noteCode ?? part.key).not.toBe("");
        expect(sentence, part.noteCode ?? part.key).not.toMatch(/\{\w+(:\w+)?\}|undefined|NaN/);
      }
    }
  });

  it("writes German for German", () => {
    for (const flag of flags) expect(flagText(flag, "de", format).detail, flag.code).not.toBe(flag.detail);
    for (const part of subscores) expect(subscoreText(part, "de", format).note, String(part.noteCode)).not.toBe(part.note);
  });

  it("has words for every verdict in both languages", () => {
    for (const verdict of ["rent", "workable", "worth a look", "mixed", "careful", "not scored"]) {
      expect(verdictText(verdict, "en")).toBe(verdict);
      expect(VERDICTS[verdict]?.de).toBeTruthy();
      expect(verdictText(verdict, "de")).not.toBe(verdict);
    }
    expect(verdictText("toString", "de")).toBe("toString");
  });

  it("keeps the English text for a code it does not know", () => {
    const flag = { code: "constructor", params: {}, title: "Title", detail: "Detail" };
    expect(flagText(flag, "de", format)).toEqual({ title: "Title", detail: "Detail" });
    const part = { key: "new", label: "Label", note: "Note", noteCode: null, noteParams: {} };
    expect(subscoreText(part, "de", format)).toEqual({ label: "Label", note: "Note" });
  });

  it("never writes a value it was not given", () => {
    const flag = { code: "high_condo_fee", params: {}, title: "High condo fee", detail: "Not stated." };
    expect(flagText(flag, "de", format)).toEqual({ title: "High condo fee", detail: "Not stated." });
  });
});
