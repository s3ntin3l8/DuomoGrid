import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { loadListing, type DeskListing } from "./api";

/** How long after a pending answer the listing is read again: longer than the server waits for the service. */
const ASK_AGAIN_MS = 9000;

/**
 * Fills in the flood zone of the listing on show: at once when a write answered without it (a moved pin), and once
 * more after a pending answer. Only `flood` is taken over, so a read can never undo a change made meanwhile.
 */
export function useFlood(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  const id = row?.id;
  const latitude = row?.listing.latitude ?? null;
  const longitude = row?.listing.longitude ?? null;
  // A list row has no findings yet; the detail read that fills them brings the flood zone too.
  const unread = row != null && row.descriptionFindings != null && row.flood == null && latitude != null;
  // The pending answer that was itself the second read. It arms no further one.
  const spent = useRef<DeskListing["flood"]>(null);
  const pending = row?.flood?.status === "pending" && row.flood !== spent.current ? row.flood : null;
  useEffect(() => {
    if (!id || (!unread && !pending)) return;
    const take = (flood: DeskListing["flood"]) =>
      setRows((current) =>
        current.map((item) => (item.id === id && item.listing.latitude === latitude && item.listing.longitude === longitude ? { ...item, flood } : item)),
      );
    const timer = setTimeout(
      () => {
        void loadListing(token, id)
          .then((fresh) => {
            if (pending) spent.current = fresh.flood;
            take(fresh.flood);
          })
          .catch(() => take({ status: "failed", likelihood: null, checkedAt: null }));
      },
      pending ? ASK_AGAIN_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [id, latitude, longitude, unread, pending, token, setRows]);
}
