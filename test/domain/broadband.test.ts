import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BROADBAND_MAP_SIZE,
  broadbandClassAt,
  broadbandClassOf,
  broadbandLayers,
  broadbandMapUrl,
  capabilitiesUrl,
} from "../../src/domain/broadband.js";
import { decodeRgbaPng } from "../../src/services/png.js";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/broadband/${name}`, import.meta.url));
/** An excerpt of the service's answer of December 2026, with its nesting. */
const capabilities = fixture("capabilities.xml").toString("utf8");

const read = (png: Uint8Array) => broadbandClassAt(decodeRgbaPng(png, BROADBAND_MAP_SIZE));

describe("the layers in the capabilities", () => {
  it("are those of private households, found by prefix", () => {
    const household = (speed: string, number: string) => `Festnetz__100m_Gitter__Privathaushalte_≥_${speed}_Mbit/s${number}`;
    expect(broadbandLayers(capabilities)).toEqual({
      // Not the businesses' fibre layer, which differs only in its number.
      fibre: "Festnetz__100m_Gitter__Glasfaser_(FTTB/H)_≥_1000_Mbit/s7229",
      "1000": household("1000", "37730"),
      "200": household("200", "26417"),
      "100": household("100", "61362"),
      "50": household("50", "16070"),
    });
  });

  it("take a release's new numbers", () => {
    expect(broadbandLayers(capabilities.replaceAll("s37730", "s1"))["1000"]).toMatch(/s1$/);
  });

  it.each([
    ["an error report", "<ServiceExceptionReport><ServiceException/></ServiceExceptionReport>"],
    ["a missing layer", capabilities.replaceAll("Privathaushalte_≥_50_", "Privathaushalte_≥_55_")],
  ])("throw for %s", (_name, body) => {
    expect(() => broadbandLayers(body)).toThrow();
  });
});

describe("the map requests", () => {
  it("asks for the capabilities", () => {
    expect(new URL(capabilitiesUrl()).searchParams.get("REQUEST")).toBe("GetCapabilities");
  });

  it("carries a 30 m box around the point, latitude first, and nothing else about a listing", () => {
    const url = new URL(broadbandMapUrl(48.1374, 11.5755, "Layer_≥_50"));
    expect(url.origin).toBe("https://breitbandatlas-wms.gigabit-grundbuch.online");
    const params = Object.fromEntries(url.searchParams);
    expect(params).toMatchObject({ REQUEST: "GetMap", LAYERS: "Layer_≥_50", CRS: "EPSG:4326", WIDTH: "31", HEIGHT: "31" });
    const [south, west, north, east] = params.BBOX.split(",").map(Number);
    expect((south + north) / 2).toBeCloseTo(48.1374, 6);
    expect((west + east) / 2).toBeCloseTo(11.5755, 6);
    expect((north - south) * 111_320).toBeCloseTo(30, 0);
    expect((east - west) * 111_320 * Math.cos((48.1374 * Math.PI) / 180)).toBeCloseTo(30, 0);
  });
});

describe("the colour of a map answer", () => {
  it.each(["upTo10", "over10", "over50", "over75", "over95", "noHouseholds"])("reads %s", (name) => {
    expect(read(fixture(`${name}.png`))).toBe(name);
  });

  it("gives no class to an unknown colour", () => {
    expect(read(fixture("unknown.png"))).toBeNull();
  });

  it("takes a colour close to the legend's, and none further off or half transparent", () => {
    expect(broadbandClassOf([53, 108, 147, 255])).toBe("over95");
    expect(broadbandClassOf([51, 111, 160, 255])).toBeNull();
    expect(broadbandClassOf([51, 111, 145, 128])).toBeNull();
  });

  it("reads the service's own answers, stepping off a cell's outline", () => {
    expect(read(fixture("live-over95.png"))).toBe("over95");
    expect(read(fixture("live-outline.png"))).not.toBeNull();
  });

  it.each([
    ["an error report", Buffer.from("<ServiceExceptionReport/>")],
    ["a cut-off image", fixture("over95.png").subarray(0, 40)],
  ])("throws for %s", (_name, body) => {
    expect(() => read(body)).toThrow();
  });
});
