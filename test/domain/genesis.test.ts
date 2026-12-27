import { describe, expect, it, vi } from "vitest";
import { findConstructionIndex } from "../../src/domain/construction-index.js";
import { fetchTable, genesisNumber, headerOf, parseGenesisCsv, readZipCsv } from "../../src/domain/genesis.js";
import { pinField, readMarketSnapshot } from "../../src/domain/suggestions.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import { makeZipOf } from "../helpers/xlsx.js";

describe("parseGenesisCsv", () => {
  it("reads quoted cells, CRLF line ends and a last line without one", () => {
    expect(parseGenesisCsv('a;b\r\n"x;""y""";2\nalone\n3;4')).toEqual([["a", "b"], ['x;"y"', "2"], ["3", "4"]]);
    expect(parseGenesisCsv("a;")).toEqual([["a", ""]]);
    expect(parseGenesisCsv("alone")).toEqual([]);
    expect(headerOf([])).toEqual([]);
  });

  it("has no number for a placeholder or text", () => {
    for (const raw of ["", "-", "...", "x", "/", "n/a"]) expect(genesisNumber(raw)).toBeNull();
    expect(genesisNumber(" 1,5 ")).toBe(1.5);
  });
});

describe("fetchTable", () => {
  it("sends a password only when there is one, and fails on an error status", async () => {
    const fetcher = vi.fn(async () => new Response("boom", { status: 500 }));
    await expect(fetchTable("t", { username: "name", password: "word" }, fetcher as unknown as typeof fetch)).rejects.toThrow("500"); // pragma: allowlist secret
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ password: "word" }) }));
  });

  it("refuses an answer without a csv", async () => {
    await expect(readZipCsv(makeZipOf({ "readme.txt": "no" }))).rejects.toThrow("no csv");
  });
});

describe("findConstructionIndex on a broken table", () => {
  const codes = "1_variable_attribute_code;2_variable_attribute_code;3_variable_attribute_code;4_variable_attribute_code";

  it("has no figure without the value or time column", () => {
    expect(findConstructionIndex([])).toBeNull();
    expect(findConstructionIndex(parseGenesisCsv(`value;${codes}`))).toBeNull();
  });

  it("skips short rows, rows without a year or a quarter, and zero", () => {
    const wanted = "STEMW1;BPNBK;BAULEISTBW";
    const csv = [
      `time;${codes};value`,
      "2010;MONAT02",
      `year;MONAT02;${wanted};70`,
      `2010;OTHER;${wanted};70`,
      `2010;MONAT02;${wanted};0`,
      `2010;MONAT02;${wanted}`,
    ].join("\n");
    expect(findConstructionIndex(parseGenesisCsv(csv))).toBeNull();
  });
});

describe("the index note and pin", () => {
  it("names both GENESIS figures when neither could be read", async () => {
    const snapshot = await readMarketSnapshot({ username: "token-value" }, (async (input: string | URL | Request) =>
      String(input).includes("genesis.destatis.de") ? new Response("boom", { status: 500 }) : new Response('"";name;\n2026-09;3,91;\n')) as typeof fetch);
    expect(snapshot.note).toBe("The energy prices and the construction price index could not be read. The rates are current.");
  });

  it("marks the index as the owner's own", () => {
    expect(pinField(DEFAULT_ASSUMPTIONS, "constructionCostIndex").constructionCostIndexProvenance.source).toBe("user");
  });
});

describe("the market note", () => {
  const energy = "time;1_variable_attribute_label;4_variable_attribute_label;value\n2026;1. Halbjahr;2 500 bis unter 5 000 KWh;0,36\n";
  const index = [
    "time;1_variable_attribute_code;2_variable_attribute_code;3_variable_attribute_code;4_variable_attribute_code;value",
    ...["MONAT02", "MONAT05", "MONAT08", "MONAT11"].map((month) => `2010;${month};STEMW1;BPNBK;BAULEISTBW;70`),
  ].join("\n");

  it("is empty when both GENESIS figures and the rates were read", async () => {
    const snapshot = await readMarketSnapshot({ username: "token-value" }, (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).includes("genesis.destatis.de")) return new Response('"";name;\n2026-09;3,91;\n');
      return new Response(makeZipOf({ "table.csv": String(init?.body).includes("61261-0002") ? index : energy }));
    }) as typeof fetch);
    expect(snapshot.construction?.value).toBe(100);
    expect(snapshot.note).toBeNull();
  });

});
