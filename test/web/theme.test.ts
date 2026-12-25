/**
 * @vitest-environment jsdom
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app";
import { currentTheme, loadThemeChoice, saveThemeChoice, startTheme } from "../../web/src/theme";

const read = (file: string) => fs.readFileSync(path.resolve(file), "utf8");
const html = read("web/index.html");
// Parsed as a browser does, so the text is exactly what the policy's hash has to cover.
const script = new DOMParser().parseFromString(html, "text/html").querySelector("script:not([src])")!.textContent!;

/** A device whose scheme the test can change. */
function device(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal("matchMedia", () => query);
  return (next: boolean) => {
    query.matches = next;
    listeners.forEach((listener) => listener());
  };
}

const root = document.documentElement;
const shown = () => [root.getAttribute("data-theme"), root.style.colorScheme];
let stop: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-theme");
  root.removeAttribute("style");
  document.head.innerHTML = '<meta name="theme-color" content="#faf7f1">';
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the theme", () => {
  it("is the device's without a stored choice, and follows a change of it", () => {
    const change = device(true);
    stop = startTheme();
    expect(loadThemeChoice()).toBe("system");
    expect(shown()).toEqual(["dark", "dark"]);
    change(false);
    expect(shown()).toEqual(["light", "light"]);
    change(true);
    expect(shown()).toEqual(["dark", "dark"]);
  });

  it.each([
    ["dark", false],
    ["light", true],
  ] as const)("keeps a stored %s over the device", (choice, deviceDark) => {
    localStorage.setItem("duomo.theme", choice);
    const change = device(deviceDark);
    stop = startTheme();
    expect(shown()).toEqual([choice, choice]);
    change(!deviceDark);
    expect(shown()).toEqual([choice, choice]);
  });

  it("reads an unknown stored value as system", () => {
    localStorage.setItem("duomo.theme", "sepia");
    device(true);
    expect(loadThemeChoice()).toBe("system");
    expect(currentTheme()).toBe("dark");
  });

  it("keeps a choice for this visit when the browser refuses storage", () => {
    device(false);
    const refuse = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    expect(loadThemeChoice()).toBe("system");
    saveThemeChoice("dark");
    expect(loadThemeChoice()).toBe("dark");
    expect(shown()).toEqual(["dark", "dark"]);

    // Storage that works again takes over from the choice held in memory.
    write.mockRestore();
    saveThemeChoice("light");
    vi.restoreAllMocks();
    expect(loadThemeChoice()).toBe("light");
    expect(localStorage.getItem("duomo.theme")).toBe("light");
  });

  it("gives the browser bar the colour of --sheet, also without matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined);
    root.style.setProperty("--sheet", "#123456");
    stop = startTheme();
    expect(shown()).toEqual(["light", "light"]);
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe("#123456");
  });

  it("applies and stores a new choice at once", () => {
    device(false);
    saveThemeChoice("dark");
    expect(shown()).toEqual(["dark", "dark"]);
    expect(localStorage.getItem("duomo.theme")).toBe("dark");
  });
});

describe("the script before the first paint", () => {
  const run = () => new Function(script)();
  const themeColor = () => document.querySelector('meta[name="theme-color"]')!.getAttribute("content");
  /** The --sheet of each theme, in the order of tokens.css: light, dark, then print. */
  const sheets = [...read("web/src/tokens.css").matchAll(/--sheet:\s*(#[0-9a-f]{6});/g)].map((match) => match[1]);

  it.each([
    [null, true, "dark"],
    [null, false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["sepia", true, "dark"],
  ] as const)("stored %s on a dark device %s gives %s", (stored, deviceDark, theme) => {
    if (stored) localStorage.setItem("duomo.theme", stored);
    device(deviceDark);
    run();
    expect(shown()).toEqual([theme, theme]);
    expect(themeColor()).toBe(theme === "dark" ? sheets[1] : sheets[0]);
  });

  it("is allowed by the content security policy", async () => {
    const app = await buildApp();
    const response = await app.inject({ url: "/health" });
    await app.close();
    const hash = createHash("sha256").update(script).digest("base64");
    expect(response.headers["content-security-policy"]).toContain(`script-src 'self' 'sha256-${hash}'`);
  });
});
