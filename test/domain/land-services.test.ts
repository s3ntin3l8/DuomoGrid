import { describe, expect, it } from "vitest";
import { fetchBodenrichtwert, landSourceFor, sameLandSource } from "../../src/domain/land-services.js";
import { parseBerlin, parseBrandenburg, parseHesse, parseLowerSaxony } from "../../src/domain/land-parsers.js";

const NONE = { status: "none" };

const berlin = (...features: [use: string, value: string][]) =>
  `Results for FeatureType 'brw2026:brw2026_vector':\n${features
    .map(
      ([use, value], index) =>
        `--------------------------------------------\nbezirk = Steglitz-Zehlendorf\nbrw = ${value}\nnutzung = ${use}\nstichtag = 2026-01-01\nanwert = null\nbrwid = ${1778 + index}\ngeom = [GEOMETRY (Polygon) with 45 points]\n--------------------------------------------\n`,
    )
    .join("")}`;

const hesse = (...features: { brw: string; entw?: string; use?: string }[]) =>
  `GetFeatureInfo results:\n\nLayer 'hboris2024_feature'\n${features
    .map(
      ({ brw, entw = "Baureifes Land", use = "Wohnbaufläche Mehrfamilienhäuser" }, index) =>
        `  Feature ${index + 1}: \n    GENA = 'Frankfurt am Main'\n    BRW = '${brw}'\n    WNUM = '43300823'\n    STAG = '01.01.2024'\n    ENTW_KLART = '${entw}'\n    NUTA_KLART = '${use}'\n    ERGN_KLART = ''\n`,
    )
    .join("")}`;

const brandenburg = (...zones: { value: string; state?: string; use?: string }[]) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<gml:FeatureCollection gml:id="collection.0" xmlns:gml="http://www.opengis.net/gml/3.2">\n${zones
    .map(
      ({ value, state = "1000", use = "1100" }) =>
        `<gml:featureMember>\n<br:BR_Bodenrichtwert gml:id="x">\n<br:bodenrichtwert>${value}</br:bodenrichtwert>\n<br:bodenrichtwertNummer>00401006</br:bodenrichtwertNummer>\n<br:bodenrichtwertzoneName>Potsdam, Am Kanal</br:bodenrichtwertzoneName>\n<br:entwicklungszustand>${state}</br:entwicklungszustand>\n<br:art xlink:href="https://registry.gdi-de.org/codelist/de.adv-online.gid/BR_Art_Nutzung/${use}"/>\n<br:stichtag>2026-01-01</br:stichtag>\n</br:BR_Bodenrichtwert>\n</gml:featureMember>\n`,
    )
    .join("")}</gml:FeatureCollection>`;

const lowerSaxony = (...zones: { value: string; state?: string; use?: string }[]) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<gmlx:FeatureCollection xmlns:gmlx="http://www.opengis.net/gml">\n${zones
    .map(
      ({ value, state = "B", use = "W" }) =>
        `<gmlx:featureMember>\n<boris:BR_BodenrichtwertZonal gmlx:id="x">\n<boris:bodenrichtwertNummer>04304110</boris:bodenrichtwertNummer>\n<boris:bodenrichtwert>${value}</boris:bodenrichtwert>\n<boris:stichtag>2026-01-01</boris:stichtag>\n<boris:bodenrichtwertArt>1</boris:bodenrichtwertArt>\n<boris:entwicklungszustand>${state}</boris:entwicklungszustand>\n<boris:nutzung><boris:BR_Nutzung><boris:art>${use}</boris:art></boris:BR_Nutzung></boris:nutzung>\n<boris:bodenrichtwertzoneName>Zoo</boris:bodenrichtwertzoneName>\n</boris:BR_BodenrichtwertZonal>\n</gmlx:featureMember>\n`,
    )
    .join("")}<gmlx:featureMember>\n<boris:BR_UmrechnungstabelleWerte gmlx:id="t"><boris:koeffizient>1.0</boris:koeffizient></boris:BR_UmrechnungstabelleWerte>\n</gmlx:featureMember>\n</gmlx:FeatureCollection>`;

