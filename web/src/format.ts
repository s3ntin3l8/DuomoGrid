import { berlinInputs, daysUntil } from "./berlin";
import { plural, t } from "./i18n";

export function eur(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function num(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-GB", {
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
  return rounded > 0 ? `+${rounded}%` : `−${Math.abs(rounded)}%`;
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

export function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export const STATUSES = ["open", "visit", "offer", "pass"] as const;

export function statusLabel(id: string): string {
  const known = STATUSES.find((item) => item === id);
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
export function eventWhen(event: { startsAt: string; allDay: boolean }): string {
  // An all-day date is a calendar day, so no time zone may move it.
  const date = new Date(event.allDay ? `${event.startsAt}T00:00:00Z` : event.startsAt);
  if (Number.isNaN(date.getTime())) return event.startsAt;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(event.allDay ? { timeZone: "UTC" } : { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }),
  }).format(date);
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
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Europe/Berlin" }).format(date);
  return event.allDay ? weekday : `${weekday} ${berlinInputs(event.startsAt).time}`;
}
