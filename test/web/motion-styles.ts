import fs from "node:fs";
import { step } from "./ui-mount";

const read = (file: string) => fs.readFileSync(`web/src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * jsdom neither runs animations nor resolves `var()`, so the rules of ui.css get the value of their token written in,
 * from the normal block of tokens.css or from the reduced-motion one.
 */
export function styles(reducedMotion: boolean): HTMLStyleElement {
  const [normal, reduced] = read("tokens.css").split("@media (prefers-reduced-motion: reduce)");
  const values = new Map(
    [...(reducedMotion ? reduced! : normal!).matchAll(/(--motion-[\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.split(" ")[0]!]),
  );
  // The rules for a wide screen: what stands in a media query is left out.
  const wide = read("ui/ui.css").replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  const rules = [...wide.matchAll(/[^{}]+\{\s*animation: var\((--motion-[\w-]+)\);\s*\}/g)];
  const style = document.createElement("style");
  style.textContent = rules.map(([rule, name]) => rule.replace(/animation: var\([^)]+\)/, `animation-name: ${values.get(name!)}`)).join("\n");
  document.head.appendChild(style);
  return style;
}

/** What the browser fires when the leaving animation is over. */
export async function finish(node: Element | null) {
  const animationName = getComputedStyle(node!).animationName;
  await step(() => {
    node!.dispatchEvent(Object.assign(new Event("animationend", { bubbles: true }), { animationName }));
  });
  // Removing it starts the timer in which Radix gives the focus back.
  await step(() => {});
}
