import { useSyncExternalStore } from "react";
import type { ChecklistItem, ChecklistState } from "./api";
import type { useSaveToast } from "./ui/Toast";

export type ChecklistApi = {
  load: () => Promise<ChecklistItem[]>;
  put: (key: string, body: { state: ChecklistState; note: string }) => Promise<ChecklistItem>;
  add: (text: string) => Promise<ChecklistItem>;
  patch: (itemId: string, body: { state: ChecklistState; note: string }) => Promise<ChecklistItem>;
  remove: (itemId: string) => Promise<unknown>;
};

type Answer = { state: ChecklistState; note: string };

/** What the screen shows ahead of the server. `want` is what was last asked to be saved. */
export type Draft = Answer & { want: Answer | null; sending: boolean; failed: boolean };

export type Checklist = {
  open: boolean;
  items: ChecklistItem[] | null;
  loadFailed: boolean;
  drafts: Record<string, Draft>;
  /** The entry of one's own being typed. */
  text: string;
  adding: boolean;
  addFailed: boolean;
};

const EMPTY: Checklist = { open: false, items: null, loadFailed: false, drafts: {}, text: "", adding: false, addFailed: false };

/**
 * The checklists, by listing. They live outside React, because reception at a viewing may be poor: an answer that
 * could not be saved stays, with its note, while the person looks at another tab or listing.
 */
const lists = new Map<string, Checklist>();
/** Counts the writes of a listing, so a list read before one does not undo it. */
const writes = new Map<string, number>();
const listeners = new Set<() => void>();

const get = (listingId: string) => lists.get(listingId) ?? EMPTY;

function set(listingId: string, change: Partial<Checklist>) {
  lists.set(listingId, { ...get(listingId), ...change });
  listeners.forEach((listener) => listener());
}

function setDraft(listingId: string, ref: string, draft: Draft | null) {
  const drafts = { ...get(listingId).drafts };
  if (draft) drafts[ref] = draft;
  else delete drafts[ref];
  set(listingId, { drafts });
}

function setItems(listingId: string, items: ChecklistItem[]) {
  writes.set(listingId, (writes.get(listingId) ?? 0) + 1);
  set(listingId, { items });
}

/** A standard question is addressed by its key, an entry of one's own by its id. */
export const refOf = (item: ChecklistItem) => item.key ?? item.id!;

/** The item as the screen shows it. */
export function shown(item: ChecklistItem, draft: Draft | undefined): ChecklistItem {
  return draft ? { ...item, state: draft.state, note: draft.note } : item;
}

const itemOf = (listingId: string, ref: string) => get(listingId).items?.find((item) => refOf(item) === ref);

const same = (left: Answer, right: Answer) => left.state === right.state && left.note === right.note;

/** The checklist as the desk holds it now. */
export const held = get;

/** Resolves once none of these has an answer on its way. */
function settled(listingId: string, refs: string[]): Promise<void> {
  const sending = () => refs.some((ref) => get(listingId).drafts[ref]?.sending);
  if (!sending()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = subscribe(() => {
      if (sending()) return;
      stop();
      resolve();
    });
  });
}

/**
 * Sends several changes at once and takes the answered list, as a write. With `replace`, an unsaved answer to one of
 * `refs` is dropped, unless it was changed after this call.
 */
export async function applyBatch<T extends { items: ChecklistItem[] }>(
  listingId: string,
  refs: string[],
  replace: boolean,
  send: () => Promise<T>,
): Promise<T> {
  const unsaved = replace ? refs.map((ref) => [ref, get(listingId).drafts[ref]] as const) : [];
  // An answer still on its way would otherwise arrive after this one and undo it.
  await settled(listingId, refs);
  const answered = await send();
  for (const [ref, before] of unsaved) {
    const now = get(listingId).drafts[ref];
    if (before && now && !now.sending && same(now, before)) setDraft(listingId, ref, null);
  }
  set(listingId, { loadFailed: false });
  setItems(listingId, withUnsaved(listingId, answered.items));
  return answered;
}

/** Changes what is shown, without saving: a note while it is typed. */
export function draft(listingId: string, ref: string, change: Partial<Answer>) {
  const item = itemOf(listingId, ref);
  if (!item) return;
  const current = get(listingId).drafts[ref];
  const { state, note } = shown(item, current);
  setDraft(listingId, ref, { ...(current ?? { want: null, sending: false, failed: false }), state, note, ...change });
}

