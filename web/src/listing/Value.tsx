import type { DeskListing } from "../api";
import { Valuation, type ValuationProps } from "../Valuation";
import { eur, num, withPercent } from "../format";
import { t } from "../i18n";

export function Value({ row, ...estimate }: ValuationProps) {
  return (
    <>
      <Valuation row={row} {...estimate} />
      <section className="block">
        <h3>{t("value.similar")}</h3>
        <Cohort row={row} />
      </section>
      <DistrictBand row={row} />
    </>
  );
}

function DistrictBand({ row }: { row: DeskListing }) {
  const band = row.districtSaleBand;
  if (!band) return null;
  return (
    <section className="block">
      <h3>{t("band.title")}</h3>
      <p>
        {band.name} · {band.band} {"EUR/m²"} · {band.year}
      </p>
      <p className="meta">
        {t("band.note", { group: t(`band.${band.group}`) })}
        {band.group === "detached" && t("band.detachedNote")}
      </p>
      <p className="meta">{t("band.source")}</p>
    </section>
  );
}

function Cohort({ row }: { row: DeskListing }) {
  const { cohort, rentComparison, listing } = row;
  if (cohort.count < 2) {
    return <p className="note">{t("cohort.none", { city: listing.city || t("cohort.thisPlace") })}</p>;
  }
  const delta = cohort.deltaPct == null ? "" : t(cohort.deltaPct > 0 ? "cohort.above" : "cohort.below", { pct: withPercent(num(Math.abs(cohort.deltaPct), 0)) });
  return (
    <>
      <p className="note">
        {t(listing.offer === "buy" ? "cohort.purchases" : "cohort.rentals", { count: cohort.count, median: eur(cohort.medianEurPerM2), delta })}
      </p>
      {listing.offer === "buy" && rentComparison && rentComparison.rentCount > 0 && rentComparison.medianColdRentEur != null ? (
        <p className="note">
          {t("cohort.nearbyRent", { amount: eur(rentComparison.medianColdRentEur) })}{" "}
          {rentComparison.horizon
            ? t("cohort.horizon", {
                years: num(rentComparison.horizon.horizonYears),
                buy: eur(rentComparison.horizon.unrecoverableBuyMonthlyEur),
                rent: eur(rentComparison.horizon.averageRentMonthlyEur),
                wealthBuy: eur(rentComparison.horizon.netWealthBuyEur),
                wealthRent: eur(rentComparison.horizon.netWealthRentEur),
                advantage: eur(Math.abs(rentComparison.horizon.buyAdvantageEur)),
                side: t(rentComparison.horizon.buyAdvantageEur >= 0 ? "cohort.ahead" : "cohort.behind"),
              })
            : t("cohort.incomplete")}
        </p>
      ) : null}
    </>
  );
}
