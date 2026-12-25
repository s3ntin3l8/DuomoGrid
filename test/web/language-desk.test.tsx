/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AI = { provider: "none", baseUrl: "", model: "", hasApiKey: false, autoExtractOnSave: false, configured: false };
const ASSUMPTIONS = { assumptions: {}, states: [], market: null, suggestions: null };

let host: HTMLDivElement;
let root: Root;

async function mount() {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<App />));
}

function unmount() {
  act(() => root.unmount());
  host.remove();
}

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

const press = (name: string) => act(async () => button(name).click());

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  vi.stubGlobal("fetch", async (path: string) => {
    const body = path === "/listings" ? [] : path === "/ai/settings" ? AI : path === "/assumptions" ? ASSUMPTIONS : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return mount();
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("the desk's language", () => {
  it("changes at once, and is kept across a remount", async () => {
    await press("AI");
    expect(host.querySelector("h2")?.textContent).toBe("AI & Agents");

    await press("Deutsch");
    expect(document.documentElement.lang).toBe("de");
    expect(host.querySelector("h2")?.textContent).toBe("KI & Agenten");
    button("Einstellungen");
    button("Karte");
    button("Vergleich");

    unmount();
    await mount();
    button("Einstellungen");
    await press("KI");
    expect(host.querySelector("h2")?.textContent).toBe("KI & Agenten");
    expect(button("Deutsch").getAttribute("aria-pressed")).toBe("true");

    await press("English");
    expect(host.querySelector("h2")?.textContent).toBe("AI & Agents");
  });
});
