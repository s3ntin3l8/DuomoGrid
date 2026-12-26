import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

type Listing = Record<string, unknown>;
type Globals = typeof globalThis & {
  duomoExtract: (doc: unknown, href: string) => { ok: boolean; listing: Listing };
  duomoExtractArea: (doc: unknown, href: string) => { ok: boolean; listings: Listing[] };
};

const AREA = "https://www.baupilot.com/beispieldorf/am-musterhang";
const fixture = (name: string) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const plotPage = fixture("synthetic-baupilot.html");
const areaPage = fixture("synthetic-baupilot-area.html");

const document = (html: string) => new JSDOM(html).window.document;
const plot = (html = plotPage) => (globalThis as Globals).duomoExtract(document(html), `${AREA}/bauplatz-testweg-haus-nr-07`).listing;
const area = (html = areaPage) => (globalThis as Globals).duomoExtractArea(document(html), AREA).listings;

const DUTY = '<i title="ja"></i> Baubeginn innerhalb von 5 Jahren ab Kauf.';

describe("a baupilot.com plot's deadline and duty to build", () => {
  beforeAll(async () => {
    await import("../../extension/extract.js");
  });

  it("reads both from a plot page", () => {
    expect(plot()).toMatchObject({ applicationDeadline: "2027-02-15", buildingObligation: "Baubeginn innerhalb von 5 Jahren ab Kauf." });
  });

  it("puts the area's one deadline and duty on every plot", () => {
    const plots = area();
    expect(plots.length).toBeGreaterThan(1);
    for (const one of plots) expect(one).toMatchObject({ applicationDeadline: "2027-02-15", buildingObligation: "ja" });
  });

  it.each(["31.02.2027", "n/a", ""])("sends null for the deadline %j", (written) => {
    expect(plot(plotPage.replace("15.02.2027", written)).applicationDeadline).toBeNull();
  });

  it.each(['<i title="nein"></i>', "Kein Bauzwang"])("sends null when the page says there is no duty: %s", (cell) => {
    expect(plot(plotPage.replace(DUTY, cell)).buildingObligation).toBeNull();
  });

  it("leaves both keys out when the page says nothing", () => {
    const listing = plot(plotPage.replace("Bewerbungsfrist:", "Frist").replace("<td>Bauzwang</td>", "<td>Sonstiges</td>"));
    expect(listing).not.toHaveProperty("applicationDeadline");
    expect(listing).not.toHaveProperty("buildingObligation");
  });
});
