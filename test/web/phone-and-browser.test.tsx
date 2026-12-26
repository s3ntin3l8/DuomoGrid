/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The map needs a canvas, and nothing here looks at it.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

const ADDRESS = "#/settings/phone-and-browser";

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const link = () => host.querySelector<HTMLAnchorElement>(`.sl-empty a[href="${ADDRESS}"]`);

async function mount(wide: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
  window.history.replaceState(null, "", "#/");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("duomo.token", "token");
  vi.stubGlobal("fetch", async (path: string) => {
    const body = path === "/listings" ? []
      : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
      : path === "/ai/settings" ? null : { mode: "token" };
    return Response.json(body);
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("setting up the extension and the apps", () => {
  it("leads from the wide empty shortlist to the card and its three rows", async () => {
    await mount(true);
    expect(link()?.textContent).toBe("Set up the extension");
    await act(async () => {
      link()?.click();
      await settle();
    });
    expect(window.location.hash).toBe(ADDRESS);
    const card = host.querySelector("#settings-phone-and-browser");
    expect(card?.querySelector("h2")?.textContent).toBe("Phone and browser");
    expect([...(card?.querySelectorAll(".settings-row strong") ?? [])].map((name) => name.textContent)).toEqual([
      "Browser extension",
      "Android app",
      "iPhone app",
    ]);
    const repository = "https://github.com/s3ntin3l8/DuomoGrid/blob/main";
    expect([...(card?.querySelectorAll("a") ?? [])].map((how) => how.getAttribute("href"))).toEqual([
      `${repository}/README.md#extension`,
      `${repository}/android/README.md#install-on-a-phone`,
      `${repository}/ios/README.md#install-and-pair-on-a-phone-once`,
    ]);
  });

  it("has no such link on a phone", async () => {
    await mount(false);
    expect(host.querySelector(".sl-empty")).not.toBeNull();
    expect(link()).toBeNull();
  });
});
