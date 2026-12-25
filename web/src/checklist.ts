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

/** Changes what is shown, without saving: a note while it is typed. */
export function draft(listingId: string, ref: string, change: Partial<Answer>) {
  const item = itemOf(listingId, ref);
  if (!item) return;
  const current = get(listingId).drafts[ref];
  const { state, note } = shown(item, current);
  setDraft(listingId, ref, { ...(current ?? { want: null, sending: false, failed: false }), state, note, ...change });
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

export async function load(api: ChecklistApi, listingId: string): Promise<void> {
  const seen = writes.get(listingId) ?? 0;
  set(listingId, { loadFailed: false });
  let fresh: ChecklistItem[];
  try {
    fresh = await api.load();
  } catch {
    set(listingId, { loadFailed: true });
    return;
  }
  if ((writes.get(listingId) ?? 0) !== seen) return load(api, listingId);
  const { items, drafts } = get(listingId);
  // An unsaved answer keeps its question, even when the listing no longer has it.
  const have = new Set(fresh.map(refOf));
  const unsaved = (items ?? []).filter((item) => drafts[refOf(item)] && !have.has(refOf(item)));
  set(listingId, { items: [...fresh, ...unsaved] });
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
