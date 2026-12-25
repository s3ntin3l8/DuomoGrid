import type { DeskListing } from "./api";
import { eur } from "./format";
import { t } from "./i18n";
import { shownScore } from "./mapModel";

/** The listings the map cannot draw. Kept apart from the map so it needs no WebGL. */
export function UnplacedList({ rows, onOpen }: { rows: DeskListing[]; onOpen: (id: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <ul className="unplaced" aria-label={t("map.unplacedLabel")}>
      {rows.map((row) => {
        const rent = row.listing.offer === "rent";
        return (
          <li key={row.id}>
            <button type="button" className="item" onClick={() => onOpen(row.id)}>
              <strong>{row.listing.title}</strong>
              <span>{rent ? t("offer.rent") : (shownScore(row) ?? "—")}</span>
              <small>{[row.listing.city, rent ? t("offer.rent") : t("offer.buy")].filter(Boolean).join(" · ")}</small>
              <small>{eur(row.listing.priceEur)}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
