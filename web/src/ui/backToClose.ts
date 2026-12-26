/**
 * Back closes the top overlay (docs/design/DESIGN.md, "Overlays and the back button").
 *
 * Every open overlay holds one history entry above the screen it lies on. `history.state` says how many of them lie
 * under and at the current entry, so the module compares that with the number of open overlays and pushes or goes back
 * until the two agree. The photo viewer and the assistant are also named in the address (`?photo=3`, `?ask=1`); one
 * opened by a link gets an entry too, over the same screen without the name, so that back closes it and stays there.
 * Every entry the desk has seen is numbered, which tells back from forward.
 */
import { useEffect, useRef, useState } from "react";

export type AddressKey = "photo" | "ask";

const ADDRESS_KEYS: AddressKey[] = ["photo", "ask"];
/** How long our own way back gets to arrive after a new address got in between. */
const DROPPED_MS = 250;
/** Where the tab keeps `abandoned` across a reload. */
const LEFT_KEY = "duomo.left";

type Mark = {
  duomoAt: number;
  duomoDepth: number;
  /** Names the overlay entries from the screen up to this one, so one that was left behind is known again. */
  duomoChain: string[];
  /** The address parameter this entry was pushed for. */
  duomoOwn?: AddressKey;
  /** The address parameters that came with an entry of ours, at or under this one. */
  duomoPushed?: AddressKey[];
};

type Overlay = { close: () => void; key?: AddressKey; under?: boolean; entry: boolean };

/** Open overlays, the top one last. */
let stack: Overlay[] = [];
/** A parameter and value of the address. */
type Named = [AddressKey, string];

/**
 * A `history.go` of our own on its way to entry `to`; its `popstate` is not the user pressing back. `goal` is an
 * address that was opened while it was under way, which has to be gone back to. `carry` names the overlays that stay
 * open, so that the entry it lands on names them too.
 */
let travelling: { to: number; keep: boolean; carry: Named[]; goal?: number } | null = null;
let waiting: (() => void)[] = [];
/** Entries under a screen the desk has since left. Landing on one goes on past it. */
const abandoned = new Set<string>(readLeft());
/** Parameters of overlays that closed under another one; the entries underneath still name them. */
const dropped = new Set<AddressKey>();
/** The number and the overlay entries of the current history entry. */
let at = 0;
let chain: string[] = [];
/** The address on screen, which a `popstate` has already left. */
let shown = "";
let made = 0;

