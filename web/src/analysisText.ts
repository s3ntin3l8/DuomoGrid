import { flagText, subscoreText, verdictText, type FormatNumber } from "../../src/domain/messages";
import type { Flag, Subscore } from "./api";
import { fixed, plain, upTo } from "./format";
import { loadLanguage } from "./i18n";

/** The analysis' sentences in the desk's language, with its numbers written the way this device writes them. */
const format: FormatNumber = (value, style) => {
  if (style === "figure") return upTo(value, 2);
  return style === "fixed2" ? fixed(value, 2) : plain(value);
};

export const shownFlag = (flag: Flag) => flagText(flag, loadLanguage(), format);
export const shownSubscore = (part: Subscore) => subscoreText(part, loadLanguage(), format);
export const shownVerdict = (verdict: string) => verdictText(verdict, loadLanguage());
