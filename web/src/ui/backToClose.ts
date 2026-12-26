/**
 * Back closes the top overlay (docs/design/DESIGN.md, "Overlays and the back button").
 *
 * Every open overlay holds one history entry above the screen it lies on. `history.state` says how many of them lie
 * under and at the current entry, so the module compares that with the number of open overlays and pushes or goes back
 * until the two agree. The photo viewer and the assistant are also named in the address (`?photo=3`, `?ask=1`); one
 * opened by a link holds no entry, and closing it takes the name out in place.
 */
import { useEffect, useRef, useState } from "react";

export type AddressKey = "photo" | "ask";

type Mark = {
  duomoDepth: number;
  /** Names this entry, so one that was left behind is known again. */
  duomoEntry?: string;
  /** The address parameters that came with an entry of ours, at or under this one. */
  duomoPushed?: AddressKey[];
};

type Overlay = { close: () => void; key?: AddressKey; entry: boolean };

/** Open overlays, the top one last. */
let stack: Overlay[] = [];
/** A `history.go` of our own is on its way. Its `popstate` is not the user pressing back. */
let travelling = false;
let waiting: (() => void)[] = [];
/** Entries under a screen the desk has since left. Landing on one goes on to the screen under it. */
const abandoned = new Set<string>();
/** The entries of the open overlays. */
let entries: string[] = [];
/** The address on screen, which a `popstate` has already left. */
let shown = "";
let made = 0;

const mark = (): Mark | null => {
  const state = window.history.state as Partial<Mark> | null;
  return typeof state?.duomoDepth === "number" ? (state as Mark) : null;
};
const depth = () => mark()?.duomoDepth ?? 0;
const pushed = () => mark()?.duomoPushed ?? [];
const held = () => stack.filter((overlay) => overlay.entry).length;

const pathOf = (hash: string) => hash.split("?")[0];
const queryOf = (hash: string) => new URLSearchParams(hash.split("?")[1] ?? "");
/** The screen of an address. A listing's tabs are one screen. */
const screenOf = (hash: string) => {
  const [, first = "", id = ""] = pathOf(hash).split("/");
  return first === "listing" ? `${first}/${id}` : first;
};

function withParam(hash: string, key: AddressKey, value: string | null): string {
  const query = queryOf(hash);
  if (value == null) query.delete(key);
  else query.set(key, value);
  const text = query.toString();
  return `${pathOf(hash) || "#/"}${text ? `?${text}` : ""}`;
}

