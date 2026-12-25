import { useSyncExternalStore } from "react";

/** From 760 px the map stands beside the list (docs/design/DESIGN.md, "Widths"). */
const WIDE = "(min-width: 760px)";

const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null);

function subscribe(changed: () => void): () => void {
  const media = query();
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
}

/** Where the width cannot be asked, the desk takes the phone layout, which needs no map. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false);
}
