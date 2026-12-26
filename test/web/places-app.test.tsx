/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let reads: { places: number; listings: number };
/** Whether `GET /places` and, after a save, `GET /listings` answer. */
let placesWork: boolean;
let listingsWork: boolean;

async function server(path: string, init?: RequestInit) {
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  if (path === "/places") {
    if (init?.method === "PUT") return new Response(String(init.body));
    reads.places += 1;
    return placesWork ? json({ places: [{ id: "a", name: "Work", latitude: 48.3, longitude: 10.9 }] }) : json({}, 500);
  }
  if (path === "/listings") {
    reads.listings += 1;
    return listingsWork ? json([]) : json({}, 500);
  }
  if (path === "/assumptions") return json({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null });
  if (path.startsWith("/events")) return json([]);
  if (path === "/ai/settings") return json(null);
  return json({ mode: "token" });
}

let host: HTMLDivElement;
let root: Root;
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const open = () =>
  act(async () => {
    root.render(<App />);
    await settle();
  });

beforeEach(() => {
  localStorage.setItem("duomo.token", "test-token");
  reads = { places: 0, listings: 0 };
  placesWork = true;
  listingsWork = true;
  vi.stubGlobal("fetch", server);
  window.history.replaceState(null, "", "#/settings");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("places on the desk's settings screen", () => {
  it("reads places and listings again after a change, even when the listings fail", async () => {
    await open();
    const before = { ...reads };
    listingsWork = false;
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="Remove Work"]')!.click();
      await settle();
    });
    expect(reads.places).toBe(before.places + 1);
    expect(reads.listings).toBe(before.listings + 1);
  });

  it("offers no card while the list cannot be read", async () => {
    placesWork = false;
    await open();
    expect(reads.places).toBeGreaterThan(0);
    expect(host.textContent).not.toContain("Name of a new place");
  });
});
