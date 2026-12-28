import type { householdMoneyEn } from "./householdMoney.en";

/** The German texts of the household's own money (equity, budget, net income, savings), part of the catalog in `de.ts`. */
export const householdMoneyDe: Record<keyof typeof householdMoneyEn, string> = {
  "settings.equityPercentMode": "Anteil am Preis",
  "settings.equityFixedMode": "Fester Betrag",
  "settings.equityPercent": "Eigenkapital, Prozent",
  "settings.equityEur": "Eigenkapital, Euro",
  "settings.budget": "Monatliches Budget, Euro",
  "settings.budgetSuggestion": "35\u00a0% deines Einkommens sind {amount}",
  "settings.budgetUse": "Übernehmen",
  "settings.netIncome": "Haushaltsnettoeinkommen im Monat, Euro",
  "settings.savings": "Ersparnisse, Euro",
  "detail.reserve": "Nach dem Kauf übrig: {amount}",
  "detail.reserveLabel": "Nach dem Kauf übrig",
  "listing.ofIncome": "{percent} deines Einkommens",
};
