import fs from "node:fs";

export type Messages = Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;

export const messages = (language: "en" | "de"): Messages =>
  JSON.parse(fs.readFileSync(new URL(`../../extension/_locales/${language}/messages.json`, import.meta.url), "utf8"));

/** `chrome.i18n` over the real message files. A missing key reads as "", as it does in the browser. */
export function i18n(language: "en" | "de" = "en", uiLanguage = language === "de" ? "de" : "en-GB") {
  const catalog = messages(language);
  return {
    getUILanguage: () => uiLanguage,
    getMessage: (key: string, values: string[] = []) => {
      const entry = catalog[key];
      if (!entry) return "";
      return entry.message.replace(/\$(\w+)\$/g, (_match, name: string) => {
        const content = entry.placeholders?.[name.toLowerCase()]?.content ?? "";
        return values[Number(content.slice(1)) - 1] ?? "";
      });
    },
  };
}
