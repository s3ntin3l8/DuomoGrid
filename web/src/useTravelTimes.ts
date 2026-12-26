import { useEffect, type Dispatch, type SetStateAction } from "react";
import { loadListing, type DeskListing, type TravelTimes } from "./api";

/** How long after a pending answer the listing is read again: longer than the server waits for the service. */
const ASK_AGAIN_MS = 11_000;

/**
 * Fills in the travel times of the listing on show: at once when a write answered without them (a moved pin), and
 * again for as long as the answer is pending. Only `travelTimes` is taken over, so a read can never undo a change made meanwhile.
 */
export function useTravelTimes(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  const id = row?.id;
  const latitude = row?.listing.latitude ?? null;
  const longitude = row?.listing.longitude ?? null;
  // A list row has no findings yet; the detail read that fills them brings the travel times too.
  const unread = row != null && row.descriptionFindings != null && row.travelTimes == null && latitude != null;
  // The answer itself, not a flag: each read that is still pending brings a new one, which arms the next timer.
  const pending = row?.descriptionFindings != null && row.travelTimes?.status === "pending" ? row.travelTimes : null;
  useEffect(() => {
    if (!id || (!unread && !pending)) return;
    const take = (read: (shown: TravelTimes | null) => TravelTimes | null) =>
      setRows((current) =>
        current.map((item) =>
          item.id === id && item.listing.latitude === latitude && item.listing.longitude === longitude
            ? { ...item, travelTimes: read(item.travelTimes) }
            : item,
        ),
      );
    const timer = setTimeout(
      () => {
        void loadListing(token, id)
          .then((fresh) => take(() => fresh.travelTimes))
          // Times already on show stay there.
          .catch(() => take((shown) => ({ items: shown?.items ?? [], status: "failed" })));
      },
      pending ? ASK_AGAIN_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [id, latitude, longitude, unread, pending, token, setRows]);
}
