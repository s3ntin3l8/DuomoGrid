import { describe, expect, it, vi } from "vitest";
import { fetchConstructionIndex, findConstructionIndex } from "../../src/domain/construction-index.js";
import { fetchEnergyPrices } from "../../src/domain/energy-prices.js";
import { parseGenesisCsv } from "../../src/domain/genesis.js";
import { applySuggestion, readMarketSnapshot, refreshAssumptions, suggestionsFor } from "../../src/domain/suggestions.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions } from "../../src/domain/types.js";
import { CONSTRUCTION_CSV } from "../fixtures/construction-index.js";
import { makeZipOf } from "../helpers/xlsx.js";

const rows = () => parseGenesisCsv(CONSTRUCTION_CSV);
const answer = () => new Response(makeZipOf({ "table.csv": CONSTRUCTION_CSV }));

/** The form fields of every request, by table. */
async function requestsOf(run: (fetcher: typeof fetch) => Promise<unknown>): Promise<Record<string, Record<string, string>>> {
  const seen: Record<string, Record<string, string>> = {};
  await run((async (_input: string | URL | Request, init?: RequestInit) => {
    const fields = Object.fromEntries(new URLSearchParams(String(init?.body)));
    seen[fields.name ?? ""] = fields;
    return answer();
  }) as typeof fetch);
  return seen;
}

const COMMON = { area: "all", format: "ffcsv", language: "de", compress: "false", transpose: "false", contents: "" };

describe("findConstructionIndex", () => {
  it("converts the newest published quarter to 2010 = 100", () => {
    // The newest row, November 2026, has no value yet; the average of 2010 is 70.825.
    expect(findConstructionIndex(rows())).toEqual({ value: 200.1, asOf: "2026-Q3" });
  });

  it("ignores the rows without VAT, for office buildings and for shell work only", () => {
    // Without the row that counts, the three other August rows do not stand in for it.
    const without = rows().filter((row) => !(row[4] === "2026" && row[7] === "MONAT08" && row.includes("BAULEISTBW") && row.includes("BPNBK") && row.includes("STEMW1") && row[15] === "STEMW1"));
    expect(without).toHaveLength(rows().length - 1);
    expect(findConstructionIndex(without)).toEqual({ value: 198.1, asOf: "2026-Q2" });
  });

  it("has no figure when a quarter of 2010 is missing", () => {
    const without = rows().filter((row) => !(row[4] === "2010" && row[7] === "MONAT05"));
    expect(findConstructionIndex(without)).toBeNull();
  });

  it("finds the columns however they are ordered", () => {
    const reversed = rows().map((row) => [...row].reverse());
    expect(findConstructionIndex(reversed)).toEqual({ value: 200.1, asOf: "2026-Q3" });
  });
});

describe("the GENESIS request", () => {
  it("asks for this table from 2010 with the filter", async () => {
    const seen = await requestsOf((fetcher) => fetchConstructionIndex({ username: "token-value" }, fetcher));
    expect(seen["61261-0002"]).toEqual({
      ...COMMON,
      name: "61261-0002",
      startyear: "2010",
      classifyingvariable1: "BAUAR1",
      classifyingkey1: "BPNBK",
      classifyingvariable2: "STEMW1",
      classifyingkey2: "STEMW1",
      classifyingvariable3: "BAUAR4",
      classifyingkey3: "BAULEISTBW",
    });
  });

  it("leaves the requests for the energy tables as they were", async () => {
    const seen = await requestsOf((fetcher) => fetchEnergyPrices({ username: "token-value" }, fetcher));
    expect(seen).toEqual({
      "61243-0001": { ...COMMON, name: "61243-0001" },
      "61243-0010": { ...COMMON, name: "61243-0010" },
    });
  });

  it("asks nothing and has no figure without an account", async () => {
    const fetcher = vi.fn();
    expect(await fetchConstructionIndex(null, fetcher as unknown as typeof fetch)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("the index as a suggestion", () => {
  const read = () =>
    readMarketSnapshot({ username: "token-value" }, (async (input: string | URL | Request) =>
      String(input).includes("genesis.destatis.de") ? answer() : new Response('"";name;\n2026-09;3,91;\n')) as typeof fetch);
  const own = (source: "user" | "market" | "builtin"): Assumptions => ({
    ...DEFAULT_ASSUMPTIONS,
    constructionCostIndex: 170,
    constructionCostIndexProvenance: { source, asOf: null, note: null },
  });

  it("carries the quarter and the publisher", async () => {
    const suggestion = suggestionsFor(await read()).constructionCostIndex;
    expect(suggestion).toMatchObject({ value: 200.1, asOf: "2026-Q3" });
    expect(suggestion?.source).toContain("Statistisches Bundesamt");
    expect(applySuggestion(DEFAULT_ASSUMPTIONS, "constructionCostIndex", suggestion).constructionCostIndexProvenance).toMatchObject({
      source: "market",
      asOf: "2026-Q3",
    });
  });

  it("moves a market value and neither a user nor a built-in one", async () => {
    const suggestions = suggestionsFor(await read());
    expect(refreshAssumptions(own("market"), suggestions).constructionCostIndex).toBe(200.1);
    expect(refreshAssumptions(own("user"), suggestions).constructionCostIndex).toBe(170);
    expect(refreshAssumptions(own("builtin"), suggestions).constructionCostIndex).toBe(170);
  });

  it("says when only the index could not be read", async () => {
    // The sample holds no energy prices, so here the energy tables answer and the index does not.
    const energy = CONSTRUCTION_CSV.split("\n")[0] ?? "";
    expect(energy).toContain("1_variable_code");
    const snapshot = await readMarketSnapshot({ username: "token-value" }, (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).includes("genesis.destatis.de")) return new Response('"";name;\n2026-09;3,91;\n');
      if (String(init?.body).includes("61261-0002")) return new Response("boom", { status: 500 });
      return new Response(makeZipOf({ "table.csv": "time;1_variable_attribute_label;4_variable_attribute_label;value\n2026;1. Halbjahr;2 500 bis unter 5 000 KWh;0,36\n" }));
    }) as typeof fetch);
    expect(snapshot.construction).toBeNull();
    expect(snapshot.note).toBe("The construction price index could not be read. The rates are current.");
    expect(suggestionsFor(snapshot).constructionCostIndex).toBeNull();
  });
});
