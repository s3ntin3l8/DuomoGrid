import type { conversationsEn } from "./conversations.en";

/** The German texts of the assistant's panel and of the earlier conversations, part of the catalog in `de.ts`. */
export const conversationsDe: Record<keyof typeof conversationsEn, string> = {
  "ask.title": "Assistent",
  "ask.close": "Assistent schließen",
  "ask.thisListing": "Dieses Angebot",
  "ask.aboutListing": "Frage zu diesem Angebot",
  "ask.send": "Senden",
  "ask.fullPage": "Als ganze Seite öffnen",
  "conversations.button": "Frühere Gespräche",
  "conversations.title": "Gespräche",
  "conversations.today": "Heute",
  "conversations.yesterday": "Gestern",
  "conversations.lastWeek": "Letzte Woche",
  "conversations.removedListing": "Ein gelöschtes Angebot",
  "conversations.empty": "Nach der ersten Frage erscheinen die Gespräche hier.",
  "conversations.perPerson": "Gespräche werden je Person gespeichert. Wer bist du?",
  "conversations.openToAll": "Wer diese Übersicht öffnen kann, kann auch deinen Namen wählen. Die Liste ist also nicht geheim.",
  "conversations.options": "Optionen für „{title}“",
  "conversations.delete": "Löschen",
  "conversations.deleteConfirm": "Dieses Gespräch löschen?",
  "conversations.deleteNote": "„{title}“ wird mit allen Fragen und Antworten gelöscht.",
  "conversations.removed": "Gespräch gelöscht",
  "conversations.keep": "Behalten",
  "conversations.openFailed": "Das Gespräch konnte nicht geöffnet werden.",
  "conversations.formerProposal": "Zu dieser Antwort gab es einen Vorschlag. Für einen neuen bitte noch einmal fragen.",
};
