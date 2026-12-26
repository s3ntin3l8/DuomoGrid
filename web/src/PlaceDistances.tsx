import { useContext } from "react";
import type { DeskListing } from "./api";
import { t } from "./i18n";
import { DeskPlaces, distanceText } from "./places";

/** How far the home is from each of the household's places. Nothing while there are none. */
export function PlaceDistances({ row }: { row: DeskListing }) {
  const places = useContext(DeskPlaces);
  if (places.length === 0) return null;
  return (
    <section className="block">
      <h3>{t("places.distances")}</h3>
      {!row.placeDistances ? (
        <p className="meta">{t("places.noPoint")}</p>
      ) : (
        <ul className="place-distances">
          {places.map((place) => {
            const text = distanceText(row, place.id);
            return text ? (
              <li key={place.id}>
                {place.name} {text}
              </li>
            ) : null;
          })}
        </ul>
      )}
    </section>
  );
}
