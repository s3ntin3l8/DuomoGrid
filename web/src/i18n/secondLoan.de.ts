import type { secondLoanEn } from "./secondLoan.en";

/** A second loan at its own terms. */
export const secondLoanDe: Record<keyof typeof secondLoanEn, string> = {
  "settings.secondLoan": "Zweites Darlehen",
  "settings.secondLoanHint": "Ein zweiter Teil der Finanzierung zu eigenen Konditionen, etwa ein KfW-, Bauspar- oder Familiendarlehen. Er wird vom Darlehen abgezogen, nie dazugerechnet. Ohne Betrag gibt es keines.",
  "settings.secondLoanEur": "Betrag, Euro",
  "settings.secondLoanInterest": "Sollzins, Prozent",
  "settings.secondLoanTerm": "Laufzeit, Jahre",
  "settings.secondLoanLabel": "Bezeichnung (optional)",
  "loan.main": "Hauptdarlehen",
  "loan.second": "Zweites Darlehen",
  "loan.terms": "{amount} zu {interest} über {years} Jahre",
  "calc.secondLoan": "{name} einbeziehen",
  "calc.bothLoans": "Rate für beide Darlehen",
  "calc.confirmNoSecondLoan": "Das zweite Darlehen wird aus den Annahmen entfernt.",
};
