import { Presence } from "@radix-ui/react-presence";
import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { say, t, useLanguage, type Message, type MessageKey } from "../i18n";

const SUCCESS_MS = 4000;
const FAILURE_MS = 8000;

type Toast = {
  id: number;
  failure: boolean;
  message: Message;
  action?: { label: MessageKey; run: () => void };
};

/** The one toast on screen. It lives outside React, so a save that ends after its screen closed still says so. */
let current: Toast | null = null;
let count = 0;
const listeners = new Set<() => void>();

function publish(toast: Toast | null) {
  current = toast;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const api = {
  saved({ undo }: { undo?: () => void } = {}) {
    publish({ id: ++count, failure: false, message: { key: "toast.saved" }, action: undo && { label: "toast.undo", run: undo } });
  },
  failed({ retry, message = { key: "toast.failed" } }: { retry?: () => void; message?: Message } = {}) {
    publish({ id: ++count, failure: true, message, action: retry && { label: "toast.retry", run: retry } });
  },
  done(message: Message) {
    publish({ id: ++count, failure: false, message });
  },
};

export type SaveToast = typeof api;

/** How every write reports its end. A new toast replaces the one on screen. */
export function useSaveToast(): SaveToast {
  return api;
}

function ToastItem({ toast, leaving, ref }: { toast: Toast; leaving: boolean; ref?: Ref<HTMLDivElement> }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const left = useRef(toast.failure ? FAILURE_MS : SUCCESS_MS);
  const paused = hovered || focused;

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => publish(null), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [paused]);

  return (
    <div
      ref={ref}
      className="ui-toast"
      data-state={leaving ? "closed" : "open"}
      // What is on its way out cannot be pressed a second time.
      inert={leaving}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="ui-toast-icon" aria-hidden="true">
        {toast.failure ? "!" : "✓"}
      </span>
      <span className="ui-toast-text">{say(toast.message)}</span>
      {toast.action ? (
        <button
          type="button"
          className="ui-toast-action"
          onClick={() => {
            publish(null);
            toast.action?.run();
          }}
        >
          {t(toast.action.label)}
        </button>
      ) : null}
    </div>
  );
}

/** Mounted once, in the shell. Both live regions stay in the page, so what appears in them is read out. */
export function Toaster() {
  useLanguage();
  const toast = useSyncExternalStore(subscribe, () => current);
  useEffect(() => () => publish(null), []);
  // The last one stays at hand while it leaves. The next one replaces it at once.
  const last = useRef(toast);
  if (toast) last.current = toast;
  const shown = last.current;
  const item = shown ? (
    <Presence key={shown.id} present={toast !== null}>
      <ToastItem toast={shown} leaving={toast === null} />
    </Presence>
  ) : null;
  return (
    <div className="ui-toaster">
      <div role="status" aria-live="polite">
        {shown && !shown.failure ? item : null}
      </div>
      <div role="alert" aria-live="assertive">
        {shown?.failure ? item : null}
      </div>
    </div>
  );
}
