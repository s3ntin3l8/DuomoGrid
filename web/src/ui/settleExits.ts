/**
 * Reduced motion switched on while something is leaving takes its animation away without ending it, and Radix waits
 * for that end: a closed dialog would stay, with the page behind it still locked. This reports the end for it.
 */
export function settleExitsOnReducedMotion(): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const settle = () => {
    if (!query.matches) return;
    // What is not leaving ignores it. The animation's name is the one the element has now: none.
    for (const node of document.querySelectorAll('[data-state="closed"], [data-state="inactive"]')) {
      node.dispatchEvent(Object.assign(new Event("animationend"), { animationName: "none" }));
    }
  };
  query.addEventListener("change", settle);
  return () => query.removeEventListener("change", settle);
}
