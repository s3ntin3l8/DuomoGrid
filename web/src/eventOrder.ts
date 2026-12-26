import { useRef, type RefObject } from "react";
import type { DeskListing } from "./api";
import { keepNewerOpinions } from "./opinions";

/**
 * How new the parts of each row are that change apart from the rest of it: a save that answers late, or a read sent
 * before somebody else's change was read, is still news about everything else. `sent` numbers the requests in the
 * order they left. Ratings and comments carry the server's own revision instead.
 */
export function useEventOrder(sent: RefObject<number>) {
  const shown = useRef(new Map<string, number>());
  /** The rows whose newest viewings come from a write here, not from an answer of the server. */
  const local = useRef(new Set<string>());
  /** The newest read of a listing's comments that was asked for, and the newest one that brought them. */
  const needed = useRef(new Map<string, number>());
  const brought = useRef(new Map<string, number>());

  function newer(held: Map<string, number>, id: string, number: number): boolean {
    if (number < (held.get(id) ?? 0)) return false;
    held.set(id, number);
    return true;
  }

  /** Records that the event fields now shown are from `number`, unless newer ones already are. */
  function take(id: string, number: number): boolean {
    if (!newer(shown.current, id, number)) return false;
    local.current.delete(id);
    return true;
  }

  return {
    take,
    needThread: (id: string, number: number) => void needed.current.set(id, number),
    /** A read that brought the comments. True when no read asked for is newer than what has arrived. */
    tookThread: (id: string, number: number) => {
      newer(brought.current, id, number);
      return (brought.current.get(id) ?? 0) >= (needed.current.get(id) ?? 0);
    },
    /** Whether `number` is the newest read asked for, and nothing sent since it has brought the comments. */
    lacksThread: (id: string, number: number) => number >= (needed.current.get(id) ?? 0) && (brought.current.get(id) ?? 0) < number,
    /** An event write the server has acknowledged: everything sent before now is older than it. */
    wrote: (id: string) => {
      take(id, ++sent.current);
      local.current.add(id);
    },
    /** A whole row answering request `number`, keeping what `held` has that is newer. */
    merge(id: string, number: number) {
      const events = take(id, number);
      return (next: DeskListing, held: DeskListing | undefined): DeskListing => {
        if (!held) return next;
        const row = keepNewerOpinions(next, held);
        // A list row has no events for a write to change. The late answer had the write replayed onto it.
        if (events || (!held.events && next.events && local.current.has(id))) return row;
        return { ...row, events: held.events ?? next.events, nextEvent: held.nextEvent };
      };
    },
  };
}
