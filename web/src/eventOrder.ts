import { useRef, type RefObject } from "react";
import type { DeskListing } from "./api";

/** The comments of `held`, over a row the server answered before them. */
function withThreadOf(next: DeskListing, held: DeskListing): DeskListing {
  const none = held.commentCount === 0 && !held.posted?.length;
  // Comments not held are read again, rather than taken from the older answer.
  return { ...next, commentCount: held.commentCount, posted: held.posted, comments: held.comments ?? (none ? [] : null) };
}

/**
 * How new the parts of each row are that change apart from the rest of it: a save that answers late, or a read sent
 * before somebody else's change was read, is still news about everything else. `sent` numbers the requests in the
 * order they left.
 */
export function useEventOrder(sent: RefObject<number>) {
  const shown = useRef(new Map<string, number>());
  /** The rows whose newest viewings come from a write here, not from an answer of the server. */
  const local = useRef(new Set<string>());
  /** The same numbering for ratings and comments. */
  const opinions = useRef(new Map<string, number>());
  /** When a comment write here was last answered. A detail read has it replayed onto it; a list read cannot. */
  const commented = useRef(new Map<string, number>());

  /** When the comment count on show arrived. A write sent since then has been counted by the server later. */
  const counted = useRef(new Map<string, number>());
  /** The newest read of a listing's comments that was asked for, and the newest accepted one that brought them. */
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

  function takeOpinions(id: string, number: number): boolean {
    if (!newer(opinions.current, id, number)) return false;
    counted.current.set(id, ++sent.current);
    return true;
  }

  return {
    take,
    takeOpinions,
    /** Records the server's count answering write `number`; says whether it is surely newer than the one on show. */
    takeCount: (id: string, number: number) => {
      const later = number > (counted.current.get(id) ?? 0);
      counted.current.set(id, ++sent.current);
      return later;
    },
    needThread: (id: string, number: number) => void needed.current.set(id, number),
    /** A read that brought the comments. True when no read asked for is newer than what has arrived. */
    tookThread: (id: string, number: number) => {
      if (number >= (opinions.current.get(id) ?? 0)) newer(brought.current, id, number);
      return (brought.current.get(id) ?? 0) >= (needed.current.get(id) ?? 0);
    },
    /** Whether `number` is the newest read asked for, and nothing sent since it has brought the comments. */
    lacksThread: (id: string, number: number) => number >= (needed.current.get(id) ?? 0) && (brought.current.get(id) ?? 0) < number,
    /** A comment write the server has acknowledged: a list read sent before now may not have it. */
    wroteComment: (id: string) => {
      commented.current.set(id, ++sent.current);
    },
    /** An event write the server has acknowledged: everything sent before now is older than it. */
    wrote: (id: string) => {
      take(id, ++sent.current);
      local.current.add(id);
    },
    /** A whole row answering request `number`, keeping what `held` has that is newer. */
    merge(id: string, number: number) {
      const events = take(id, number);
      const views = takeOpinions(id, number);
      return (next: DeskListing, held: DeskListing | undefined): DeskListing => {
        if (!held) return next;
        let row = views ? next : { ...withThreadOf(next, held), reactions: held.reactions };
        // A list row has no comments, which is how it is told from a detail.
        if (views && next.comments === null && number < (commented.current.get(id) ?? 0)) row = withThreadOf(next, held);
        // A list row has no events for a write to change. The late answer had the write replayed onto it.
        if (events || (!held.events && next.events && local.current.has(id))) return row;
        return { ...row, events: held.events ?? next.events, nextEvent: held.nextEvent };
      };
    },
  };
}
