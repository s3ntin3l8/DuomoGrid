import type { DeskListing } from "../api";
import { eur, landDigits } from "../format";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

/** The land value at the listing's point, from its state's service. */
export function LandValue({ row, pending, miss, onRetry }: { row: DeskListing; pending: boolean; miss: boolean; onRetry?: () => void }) {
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
