import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fetchHeatingOilPrice } from "../../src/domain/heating-oil.js";
import { HEATING_OIL_HEADER, makeBulletin, makeXlsx, makeZipOf } from "../helpers/xlsx.js";

const NOW = new Date("2026-12-16T10:00:00.000Z");

function answering(body: Uint8Array<ArrayBuffer> | string, status = 200) {
  return vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;
}

const read = (body: Uint8Array<ArrayBuffer> | string, status = 200) => fetchHeatingOilPrice(answering(body, status), NOW);

describe("fetchHeatingOilPrice", () => {
  it("reads Germany's price and converts it to a price per kWh", async () => {
    expect(await read(makeBulletin())).toEqual({
      eurPerKwh: 0.1593,
      eurPer1000Litres: 1592.9,
      asOf: "2026-12-07",
      source: "European Commission, Weekly Oil Bulletin",
      fetchedAt: NOW.toISOString(),
    });
  });

  it("reads a date written as text", async () => {
    expect((await read(makeBulletin(1562, { date: "2026-12-14" })))?.asOf).toBe("2026-12-14");
  });

  it("finds the column and the row when both have moved", async () => {
    const bulletin = makeXlsx([
      ["in EUR", HEATING_OIL_HEADER, "Euro-super 95  (I)"],
      [46363, "1000 l", "1000 l"],
      ["Germany", 1592.9, 1925],
      ["France", 1471.44, 1954.35],
    ]);
    expect((await read(bulletin))?.eurPerKwh).toBe(0.1593);
  });

  it("asks with a timeout", async () => {
    const fetcher = answering(makeBulletin());
    await fetchHeatingOilPrice(fetcher, NOW);
    expect(vi.mocked(fetcher).mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["no Germany row", makeXlsx([["in EUR", HEATING_OIL_HEADER], [46363, "1000 l"], ["France", 1471.44]])],
    // The cell to the right holds a figure, which must not be taken for the missing one.
    ["a missing price cell", makeBulletin(null)],
    ["a price written as text", makeBulletin("1592.9")],
    ["another unit", makeBulletin(1592.9, { unit: "t" })],
    ["a price below the range", makeBulletin(299)],
    ["a price above the range", makeBulletin(5001)],
    ["a zero price", makeBulletin(0)],
    ["no date", makeBulletin(1592.9, { date: null })],
    ["a date that is not one", makeBulletin(1592.9, { date: "2026-02-31" })],
    ["a number that is no date serial", makeBulletin(1592.9, { date: 7 })],
    ["no heating oil column", makeXlsx([["in EUR", "Euro-super 95"], [46363, "1000 l"], ["Germany", 1925]])],
    ["a zip without a sheet", makeZipOf({ "notes.txt": "nothing" })],
  ])("has no price for %s", async (_name, bulletin) => {
    expect(await read(bulletin)).toBeNull();
  });

  it("has no price when the feed answers with an error", async () => {
    expect(await read(makeBulletin(), 500)).toBeNull();
  });

  it("has no price for a body that is not a zip", async () => {
    expect(await read("plain text")).toBeNull();
  });

  it("refuses a body over 2 MB", async () => {
    // Random bytes do not compress, so the archive itself grows. It is valid at either size.
    const padded = (bytes: number) => makeBulletin(1592.9, { extra: { "docProps/filler.bin": randomBytes(bytes).toString("base64") } });
    expect((await read(padded(1024)))?.eurPerKwh).toBe(0.1593);
    const large = padded(2 * 1024 * 1024);
    expect(large.byteLength).toBeGreaterThan(2 * 1024 * 1024);
    expect(await read(large)).toBeNull();
  });

  it("refuses a sheet that inflates past 2 MB", async () => {
    expect((await read(makeBulletin(1592.9, { fillerRows: 10 })))?.eurPerKwh).toBe(0.1593);
    // The archive itself stays under the body limit, so only the inflate limit can refuse it.
    const bomb = makeBulletin(1592.9, { fillerRows: 20_000 });
    expect(bomb.byteLength).toBeLessThan(2 * 1024 * 1024);
    expect(await read(bomb)).toBeNull();
  });

  it("has no price when the network fails", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("no network");
    }) as unknown as typeof fetch;
    expect(await fetchHeatingOilPrice(fetcher, NOW)).toBeNull();
  });
});
