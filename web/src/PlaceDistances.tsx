import { useContext } from "react";
import type { DeskListing } from "./api";
import { t } from "./i18n";
import { DeskPlaces, distanceText } from "./places";
import { TravelNote, travelText } from "./PlaceTravel";

/** How far the home is from each of the household's places, and how long the way takes. Nothing while there are none. */
export function PlaceDistances({ row, failure }: { row: DeskListing; /** False where the screen has its own failed box. */ failure?: boolean }) {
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
            const times = travelText(row, place.id);
            return text ? (
              <li key={place.id}>
                {place.name} {text}
                {times.length > 0 ? <div className="meta">{times.join(" · ")}</div> : null}
                {times.length === 0 && row.travelTimes?.status === "pending" ? <div className="meta">{t("travel.pending")}</div> : null}
              </li>
            ) : null;
          })}
        </ul>
      )}
      <TravelNote rows={[row]} failure={failure} />
    </section>
  );
}
