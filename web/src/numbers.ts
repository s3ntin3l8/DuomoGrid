/**
 * The number style of this device and how typed figures are read. No React and no UI state beyond the style, so
 * pure models can import it.
 */

/** How figures are written on this device. It never changes the language of the interface. */
export type NumberStyle = "en" | "de";

const STYLE_KEY = "duomo.numberStyle";

/** Anything but `"de"` reads as English. */
export function loadNumberStyle(): NumberStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === "de" ? "de" : "en";
  } catch {
    return "en";
  }
}

/** The style every formatter uses. It holds the choice even when the browser refuses to store it. */
export let style: NumberStyle = loadNumberStyle();

/** Sets and stores the style. `saveNumberStyle` in `format.ts` also tells the components. */
export function storeNumberStyle(next: NumberStyle) {
  style = next;
  try {
    localStorage.setItem(STYLE_KEY, next);
  } catch {
    // Kept for this visit.
  }
}

/**
 * What was typed as an amount or a percentage. `3,6` and `3.6` are the same in both styles. With both separators,
 * or with one that groups thousands (`289.000` in German, `289,000` in English), the chosen style decides.
 * A `whole` field takes either separator as grouping. Null for an empty field, undefined for text that is no number.
 */
export function parseNumber(text: string, { whole = false } = {}): number | null | undefined {
  if (!text.trim()) return null;
  const bare = text.replace(whole ? /[\s€]/g : /[\s€%]/g, "").replace(/^−/, "-");
  const [decimal, group] = style === "de" ? [",", "\\."] : ["\\.", ","];
  let plainText: string;
  if (bare.includes(",") && bare.includes(".")) {
    if (!new RegExp(`^-?\\d{1,3}(${group}\\d{3})+${decimal}\\d+$`).test(bare)) return undefined;
    plainText = bare.replace(new RegExp(group, "g"), "");
  } else if ((whole ? /^-?\d{1,3}([.,]\d{3})+$/ : new RegExp(`^-?[1-9]\\d{0,2}(${group}\\d{3})+$`)).test(bare)) {
    plainText = bare.replace(/[.,]/g, "");
  } else if (/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(bare)) {
    plainText = bare;
  } else {
    return undefined;
  }
  const value = Number(plainText.replace(",", "."));
  return Number.isFinite(value) && (!whole || Number.isInteger(value)) ? value : undefined;
}
