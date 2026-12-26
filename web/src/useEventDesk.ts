import { useCallback, useRef, useState } from "react";
import { addEvent, loadEvents, removeEvent, saveEvent, type DeskListing, type ListingEvent, type UpcomingEvent } from "./api";
import { isOver, sortEvents } from "./berlin";
import type { EventActions } from "./listing/Events";
import type { RowChange } from "./opinions";

/** The row after one of its events was written or removed, until the server's own answer arrives. */
function changed(row: DeskListing, id: string, saved: ListingEvent | null): DeskListing {
  const events = row.events && sortEvents([...row.events.filter((event) => event.id !== id), ...(saved ? [saved] : [])]);
  const now = Date.now();
  const nextEvent = events
    ? (events.find((event) => !isOver(event, now)) ?? null)
    : row.nextEvent?.id === id ? null : row.nextEvent;
  return { ...row, events, nextEvent };
}

/** The writes of viewings and deadlines, and the list of what is coming up. */
export function useEventDesk(
  token: string,
  changeRow: (listingId: string, change: RowChange) => void,
  readRow: (listingId: string, take: (fresh: DeskListing) => RowChange) => Promise<void>,
) {
  /** Null until it has been read. */
  const [upcoming, setUpcoming] = useState<UpcomingEvent[] | null>(null);
  const [upcomingFailed, setFailed] = useState(false);
  // A later read wins, for the list and for each listing.
  const listRead = useRef(0);
  const rowReads = useRef(new Map<string, number>());

  const loadUpcoming = useCallback(async (nextToken: string) => {
    const read = ++listRead.current;
    try {
      // From now: the server's default is the start of today, which would keep what has already ended.
      const events = await loadEvents(nextToken, new Date().toISOString());
      if (read !== listRead.current) return;
      setUpcoming(Array.isArray(events) ? events : null);
      setFailed(!Array.isArray(events));
    } catch {
      if (read === listRead.current) setFailed(true);
    }
  }, []);

  function actions(listingId: string): EventActions {
    function apply(id: string, saved: ListingEvent | null) {
      changeRow(listingId, (row) => changed(row, id, saved));
      const read = (rowReads.current.get(listingId) ?? 0) + 1;
      rowReads.current.set(listingId, read);
      // The write worked, so a read that fails now is not a failed save.
      void readRow(listingId, (fresh) => (row) =>
        // Only what this write moved: a status saved meanwhile must not be turned back.
        rowReads.current.get(listingId) === read ? { ...row, events: fresh.events, nextEvent: fresh.nextEvent } : row,
      ).catch(() => {});
      void loadUpcoming(token);
    }
    return {
      add: async (body) => {
        const saved = await addEvent(token, listingId, body);
        apply(saved.id, saved);
      },
      save: async (eventId, body) => apply(eventId, await saveEvent(token, listingId, eventId, body)),
      remove: async (eventId) => {
        await removeEvent(token, listingId, eventId);
        apply(eventId, null);
      },
    };
  }

  return { upcoming, upcomingFailed, loadUpcoming, actions };
}
