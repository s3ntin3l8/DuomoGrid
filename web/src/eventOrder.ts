import { useRef, type RefObject } from "react";
import type { DeskListing } from "./api";

/**
 * How new the viewings and deadlines of each row are, apart from the rest of the row: a save that answers late, or
 * a read sent before an event was written, is still news about everything else. `sent` numbers the requests in the
 * order they left.
 */
export function useEventOrder(sent: RefObject<number>) {
  const shown = useRef(new Map<string, number>());

  /** Records that the event fields now shown are from `number`, unless newer ones already are. */
  function take(id: string, number: number): boolean {
    if (number < (shown.current.get(id) ?? 0)) return false;
    shown.current.set(id, number);
    return true;
  }

  return {
    take,
    /** An event write the server has acknowledged: everything sent before now is older than it. */
    wrote: (id: string) => void take(id, ++sent.current),
    /** A whole row answering request `number`, keeping the event fields of `held` where those are newer. */
    merge(id: string, number: number) {
      const newer = take(id, number);
      return (next: DeskListing, held: DeskListing | undefined): DeskListing =>
        newer || !held ? next : { ...next, events: held.events ?? next.events, nextEvent: held.nextEvent };
    },
  };
}
