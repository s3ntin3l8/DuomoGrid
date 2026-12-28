import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { loadListing, type DeskListing } from "./api";

/** How long after a pending answer the listing is read again: longer than the server waits for the service. */
const ASK_AGAIN_MS = 9000;

/**
 * Fills in one lookup about the listing's point (flood zone, heritage, broadband): at once when a write answered without it (a
 * moved pin), and once more after a pending answer. Only that field is taken over, so a read can never undo a change
 * made meanwhile. The flags read the flood and heritage answers too, so they and the calculator's fact come along when
 * the listing has not been written since. `failed` is what it shows when that read fails, and must not change between renders.
 */
export function usePointLookup<K extends "flood" | "heritage" | "broadband">(
  field: K,
  failed: NonNullable<DeskListing[K]>,
  row: DeskListing | null,
  token: string,
  setRows: Dispatch<SetStateAction<DeskListing[]>>,
) {
  const id = row?.id;
  const latitude = row?.listing.latitude ?? null;
  const longitude = row?.listing.longitude ?? null;
  // A list row has no findings yet; the detail read that fills them brings the lookup too.
  const unread = row != null && row.descriptionFindings != null && row[field] == null && latitude != null;
  // The pending answer that was itself the second read. It arms no further one.
  const spent = useRef<DeskListing[K] | null>(null);
  const pending = row?.[field]?.status === "pending" && row[field] !== spent.current ? row[field] : null;
  useEffect(() => {
    if (!id || (!unread && !pending)) return;
    const take = (value: DeskListing[K], fresh?: DeskListing) =>
      setRows((current) =>
        current.map((item) => {
          if (item.id !== id || item.listing.latitude !== latitude || item.listing.longitude !== longitude) return item;
          const next = { ...item, [field]: value };
          // No flag or figure reads the broadband answer.
          if (field === "broadband" || !fresh || fresh.updatedAt !== item.updatedAt || !fresh.analysisInputs || !item.analysisInputs) return next;
          const market = { ...item.analysisInputs.market, [field]: fresh.analysisInputs.market[field as "flood" | "heritage"] };
          return { ...next, analysis: { ...item.analysis, flags: fresh.analysis.flags }, analysisInputs: { ...item.analysisInputs, market } };
        }),
      );
    const timer = setTimeout(
      () => {
        void loadListing(token, id)
          .then((fresh) => {
            if (pending) spent.current = fresh[field];
            take(fresh[field], fresh);
          })
          .catch(() => take(failed));
      },
      pending ? ASK_AGAIN_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [field, failed, id, latitude, longitude, unread, pending, token, setRows]);
}
