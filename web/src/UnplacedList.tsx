import type { DeskListing } from "./api";
import { eur } from "./format";

/** The listings the map cannot draw. Kept apart from the map so it needs no WebGL. */
export function UnplacedList({ rows, onOpen }: { rows: DeskListing[]; onOpen: (id: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <ul className="unplaced" aria-label="Listings without a point">
      {rows.map((row) => {
        const rent = row.listing.offer === "rent";
        return (
          <li key={row.id}>
            <button type="button" className="item" onClick={() => onOpen(row.id)}>
              <strong>{row.listing.title}</strong>
              <span>{rent ? "Rent" : (row.analysis.score ?? "—")}</span>
              <small>{[row.listing.city, rent ? "Rent" : "Buy"].filter(Boolean).join(" · ")}</small>
              <small>{eur(row.listing.priceEur)}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
