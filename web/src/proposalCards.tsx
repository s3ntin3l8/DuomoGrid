/** What the cards of the assistant's proposals share: their phases and state, the frame and the button row. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "./i18n";
import { Button } from "./ui/Button";
import { Failed } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";

export type CardPhase = "open" | "saving" | "saved" | "dismissed" | "undone";

export type CardState = {
  proposal: { id: string };
  /** The answer it came with, as its place in the conversation. */
  at: number;
  phase: CardPhase;
  error: string | null;
};

/** What a saved card keeps, and how to take the save back, when it can be. */
export type Saved<C> = { keep?: Partial<C>; undo?: () => Promise<unknown> };

/** The cards of one kind in one conversation. They live with the conversation, not with the panel. */
export function useCardStore<C extends CardState>() {
  const [cards, setCards] = useState<C[]>([]);
  // A toast's Retry and Undo act on the cards as they are then, not as they were when it appeared.
  const held = useRef(cards);
  const toast = useSaveToast();

  function change(next: (current: C[]) => C[]) {
    held.current = next(held.current);
    setCards(held.current);
  }
  const patch = (id: string, part: Partial<C>) =>
    change((current) => current.map((card) => (card.proposal.id === id ? { ...card, ...part } : card)));

  function undo(id: string, back: () => Promise<unknown>) {
    void back().then(
      () => {
        patch(id, { phase: "undone" } as Partial<C>);
        toast.saved();
      },
      () => toast.failed({ retry: () => undo(id, back) }),
    );
  }

  /** Sends an open card. A card that is already saving takes no second request. */
  function run(id: string, send: () => Promise<Saved<C>>, retry: () => void) {
    if (held.current.find((card) => card.proposal.id === id)?.phase !== "open") return;
    patch(id, { phase: "saving", error: null } as Partial<C>);
    void send().then(
      ({ keep, undo: back }) => {
        patch(id, { ...keep, phase: "saved" } as Partial<C>);
        toast.saved({ undo: back ? () => undo(id, back) : undefined });
      },
      (reason: unknown) => {
        patch(id, { phase: "open", error: reason instanceof Error ? reason.message : t("correct.failed") } as Partial<C>);
        toast.failed({ retry });
      },
    );
  }

  return {
    cards,
    change,
    run,
    /** A question asked again is answered in the same place. */
    add: (at: number, made: C[]) => change((current) => [...current.filter((card) => card.at !== at), ...made]),
    dismiss: (id: string) => patch(id, { phase: "dismissed" } as Partial<C>),
    clear: () => change(() => []),
  };
}

/** Reads the listing's detail while a card waits for it. */
export function useDetailRead(waiting: boolean, listingId: string, read: ((id: string) => Promise<void>) | undefined) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!waiting || !read) return;
    setFailed(false);
    read(listingId).catch(() => setFailed(true));
  }, [waiting, listingId, attempt]);
  return { failed, retry: () => setAttempt((held) => held + 1) };
}

export function DetailRead({ read }: { read: ReturnType<typeof useDetailRead> }) {
  return read.failed ? (
    <Failed compact title={t("proposal.readFailed")} onRetry={read.retry} />
  ) : (
    <p className="meta">{t("proposal.reading")}</p>
  );
}

/** What is left of a card once it is applied, dismissed or undone. */
export function ProposalDone({ title, what }: { title: string; what: string }) {
  return (
    <p className="chat-proposal chat-proposal-done" role="status">
      {title}
      {": "}
      {what}
    </p>
  );
}

/** An open card: its heading, what it proposes, and the buttons. Without `apply` it can only be dismissed. */
export function ProposalFrame({
  titleId,
  title,
  error,
  busy,
  apply,
  onDismiss,
  children,
}: {
  titleId: string;
  title: string;
  error: string | null;
  busy: boolean;
  apply: { disabled: boolean; run: () => void } | null;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <section className="chat-proposal" aria-labelledby={titleId}>
      <h3 id={titleId}>{title}</h3>
      {children}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row-actions">
        {apply ? (
          <Button disabled={busy || apply.disabled} aria-busy={busy || undefined} aria-describedby={titleId} onClick={apply.run}>
            {t(error ? "toast.retry" : "proposal.apply")}
          </Button>
        ) : null}
        <Button variant="quiet" disabled={busy} aria-describedby={titleId} onClick={onDismiss}>
          {t("proposal.dismiss")}
        </Button>
      </div>
    </section>
  );
}
