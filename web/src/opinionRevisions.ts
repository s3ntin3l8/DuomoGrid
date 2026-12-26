import type { Comment, DeskListing, OpinionStamps, Reaction, Stamp } from "./api";

/**
 * Ratings, the comment thread and the count are ordered by the server's revision, each on its own: a list row brings
 * no thread, and the answer of a write brings one part of one of them.
 */
export function stampsOf(row: DeskListing): OpinionStamps {
  if (row.opinionStamps) return row.opinionStamps;
  const own = stamp(row.opinionRevision ?? 0);
  return { reactions: own, thread: row.comments ? own : stamp(0), count: own };
}

const stamp = (revision: number): Stamp => ({ read: revision, at: revision });

/** Whether a part stamped `next` holds everything one stamped `held` does. */
const covers = (next: Stamp, held: Stamp) => next.read >= held.read && next.at >= held.at;

/** The ratings and comments to show when `next` answers over `held`: each part from whichever is newer for it. */
export function opinionsOf(next: DeskListing, held: DeskListing) {
  const theirs = stampsOf(next);
  const ours = stampsOf(held);
  const reactions = covers(theirs.reactions, ours.reactions);
  const count = covers(theirs.count, ours.count);
  const commentCount = count ? next.commentCount : held.commentCount;
  return {
    reactions: reactions ? next.reactions : held.reactions,
    commentCount,
    ...threadOf(next, held, commentCount),
    opinionStamps: {
      reactions: reactions ? theirs.reactions : ours.reactions,
      count: count ? theirs.count : ours.count,
      thread: threadStamp(next, held),
    },
  };
}

/** A list row has no comments. It says the thread held is out of date when it is newer than the read it came from. */
function outdates(next: DeskListing, held: DeskListing): boolean {
  const revision = next.opinionRevision ?? 0;
  const { thread } = stampsOf(held);
  return revision > thread.read && revision >= thread.at;
}

function threadOf(next: DeskListing, held: DeskListing, count: number): Pick<DeskListing, "comments" | "posted"> {
  if (next.comments) {
    return covers(stampsOf(next).thread, stampsOf(held).thread)
      ? { comments: next.comments, posted: undefined }
      : { comments: held.comments, posted: held.posted };
  }
  // Comments not held are read again, rather than taken from an older answer.
  if (outdates(next, held)) return { comments: next.commentCount === 0 ? [] : null, posted: undefined };
  return { comments: held.comments ?? (count === 0 && !held.posted?.length ? [] : null), posted: held.posted };
}

function threadStamp(next: DeskListing, held: DeskListing): Stamp {
  const ours = stampsOf(held).thread;
  if (next.comments) return covers(stampsOf(next).thread, ours) ? stampsOf(next).thread : ours;
  if (!outdates(next, held)) return ours;
  const revision = next.opinionRevision ?? 0;
  return { read: next.commentCount === 0 ? revision : 0, at: revision };
}

/** One person's rating replaced, or removed with `null`. */
export function withReaction(row: DeskListing, personId: string, reaction: Reaction | null): DeskListing {
  const others = (row.reactions ?? []).filter((item) => item.personId !== personId);
  return { ...row, reactions: reaction ? [...others, reaction] : others };
}

/*
 * The writes the server has acknowledged, applied to the rows on screen and to detail reads still on their way.
 * A part read at the write's revision or later has it already, or something newer, and is left as it is.
 */

export function withSavedReaction(row: DeskListing, personId: string, reaction: Reaction | null, revision: number): DeskListing {
  const stamps = stampsOf(row);
  const { read, at } = stamps.reactions;
  if (read >= revision) return row;
  return { ...withReaction(row, personId, reaction), opinionStamps: { ...stamps, reactions: { read, at: Math.max(at, revision) } } };
}

/** A list row has no comments until its detail is read. Until then `posted` holds the ones written here, so none is lost. */
export function withSavedComments(row: DeskListing, change: (comments: Comment[]) => Comment[], revision: number): DeskListing {
  const stamps = stampsOf(row);
  const { read, at } = stamps.thread;
  if (read >= revision) return row;
  const next = change(row.comments ?? row.posted ?? []);
  const opinionStamps = { ...stamps, thread: { read, at: Math.max(at, revision) } };
  return row.comments ? { ...row, comments: next, opinionStamps } : { ...row, posted: next, opinionStamps };
}

/** The count in the reply of a comment added or removed. It is the server's at that revision, so it needs no read. */
export function withSavedCount(row: DeskListing, commentCount: number, revision: number): DeskListing {
  const stamps = stampsOf(row);
  if (stamps.count.at >= revision) return row;
  return { ...row, commentCount, opinionStamps: { ...stamps, count: stamp(revision) } };
}
