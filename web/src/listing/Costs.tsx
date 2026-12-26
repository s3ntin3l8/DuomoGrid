import type { DeskListing } from "../api";
import { eur, num, plain, withPercent } from "../format";
import { t } from "../i18n";
import { Line } from "./parts";

function contractText(contract: string | null): string {
  if (contract === "open" || contract === "fixed" || contract === "stepped" || contract === "indexed") return t(`contract.${contract}`);
  return contract ?? "—";
}

export function Costs({ row }: { row: DeskListing }) {
  const { listing, analysis } = row;
  const buy = listing.offer === "buy";
  const wholeBuilding = buy && listing.propertyType === "multi";
  const totalLabel = wholeBuilding
    ? analysis.monthlyTotal != null
      ? t("detail.wholeBuilding")
      : t("detail.wholeBuildingKnown")
    : analysis.monthlyTotal != null
      ? t("detail.total")
      : t("detail.knownSoFar");
  return (
    <div className="cols">
        {buy ? (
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
              <Line label={t("detail.cashToClose")} value={eur(analysis.cashToCloseEur)} total />
              <Line label={t("detail.equity")} value={eur(analysis.equityEur)} />
              <Line label={t("detail.loan")} value={eur(analysis.loanEur)} />
              {analysis.remainingDebtEur != null ? (
                <Line label={t("detail.stillOwed", { years: num(analysis.fixedYears, Number.isInteger(analysis.fixedYears) ? 0 : 1) })} value={eur(analysis.remainingDebtEur)} />
              ) : null}
              {analysis.refinanceMonthlyPlus1Eur != null ? <Line label={t("detail.refinance1")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus1Eur) })} /> : null}
              {analysis.refinanceMonthlyPlus2Eur != null ? <Line label={t("detail.refinance2")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus2Eur) })} /> : null}
            </dl>
          </section>
        ) : (
          <section className="block">
            <h3>{t("detail.rent")}</h3>
            <dl>
              <Line label={t("detail.coldRent")} value={eur(listing.coldRentEur ?? listing.priceEur)} />
              <Line label={t("detail.warmRent")} value={eur(listing.warmRentEur)} />
              <Line label={t("detail.deposit")} value={eur(listing.depositEur)} />
              <Line label={t("detail.contract")} value={contractText(listing.rentContract)} />
            </dl>
          </section>
        )}
        <section className="block">
          <h3>{t("detail.eachMonth")}</h3>
          <dl>
            {buy ? <Line label={t("detail.loanPayment")} value={eur(analysis.monthlyDebt)} /> : null}
            <Line label={t("detail.heatingEstimate")} value={eur(analysis.monthlyHeating)} />
            <Line label={t("detail.condoFee")} value={eur(analysis.monthlyCondoFee)} />
            {listing.leasehold || row.descriptionFindings?.filledFields?.includes("leasehold") ? <Line label={t("detail.groundRent")} value={eur(analysis.monthlyGroundRent)} /> : null}
            {buy && (listing.propertyType === "house" || listing.propertyType === "multi") ? (
              <>
                {listing.condoFeeEur == null ? <Line label={t("detail.maintenance")} value={eur(analysis.monthlyMaintenance)} /> : null}
                <Line label={t("detail.propertyTax")} value={eur(analysis.monthlyPropertyTax)} />
                {listing.condoFeeEur == null ? <Line label={t("detail.insurance")} value={eur(analysis.monthlyInsurance)} /> : null}
              </>
            ) : null}
            <Line label={totalLabel} value={eur(analysis.monthlyTotal ?? analysis.monthlyPartial)} total />
            {wholeBuilding && analysis.monthlyRentEur != null ? (
              <>
                <Line label={t("detail.coldRent")} value={eur(analysis.monthlyRentEur)} />
                <Line label={t("detail.afterRent")} value={eur(analysis.monthlyAfterRentEur)} />
              </>
            ) : null}
          </dl>
          {wholeBuilding ? (
            <p className="note">
              {analysis.monthlyRentEur != null
                ? t("detail.wholeRentNote")
                : t("detail.wholeNoRentNote")}
            </p>
          ) : null}
          {analysis.grossYield != null ? <p className="note">{t("detail.grossYield", { yield: withPercent(num(analysis.grossYield, 1)) })}</p> : null}
        </section>
    </div>
  );
}
