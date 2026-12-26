/**
 * What a request has come to, shown in one place: placeholders, a failed card with a way to try again, the empty
 * screen, or the content.
 */
import { useEffect, useState, type ReactNode } from "react";
import { clockTime } from "../format";
import { CatalogError, say, t, type Message } from "../i18n";
import { Button } from "./Button";
import { cx } from "./cx";

/** How long a wait lasts before placeholders are shown for it. */
export const PLACEHOLDER_AFTER_MS = 150;

export type Failure = { at: Date; reason: Message };

export type Load = {
  /** A request is on its way. */
  pending: boolean;
  /** How the latest attempt failed. Null while none has. */
  failure: Failure | null;
  /** There is data to show. It stays on screen through a reload, and through a reload that fails. */
  loaded: boolean;
};

/** What a failed request is remembered as. A network failure has no sentence of its own. */
export function failed(reason: unknown): Failure {
  return { at: new Date(), reason: reason instanceof CatalogError ? reason.said : { key: "load.noAnswer" } };
}

/** A read with its own state, for a part of a screen that is loaded by itself. */
export function useLoad<T>(read: () => Promise<T>, key: string): Load & { data: T | null; retry: () => void; set: (data: T) => void } {
  const [state, setState] = useState<{ data: T | null; pending: boolean; failure: Failure | null }>({ data: null, pending: true, failure: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState((held) => ({ ...held, pending: true }));
    read().then(
      (data) => current && setState({ data, pending: false, failure: null }),
      (reason: unknown) => current && setState((held) => ({ data: held.data, pending: false, failure: failed(reason) })),
    );
    return () => {
      current = false;
    };
  }, [key, attempt]);
  return {
    ...state,
    loaded: state.data != null,
    retry: () => setAttempt((held) => held + 1),
    set: (data: T) => setState({ data, pending: false, failure: null }),
  };
}

/**
 * The card in place of content that did not load. It is an alert, so it is read out once, when it appears.
 * While a promise from `onRetry` runs, its button waits.
 */
export function Failed({
  title,
  failure,
  busy = false,
  compact = false,
  onRetry,
}: {
  title: string;
  failure?: Failure | null;
  busy?: boolean;
  /** A box for a part of a screen, without the line about what is saved. */
  compact?: boolean;
  onRetry: () => unknown;
}) {
  const [shownAt] = useState(() => new Date());
  const [retrying, setRetrying] = useState(false);
  const waiting = busy || retrying;
  return (
    <div className={cx("ui-card", "load-failed", compact && "load-failed-part")} role="alert">
      {compact ? <p><strong>{title}</strong></p> : <h2>{title}</h2>}
      {compact ? null : <p>{t("load.safe")}</p>}
      <p className="meta">
        {t("load.tried", { time: clockTime(failure?.at ?? shownAt) })}
        {failure ? ` · ${say(failure.reason)}` : ""}
      </p>
      <Button
        variant={compact ? "quiet" : "primary"}
        disabled={waiting}
        aria-busy={waiting || undefined}
        onClick={() => {
          const result = onRetry();
          if (!(result instanceof Promise)) return;
          setRetrying(true);
          // What failed again says so itself.
          void result.catch(() => {}).finally(() => setRetrying(false));
        }}
      >
        {t("unreachable.retry")}
      </Button>
    </div>
  );
}

export function LoadState({
  load,
  title,
  onRetry,
  placeholder,
  isEmpty = false,
  empty = null,
  compact,
  className,
  heading = null,
  children,
}: {
  load: Load;
  /** What did not load. */
  title: string;
  onRetry: () => unknown;
  placeholder: ReactNode;
  isEmpty?: boolean;
  empty?: ReactNode;
  compact?: boolean;
  className?: string;
  /** The screen's heading, for as long as neither its content nor placeholders that carry one are there. */
  heading?: ReactNode;
  children?: ReactNode;
}) {
  const waiting = load.pending && !load.loaded;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setLate(true), PLACEHOLDER_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);
  let content: ReactNode = null;
  if (load.loaded) content = isEmpty ? empty : children;
  else if (waiting && late) content = placeholder;
  // A retry keeps the card, with its button waiting, until the placeholders are due.
  else if (load.failure) content = <Failed title={title} failure={load.failure} busy={waiting} compact={compact} onRetry={onRetry} />;
  return (
    <div className={className} aria-busy={load.pending}>
      {load.loaded || (waiting && late) ? null : heading}
      {content}
    </div>
  );
}
