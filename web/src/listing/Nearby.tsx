import { useState } from "react";
import type { DeskListing } from "../api";
import { num, when } from "../format";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

function distance(metres: number): string {
  return metres < 1000 ? `${num(metres)} m` : `${num(metres / 1000, metres % 1000 === 0 ? 0 : 1)} km`;
}

/** Daily needs from OpenStreetMap: the nearest of each kind, the others on demand. */
export function Nearby({ row, onRetry }: { row: DeskListing; onRetry?: () => Promise<void> }) {
  const [all, setAll] = useState(false);
  const { nearby, listing } = row;
  if (!nearby || nearby.status === "off" || listing.latitude == null) return null;
  const { status, categories, fetchedAt } = nearby;
  const more = categories?.some((category) => category.places.length > 1) ?? false;
  return (
    <section className="block nearby">
      <h3>{t("nearby.title")}</h3>
      {!categories && status !== "failed" ? <p className="meta">{t("nearby.pending")}</p> : null}
      {status === "failed" && !categories ? <Failed compact title={t("nearby.failed")} onRetry={() => onRetry?.()} /> : null}
      {categories ? (
        <>
          {status === "failed" && fetchedAt ? <Failed compact title={t("nearby.stale", { date: when(fetchedAt) })} onRetry={() => onRetry?.()} /> : null}
          <dl>
            {categories.map((category) => (
              <div key={category.key}>
                <dt>{t(`nearby.${category.key}`)}</dt>
                {category.places.length === 0 ? <dd>{t("nearby.none", { distance: distance(category.radiusM) })}</dd> : null}
                {category.places.slice(0, all ? undefined : 1).map((place) => (
                  <dd key={`${place.latitude},${place.longitude}`}>
                    {place.name ?? t("nearby.unnamed")} · {distance(place.metres)}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          {more ? (
            <button className="text-button" type="button" aria-expanded={all} onClick={() => setAll(!all)}>
              {t(all ? "nearby.less" : "nearby.more")}
            </button>
          ) : null}
          <p className="note">{t("nearby.straight")}</p>
          {listing.locationPrecision === "approximate" ? <p className="note">{t("nearby.approximate")}</p> : null}
          <p className="note">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              {t("nearby.credit")}
            </a>
          </p>
        </>
      ) : null}
    </section>
  );
}
