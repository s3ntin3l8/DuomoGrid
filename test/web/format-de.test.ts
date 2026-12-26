import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpcomingEvent } from "../../web/src/api.js";
import {
  area,
  coordinates,
  eur,
  eventWhen,
  loadNumberStyle,
  longDay,
  monthDay,
  moveLabel,
  num,
  parseNumber,
  perM2Text,
  plain,
  saveNumberStyle,
  when,
  withPercent,
} from "../../web/src/format.js";
import { Upcoming } from "../../web/src/Upcoming.js";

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

  it("writes the heading of a day and the day something was last seen", () => {
    expect(longDay("2026-12-14")).toBe("Monday, 14.12.2026");
    expect(monthDay("2026-12-14T12:00:00Z")).toBe("14.12.2026");
    saveNumberStyle("en");
    expect(longDay("2026-12-14")).toBe("Monday, 14 December 2026");
    expect(monthDay("2026-12-14T12:00:00Z")).toBe("14 December");
  });

  it("names the weekday in the language of a German desk", () => {
    vi.stubGlobal("localStorage", { getItem: () => "de", setItem: () => {} });
    expect(longDay("2026-12-14")).toBe("Montag, 14.12.2026");
    vi.unstubAllGlobals();
  });

  it("heads a later day on the upcoming page the German way", () => {
    const event: UpcomingEvent = {
      id: 1,
      listingId: 1,
      kind: "viewing",
      title: null,
      startsAt: "2099-12-14",
      allDay: true,
      note: null,
      listingTitle: "Flat",
      street: null,
      city: null,
    };
    expect(renderToStaticMarkup(createElement(Upcoming, { events: [event], failed: false }))).toContain("14.12.2099");
  });

  it("keeps the choice for the visit when the browser refuses storage", () => {
    const refuse = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    expect(loadNumberStyle()).toBe("en");
    saveNumberStyle("de");
    expect(eur(289000)).toBe(`289.000${nb}€`);
    vi.unstubAllGlobals();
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
