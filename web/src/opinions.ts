import { createContext } from "react";
import { addComment, removeComment, saveComment, saveReaction, type Comment, type DeskListing, type Person, type ReactionValue } from "./api";
import { failure } from "./i18n";
import { withReaction, withSavedComments, withSavedCount, withSavedReaction } from "./opinionRevisions";
import type { Failure } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";

/** A change to one row, applied to what is on screen and to a detail read that is still on its way. */
export type RowChange = (row: DeskListing) => DeskListing;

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

/** The ratings being saved for one listing and person: `shown` is what was pressed last. */
export type Queue = { chain: Promise<void>; newest: number; pending: number; shown: ReactionValue | null; pressedAt: string };

/** A row as the server has it, under the presses still on their way. The rows kept never hold these. */
export function withPendingRatings(row: DeskListing, queues: Map<string, Queue>): DeskListing {
  let next = row;
  for (const [key, queue] of queues) {
    if (queue.pending === 0 || !key.startsWith(`${row.id}:`)) continue;
    const personId = key.slice(row.id.length + 1);
    next = withReaction(next, personId, queue.shown ? { personId, value: queue.shown, updatedAt: queue.pressedAt } : null);
  }
  return next;
}

/** The household's writes. `queues` lives in the app, so it outlives the listing on screen. */
export function useOpinionWrites(
  token: string,
  me: string | null,
  queues: Map<string, Queue>,
  /** A press was made or answered, so what is drawn over the rows changed. */
  pressed: () => void,
  change: (listingId: string, change: RowChange) => void,
  /** Applies an acknowledged comment write. With `revision`, the comments are read again afterwards. */
  commentWrite: (listingId: string, change: RowChange, revision?: number) => void,
): Pick<Household, "rate" | "add" | "edit" | "remove"> {
  const toast = useSaveToast();

  function rate(row: DeskListing, value: ReactionValue | null) {
    if (me !== null) rateAs(me, row, value);
  }

  /** A retry keeps the person of the press it repeats. */
  function rateAs(person: string, row: DeskListing, value: ReactionValue | null) {
    const listingId = row.id;
    const key = `${listingId}:${person}`;
    const queue = queues.get(key) ?? { chain: Promise.resolve(), newest: 0, pending: 0, shown: null, pressedAt: "" };
    queues.set(key, queue);
    queue.shown = value;
    queue.pressedAt = new Date().toISOString();
    const order = ++queue.newest;
    queue.pending += 1;
    pressed();
    const answered = () => {
      queue.pending -= 1;
      pressed();
    };
    // One after another, so the server ends on the last press.
    queue.chain = queue.chain.then(async () => {
      try {
        const { reaction, opinionRevision } = await saveReaction(token, listingId, value, person);
        answered();
        change(listingId, (current) => withSavedReaction(current, person, reaction, opinionRevision));
        if (order === queue.newest) toast.saved();
      } catch (reason: unknown) {
        answered();
        if (order === queue.newest) toast.failed({ message: failure(reason, "toast.failed"), retry: () => rateAs(person, row, value) });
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
        const { commentCount, opinionRevision, ...saved } = await addComment(token, listingId, body, me ?? "");
        const append = (list: Comment[]) => [...list.filter((item) => item.id !== saved.id), saved];
        commentWrite(listingId, (row) => withSavedCount(withSavedComments(row, append, opinionRevision), commentCount, opinionRevision), opinionRevision);
      }),
    edit: (listingId, commentId, body) =>
      write(async () => {
        const { opinionRevision, ...saved } = await saveComment(token, listingId, commentId, body, me ?? "");
        // An edit sent before another of the same comment can answer after it.
        const replace = (list: Comment[]) => list.map((item) => (item.id === saved.id && item.updatedAt <= saved.updatedAt ? saved : item));
        commentWrite(listingId, (row) => withSavedComments(row, replace, opinionRevision));
      }),
    remove: (listingId, commentId) =>
      write(async () => {
        const { commentCount, opinionRevision } = await removeComment(token, listingId, commentId, me ?? "");
        const drop = (list: Comment[]) => list.filter((item) => item.id !== commentId);
        commentWrite(listingId, (row) => withSavedCount(withSavedComments(row, drop, opinionRevision), commentCount, opinionRevision), opinionRevision);
      }),
  };
}