/** Puts an answer back that was typed and not saved, unless something was typed there since. */
export function restoreDraft(listingId: string, ref: string, { state, note, failed }: Draft) {
  if (get(listingId).drafts[ref] || !itemOf(listingId, ref)) return;
  setDraft(listingId, ref, { state, note, failed, want: null, sending: false });
}

/** Saves what is shown for an item. One request at a time per item; a newer answer follows it. */
export async function commit(api: ChecklistApi, toast: ReturnType<typeof useSaveToast>, listingId: string, ref: string) {
  const first = get(listingId).drafts[ref];
  const before = itemOf(listingId, ref);
  if (!first || !before) return;
  const want: Answer = { state: first.state, note: first.note };
  // After a failure it is sent even if it matches: the lost request may have reached the server.
  if (!first.failed && !first.sending && same(want, before)) return setDraft(listingId, ref, null);
  setDraft(listingId, ref, { ...first, want, sending: true });
  if (first.sending) return;
  for (;;) {
    const next = get(listingId).drafts[ref]!.want!;
    const item = itemOf(listingId, ref)!;
    try {
      const saved = item.key ? await api.put(item.key, next) : await api.patch(item.id!, next);
      setItems(listingId, get(listingId).items!.map((other) => (refOf(other) === ref ? saved : other)));
    } catch {
      const unsaved = get(listingId).drafts[ref];
      // No draft: the entry was deleted while its answer was on the way.
      if (!unsaved) return;
      setDraft(listingId, ref, { ...unsaved, sending: false, failed: true });
      toast.failed({ retry: () => void commit(api, toast, listingId, ref) });
      return;
    }
    const latest = get(listingId).drafts[ref];
    if (!latest) return;
    if (!same(latest.want!, next)) continue;
    // A note typed since the request went out stays a draft.
    setDraft(listingId, ref, same(latest, next) ? null : { ...latest, sending: false, failed: false, want: null });
    break;
  }
  toast.saved({
    undo: () => {
      draft(listingId, ref, { state: before.state, note: before.note });
      void commit(api, toast, listingId, ref);
    },
  });
}

/** A list from the server. An unsaved answer keeps its question, even when the listing no longer has it. */
function withUnsaved(listingId: string, fresh: ChecklistItem[]): ChecklistItem[] {
  const { items, drafts } = get(listingId);
  const have = new Set(fresh.map(refOf));
  return [...fresh, ...(items ?? []).filter((item) => drafts[refOf(item)] && !have.has(refOf(item)))];
}

/**
 * Reads the list; false when that failed. With `background`, nobody asked for this read, so a failed reread of a list
 * the desk holds is left to the caller and the checklist shows no banner for it.
 */
export async function load(api: Pick<ChecklistApi, "load">, listingId: string, background = false): Promise<boolean> {
  const seen = writes.get(listingId) ?? 0;
  const quiet = () => background && get(listingId).items != null;
  if (!quiet()) set(listingId, { loadFailed: false });
  let fresh: ChecklistItem[];
  try {
    fresh = await api.load();
  } catch {
    if (!quiet()) set(listingId, { loadFailed: true });
    return false;
  }
  if ((writes.get(listingId) ?? 0) !== seen) return load(api, listingId, background);
  set(listingId, { items: withUnsaved(listingId, fresh), loadFailed: false });
  return true;
}

export async function add(api: ChecklistApi, toast: ReturnType<typeof useSaveToast>, listingId: string): Promise<void> {
  const { adding, text } = get(listingId);
  if (adding || !text.trim()) return;
  set(listingId, { adding: true, addFailed: false });
  try {
    const item = await api.add(text);
    setItems(listingId, [...(get(listingId).items ?? []), item]);
    set(listingId, { adding: false, text: get(listingId).text === text ? "" : get(listingId).text });
    toast.saved();
  } catch {
    set(listingId, { adding: false, addFailed: true });
    toast.failed({ retry: () => void add(api, toast, listingId) });
  }
}

export async function remove(api: ChecklistApi, listingId: string, itemId: string): Promise<void> {
  await api.remove(itemId);
  setDraft(listingId, itemId, null);
  setItems(listingId, (get(listingId).items ?? []).filter((item) => item.id !== itemId));
}

export const setOpen = (listingId: string, open: boolean) => set(listingId, { open });
export const setText = (listingId: string, text: string) => set(listingId, { text });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChecklist(listingId: string): Checklist {
  return useSyncExternalStore(subscribe, () => get(listingId));
}
