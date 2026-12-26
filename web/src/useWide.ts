import { useCallback, useSyncExternalStore } from "react";

/** From 760 px the map stands beside the list (docs/design/DESIGN.md, "Widths"). */
const WIDE = "(min-width: 760px)";

const ask = (query: string) => (typeof window.matchMedia === "function" ? window.matchMedia(query) : null);

/** Whether a media query holds, and every change of that. False where it cannot be asked. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const media = ask(query);
      media?.addEventListener("change", changed);
      return () => media?.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => ask(query)?.matches ?? false);
}

/** Where the width cannot be asked, the desk takes the phone layout, which needs no map. */
export function useWide(): boolean {
  return useMedia(WIDE);
}