function replaceAddress(hash: string): void {
  window.history.replaceState(window.history.state, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** The entries whose overlay is named in the address but has not opened yet, after a reload or a step forward. */
function keptByAddress(): number {
  const query = queryOf(window.location.hash);
  return pushed().filter((key) => query.has(key) && !stack.some((overlay) => overlay.key === key)).length;
}

function travel(steps: number): void {
  travelling = true;
  window.history.go(-steps);
}

function whenStill(run: () => void): void {
  if (travelling) waiting.push(run);
  else run();
}

function push(address: string, key?: AddressKey): void {
  const from = depth();
  // Marks the screen underneath, so that going back to it is told apart from a new address.
  if (!mark()) window.history.replaceState({ ...window.history.state, duomoDepth: 0 }, "");
  const id = `${Date.now()}-${++made}`;
  entries.push(id);
  const state: Mark = { duomoDepth: from + 1, duomoEntry: id, duomoPushed: key ? [...pushed(), key] : pushed() };
  window.history.pushState(state, "", address || window.location.href);
}

function reconcile(): void {
  if (travelling) return;
  // An overlay whose name has left the address is on its way out, whether or not it has gone yet.
  const query = queryOf(window.location.hash);
  const extra = depth() - stack.filter((overlay) => overlay.entry && (!overlay.key || query.has(overlay.key))).length;
  if (extra < 0) for (let step = extra; step < 0; step += 1) push(window.location.hash);
  else if (extra - keptByAddress() > 0) travel(extra - keptByAddress());
}

/** Closes what is open because the screen under it is gone. An overlay named in the address goes with the address. */
function closeAll(): void {
  const open = stack;
  stack = [];
  for (const overlay of open) if (!overlay.key) overlay.close();
}

/** The screen under the overlays has gone: their entries are left behind, to be passed over later. */
function leftScreen(): void {
  entries.forEach((id) => abandoned.add(id));
  entries = [];
  closeAll();
}

/** A browser says a new address with `popstate` too; this is for where only `hashchange` does. */
function onHashChange(): void {
  const before = shown;
  shown = window.location.hash;
  if (!travelling && !mark() && screenOf(before) !== screenOf(shown)) leftScreen();
}

/** Keeps a tab chosen beside the panel: the entry underneath still has the earlier one. */
function keepPath(before: string): void {
  const now = window.location.hash;
  if (screenOf(before) !== screenOf(now) || pathOf(before) === pathOf(now)) return;
  const query = now.split("?")[1];
  replaceAddress(`${pathOf(before)}${query ? `?${query}` : ""}`);
}

function onPopState(): void {
  const before = shown;
  shown = window.location.hash;
  if (travelling) {
    travelling = false;
    keepPath(before);
    const run = waiting;
    waiting = [];
    run.forEach((next) => next());
    reconcile();
    return;
  }
  const here = mark();
  if (here?.duomoEntry && abandoned.has(here.duomoEntry)) {
    travel(here.duomoDepth);
    return;
  }
  // A new address, by a link or a script, or a jump to another screen.
  if (!here || (stack.length > 0 && screenOf(before) !== screenOf(window.location.hash))) {
    leftScreen();
    return;
  }
  let closed = false;
  while (held() > here.duomoDepth) {
    const top = stack.findLastIndex((overlay) => overlay.entry);
    const [overlay] = stack.splice(top, 1);
    closed = true;
    overlay.close();
  }
  if (closed) keepPath(before);
  reconcile();
}

if (typeof window !== "undefined") {
  shown = window.location.hash;
  window.addEventListener("popstate", onPopState);
  window.addEventListener("hashchange", onHashChange);
  // A reload closed every dialog; only what the address names opens again.
  reconcile();
}

/**
 * A task later, not at once: a tap on a link can close a popover and follow the link in one go, and the link has to
 * be followed before the desk decides whether there is an entry to go back over.
 */
function later(): void {
  setTimeout(reconcile);
}

function register(close: () => void, key?: AddressKey): () => void {
  if (key && !queryOf(window.location.hash).has(key)) return () => {};
  shown = window.location.hash;
  const overlay: Overlay = { close, key, entry: !key || pushed().includes(key) };
  stack.push(overlay);
  later();
  return () => {
    const at = stack.indexOf(overlay);
    if (at < 0) return;
    stack.splice(at, 1);
    later();
  };
}

/** Opens an overlay that the address names. */
export function openInAddress(key: AddressKey, value: string): void {
  whenStill(() => {
    const next = withParam(window.location.hash, key, value);
    if (queryOf(window.location.hash).has(key)) return replaceAddress(next);
    push(next, key);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

/** Closes an overlay that the address names: back over its own entry, or in place when a link opened it. */
export function closeInAddress(key: AddressKey): void {
  if (travelling || !queryOf(window.location.hash).has(key)) return;
  if (pushed().at(-1) === key) travel(1);
  else replaceAddress(withParam(window.location.hash, key, null));
}

/** Closes every overlay and removes its entry, then goes on. For a change of route. */
export function leaveOverlays(then: () => void): void {
  whenStill(() => {
    const steps = depth();
    if (steps > 0) {
      travel(steps);
      waiting.push(then);
    }
    entries = [];
    closeAll();
    if (steps === 0) then();
  });
}

/**
 * Makes back close an overlay while it is `open`. With `key` the overlay is one the address names, and `onClose`
 * has to take the name out (`closeInAddress`).
 */
export function useBackToClose(open: boolean, onClose: () => void, key?: AddressKey): void {
  const latest = useRef(onClose);
  latest.current = onClose;
  // An overlay that stays open after a back takes a new entry.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!open) return;
    return register(() => {
      latest.current();
      setAgain((count) => count + 1);
    }, key);
  }, [open, key, again]);
}
