import { useSyncExternalStore } from "react";
import { berlinInputs, daysUntil } from "./berlin";
import { loadLanguage, plural, t } from "./i18n";

/** How figures are written on this device. It never changes the language of the interface. */
export type NumberStyle = "en" | "de";

const STYLE_KEY = "duomo.numberStyle";
const listeners = new Set<() => void>();

/** Anything but `"de"` reads as English. */
export function loadNumberStyle(): NumberStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === "de" ? "de" : "en";
  } catch {
    return "en";
  }
}

/** The style every formatter here uses. It holds the choice even when the browser refuses to store it. */
let style: NumberStyle = loadNumberStyle();

export function saveNumberStyle(next: NumberStyle) {
  style = next;
  try {
    localStorage.setItem(STYLE_KEY, next);
  } catch {
    // Kept for this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The chosen style. A component that calls it renders again when the style changes. */
export function useNumberStyle(): NumberStyle {
  return useSyncExternalStore(subscribe, () => style);
}

/** The same figures written each way, for the buttons that choose between them. */
export const NUMBER_SAMPLES: Record<NumberStyle, string> = {
  en: "€289,000 · 3.6% · 14 Dec 2026",
  de: "289.000 € · 3,6 % · 14.12.2026",
};

const locale = (english: "en-GB" | "en-IE") => (style === "de" ? "de-DE" : english);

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

/** A number as a field shows it: every digit it has, and no grouping. */
export function plain(value: number): string {
  return style === "de" ? String(value).replace(".", ",") : String(value);
}

/** Exactly `digits` decimals, without grouping in English. */
export function fixed(value: number, digits: number): string {
  return style === "de" ? num(value, digits) : value.toFixed(digits);
}

/** At most `digits` decimals. */
export function upTo(value: number, digits: number): string {
  return new Intl.NumberFormat(locale("en-GB"), { maximumFractionDigits: digits }).format(value);
}

/** A written figure as a percentage. German always sets the sign apart; English only where `spaced` says so. */
export function withPercent(figure: string, spaced = false): string {
  if (style === "de") return `${figure}\u00a0%`;
  return spaced ? `${figure} %` : `${figure}%`;
}

export function coordinates(latitude: number, longitude: number): string {
  // A decimal comma needs another sign between the two.
  return `${fixed(latitude, 5)}${style === "de" ? ";" : ","} ${fixed(longitude, 5)}`;
}

export function eur(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale("en-IE"), {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function num(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale("en-GB"), {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function area(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${num(value, value % 1 === 0 ? 0 : 1)} m²`;
}

export function moveLabel(change: number | null): string | null {
  if (change == null || !Number.isFinite(change)) return null;
  const rounded = Math.round(Math.abs(change)) * Math.sign(change);
  if (rounded === 0) return null;
  return withPercent(rounded > 0 ? `+${rounded}` : `−${Math.abs(rounded)}`);
}

export function perM2Text(buy: boolean, perM2: number | null | undefined): string | null {
  if (perM2 == null || !Number.isFinite(perM2)) return null;
  return `${eur(perM2, buy ? 0 : 2)} / m²`;
}

export type DeskHistory = {
  totalChangePct: number | null;
  reductions: number;
  startedBasis: "portal" | "saved";
  daysOnMarket: number;
};

/** "−3% · 2 cuts · 45 d online" for a list row. The time is shown only when the portal gave the date. */
export function historyText(history: DeskHistory): string | null {
  const change = moveLabel(history.totalChangePct);
  const cuts = history.reductions > 0 ? plural(history.reductions, "history.listCuts.one", "history.listCuts.other") : null;
  const online = history.startedBasis === "portal" ? t("history.daysOnline", { count: history.daysOnMarket }) : null;
  const text = [change, cuts, online].filter(Boolean).join(" · ");
  return text || null;
}

export function historyTone(history: DeskHistory): "down" | "up" | undefined {
  const change = history.totalChangePct;
  if (change == null || Math.round(Math.abs(change)) === 0) return undefined;
  return change < 0 ? "down" : "up";
}

const NUMERIC_DATE = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

export function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const options: Intl.DateTimeFormatOptions = style === "de" ? NUMERIC_DATE : { day: "numeric", month: "short", year: "numeric" };
  return new Intl.DateTimeFormat(locale("en-GB"), options).format(date);
}

/** The day and the time of day, on this device's clock. */
export function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day: Intl.DateTimeFormatOptions = style === "de" ? NUMERIC_DATE : { day: "numeric", month: "short", year: "numeric" };
  return new Intl.DateTimeFormat(locale("en-GB"), { ...day, hour: "2-digit", minute: "2-digit" }).format(date);
}

/** A day of the week is a word: in the German style it is in the language of the desk. */
function weekdayName(date: Date, width: "short" | "long", timeZone: string): string {
  const language = style === "de" && loadLanguage() === "de" ? "de-DE" : "en-GB";
  return new Intl.DateTimeFormat(language, { weekday: width, timeZone }).format(date);
}

export function clockTime(date: Date): string {
  return new Intl.DateTimeFormat(locale("en-GB"), { hour: "2-digit", minute: "2-digit" }).format(date);
}

/** The heading of a day (`YYYY-MM-DD`). It is a calendar day, so no time zone may move it. */
export function longDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (style === "de") {
    return `${weekdayName(date, "long", "UTC")}, ${new Intl.DateTimeFormat("de-DE", { ...NUMERIC_DATE, timeZone: "UTC" }).format(date)}`;
  }
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** The day something was last seen, without the year in English. */
export function monthDay(iso: string): string {
  if (style === "de") return when(iso);
  return new Intl.DateTimeFormat(loadLanguage() === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long" }).format(new Date(iso));
}

export const STATUSES = ["open", "visit", "offer", "pass"] as const;

/** A rental is applied for, not offered on. The stored value stays `offer`. */
export function statusLabel(id: string, rental = false): string {
  const known = STATUSES.find((item) => item === id);
  if (rental && known === "offer") return t("status.applied");
  return known ? t(`status.${known}`) : id;
}

export function propertyLabel(type: string): string {
  switch (type) {
    case "apartment":
    case "house":
    case "land":
    case "multi":
      return t(`property.${type}`);
    default:
      return t("property.other");
  }
}

/**
 * The band a score falls into, taken from the server's own verdict so the desk never
 * re-derives the thresholds. A rental has no score and no verdict band.
 */
export type ScoreBand = "workable" | "worth a look" | "mixed" | "careful";

export function scoreBand(verdict: string): ScoreBand | null {
  switch (verdict) {
    case "workable":
    case "worth a look":
    case "mixed":
    case "careful":
      return verdict;
    default:
      return null;
  }
}

/** When a viewing or deadline is: the day, and the time in Germany unless it takes all day. */
/** What an entry is called: its own title, or else its kind. The listing's deadline has a name of its own. */
export function eventName(event: { kind: "viewing" | "deadline" | "other"; title: string | null; origin?: "user" | "portal" }): string {
  if (event.origin === "portal") return t("events.portalDeadline");
  return event.title || t(`event.${event.kind}`);
}

export function eventWhen(event: { startsAt: string; allDay: boolean }): string {
  // An all-day date is a calendar day, so no time zone may move it.
  const date = new Date(event.allDay ? `${event.startsAt}T00:00:00Z` : event.startsAt);
  if (Number.isNaN(date.getTime())) return event.startsAt;
  const zone = event.allDay ? "UTC" : "Europe/Berlin";
  const time: Intl.DateTimeFormatOptions = event.allDay ? {} : { hour: "2-digit", minute: "2-digit" };
  if (style === "de") {
    const day = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", ...time, timeZone: zone }).format(date);
    return `${weekdayName(date, "short", zone)}, ${day}`;
  }
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", ...time, timeZone: zone }).format(date);
}

/**
 * The next event in a list row: "Sat 14:30" within a week, with the date beyond that. A deadline counts the days
 * left instead.
 */
export function eventSoon(event: { kind: string; startsAt: string; allDay: boolean }, now = Date.now()): string {
  const days = daysUntil(event, now);
  // Still running since an earlier day.
  if (days < 0) return eventWhen(event);
  if (event.kind === "deadline") {
    if (days === 0) return t("row.today");
    if (days === 1) return t("row.tomorrow");
    return t("row.inDays", { count: days });
  }
  if (days > 6) return eventWhen(event);
  const date = new Date(event.allDay ? `${event.startsAt}T12:00:00Z` : event.startsAt);
  const weekday = weekdayName(date, "short", "Europe/Berlin");
  return event.allDay ? weekday : `${weekday} ${berlinInputs(event.startsAt).time}`;
}

/** A land value is shown with the decimals it was published with. */
export function landDigits(value: number | null): number {
  if (value == null) return 0;
  const cents = Math.round(value * 100);
  if (cents % 100 === 0) return 0;
  if (cents % 10 === 0) return 1;
  return 2;
}
