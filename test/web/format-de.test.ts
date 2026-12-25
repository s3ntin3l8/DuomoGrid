import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { area, coordinates, eur, eventWhen, moveLabel, num, parseNumber, perM2Text, plain, saveNumberStyle, when, withPercent } from "../../web/src/format.js";

/** `de-DE` puts a no-break space before a unit sign. */
const nb = "\u00a0";

beforeEach(() => saveNumberStyle("de"));
afterEach(() => saveNumberStyle("en"));

describe("German figures", () => {
  it("writes prices, prices per m² and percentages", () => {
    expect(eur(289000)).toBe(`289.000${nb}€`);
    expect(perM2Text(true, 5054)).toBe(`5.054${nb}€ / m²`);
    expect(withPercent(num(3.6, 1))).toBe(`3,6${nb}%`);
    expect(moveLabel(-3.1)).toBe(`−3${nb}%`);
    expect(area(72.5)).toBe("72,5 m²");
    expect(plain(3.6)).toBe("3,6");
    expect(coordinates(51.34, 12.37)).toBe("51,34000; 12,37000");
  });

  it("writes dates in figures", () => {
    expect(when("2026-12-14T12:00:00Z")).toBe("14.12.2026");
    expect(eventWhen({ startsAt: "2026-10-01", allDay: true })).toMatch(/^Thu, 01\.10\.$/);
    expect(eventWhen({ startsAt: "2026-10-01T02:30:00Z", allDay: false })).toMatch(/^Thu, 01\.10\., 04:30$/);
  });

  it("keeps an unknown value unknown", () => {
    expect(eur(null)).toBe("—");
    expect(num(undefined)).toBe("—");
    expect(area(null)).toBe("—");
    expect(perM2Text(true, null)).toBeNull();
    expect(moveLabel(null)).toBeNull();
  });
});

describe.each(["en", "de"] as const)("typed figures, %s style", (style) => {
  beforeEach(() => saveNumberStyle(style));

  it("reads a decimal comma and a decimal point alike", () => {
    expect(parseNumber("3,6")).toBe(3.6);
    expect(parseNumber("3.6")).toBe(3.6);
    expect(parseNumber(" 3,6 % ")).toBe(3.6);
    expect(parseNumber("0,085")).toBe(0.085);
    expect(parseNumber("0.085")).toBe(0.085);
    expect(parseNumber("-1,5")).toBe(-1.5);
  });

  it("never turns an empty or unreadable field into 0", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("   ")).toBeNull();
    for (const text of ["abc", "€", "%", "-", ".", "1,2,3", "1e3"]) expect(parseNumber(text)).toBeUndefined();
  });

  it("reads both separators, and a thousands separator, the chosen way", () => {
    const [both, other, grouped] = style === "de" ? ["1.234,5", "1,234.5", "289.000"] : ["1,234.5", "1.234,5", "289,000"];
    expect(parseNumber(both)).toBe(1234.5);
    expect(parseNumber(other)).toBeUndefined();
    expect(parseNumber(grouped)).toBe(289000);
    expect(parseNumber(`€ ${grouped}`)).toBe(289000);
  });
});
