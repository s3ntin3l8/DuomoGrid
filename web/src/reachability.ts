/**
 * Whether the server answers. Every request reports how it ended; the banner under the navigation reads it.
 */
import { useSyncExternalStore } from "react";

let down = false;
/** Requests are numbered, so an answer to one sent before the latest failure does not clear it. */
let sent = 0;
let failedUpTo = 0;
const listeners = new Set<() => void>();

function publish(next: boolean) {
  if (down === next) return;
  down = next;
  listeners.forEach((listener) => listener());
}

/** Call when a request goes out, and report its end through what comes back. */
export function track(path: string) {
  const order = ++sent;
  return {
    /** No status: the network failed. */
    end(status?: number) {
      // 502 from `/ai` is the language model failing behind a server that did answer.
      if (status === undefined || (status >= 500 && !(status === 502 && path.startsWith("/ai/")))) {
        failedUpTo = sent;
        publish(true);
      } else if (order > failedUpTo) publish(false);
    },
  };
}

export function isUnreachable(): boolean {
  return down;
}

export function resetReachability() {
  failedUpTo = sent;
  publish(false);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUnreachable(): boolean {
  return useSyncExternalStore(subscribe, isUnreachable);
}