const HTML = "<!DOCTYPE html><html><body>Service unavailable</body></html>";
const EXCEPTION =
  '<?xml version="1.0"?><ServiceExceptionReport><ServiceException>Parameter "format" fehlerhaft</ServiceException></ServiceExceptionReport>';

describe("state land value answers", () => {
  it("reads a Berlin value with its decimal point", () => {
    expect(parseBerlin(berlin(["W - Wohngebiet", "1100.0"]))).toEqual({
      status: "published",
      zone: "Steglitz-Zehlendorf 1778 (W - Wohngebiet)",
      eurPerM2: 1100,
      stichtag: "2026-01-01",
    });
  });

  it("finds nothing or only farmland in Berlin", () => {
    expect(parseBerlin("no features were found\n")).toEqual(NONE);
    expect(parseBerlin(berlin(["LF-A - Flächen der Land-o. Forstwirtschaft - Acker", "15.0"]))).toEqual(NONE);
    expect(parseBerlin(berlin(["SF-KGA - Sonstige Flächen - Kleingartenfläche", "80.0"]))).toEqual(NONE);
  });

  it("guesses between no two building-land values", () => {
    expect(parseBerlin(berlin(["W - Wohngebiet", "1100.0"], ["M1 - Kerngebiet", "9500.0"]))).toEqual(NONE);
    expect(parseBerlin(berlin(["W - Wohngebiet", "1100.0"], ["M2 - Mischgebiet", "1100.0"]))).toMatchObject({ eurPerM2: 1100 });
  });

  it("reads Brandenburg", () => {
    expect(parseBrandenburg(brandenburg({ value: "900.0" }))).toEqual({
      status: "published",
      zone: "Potsdam, Am Kanal (Wohnbaufläche)",
      eurPerM2: 900,
      stichtag: "2026-01-01",
    });
    expect(parseBrandenburg('<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2"/>')).toEqual(NONE);
    expect(parseBrandenburg(brandenburg({ value: "1.2", state: "4000", use: "2100" }))).toEqual(NONE);
    expect(parseBrandenburg(brandenburg({ value: "46.0" }, { value: "12.0", use: "1300" }))).toEqual(NONE);
  });

  it("reads Lower Saxony and skips its conversion tables", () => {
    expect(parseLowerSaxony(lowerSaxony({ value: "480.0" }))).toEqual({
      status: "published",
      zone: "Zoo (Wohnbaufläche)",
      eurPerM2: 480,
      stichtag: "2026-01-01",
    });
    expect(parseLowerSaxony('<gmlx:FeatureCollection xmlns:gmlx="http://www.opengis.net/gml"/>')).toEqual(NONE);
    expect(parseLowerSaxony(lowerSaxony({ value: "2.5", state: "LF", use: "A" }))).toEqual(NONE);
  });

  it("reads Hesse with German numbers", () => {
    expect(parseHesse(hesse({ brw: "1500 EUR/m²" }))).toEqual({
      status: "published",
      zone: "Frankfurt am Main 43300823 (Wohnbaufläche Mehrfamilienhäuser)",
      eurPerM2: 1500,
      stichtag: "01.01.2024",
    });
    expect(parseHesse(hesse({ brw: "5,50 EUR/m²" }))).toMatchObject({ eurPerM2: 5.5 });
    expect(parseHesse("GetFeatureInfo results:\n\n  Search returned no results.\n")).toEqual(NONE);
  });

  it("handles Hesse's list of several uses", () => {
    const farmland = "Ackerland: 0,65 EUR/m²;Grünland: 0,65 EUR/m²;Forstwirtschaftliche Fläche: 0,40 EUR/m²";
    expect(parseHesse(hesse({ brw: farmland, entw: "Land- und forstwirtschaftliche Fläche" }))).toEqual(NONE);
    expect(parseHesse(hesse({ brw: "Wohnbaufläche: 500 EUR/m²;Gewerbe: 90 EUR/m²" }))).toEqual(NONE);
    expect(parseHesse(hesse({ brw: "Wohnbaufläche: 500 EUR/m²;Mischgebiet: 500 EUR/m²" }))).toMatchObject({
      zone: "Frankfurt am Main 43300823 (Wohnbaufläche)",
      eurPerM2: 500,
    });
  });

  it("treats a building-land value written another way as a failed lookup", () => {
    expect(() => parseBerlin(berlin(["W - Wohngebiet", "1.100,0"]))).toThrow(/lookup failed/);
    expect(() => parseBrandenburg(brandenburg({ value: "900,0" }))).toThrow(/lookup failed/);
    expect(() => parseLowerSaxony(lowerSaxony({ value: "480 EUR" }))).toThrow(/lookup failed/);
    expect(() => parseHesse(hesse({ brw: "8000 EUR/m2" }))).toThrow(/lookup failed/);
    for (const brw of ["8000.5 EUR/m²", "8.000.50 EUR/m²"])
      expect(() => parseHesse(hesse({ brw }))).toThrow(/lookup failed/);
  });

  it("ignores Hesse's trailing separator and keeps a zero or missing value as none", () => {
    expect(parseHesse(hesse({ brw: "1500 EUR/m²;" }))).toMatchObject({ eurPerM2: 1500 });
    expect(parseHesse(hesse({ brw: "0 EUR/m²" }))).toEqual(NONE);
    expect(parseHesse(hesse({ brw: "0,00 EUR/m²" }))).toEqual(NONE);
    expect(parseHesse(hesse({ brw: "-" }, { brw: "1500 EUR/m²" }))).toEqual(NONE);
  });

  it.each([
    ["Berlin", parseBerlin],
    ["Brandenburg", parseBrandenburg],
    ["Hesse", parseHesse],
    ["Lower Saxony", parseLowerSaxony],
  ])("treats an unrecognised %s answer as a failed lookup", (_, parse) => {
    for (const body of ["", HTML, EXCEPTION]) expect(() => parse(body)).toThrow(/lookup failed/);
  });
});

