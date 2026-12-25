/**
 * The desk's addresses. A small hash router, so the server needs no fallback route and the apps' web views no change.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";

/** Every address after `#/`. `:name` is a required segment, `:name?` an optional one. A new route is one entry. */
const ROUTES = {
  shortlist: "",
  map: "map",
  listing: "listing/:id/:tab?",
  compare: "compare",
  assumptions: "assumptions",
  ask: "ask",
  settings: "settings/:section?",
} as const;

export type Screen = keyof typeof ROUTES;

/**
 * `tab` is reserved: it parses and formats, but no screen reads it yet, so an address that carries one shows the same as
 * the address without it. `section` is the card the settings scroll to.
 */
export interface Route {
  screen: Screen;
  id?: string;
  tab?: string;
  section?: string;
}

type Param = "id" | "tab" | "section";

const segments = (pattern: string) => (pattern ? pattern.split("/") : []);

function match(pattern: string, parts: string[]): Partial<Record<Param, string>> | null {
  const expected = segments(pattern);
  if (parts.length > expected.length) return null;
  const params: Partial<Record<Param, string>> = {};
  for (const [index, segment] of expected.entries()) {
    const part = parts[index];
    if (!segment.startsWith(":")) {
      if (part !== segment) return null;
    } else if (part) {
      params[segment.replace(/[:?]/g, "") as Param] = decodeURIComponent(part);
    } else if (part === "" || !segment.endsWith("?")) {
      return null;
    }
  }
  return params;
}

/** An unknown or malformed hash is the shortlist. */
export function parseRoute(hash: string): Route {
  if (hash && hash !== "#" && !hash.startsWith("#/")) return { screen: "shortlist" };
  const path = hash.replace(/^#\/?/, "");
  const parts = path ? path.split("/") : [];
  try {
    for (const [screen, pattern] of Object.entries(ROUTES)) {
      const params = match(pattern, parts);
      if (params) return { screen: screen as Screen, ...params };
    }
  } catch {
    // A broken percent escape.
  }
  return { screen: "shortlist" };
}

export function formatRoute(route: Route): string {
  const parts: string[] = [];
  for (const segment of segments(ROUTES[route.screen])) {
    if (!segment.startsWith(":")) {
      parts.push(segment);
      continue;
    }
    const value = route[segment.replace(/[:?]/g, "") as Param];
    if (!value) break;
    parts.push(encodeURIComponent(value));
  }
  return `#/${parts.join("/")}`;
}

function subscribe(changed: () => void): () => void {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

export function useRoute(): { route: Route; navigate: (to: Route, options?: { replace?: boolean }) => void } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const route = useMemo(() => parseRoute(hash), [hash]);
  const navigate = useCallback((to: Route, options?: { replace?: boolean }) => {
    const next = formatRoute(to);
    if (!options?.replace) {
      window.location.hash = next;
      return;
    }
    // Replacing fires no hashchange of its own.
    window.history.replaceState(window.history.state, "", next);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }, []);
  return { route, navigate };
}
