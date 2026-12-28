/** The two loans of a financing with a second loan, as the Costs tab and the printed summary list them. */
import type { DeskListing } from "../api";
import { eur, num, upTo, withPercent } from "../format";
import { t } from "../i18n";

export type LoanPart = { key: "main" | "second"; label: string; note: string; monthlyEur: number };

export const secondLoanName = (label: string | null | undefined) => label || t("loan.second");

/** Empty without a second loan, so the financing reads as it does with one loan. */
export function loanParts(analysis: DeskListing["analysis"], label?: string | null): LoanPart[] {
  const second = analysis.secondLoan;
  if (!second || analysis.loanEur == null || analysis.monthlyDebt == null) return [];
  const rate = withPercent(num(second.interestPercent, Number.isInteger(second.interestPercent) ? 0 : 2));
  return [
    { key: "main", label: t("loan.main"), note: eur(analysis.loanEur - second.loanEur), monthlyEur: analysis.monthlyDebt - second.monthlyEur },
    {
      key: "second",
      label: secondLoanName(label),
      note: t("loan.terms", { amount: eur(second.loanEur), interest: rate, years: upTo(second.termYears, 1) }),
      monthlyEur: second.monthlyEur,
    },
  ];
}
