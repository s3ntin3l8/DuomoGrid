import { useEffect, useRef } from "react";

/** The page becoming visible reads the list again this long after the last read at the earliest. */
const AGAIN_AFTER_MS = 30_000;

/** True while somebody may be typing or choosing. */
function inField(): boolean {
  const found = document.activeElement;
  return found instanceof HTMLElement && (found.matches("input, textarea, select") || found.isContentEditable);
}

/** Calls `reload` when the person comes back to the page. `readAt` is the last read; `null` turns it off. */
export function useReturnReload(readAt: Date | null, reload: () => unknown) {
  const latest = useRef({ readAt, reload });
  latest.current = { readAt, reload };
  const tried = useRef(0);
  useEffect(() => {
    function returned() {
      const { readAt: read, reload: again } = latest.current;
      if (document.visibilityState !== "visible" || !read || inField()) return;
      const now = Date.now();
      if (now - Math.max(read.getTime(), tried.current) < AGAIN_AFTER_MS) return;
      tried.current = now;
      again();
    }
    document.addEventListener("visibilitychange", returned);
    return () => document.removeEventListener("visibilitychange", returned);
  }, []);
}
