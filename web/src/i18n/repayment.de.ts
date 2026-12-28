import type { repaymentEn } from "./repayment.en";

export const repaymentDe: Record<keyof typeof repaymentEn, string> = {
  "detail.specialRepayment": "Sondertilgung pro Jahr",
  "detail.paidOffAfter": "Abbezahlt nach",
  "detail.afterYears": "{years} Jahren",
  "compare.specialChip": "Sondertilgung {amount}",
  "settings.specialRepayment": "Sondertilgung, Euro pro Jahr",
  "settings.specialRepaymentHint": "Gezahlt am Ende jedes Darlehensjahres. Sie ist freiwillig und steckt daher in keinen monatlichen Kosten; der Vergleich Mieten oder Kaufen rechnet ohne sie.",
  "calc.specialRepayment": "Sondertilgung, Euro pro Jahr",
};
