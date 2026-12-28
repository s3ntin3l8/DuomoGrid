import type { DeskListing } from "../api";
import { eur, num, plain, withPercent } from "../format";
import { t } from "../i18n";
import { Line } from "./parts";
import { loanParts } from "./secondLoan";

/** The plain tables of a purchase, until the detail response brings what the calculator needs. */
export function Costs({ row }: { row: DeskListing }) {
  const { listing, analysis } = row;
  return (
    <div className="cols">
      <section className="block">
        <h3>{t("detail.cashToClose")} {analysis.stateName ? `· ${analysis.stateName}` : ""}</h3>
        <dl>
          <Line label={t("detail.price")} value={eur(listing.priceEur)} />
          {analysis.parkingEur != null ? (
            <Line
              label={`${t("detail.parking", { spaces: analysis.parkingSpaces == null ? "" : plain(analysis.parkingSpaces), unit: eur(analysis.parkingUnitEur) })}${analysis.parkingSpacesAssumed ? t("detail.parkingAssumed") : ""}`}
              value={eur(analysis.parkingEur)}
            />
          ) : null}
          <Line label={`${t("detail.transferTax")}${analysis.transferTaxPercent != null ? ` ${withPercent(num(analysis.transferTaxPercent, 1))}` : ""}`} value={eur(analysis.transferTaxEur)} />
          <Line label={t("detail.notary")} value={eur(analysis.notaryEur)} />
          <Line label={t("detail.landRegister")} value={eur(analysis.registerEur)} />
          <Line
            label={`${t("detail.commission")}${analysis.commissionAssumed ? t("detail.commissionAssumed") : ""}${analysis.commissionPercent != null ? ` ${withPercent(num(analysis.commissionPercent, 2))}` : ""}`}
            value={eur(analysis.commissionEur)}
          />
          <Line label={t("detail.extraCosts")} value={eur(analysis.extraEur)} />
          {analysis.worksEur != null ? <Line label={t("renovation.line")} value={eur(analysis.worksEur)} /> : null}
          <Line label={t("detail.cashToClose")} value={eur(analysis.cashToCloseEur)} total />
          {analysis.reserveAfterPurchaseEur != null ? <Line label={t("detail.reserveLabel")} value={eur(analysis.reserveAfterPurchaseEur)} /> : null}
          <Line label={t("detail.equity")} value={eur(analysis.equityEur)} />
          <Line label={t("detail.loan")} value={eur(analysis.loanEur)} />
          {loanParts(analysis).map((part) => (
            <Line key={part.key} label={`${part.label} · ${part.note}`} value={t("detail.perMonth", { amount: eur(part.monthlyEur) })} />
          ))}
          {analysis.remainingDebtEur != null ? (
            <Line label={t("detail.stillOwed", { years: num(analysis.fixedYears, Number.isInteger(analysis.fixedYears) ? 0 : 1) })} value={eur(analysis.remainingDebtEur)} />
          ) : null}
          {analysis.debtFreeAfterYears != null ? (
            <>
              <Line label={t("detail.specialRepayment")} value={eur(analysis.specialRepaymentEurYear)} />
              <Line label={t("detail.paidOffAfter")} value={t("detail.afterYears", { years: num(analysis.debtFreeAfterYears, Number.isInteger(analysis.debtFreeAfterYears) ? 0 : 1) })} />
            </>
          ) : null}
          {analysis.refinanceMonthlyPlus1Eur != null ? <Line label={t("detail.refinance1")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus1Eur) })} /> : null}
          {analysis.refinanceMonthlyPlus2Eur != null ? <Line label={t("detail.refinance2")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus2Eur) })} /> : null}
        </dl>
      </section>
      <section className="block">
        <h3>{t("detail.eachMonth")}</h3>
        <dl>
          <Line label={t("detail.loanPayment")} value={eur(analysis.monthlyDebt)} />
          <Line label={t("detail.heatingEstimate")} value={analysis.heatingCountedInCondoFee ? t("calc.inCondoFee") : eur(analysis.monthlyHeating)} />
          <Line label={t("detail.condoFee")} value={eur(analysis.monthlyCondoFee)} />
          {listing.leasehold || row.descriptionFindings?.filledFields?.includes("leasehold") ? <Line label={t("detail.groundRent")} value={eur(analysis.monthlyGroundRent)} /> : null}
          {listing.propertyType === "apartment" ? <Line label={t("detail.propertyTax")} value={eur(analysis.monthlyPropertyTax)} /> : null}
          {listing.propertyType === "house" ? (
            <>
              {listing.condoFeeEur == null ? <Line label={t("detail.maintenance")} value={eur(analysis.monthlyMaintenance)} /> : null}
              <Line label={t("detail.propertyTax")} value={eur(analysis.monthlyPropertyTax)} />
              {listing.condoFeeEur == null ? <Line label={t("detail.insurance")} value={eur(analysis.monthlyInsurance)} /> : null}
            </>
          ) : null}
          <Line label={analysis.monthlyTotal != null ? t("detail.total") : t("detail.knownSoFar")} value={eur(analysis.monthlyTotal ?? analysis.monthlyPartial)} total />
        </dl>
        {analysis.grossYield != null ? <p className="note">{t("detail.grossYield", { yield: withPercent(num(analysis.grossYield, 1)) })}</p> : null}
      </section>
    </div>
  );
}