function readLeft(): string[] {
  try {
    return JSON.parse(window.sessionStorage.getItem(LEFT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function abandon(ids: string[]): void {
  ids.forEach((id) => abandoned.add(id));
  try {
    window.sessionStorage.setItem(LEFT_KEY, JSON.stringify([...abandoned]));
  } catch {
    // Without storage they are known until the next reload.
  }
}

const state = () => window.history.state as Partial<Mark> | null;
const mark = (): Mark | null => (typeof state()?.duomoDepth === "number" ? (state() as Mark) : null);
const depth = () => mark()?.duomoDepth ?? 0;
const pushed = () => mark()?.duomoPushed ?? [];
const held = () => stack.filter((overlay) => overlay.entry).length;

/** Numbers the current entry. True when it had none: it is a new address. */
function stamp(): boolean {
  const known = state()?.duomoAt;
  if (typeof known === "number") {
    at = known;
    return false;
  }
  at += 1;
  window.history.replaceState({ ...state(), duomoAt: at }, "");
  return true;
}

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

function travel(steps: number, keep = true, carry: Named[] = []): void {
  travelling = { to: at + steps, keep, carry };
  window.history.go(steps);
}

function whenStill(run: () => void): void {
  if (travelling) waiting.push(run);
  else run();
}

function arrived(): void {
  travelling = null;
  const run = waiting;
  waiting = [];
  run.forEach((next) => next());
  reconcile();
}

function push(address: string, key?: AddressKey, keys: AddressKey[] = key ? [key] : []): void {
  stamp();
  // Marks the screen underneath, so that going back to it is told apart from a new address.
  if (!mark()) window.history.replaceState({ ...state(), duomoDepth: 0, duomoChain: [] }, "");
  const under = mark()!;
  keys.forEach((name) => dropped.delete(name));
  chain = [...under.duomoChain, `${Date.now()}-${++made}`];
  const next: Mark = {
    duomoAt: ++at,
    duomoDepth: under.duomoDepth + 1,
    duomoChain: chain,
    duomoOwn: key,
    duomoPushed: [...pushed(), ...keys],
  };
  window.history.pushState(next, "", address || window.location.href);
  shown = window.location.hash;
}

/**
 * Names the overlays that stay open in the entry the desk has landed on, when it was the closed overlay's own. In one
 * step with taking that one's name out, so that no address in between closes them.
 */
function restore(carry: Named[]): void {
  const query = queryOf(window.location.hash);
  const missing = carry.filter(([key, value]) => query.get(key) !== value && stack.some((overlay) => overlay.key === key));
  if (!missing.length) return;
  const keys = missing.map(([key]) => key);
  let hash = window.location.hash;
  for (const key of dropped) hash = withParam(hash, key, null);
  for (const [key, value] of missing) hash = withParam(hash, key, value);
  const kept = pushed().filter((key) => !dropped.has(key) && !keys.includes(key));
  window.history.replaceState({ ...mark()!, duomoOwn: keys.at(-1), duomoPushed: [...kept, ...keys] }, "");
  replaceAddress(hash);
}

/** Takes the parameters of closed overlays out of the entry the desk has landed on. */
function strip(): void {
  if (depth() === 0) {
    dropped.clear();
    return;
  }
  for (const key of dropped) {
    const here = mark()!;
    window.history.replaceState({ ...here, duomoPushed: pushed().filter((name) => name !== key) }, "");
    if (queryOf(window.location.hash).has(key)) replaceAddress(withParam(window.location.hash, key, null));
  }
}

function reconcile(): void {
  if (travelling) return;
  // An overlay whose name has left the address is on its way out, whether or not it has gone yet.
  const query = queryOf(window.location.hash);
  const extra = depth() - stack.filter((overlay) => overlay.entry && (!overlay.key || query.has(overlay.key))).length;
  if (extra < 0) for (let step = extra; step < 0; step += 1) push(window.location.hash);
  else if (extra - keptByAddress() > 0) {
    const carry = ADDRESS_KEYS.filter((key) => query.has(key) && stack.some((overlay) => overlay.key === key));
    travel(
      keptByAddress() - extra,
      true,
      carry.map((key): Named => [key, query.get(key)!]),
    );
  }
}

/** Closes what is open because the screen under it is gone. An overlay named in the address goes with the address. */
function closeAll(): void {
  const open = stack;
  stack = [];
  for (const overlay of open) if (!overlay.key) overlay.close();
}

/**
 * The screen under the overlays has gone. After a new address their entries lie under it, to be passed over later;
 * after a jump through the history they may still be the newest ones, and stay as they are.
 */
function leftScreen(newAddress: boolean): void {
  if (newAddress) abandon(chain);
  chain = mark()?.duomoChain ?? [];
  dropped.clear();
  closeAll();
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
  const from = at;
  shown = window.location.hash;
  const fresh = stamp();
  const here = mark();
  const trip = travelling;
  if (!trip) return onMove(before, from, fresh, here);
  if (fresh) {
    // An address was opened before our own way back arrived, which is still to come.
    trip.goal = at;
    leftScreen(true);
    // A browser may drop the traversal instead. It is not waited for long: the next back would be taken for it.
    setTimeout(() => travelling === trip && arrived(), DROPPED_MS);
    return;
  }
  if (trip.goal != null && at !== trip.to) {
    // Not where ours was going: the browser dropped it, and this is the user.
    travelling = null;
    onMove(before, from, fresh, here);
    if (!travelling) arrived();
    return;
  }
  if (trip.goal != null && trip.goal !== at) {
    travel(trip.goal - at, false);
    return;
  }
  chain = here?.duomoChain ?? [];
  travelling = null;
  restore(trip.carry);
  strip();
  if (trip.keep) keepPath(before);
  arrived();
}

/** A move through the history, or to a new address, that is not our own. */
function onMove(before: string, from: number, fresh: boolean, here: Mark | null): void {
  const id = here?.duomoChain.at(-1);
  if (id && abandoned.has(id)) {
    // On past it, the way the user was going.
    if (at < from) travel(-here!.duomoDepth, false);
    else travel(1, false);
    return;
  }
  // A new address, by a link or a script, or a jump to another screen.
  if (!here || (stack.length > 0 && screenOf(before) !== screenOf(window.location.hash))) {
    leftScreen(fresh);
    return;
  }
  chain = here.duomoChain;
  strip();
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

/** A browser says a new address with `popstate` too; this is for where only `hashchange` does. */
function onHashChange(): void {
  if (typeof state()?.duomoAt !== "number") onPopState();
  shown = window.location.hash;
}

/** A link of the desk followed over an overlay takes the overlays' entries back first, so none is left behind. */
function onClick(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
  if (!link || (link.target && link.target !== "_self") || (!travelling && depth() === 0)) return;
  event.preventDefault();
  const href = link.getAttribute("href")!;
  leaveOverlays(() => {
    window.location.hash = href;
  });
}

if (typeof window !== "undefined") {
  shown = window.location.hash;
  at = window.history.length - 1;
  stamp();
  chain = mark()?.duomoChain ?? [];
  window.addEventListener("popstate", onPopState);
  window.addEventListener("hashchange", onHashChange);
  document.addEventListener("click", onClick);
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

/** Gives an overlay that a link opened its entry, over the same screen without the name. */
function split(overlay: Overlay): void {
  const full = window.location.hash;
  if (!stack.includes(overlay) || !queryOf(full).has(overlay.key!)) return;
  if (!pushed().includes(overlay.key!)) {
    const keys = ADDRESS_KEYS.filter((key) => queryOf(full).has(key) && !pushed().includes(key));
    const bare = keys.reduce((hash, key) => withParam(hash, key, null), full);
    stamp();
    window.history.replaceState(window.history.state, "", bare);
    push(full, overlay.key, keys);
  } else if (overlay.under && stack.some((other) => other.key && other.key === mark()?.duomoOwn && other !== overlay)) {
    // The first entry belongs to the lower overlay, also when the upper one asked for it.
    window.history.replaceState({ ...mark()!, duomoOwn: overlay.key }, "");
  }
  overlay.entry = true;
}

function register(close: () => void, key?: AddressKey, under?: boolean): () => void {
  if (key && !queryOf(window.location.hash).has(key)) return () => {};
  shown = window.location.hash;
  const overlay: Overlay = { close, key, under, entry: !key };
  // What lies under the others goes to the bottom, whichever of them mounted first.
  if (under) stack.unshift(overlay);
  else stack.push(overlay);
  if (key) whenStill(() => split(overlay));
  later();
  return () => {
    const found = stack.indexOf(overlay);
    if (found < 0) return;
    stack.splice(found, 1);
    later();
  };
}

/** Opens an overlay that the address names. */
export function openInAddress(key: AddressKey, value: string): void {
  whenStill(() => {
    const next = withParam(window.location.hash, key, value);
    // A name already there without its overlay, such as `?ask=yes`, opened nothing and has no entry.
    if (stack.some((overlay) => overlay.key === key)) return replaceAddress(next);
    push(next, key);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

/** Closes an overlay that the address names: back over its own entry, or in place when another lies over it. */
export function closeInAddress(key: AddressKey): void {
  whenStill(() => {
    if (!queryOf(window.location.hash).has(key)) return;
    if (mark()?.duomoOwn === key) return travel(-1);
    if (pushed().includes(key)) dropped.add(key);
    replaceAddress(withParam(window.location.hash, key, null));
    strip();
    later();
  });
}

/** Closes every overlay and removes its entry, then goes on. For a change of route. */
export function leaveOverlays(then: () => void): void {
  whenStill(() => {
    const steps = depth();
    if (steps > 0) {
      travel(-steps);
      waiting.push(then);
    }
    closeAll();
    if (steps === 0) then();
  });
}

/**
 * Makes back close an overlay while it is `open`. With `key` the overlay is one the address names, and `onClose`
 * has to take the name out (`closeInAddress`). `under` is for one drawn beneath the others, such as a panel beside
 * the page: back closes it last.
 */
export function useBackToClose(open: boolean, onClose: () => void, key?: AddressKey, under = false): void {
  const latest = useRef(onClose);
  latest.current = onClose;
  // Read when it opens: a window that changes width keeps the order it has.
  const lower = useRef(under);
  lower.current = under;
  // An overlay that stays open after a back takes a new entry.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!open) return;
    return register(() => {
      latest.current();
      setAgain((count) => count + 1);
    }, key, lower.current);
  }, [open, key, again]);
}
