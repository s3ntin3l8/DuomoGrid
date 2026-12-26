import { lazy, Suspense } from "react";
import type { DeskListing } from "../api";
import { coordinates } from "../format";
import { t } from "../i18n";
import { PlaceDistances } from "../PlaceDistances";
import { MapSkeleton } from "../Skeleton";
import { Nearby } from "./Nearby";
import type { Point } from "../points";

const ListingMap = lazy(() => import("../Map").then((mod) => ({ default: mod.ListingMap })));

export function Location({
  row,
  point,
  onPoint,
  onPlace,
}: {
  row: DeskListing;
  /** The point as shown: a save may still be under way. */
  point: Point | null;
  onPoint: (next: Point | null) => void;
  /** Opens the shortlist's map to place this listing by hand. */
  onPlace?: () => void;
}) {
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
            {[street, point ? `${coordinates(point.latitude, point.longitude)}${point.approximate ? t("detail.approximate") : ""}` : null]
              .filter(Boolean)
              .join(" · ")}
            {placed ? (
              <button
                className="text-button"
                type="button"
                onClick={() => onPoint(null)}
              >
                {t("detail.clearPoint")}
              </button>
            ) : null}
          </p>
        ) : null}
        {!placed ? (
          <>
            <p className="meta">{t("location.noPoint")}</p>
            {onPlace ? (
              <button className="primary" type="button" onClick={onPlace}>
                {t("map.place")}
              </button>
            ) : null}
          </>
        ) : (
          <Suspense fallback={<MapSkeleton />}>
            <ListingMap single rows={[shown]} selectedId={null} onSelect={() => {}} onMove={(_id, lat, lng) => move(lat, lng)} />
          </Suspense>
        )}
      </section>
      {/* The row's own point, not the one under way: distances and places belong to what the server has stored. */}
      <PlaceDistances row={row} />
      <Nearby row={row} />
    </>
  );
}
