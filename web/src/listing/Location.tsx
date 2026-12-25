import { lazy, Suspense, useState } from "react";
import type { DeskListing } from "../api";
import { t } from "../i18n";
import { MapSkeleton } from "../Skeleton";
import { Nearby } from "./Nearby";
import type { Point } from "../points";

const ListingMap = lazy(() => import("../Map").then((mod) => ({ default: mod.ListingMap })));

export function Location({
  row,
  point,
  onPoint,
}: {
  row: DeskListing;
  /** The point as shown: a save may still be under way. */
  point: Point | null;
  onPoint: (next: Point | null) => void;
}) {
  const [placing, setPlacing] = useState(false);
  const { street, district, city, postalCode } = row.listing;
  const placed = point != null;
  const shown = {
    ...row,
    listing: {
      ...row.listing,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
      locationPrecision: point ? (point.approximate ? "approximate" : "exact") : row.listing.locationPrecision,
    },
  } as DeskListing;
  const move = (latitude: number, longitude: number) => onPoint({ latitude, longitude, approximate: false });
  const place = [district, city, postalCode].filter(Boolean).join(", ");
  return (
    <>
      <section className="block">
        <h3>{t("listing.tab.location")}</h3>
        <p>{place || t("detail.noPlace")}</p>
        {street || placed ? (
          <p className="meta">
            {[street, point ? `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}${point.approximate ? t("detail.approximate") : ""}` : null]
              .filter(Boolean)
              .join(" · ")}
            {placed ? (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setPlacing(false);
                  onPoint(null);
                }}
              >
                {t("detail.clearPoint")}
              </button>
            ) : null}
          </p>
        ) : null}
        {!placed && !placing ? (
          <>
            <p className="meta">{t("location.noPoint")}</p>
            <button className="primary" type="button" onClick={() => setPlacing(true)}>
              {t("location.place")}
            </button>
          </>
        ) : null}
        {placed || placing ? (
          <Suspense fallback={<MapSkeleton />}>
            <ListingMap
              single
              rows={[shown]}
              selectedId={null}
              onSelect={() => {}}
              onMove={(_id, lat, lng) => move(lat, lng)}
              onPlace={placed ? undefined : move}
            />
          </Suspense>
        ) : null}
      </section>
      {/* The row's own point, not the one under way: the places belong to what the server has stored. */}
      <Nearby row={row} />
    </>
  );
}
