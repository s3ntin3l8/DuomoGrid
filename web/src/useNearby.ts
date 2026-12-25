import { useEffect, type Dispatch, type SetStateAction } from "react";
import { loadListing, type DeskListing } from "./api";

/** How long after a pending answer the listing is read once more. */
const ASK_AGAIN_MS = 8000;

/**
 * Fills in the places of the listing on show: at once when a write answered without them (a moved pin), and once more
 * after a pending answer. Only `nearby` is taken over, so a read can never undo a change made meanwhile.
 */
export function useNearby(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  const id = row?.id;
  const latitude = row?.listing.latitude ?? null;
  const longitude = row?.listing.longitude ?? null;
  // A list row has no findings yet; the detail read that fills them brings the places too.
  const unread = row != null && row.descriptionFindings != null && row.nearby == null && latitude != null;
  const pending = row?.nearby?.status === "pending";
  useEffect(() => {
    if (!id || (!unread && !pending)) return;
    const take = (read: (shown: DeskListing["nearby"]) => DeskListing["nearby"]) =>
      setRows((current) =>
        current.map((item) =>
          item.id === id && item.listing.latitude === latitude && item.listing.longitude === longitude ? { ...item, nearby: read(item.nearby) } : item,
        ),
      );
    const timer = setTimeout(
      () => {
        void loadListing(token, id)
          .then((fresh) => take(() => fresh.nearby))
          // Places already on show stay there.
          .catch(() => take((shown) => ({ fetchedAt: null, categories: null, ...shown, status: "failed" })));
      },
      pending ? ASK_AGAIN_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [id, latitude, longitude, unread, pending, token, setRows]);
}
