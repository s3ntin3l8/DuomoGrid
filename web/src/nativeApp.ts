/**
 * The desk inside the Android or iOS app. The app listens as `duomoApp` (Android a `window.duomoApp` listener, iOS a
 * WebKit message handler) and answers with a `duomo:app` event. A browser has neither, and nothing happens there.
 */
import { useSyncExternalStore } from "react";

type AppListener = { postMessage(message: string): void };

declare global {
  interface NativeHandlers {
    duomoApp?: AppListener;
  }
  interface Window {
    duomoApp?: AppListener;
  }
}

/** What the app said about itself. A value it did not report is absent. */
export interface AppDetail {
  platform: "android" | "ios";
  version?: string;
  /** The paired server's address. */
  server?: string;
  /** The listings in the outbox. */
  waiting?: number;
}

export type AppMessage = "ready" | "gate" | "changeConnection";

const appListener = () => window.duomoApp ?? window.webkit?.messageHandlers?.duomoApp;

export const inApp = () => appListener() !== undefined;

/** Only iOS listens through a WebKit message handler. */
export const onIos = () => window.duomoApp === undefined && inApp();

let detail: AppDetail | null = null;
const subscribers = new Set<() => void>();

const text = (value: unknown): value is string | undefined => value === undefined || typeof value === "string";

function isAddress(value: string): boolean {
  try {
    return new URL(value).host !== "";
  } catch {
    return false;
  }
}

/** `null` for anything of another shape. */
function detailIn(value: unknown): AppDetail | null {
  if (typeof value !== "object" || value === null) return null;
  const { platform, version, server, waiting } = value as Record<string, unknown>;
  if (platform !== "android" && platform !== "ios") return null;
  if (!text(version) || !text(server) || (server !== undefined && !isAddress(server))) return null;
  if (waiting !== undefined && !(Number.isInteger(waiting) && (waiting as number) >= 0)) return null;
  return { platform, version, server, waiting: waiting as number | undefined };
}

function receive(event: Event) {
  const next = detailIn((event as CustomEvent<unknown>).detail);
  if (!next) return;
  detail = next;
  subscribers.forEach((notify) => notify());
}

export function sendToApp(type: AppMessage) {
  const listener = appListener();
  if (!listener) return;
  // Before the message, as the app may answer at once. Adding the same function again does nothing.
  window.addEventListener("duomo:app", receive);
  listener.postMessage(JSON.stringify({ type }));
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

/** The app's last answer. */
export const useAppDetail = () => useSyncExternalStore(subscribe, () => detail);
