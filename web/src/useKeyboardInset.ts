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

/** A keyboard takes more of the window than a browser's own bars do. */
const KEYBOARD_PX = 150;
const typing = () => document.activeElement?.matches("textarea, input:not([type=checkbox], [type=radio], [type=range])") ?? false;

/**
 * Whether the on-screen keyboard is open, and how much of the window it covers (`useKeyboardInset`). Safari leaves the
 * window's height alone and Android's WebView resizes it, so both are read from how far the visible part lies below
 * the tallest it has been at this width. It takes a focused text field to open, and stays open until the height is
 * back: a press on Send takes the focus before the keyboard has gone, and nothing may move under that press.
 */
export function useKeyboard(): { open: boolean; inset: number } {
  const inset = useKeyboardInset();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    let width = window.innerWidth;
    let tallest = Math.max(window.innerHeight, view.height);
    const measure = () => {
      if (Math.abs(view.scale - 1) >= 0.01) return;
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight, view.height);
      const covered = tallest - view.height > KEYBOARD_PX;
      setOpen((was) => covered && (was || typing()));
    };
    measure();
    view.addEventListener("resize", measure);
    document.addEventListener("focusin", measure);
    return () => {
      view.removeEventListener("resize", measure);
      document.removeEventListener("focusin", measure);
    };
  }, []);
  return { open, inset };
}
