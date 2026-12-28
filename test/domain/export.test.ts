import { describe, expect, it } from "vitest";
import { csvCell, exportCsv, type ExportListing } from "../../src/domain/export.js";

const row: ExportListing = {
  id: "a",
  status: "open",
  notes: null,
  offer: null,
  passReason: null,
  createdAt: "2030-03-01T23:30:00.000Z",
  offlineSince: null,
  duplicateOf: null,
  reactions: [],
  commentCount: 0,
  priceHistory: { lastChangeAt: null },
  analysis: { pricePerLivingM2: null, pricePerPlotM2: null, rentPerM2: null, monthlyTotal: null, cashToCloseEur: null, score: null, verdict: "rent" },
  listing: {
    title: "Wohnung",
    offer: "rent",
    propertyType: "apartment",
    city: "München",
    postalCode: null,
    street: null,
    livingAreaM2: 72.5,
    plotAreaM2: null,
    rooms: null,
    yearBuilt: null,
    priceEur: 1200000,
    energyClass: null,
    sourceUrl: "",
  },
};

describe("csvCell", () => {
  it("quotes a comma, a quote and a line break", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('the "old" house')).toBe('"the ""old"" house"');
    expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
    expect(csvCell("one\r\ntwo")).toBe('"one\r\ntwo"');
    expect(csvCell("plain")).toBe("plain");
  });

  it.each(["=1+1", "+49 89", "-5", "@SUM(A1)", "\t=1"])("keeps %j from running as a formula", (text) => {
    expect(csvCell(text)).toBe(`'${text}`);
  });

  it("prefixes before it quotes", () => {
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
  });

  it("writes an unknown value as nothing and a number with a dot and no separator", () => {
    expect([csvCell(null), csvCell(undefined), csvCell(Number.NaN)]).toEqual(["", "", ""]);
    expect([csvCell(0), csvCell(1234567.5)]).toEqual(["0", "1234567.5"]);
  });
});

describe("exportCsv", () => {
  const read = (csv: string) => {
    const [header, ...lines] = csv.slice(1).split("\r\n").filter(Boolean).map((line) => line.split(","));
    return lines.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index]])));
  };

  it("starts with a byte-order mark and leaves unknown figures empty", () => {
    const csv = exportCsv([row], [{ id: "p", name: "=Kim" }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const [cells] = read(csv);
    expect(cells).toMatchObject({
      town: "München",
      "living area (m²)": "72.5",
      "price (EUR)": "1200000",
      "price per m² (EUR)": "",
      "monthly total (EUR)": "",
      "cash to close (EUR)": "",
      score: "",
      "offer amount (EUR)": "",
      "rating: =Kim": "",
      // Half past midnight in Germany.
      "saved on": "2030-03-02",
      "last price change": "",
      "offline since": "",
    });
  });

  it("writes each person's rating and names the main listing of a linked one", () => {
    const linked: ExportListing = { ...row, id: "b", duplicateOf: "a", reactions: [{ personId: "p", value: "like" }] };
    const [main, copy] = read(exportCsv([row, linked], [{ id: "p", name: "Kim" }]));
    expect(main["duplicate of"]).toBe("");
    expect(copy).toMatchObject({ "rating: Kim": "like", "duplicate of": "Wohnung" });
  });

  it("writes the price per m² that fits the listing", () => {
    const analysis = { ...row.analysis, pricePerLivingM2: 4000, pricePerPlotM2: 500, rentPerM2: 14.11764 };
    const of = (offer: string, propertyType: string) =>
      read(exportCsv([{ ...row, analysis, listing: { ...row.listing, offer, propertyType } }], []))[0]["price per m² (EUR)"];
    expect([of("buy", "apartment"), of("buy", "land"), of("rent", "apartment")]).toEqual(["4000", "500", "14.12"]);
  });

  it("leaves a date it cannot read empty", () => {
    expect(read(exportCsv([{ ...row, createdAt: "not a date" }], []))[0]["saved on"]).toBe("");
  });

  it("prices a plot without a land price by its living area", () => {
    const plot = { ...row, analysis: { ...row.analysis, pricePerLivingM2: 4000 }, listing: { ...row.listing, offer: "buy", propertyType: "land" } };
    expect(read(exportCsv([plot], []))[0]["price per m² (EUR)"]).toBe("4000");
  });

  it("names a main listing that is not in the export by its id", () => {
    expect(read(exportCsv([{ ...row, duplicateOf: "gone" }], []))[0]["duplicate of"]).toBe("gone");
  });

  it("is only the header without listings", () => {
    expect(exportCsv([], []).split("\r\n")).toHaveLength(2);
  });
});
