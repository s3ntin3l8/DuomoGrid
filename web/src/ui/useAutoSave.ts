import { useReducer, useRef, useState } from "react";
import { useSaveToast, type SaveToast } from "./Toast";

export type AutoSaveOptions<T> = {
  /** Writes `next`. It may resolve to what the server now holds, when that can differ from `next`. */
  save: (next: T) => Promise<T | void>;
  isEqual?: (left: T, right: T) => boolean;
  onSaved?: (saved: T) => void;
  /** False for a change that cannot be taken back, which then toasts without Undo. */
  canUndo?: (previous: T) => boolean;
  /** True for typed input: a failed save then leaves it in the field instead of going back to the server's value. */
  keepOnFailure?: (next: T) => boolean;
};

/**
 * The saving of one value, apart from React, for what has no component of its own (a map pin).
 * Saves go out one after another, and only the newest decides what is shown and toasted.
 */
export function createAutoSaver<T>(initial: T, options: () => AutoSaveOptions<T>, show: (value: T) => void, toast: SaveToast) {
  let seen = initial;
  let known = initial;
  let shown = initial;
  let newest = 0;
  let pending = 0;
  /** What is shown did not reach the server, so the same value may be sent again. */
  let unsaved = false;
  let chain: Promise<void> = Promise.resolve();
  const equal = (left: T, right: T) => (options().isEqual ?? Object.is)(left, right);

  async function send(next: T, order: number) {
    const previous = known;
    let failed = false;
    try {
      const held = await options().save(next);
      known = held === undefined ? next : held;
    } catch {
      failed = true;
    }
    pending -= 1;
    const last = order === newest;
    if (last) {
      unsaved = failed && (options().keepOnFailure?.(next) ?? false);
      shown = unsaved ? next : known;
      if (failed) toast.failed({ retry: () => change(next) });
      else toast.saved({ undo: (options().canUndo?.(previous) ?? true) ? () => change(previous) : undefined });
    }
    show(shown);
    if (!failed) options().onSaved?.(next);
  }

  function change(next: T) {
    if (equal(next, shown) && !unsaved) return;
    unsaved = false;
    shown = next;
    const order = ++newest;
    pending += 1;
    show(shown);
    // A throwing callback must not stop the saves behind it.
    chain = chain.then(() => send(next, order)).catch((reason: unknown) => console.error(reason));
  }

  return {
    change,
    /** Take in the value the desk holds now. A change to it is what the server holds. */
    sync(value: T) {
      if (equal(value, seen)) return;
      seen = value;
      known = value;
      // Typed text that did not reach the server stays, even when another device changed the value meanwhile.
      if (pending === 0 && !unsaved) shown = value;
    },
    /** Start over from `value`, unless a save is under way. */
    reset(value: T) {
      if (pending > 0) return;
      seen = value;
      known = value;
      shown = value;
      unsaved = false;
    },
    /** Send what is on screen again, if it did not reach the server. */
    resend() {
      change(shown);
    },
    /** Give up what did not reach the server and show what it holds. */
    discard() {
      if (!unsaved) return;
      unsaved = false;
      shown = known;
      show(shown);
    },
    /** Resolves once the saves under way have ended. */
    settled: () => chain,
    get unsaved() {
      return unsaved;
    },
    get shown() {
      return shown;
    },
  };
}

/**
 * A control that saves by itself: `value` is what to show, `change` saves a new one and says how it went.
 * The rest is for what replaces the value from outside, and reads the saver as it is when called.
 */
export function useAutoSave<T>(options: { value: T } & AutoSaveOptions<T>) {
  const [, render] = useReducer((count: number) => count + 1, 0);
  const latest = useRef<AutoSaveOptions<T>>(options);
  latest.current = options;
  const toast = useSaveToast();
  const [saver] = useState(() => createAutoSaver(options.value, () => latest.current, render, toast));
  saver.sync(options.value);
  return {
    value: saver.shown,
    change: saver.change,
    unsaved: () => saver.unsaved,
    settled: saver.settled,
    resend: saver.resend,
    discard: saver.discard,
  };
}
