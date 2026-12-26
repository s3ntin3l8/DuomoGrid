import { describe, expect, it } from "vitest";
import { buildCalendar, type CalendarEvent } from "../../src/domain/ical.js";

const event: CalendarEvent = {
  id: "e1",
  kind: "viewing",
  title: null,
  startsAt: "2030-05-01T14:00:00.000Z",
  allDay: false,
  durationMinutes: null,
  note: "",
  updatedAt: "2030-04-01T08:30:15.123Z",
  listingTitle: "Flat",
  street: "Ludwigstraße 1",
  city: "Ingolstadt",
};

/** The content lines with the folding taken out again. */
const unfold = (text: string) => text.replace(/\r\n /g, "").split("\r\n");

describe("buildCalendar", () => {
  it("writes a timed viewing with UTC times, a default hour, a place and an alarm", () => {
    const text = buildCalendar([event]);
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(unfold(text)).toEqual(
      expect.arrayContaining([
        "UID:e1@duomogrid",
        "DTSTAMP:20300401T083015Z",
        "DTSTART:20300501T140000Z",
        "DTEND:20300501T150000Z",
        "SUMMARY:Viewing: Flat",
        "LOCATION:Ludwigstraße 1\\, Ingolstadt",
        "TRIGGER:-PT2H",
      ]),
    );
  });

  it("folds at 75 octets without splitting a character", () => {
    const note = "Übergabe prüfen, Öl und Gemäuer 🏠 ".repeat(12);
    const text = buildCalendar([{ ...event, note }]);
    for (const line of text.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
      // Half a character would not survive the round trip.
      expect(Buffer.from(line).toString()).toBe(line);
      expect(line).not.toMatch(/\p{Surrogate}/u);
    }
    expect(unfold(text)).toContain(`DESCRIPTION:${note.replace(/[\\;,]/g, "\\$&")}`);
  });

  it("escapes backslashes, semicolons, commas and line breaks", () => {
    const text = buildCalendar([{ ...event, note: "a\\b;c,d\r\ne\nf\rg" }]);
    expect(unfold(text)).toContain("DESCRIPTION:a\\\\b\\;c\\,d\\ne\\nf\\ng");
  });

  it("writes all-day events as dates, with a deadline alarm two days before", () => {
    const lines = unfold(buildCalendar([{ ...event, kind: "deadline", allDay: true, startsAt: "2030-12-31" }]));
    expect(lines).toEqual(
      expect.arrayContaining(["DTSTART;VALUE=DATE:20301231", "DTEND;VALUE=DATE:20310101", "TRIGGER:-P2D"]),
    );
  });

  it("gives a deadline without a duration no end, and other entries no alarm", () => {
    const lines = unfold(buildCalendar([{ ...event, kind: "other", street: null, city: "" }]));
    expect(lines.some((line) => /^(DTEND|LOCATION|BEGIN:VALARM)/.test(line))).toBe(false);
  });

  it("keeps the UID after an edit", () => {
    const uid = (value: CalendarEvent) => unfold(buildCalendar([value])).find((line) => line.startsWith("UID:"));
    const edited = { ...event, startsAt: "2030-06-01T09:00:00.000Z", note: "moved", updatedAt: "2030-04-02T00:00:00.000Z" };
    expect(uid(edited)).toBe(uid(event));
  });
});
