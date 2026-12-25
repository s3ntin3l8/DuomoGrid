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
