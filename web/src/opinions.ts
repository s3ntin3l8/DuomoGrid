import { createContext } from "react";
import { addComment, removeComment, saveComment, saveReaction, type Comment, type DeskListing, type Person, type Reaction, type ReactionValue } from "./api";
import { failure } from "./i18n";
import type { Failure } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";

/** A change to one row, applied to what is on screen and to a detail read that is still on its way. */
export type RowChange = (row: DeskListing) => DeskListing;

/** One person's rating replaced, or removed with `null`. Applying it twice changes nothing more. */
export function withReaction(row: DeskListing, personId: string, reaction: Reaction | null): DeskListing {
  const others = (row.reactions ?? []).filter((item) => item.personId !== personId);
  return { ...row, reactions: reaction ? [...others, reaction] : others };
}

/** The server's count as it answered the comment added or removed by request `sent`. */
export type ServerCount = { total: number; sent: number; removed?: boolean };

/**
 * A list row has no comments until its detail is read. Until then `posted` holds the ones written here, so none is lost.
 * An answer whose request left after the count on show arrived is `later` and is taken as it is. Any other can be
 * older than that count, so an added comment never lowers it and a removed one never raises it. The read that follows
 * such a write settles it.
 */
export function withComments(row: DeskListing, change: (comments: Comment[]) => Comment[], server?: ServerCount, later = false): DeskListing {
  const known = row.comments ?? row.posted ?? [];
  const next = change(known);
  const held = row.commentCount ?? 0;
  // Without the thread, the row's count may include this write already or not, so it is not counted up here.
  const counted = row.comments || !server ? held + next.length - known.length : held;
  const bounded = server ? (server.removed ? Math.min : Math.max)(counted, server.total) : counted;
  const commentCount = server && later ? server.total : bounded;
  return row.comments ? { ...row, comments: next, commentCount } : { ...row, posted: next, commentCount };
}

export type Household = {
  people: Person[];
  /** Who uses this device; `null` until somebody is chosen. */
  me: string | null;
  /** Opens the question of who this is. */
  ask: () => void;
  /** Shows the rating at once and takes it back when the save fails. */
  rate: (row: DeskListing, value: ReactionValue | null) => void;
  /** These three say whether the server took the change. */
  add: (listingId: string, body: string) => Promise<boolean>;
  edit: (listingId: string, commentId: string, body: string) => Promise<boolean>;
  remove: (listingId: string, commentId: string) => Promise<boolean>;
  /** How the last read of a listing's comments alone failed, and the way to ask again. */
  threadFailure: (listingId: string) => Failure | undefined;
  reread: (listingId: string) => Promise<void>;
};

export const DeskHousehold = createContext<Household | null>(null);

/** The rating being saved for one listing: `held` is what the server has, `shown` what was pressed. */
type Queue = { chain: Promise<void>; newest: number; pending: number; held: Reaction | null; shown: Reaction | null };

/** A row the server answered, with the ratings still on their way to it. */
export function withPendingRatings(row: DeskListing, queues: Map<string, Queue>): DeskListing {
  let next = row;
  for (const [key, queue] of queues) {
    if (queue.pending === 0 || !key.startsWith(`${row.id}:`)) continue;
    next = withReaction(next, key.slice(row.id.length + 1), queue.shown);
  }
  return next;
}

/** The household's writes. `queues` lives in the app, so it outlives the listing on screen. */
export function useOpinionWrites(
  token: string,
  me: string | null,
  queues: Map<string, Queue>,
  change: (listingId: string, change: RowChange) => void,
  /** Applies the server's answer to a comment write; `server` comes with those that change the count. */
  commentWrite: (listingId: string, change: (comments: Comment[]) => Comment[], server?: ServerCount) => void,
  /** Numbers a request as it leaves, among the desk's reads. */
  stamp: () => number,
): Pick<Household, "rate" | "add" | "edit" | "remove"> {
  const toast = useSaveToast();

  function rate(row: DeskListing, value: ReactionValue | null) {
    if (me !== null) rateAs(me, row, value);
  }

  /** A retry keeps the person of the press it repeats. */
  function rateAs(person: string, row: DeskListing, value: ReactionValue | null) {
    const listingId = row.id;
    const key = `${listingId}:${person}`;
    const queue = queues.get(key) ?? { chain: Promise.resolve(), newest: 0, pending: 0, held: null, shown: null };
    queues.set(key, queue);
    const before = (row.reactions ?? []).find((item) => item.personId === person) ?? null;
    if (queue.pending === 0) queue.held = before;
    const show = (reaction: Reaction | null) => {
      queue.shown = reaction;
      change(listingId, (current) => withReaction(current, person, reaction));
    };
    show(value ? { personId: person, value, updatedAt: new Date().toISOString() } : null);
    const order = ++queue.newest;
    queue.pending += 1;
    // One after another, so the server ends on the last press.
    queue.chain = queue.chain.then(async () => {
      try {
        queue.held = (await saveReaction(token, listingId, value, person)).reaction;
        if (order !== queue.newest) return;
        show(queue.held);
        toast.saved();
      } catch (reason: unknown) {
        if (order !== queue.newest) return;
        show(queue.held);
        toast.failed({ message: failure(reason, "toast.failed"), retry: () => rateAs(person, row, value) });
      } finally {
        queue.pending -= 1;
      }
    });
  }

  /** One write of a comment. What was typed stays with its field when it fails. */
  async function write(action: () => Promise<void>): Promise<boolean> {
    try {
      await action();
      toast.saved();
      return true;
    } catch (reason: unknown) {
      toast.failed({ message: failure(reason, "toast.failed") });
      return false;
    }
  }

  return {
    rate,
    // Each carries the person the screen shows, as a rating does.
    add: (listingId, body) =>
      write(async () => {
        const sent = stamp();
        const { commentCount, ...saved } = await addComment(token, listingId, body, me ?? "");
        commentWrite(listingId, (list) => [...list.filter((item) => item.id !== saved.id), saved], { total: commentCount, sent });
      }),
    edit: (listingId, commentId, body) =>
      write(async () => {
        const saved = await saveComment(token, listingId, commentId, body, me ?? "");
        commentWrite(listingId, (list) => list.map((item) => (item.id === saved.id ? saved : item)));
      }),
    remove: (listingId, commentId) =>
      write(async () => {
        const sent = stamp();
        const { commentCount } = await removeComment(token, listingId, commentId, me ?? "");
        commentWrite(listingId, (list) => list.filter((item) => item.id !== commentId), { total: commentCount, sent, removed: true });
      }),
  };
}
