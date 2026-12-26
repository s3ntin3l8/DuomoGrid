/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accessibleName, mountDesk, resetDevice, run, stubServer, unexposed, unmountDesk, type Server } from "./desk-mount";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

function faults(): string[] {
  const found: string[] = [];
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((heading) => !unexposed(heading));
  const first = headings.filter((heading) => heading.tagName === "H1").length;
  if (first !== 1) found.push(`${first} h1`);
  let level = 0;
  for (const heading of headings) {
    const next = Number(heading.tagName[1]);
    if (next > level + 1) found.push(`h${level} to h${next}: ${heading.textContent}`);
    level = next;
  }
  for (const control of document.querySelectorAll("button, a[href]")) {
    if (!unexposed(control) && !accessibleName(control)) found.push(`no name: ${control.outerHTML.slice(0, 120)}`);
  }
  return found;
}

const tabs = ["", "/costs", "/property", "/text", "/questions", "/visit", "/location", "/value", "/history"];
const SCREENS: [string, string, Server?, string?][] = [
  ["the shortlist", "#/"],
  ["the map", "#/map"],
  ...tabs.map((tab): [string, string] => [`a listing${tab}`, `#/listing/a${tab}`]),
  ["a listing that is not there", "#/listing/gone"],
  ["a loading listing", "#/listing/a", (path) => (path === "/listings" ? "never" : undefined)],
  ["a listing that did not load", "#/listing/a", (path) => (path === "/listings" ? "broken" : undefined)],
  ["Compare", "#/compare", undefined, "picked"],
  ["Compare with nothing picked", "#/compare"],
  ["a loading comparison", "#/compare", (path) => (path === "/listings" ? "never" : undefined), "picked"],
  ["a comparison that did not load", "#/compare", (path) => (path === "/listings" ? "broken" : undefined), "picked"],
  ["the assumptions", "#/assumptions"],
  ["assumptions that did not load", "#/assumptions", (path) => (path === "/listings" ? "broken" : undefined)],
  ["the assistant", "#/ask"],
  ["an assistant that did not load", "#/ask", (path) => (path === "/ai/settings" ? "broken" : undefined)],
  ["settings", "#/settings"],
  ["upcoming", "#/upcoming"],
];

beforeEach(resetDevice);
afterEach(() => {
  unmountDesk();
  vi.unstubAllGlobals();
});

describe("the structure of every screen", () => {
  it.each(SCREENS)("has one h1, no skipped level and only named controls: %s", async (_name, hash, server, picks) => {
    if (picks) sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"]));
    stubServer(server);
    await mountDesk(hash);
    // Past the moment the placeholders are due.
    await run(undefined, 200);
    expect(faults()).toEqual([]);
  });

  it("holds for the sign-in gate", async () => {
    localStorage.removeItem("duomo.token");
    stubServer();
    await mountDesk("#/");
    expect(faults()).toEqual([]);
  });
});
