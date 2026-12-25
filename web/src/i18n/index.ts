import { createElement, Fragment, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { de } from "./de";
import { en } from "./en";

export type Language = "en" | "de";
export type MessageKey = keyof typeof en;
export type Params = Record<string, string | number>;

const KEY = "duomo.language";
const CATALOGS: Record<Language, Record<MessageKey, string>> = { en, de };
const listeners = new Set<() => void>();
/** Holds the choice for this visit when the browser refuses to store it. */
let unstored: Language | null = null;

/** Anything but `"de"` reads as English. */
export function loadLanguage(): Language {
  if (unstored) return unstored;
  try {
    return localStorage.getItem(KEY) === "de" ? "de" : "en";
  } catch {
    return "en";
  }
}

function markDocument() {
  if (typeof document !== "undefined") document.documentElement.lang = loadLanguage();
}

export function saveLanguage(language: Language) {
  try {
    localStorage.setItem(KEY, language);
    unstored = null;
  } catch {
    unstored = language;
  }
  markDocument();
  listeners.forEach((listener) => listener());
}

function fill(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export function t(key: MessageKey, params: Params = {}): string {
  return fill(CATALOGS[loadLanguage()][key], params);
}

/** A message kept as its key, so it follows the language. `text` is what the server or the browser said. */
export type Message = { key: MessageKey; params?: Params } | { text: string };

export function say(message: Message | null): string {
  if (!message) return "";
  return "text" in message ? message.text : t(message.key, message.params);
}

/** An error whose text is in the catalog. Show `said` through `say()`; `message` is fixed in the language it was thrown in. */
export class CatalogError extends Error {
  said: Message;
  constructor(said: Message) {
    super(say(said));
    this.said = said;
  }
}

/** What to show for a caught value. `key` is for one that is no `Error`. */
export function failure(reason: unknown, key: MessageKey): Message {
  if (reason instanceof CatalogError) return reason.said;
  return reason instanceof Error ? { text: reason.message } : { key };
}

/** English and German both use the first form for exactly one. The count is available as `{count}`. */
export function plural(count: number, oneKey: MessageKey, otherKey: MessageKey, params: Params = {}): string {
  return t(count === 1 ? oneKey : otherKey, { count, ...params });
}

/** A message whose placeholders are elements, such as a `<code>`, so each language keeps its own word order. */
export function rich(key: MessageKey, nodes: Record<string, ReactNode>): ReactNode {
  // Splitting on a capturing group leaves the placeholder names at the odd positions.
  const parts = t(key).split(/\{(\w+)\}/);
  return createElement(Fragment, null, ...parts.map((part, index) => (index % 2 ? nodes[part] : part)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The chosen language. A component that calls it renders again when the language changes. */
export function useLanguage(): Language {
  const language = useSyncExternalStore(subscribe, loadLanguage);
  useEffect(markDocument, [language]);
  return language;
}

markDocument();
