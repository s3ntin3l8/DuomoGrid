import { describe, expect, it } from "vitest";
import {
  berlinDate,
  berlinDayStart,
  isOver,
  nextEvent,
  parseInstant,
  readEvent,
  sortEvents,
  type ListingEvent,
} from "../../src/domain/events.js";

function event(over: Partial<ListingEvent>): ListingEvent {
  return {
    id: "a",
    listingId: "l",
    kind: "viewing",
    title: null,
    startsAt: "2026-05-01T10:00:00.000Z",
    allDay: false,
    durationMinutes: null,
    note: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const allDay = (date: string, over: Partial<ListingEvent> = {}) => event({ startsAt: date, allDay: true, ...over });

describe("Berlin days", () => {
  it("is already the next day at 23:30 UTC, in winter and in summer", () => {
    expect(berlinDate(new Date("2026-01-10T23:30:00Z"))).toBe("2026-01-11");
    expect(berlinDate(new Date("2026-07-10T23:30:00Z"))).toBe("2026-07-11");
    expect(berlinDate(new Date("2026-07-10T21:59:00Z"))).toBe("2026-07-10");
  });

  it("starts a day at the offset in force at midnight, around both clock changes", () => {
    expect(berlinDayStart("2026-03-29").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(berlinDayStart("2026-03-29", 1).toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(berlinDayStart("2026-10-25").toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(berlinDayStart("2026-10-25", 1).toISOString()).toBe("2026-10-25T23:00:00.000Z");
  });
});

describe("isOver", () => {
  it.each([
    // 23 hour day: the clocks go forward.
    ["2026-03-29", "2026-03-29T21:59:59Z", "2026-03-29T22:00:00Z"],
    // 25 hour day: the clocks go back.
    ["2026-10-25", "2026-10-25T22:59:59Z", "2026-10-25T23:00:00Z"],
  ])("ends the all-day %s at midnight in Berlin", (date, before, at) => {
    expect(isOver(allDay(date), new Date(before))).toBe(false);
    expect(isOver(allDay(date), new Date(at))).toBe(true);
  });

  it("keeps a timed event until its duration has passed", () => {
    const timed = event({ durationMinutes: 30 });
    expect(isOver(timed, new Date("2026-05-01T10:30:00Z"))).toBe(false);
    expect(isOver(timed, new Date("2026-05-01T10:30:01Z"))).toBe(true);
    expect(isOver(event({}), new Date("2026-05-01T10:00:01Z"))).toBe(true);
  });
});

describe("order", () => {
  it("places an all-day event at the start of its Berlin day", () => {
    const sorted = sortEvents([
      event({ id: "late", startsAt: "2026-05-01T23:30:00.000Z" }),
      allDay("2026-05-02", { id: "day" }),
      event({ id: "evening", startsAt: "2026-05-01T21:00:00.000Z" }),
    ]);
    // 23:30 UTC on 1 May is 2 May in Berlin.
    expect(sorted.map((item) => item.id)).toEqual(["evening", "day", "late"]);
    expect(nextEvent(sorted, new Date("2026-05-01T21:30:00Z"))?.id).toBe("day");
    expect(nextEvent(sorted, new Date("2026-06-01T00:00:00Z"))).toBeNull();
  });

  it("puts the all-day event before a timed one at Berlin midnight", () => {
    const midnight = event({ id: "a", startsAt: "2026-05-01T22:00:00.000Z" });
    const day = allDay("2026-05-02", { id: "b" });
    expect(sortEvents([midnight, day]).map((item) => item.id)).toEqual(["b", "a"]);
    expect(sortEvents([day, midnight]).map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("input", () => {
  it("normalizes a zoned time to UTC and refuses anything else", () => {
    expect(parseInstant("2026-03-29T10:00+02:00")).toBe("2026-03-29T08:00:00.000Z");
    for (const bad of [
      "2026-03-29T10:00:00",
      "2026-03-29",
      "2026-02-30T10:00:00Z",
      "2026-05-01T24:00:00Z",
      "2026-05-01T10:60:00Z",
      "2026-05-01T10:00:00+24:00",
      "9999-12-31T23:00:00-05:00",
      "tomorrow",
      12,
    ]) {
      expect(parseInstant(bad), String(bad)).toBeNull();
    }
  });

  it("keeps an all-day date as written and drops a stored duration on the change", () => {
    const current = event({ durationMinutes: 45 });
    const changed = readEvent({ allDay: true, startsAt: "2026-03-29" }, current);
    expect(changed).toMatchObject({ ok: true, fields: { startsAt: "2026-03-29", durationMinutes: null } });
  });

  it("trims and cuts the texts", () => {
    const read = readEvent({ kind: "other", startsAt: "2026-05-01T10:00:00Z", title: "  ", note: "n".repeat(1200) });
    expect(read).toMatchObject({ ok: true, fields: { title: null, note: "n".repeat(1000) } });
    const long = readEvent({ kind: "other", startsAt: "2026-05-01T10:00:00Z", title: "t".repeat(130) });
    expect(long).toMatchObject({ ok: true, fields: { title: "t".repeat(120) } });
  });
});
