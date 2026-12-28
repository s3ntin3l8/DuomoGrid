/**
 * The desk's addresses. A small hash router, so the server needs no fallback route and the apps' web views no change.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { leaveOverlays } from "./ui/backToClose";

/** Every address after `#/`. `:name` is a required segment, `:name?` an optional one. A new route is one entry. */
const ROUTES = {
  shortlist: "",
  map: "map",
  listing: "listing/:id/:tab?",
  compare: "compare",
  upcoming: "upcoming",
  assumptions: "assumptions/:section?",
  ask: "ask",
  askHistory: "ask/history",
  settings: "settings/:section?",
} as const;

export type Screen = keyof typeof ROUTES;

/**
 * `section` is the card the settings scroll to, or the section of the assumptions to open. A listing reads `tab`.
 */
export interface Route {
  screen: Screen;
  id?: string;
  tab?: string;
  section?: string;
  /** `?photo=<n>`: the portal's picture open full screen, counted from 1, the photos before the floor plans. */
  photo?: number;
  /** `?ask=1`: the assistant's panel is open. */
  ask?: boolean;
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

/** What the address says is open. An unknown value says nothing. */
function overlaysIn(query: string | undefined): Pick<Route, "photo" | "ask"> {
  const found: Pick<Route, "photo" | "ask"> = {};
  const params = new URLSearchParams(query);
  const photo = params.get("photo") ?? "";
  if (/^[1-9]\d*$/.test(photo)) found.photo = Number(photo);
  if (params.get("ask") === "1") found.ask = true;
  return found;
}

/** An unknown or malformed hash is the shortlist. */
export function parseRoute(hash: string): Route {
  if (hash && hash !== "#" && !hash.startsWith("#/")) return { screen: "shortlist" };
  const [address, query] = hash.split("?", 2);
  const path = address.replace(/^#\/?/, "");
  const parts = path ? path.split("/") : [];
  try {
    for (const [screen, pattern] of Object.entries(ROUTES)) {
      const params = match(pattern, parts);
      if (params) return { screen: screen as Screen, ...params, ...overlaysIn(query) };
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

/** Replacing fires no hashchange of its own. */
function replace(hash: string): void {
  window.history.replaceState(window.history.state, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function useRoute(): { route: Route; navigate: (to: Route, options?: { replace?: boolean }) => void } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const route = useMemo(() => parseRoute(hash), [hash]);
  const navigate = useCallback((to: Route, options?: { replace?: boolean }) => {
    const next = formatRoute(to);
    const [path, query] = window.location.hash.split("?", 2);
    // Another tab of the same listing is the same screen, so what lies over it stays.
    const here = parseRoute(path);
    if (options?.replace && here.screen === to.screen && here.id === to.id) {
      replace(query ? `${next}?${query}` : next);
      return;
    }
    leaveOverlays(() => {
      if (options?.replace) replace(next);
      else window.location.hash = next;
    });
  }, []);
  return { route, navigate };
}