describe("state land value services", () => {
  it("asks Bavaria for an unresolved state and nobody for a state without a service", async () => {
    expect(landSourceFor(null)?.key).toBe("BY-2026");
    expect(landSourceFor("HH")).toBeNull();
    const calls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response("no features were found");
    }) as typeof fetch;
    expect(await fetchBodenrichtwert("HH", 53.55, 10, fetcher)).toEqual(NONE);
    expect(calls).toHaveLength(0);
    await fetchBodenrichtwert("BE", 52.457, 13.322, fetcher);
    expect(new URL(calls[0] as string).host).toBe("gdi.berlin.de");
  });

  it.each(["BE", "BB", "HE", "NI"] as const)("sends %s a complete WMS 1.3 point query", (state) => {
    const url = new URL(landSourceFor(state)?.url(52, 10) as string);
    expect(url.searchParams.get("STYLES")).toBe("");
    expect(url.searchParams.get("CRS")).toBe("EPSG:4326");
    expect(url.searchParams.get("FORMAT")).toBe(state === "NI" ? "image/png" : null);
  });

  it.each(["BB", "NI"] as const)("names the source %s requires", (state) => {
    expect(landSourceFor(state)?.attribution).toContain("dl-de/by-2-0");
  });

  it("counts an unrecorded source as Bavaria's current service", () => {
    const bavaria = landSourceFor("BY");
    const berlinService = landSourceFor("BE");
    if (!bavaria || !berlinService) throw new Error("service missing");
    expect(sameLandSource(null, bavaria)).toBe(true);
    expect(sameLandSource("BY-2025", bavaria)).toBe(false);
    expect(sameLandSource(null, berlinService)).toBe(false);
  });
});
