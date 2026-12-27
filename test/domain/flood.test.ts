import { describe, expect, it } from "vitest";
import { floodUrl, parseFlood } from "../../src/domain/flood.js";
import { answer, zone } from "../helpers/flood.js";

describe("the flood map's answer", () => {
  it("takes the most frequent likelihood of the zones at the point", () => {
    expect(parseFlood(answer(zone("low/extrem"), zone("medium"), zone("high")))).toEqual({ status: "mapped", likelihood: "high" });
    expect(parseFlood(answer(zone("low/extrem"), zone("medium")))).toEqual({ status: "mapped", likelihood: "medium" });
    expect(parseFlood(answer(zone("low/extrem")))).toEqual({ status: "mapped", likelihood: "low" });
  });

  it("reads an empty response as no mapped zone", () => {
    expect(parseFlood(answer())).toEqual({ status: "none" });
    expect(parseFlood('<?xml version="1.0"?>\n<FeatureInfoResponse xmlns="http://www.esri.com/wms"/>')).toEqual({ status: "none" });
  });

  it.each([
    ["an HTML page", "<!DOCTYPE html><html><body>Wartung</body></html>"],
    ["an exception report", '<?xml version="1.0"?><ServiceExceptionReport version="1.3.0"><ServiceException code="LayerNotDefined">no</ServiceException></ServiceExceptionReport>'],
    ["an empty body", ""],
    ["a cut-off body", answer(zone("high")).slice(0, -20)],
    ["an unknown likelihood", answer(zone("high"), zone("sometimes"))],
    ["a zone without a likelihood", answer('<FIELDS NaturalHazardCategory="flood"></FIELDS>')],
    ["other content", answer("<Error>broken</Error>")],
  ])("fails on %s", (_name, body) => {
    expect(() => parseFlood(body)).toThrow();
  });

  it("asks about the point with latitude first", () => {
    const url = new URL(floodUrl(51.056, 13.739));
    expect(url.origin + url.pathname).toBe("https://geoportal.bafg.de/arcgis1/services/INSPIRE/NZ/MapServer/WMSServer");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      VERSION: "1.3.0",
      REQUEST: "GetFeatureInfo",
      LAYERS: "NZ.HazardArea",
      CRS: "EPSG:4326",
      INFO_FORMAT: "text/xml",
      FEATURE_COUNT: "10",
    });
    const [south, west, north, east] = url.searchParams.get("BBOX")!.split(",").map(Number);
    expect((south + north) / 2).toBeCloseTo(51.056);
    expect((west + east) / 2).toBeCloseTo(13.739);
  });
});
