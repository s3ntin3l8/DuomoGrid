import type { deskTextsEn } from "./desk.en";

/** The German texts of the Settings card "This desk", part of the catalog in `de.ts`. */
export const deskTextsDe: Record<keyof typeof deskTextsEn, string> = {
  "desk.title": "Diese Übersicht",
  "desk.tokenTitle": "Mit dem Server-Token geöffnet",
  "desk.tokenText": "Das Token bleibt nur in diesem Browser.",
  "desk.proxyTitle": "Über den Anmelde-Proxy angemeldet",
  "desk.proxyText": "Auf diesem Gerät wird kein Token gespeichert.",
  "desk.forget": "Token auf diesem Gerät vergessen",
  "desk.exportTitle": "Export",
  "desk.exportText": "Alle gespeicherten Angebote als Datei. Sie enthält private Daten, etwa deine Notizen.",
  "desk.exportFailed": "Die Angebote konnten nicht exportiert werden.",
};
