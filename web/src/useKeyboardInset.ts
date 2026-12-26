import { useEffect, useState } from "react";

/**
 * How much of the bottom of the window the on-screen keyboard covers. Safari leaves the window's size alone when the
 * keyboard opens, so a sheet fixed to the bottom would lie under it. A pinch zoom is not a keyboard.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const covered = window.innerHeight - view.height - view.offsetTop;
      setInset(Math.abs(view.scale - 1) < 0.01 ? Math.max(0, Math.round(covered)) : 0);
    };
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}
