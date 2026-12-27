import { describe, expect, it } from "vitest";
import { heritageUrl, parseHeritage } from "../../src/domain/heritage.js";
import { answer, layer, NOTHING } from "../helpers/heritage.js";

const building = { aktennummer: "D-0-00-000-1", tradobjbez: "St. Demo's, a = b", funktion: "Kirche", adresse: "Demoplatz 1" };
const group = { aktennummer: "E-0-00-000-1", beschreibung: "First line\naktennummer = 'X'\nbezeichnung = 'Wrong'", bezeichnung: "Demo Altstadt" };
const site = { aktennummer: "D-0-0000-0001", beschreibung: "Text with aktennummer = 'Y' in the middle of a line." };

describe("parseHeritage", () => {
  it("reads all three kinds at once, in the desk's order, past a description over several lines", () => {
    const body = answer(layer("bauensembleO", group), layer("bodendenkmalO", site), layer("einzeldenkmalO", building));
    expect(parseHeritage(body)).toEqual([
      { kind: "building", id: "D-0-00-000-1", name: "St. Demo's, a = b", address: "Demoplatz 1" },
      { kind: "group", id: "E-0-00-000-1", name: "Demo Altstadt", address: null },
      { kind: "site", id: "D-0-0000-0001", name: null, address: null },
    ]);
  });

  it("reads two sites, with Windows line ends too", () => {
    const body = answer(layer("bodendenkmalO", site, { aktennummer: "D-0-0000-0002" }));
    expect(parseHeritage(body.replaceAll("\n", "\r\n")).map((item) => item.id)).toEqual(["D-0-0000-0001", "D-0-0000-0002"]);
  });

  it("leaves a missing name and address null", () => {
    expect(parseHeritage(answer(layer("einzeldenkmalO", { aktennummer: "D-1" })))).toEqual([
      { kind: "building", id: "D-1", name: null, address: null },
    ]);
  });

  it.each([NOTHING, "Search returned no results."])("reads nothing found as an empty list", (body) => {
    expect(parseHeritage(body)).toEqual([]);
  });

  it.each([
    ["an HTML error page", "<html><body>Internal Server Error</body></html>"],
    ["an exception report", '<?xml version="1.0"?><ServiceExceptionReport/>'],
    ["an empty body", ""],
    ["a header alone", "GetFeatureInfo results:\n"],
    ["a feature without a file number", answer(layer("bodendenkmalO", { verfahrensstand: "x" }))],
    ["an unknown layer", answer(layer("other", { aktennummer: "D-1" }))],
  ])("fails on %s", (_name, body) => {
    expect(() => parseHeritage(body)).toThrow();
  });

  it("asks for the three layers, latitude first", () => {
    const url = new URL(heritageUrl(48, 11));
    expect(url.searchParams.get("QUERY_LAYERS")).toBe("einzeldenkmalO,bauensembleO,bodendenkmalO");
    expect(url.searchParams.get("FEATURE_COUNT")).toBe("10");
    expect(url.searchParams.get("INFO_FORMAT")).toBe("text/plain");
    expect(url.searchParams.get("BBOX")?.startsWith("47.9")).toBe(true);
  });
});
