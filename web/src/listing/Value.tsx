import type { DeskListing } from "../api";
import { Valuation, type ValuationProps } from "../Valuation";
import { eur, landDigits, num, withPercent } from "../format";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

export function Value({
  row,
  landPending,
  landMiss,
  onRetryLand,
  ...estimate
}: ValuationProps & { landPending: boolean; landMiss: boolean; onRetryLand?: () => void }) {
  return (
    <>
      <Valuation row={row} {...estimate} />
      <section className="block">
        <h3>{t("value.similar")}</h3>
        <Cohort row={row} />
      </section>
      <DistrictBand row={row} />
      <LandValue row={row} pending={landPending} miss={landMiss} onRetry={onRetryLand} />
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

function LandValue({ row, pending, miss, onRetry }: { row: DeskListing; pending: boolean; miss: boolean; onRetry?: () => void }) {
  const land = row.bodenrichtwert;
  const service = row.bodenrichtwertService;
  const approximate = row.listing.locationPrecision === "approximate";
  if (land?.status === "published" || land?.status === "unpublished") {
    return (
      <section className="block">
        <h3>{t("land.title")}</h3>
        <p className="meta">{t("land.intro")}</p>
        <p>
          {t("land.zone", { zone: land.zone ?? "" })}
          {` · ${land.status === "published" ? t("land.value", { amount: eur(land.eurPerM2, landDigits(land.eurPerM2)) }) : t("land.unpublished")}`}
          {land.stichtag ? ` · ${t("land.asOf", { date: land.stichtag })}` : ""}
        </p>
        <p className="meta">
          {land.status === "unpublished"
            ? t("land.unpublishedNote")
            : t("land.publishedNote", { service: service?.name ?? t("land.stateService") })}{" "}
          {t("land.notOfficial")}
        </p>
        {service?.attribution ? (
          <p className="meta">
            <a href="https://www.govdata.de/dl-de/by-2-0" target="_blank" rel="noreferrer">
              {service.attribution}
            </a>
          </p>
        ) : null}
        {approximate ? (
          <p className="meta">{t("land.approximate")}</p>
        ) : null}
      </section>
    );
  }
  if (pending) return <p className="meta">{t("land.pending", { service: service?.name ?? t("land.stateService") })}</p>;
  if (miss) return <Failed compact title={t("land.miss")} onRetry={() => onRetry?.()} />;
  return null;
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
