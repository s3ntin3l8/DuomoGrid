import { useSyncExternalStore } from "react";

/**
 * Light or dark, chosen on this device. The inline script in web/index.html does the same
 * before the first paint; change the two together.
 */
export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "duomo.theme";
const listeners = new Set<() => void>();
/** Holds the choice for this visit when the browser refuses to store it. */
let unstored: ThemeChoice | null = null;

const deviceDark = () => (typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null);

/** Anything but `"light"` or `"dark"` reads as `"system"`. */
export function loadThemeChoice(): ThemeChoice {
  if (unstored) return unstored;
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

export function currentTheme(): Theme {
  const choice = loadThemeChoice();
  if (choice !== "system") return choice;
  return deviceDark()?.matches ? "dark" : "light";
}

/** Puts the theme on `<html>` and gives the browser bar the colour of `--sheet`. */
function apply() {
  const theme = currentTheme();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const sheet = getComputedStyle(root).getPropertyValue("--sheet").trim();
  if (sheet) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sheet);
  listeners.forEach((listener) => listener());
}

/** Applies the choice and follows the device from then on. Returns how to stop following. */
export function startTheme(): () => void {
  const query = deviceDark();
  query?.addEventListener("change", apply);
  apply();
  return () => query?.removeEventListener("change", apply);
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice);
    unstored = null;
  } catch {
    unstored = choice;
  }
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, loadThemeChoice);
}

/** The theme on screen, for what cannot take its colours from the tokens (the map's style). */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}
