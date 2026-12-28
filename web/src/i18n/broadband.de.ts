import type { broadbandEn } from "./broadband.en";

/** The Internet block of the Location tab, spread into `de.ts`. */
export const broadbandDe: Record<keyof typeof broadbandEn, string> = {
  "broadband.title": "Internet",
  "broadband.speed.fibre": "Glasfaser (FTTB/H)",
  "broadband.speed.1000": "Ab 1.000 Mbit/s",
  "broadband.speed.200": "Ab 200 Mbit/s",
  "broadband.speed.100": "Ab 100 Mbit/s",
  "broadband.speed.50": "Ab 50 Mbit/s",
  "broadband.share.upTo10": "0 bis 10 % der Haushalte",
  "broadband.share.over10": "mehr als 10, bis 50 % der Haushalte",
  "broadband.share.over50": "mehr als 50, bis 75 % der Haushalte",
  "broadband.share.over75": "mehr als 75, bis 95 % der Haushalte",
  "broadband.share.over95": "mehr als 95 % der Haushalte",
  "broadband.share.noHouseholds": "keine Haushalte erfasst",
  "broadband.noHouseholds": "In der 100-m-Zelle um diesen Punkt sind keine Haushalte erfasst.",
  "broadband.limits": "Aus der Kartenfarbe der 100-m-Zelle um den Punkt abgelesen, nicht für diese Adresse. Es folgt daraus kein Anspruch auf einen Anschluss.",
  "broadband.pending": "Internetverfügbarkeit wird geprüft…",
  "broadband.failed": "Die Internetverfügbarkeit konnte gerade nicht geprüft werden.",
  "broadband.source": "© BNetzA. Datenstand: {date}.",
};
