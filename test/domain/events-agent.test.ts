import { describe, expect, it } from "vitest";
import { berlinInstant, readAgentEvent, type EventFields } from "../../src/domain/events.js";

const fields = (body: unknown, current?: EventFields) => {
  const parsed = readAgentEvent(body, current);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.fields;
};

describe("berlinInstant", () => {
  it("follows the offset of the day", () => {
    expect(berlinInstant("2027-01-09", "14:00")).toBe("2027-01-09T13:00:00.000Z");
    expect(berlinInstant("2027-07-09", "14:00")).toBe("2027-07-09T12:00:00.000Z");
  });

  it("is null for the hour the spring change skips", () => {
    expect(berlinInstant("2027-03-28", "01:59")).toBe("2027-03-28T00:59:00.000Z");
    expect(berlinInstant("2027-03-28", "02:30")).toBeNull();
    expect(berlinInstant("2027-03-28", "03:00")).toBe("2027-03-28T01:00:00.000Z");
  });

  it("takes the first of the two in autumn", () => {
    expect(berlinInstant("2027-10-31", "02:30")).toBe("2027-10-31T00:30:00.000Z");
  });

  it("is null for what is no date or time", () => {
    for (const [date, time] of [["2027-02-30", "10:00"], ["2027-01-09", "24:00"], ["2027-01-09", "9:00"], ["x", "10:00"]]) {
      expect(berlinInstant(date as string, time as string)).toBeNull();
    }
  });
});

describe("readAgentEvent", () => {
  const stored: EventFields = {
    kind: "viewing",
    title: "Besichtigung",
    startsAt: "2027-01-09T13:00:00.000Z",
    allDay: false,
    durationMinutes: 30,
    note: "Ring twice",
  };

  it("makes an entry without a time all-day", () => {
    expect(fields({ kind: "deadline", date: "2027-01-09" })).toMatchObject({ startsAt: "2027-01-09", allDay: true, durationMinutes: null });
  });

  it("keeps every part a change does not send", () => {
    expect(fields({ note: "new" }, stored)).toEqual({ ...stored, note: "new" });
    expect(fields({ date: "2027-07-09" }, stored)).toEqual({ ...stored, startsAt: "2027-07-09T12:00:00.000Z" });
    expect(fields({ time: "15:00" }, stored)).toEqual({ ...stored, startsAt: "2027-01-09T14:00:00.000Z" });
    // The second 02:30 of the autumn night stays where it is.
    const second = { ...stored, startsAt: "2027-10-31T01:30:00.000Z" };
    expect(fields({ time: "02:30" }, second).startsAt).toBe(second.startsAt);
  });

  it("makes a change with time null all-day and drops the duration", () => {
    expect(fields({ time: null }, stored)).toMatchObject({ startsAt: "2027-01-09", allDay: true, durationMinutes: null });
  });

  it.each<[Record<string, unknown>, RegExp]>([
    [{ kind: "viewing", time: "14:00" }, /date/],
    [{ kind: "viewing", date: "2027-01-09", time: "2pm" }, /HH:MM/],
    [{ kind: "viewing", date: "2027-03-28", time: "02:30" }, /does not exist/],
    [{ kind: "viewing", date: "2027-01-09", startsAt: "2027-01-09T13:00:00Z" }, /no field "startsAt"/],
    [{ kind: "viewing", date: "2027-01-09", durationMinutes: 30 }, /no duration/],
    [{ kind: "party", date: "2027-01-09" }, /Kind/],
  ])("refuses %j", (body, error) => {
    const parsed = readAgentEvent(body);
    expect(parsed.ok ? "" : parsed.error).toMatch(error);
  });
});
