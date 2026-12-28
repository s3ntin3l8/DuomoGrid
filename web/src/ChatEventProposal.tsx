import { useContext, useId, useRef } from "react";
import type { EventProposal, EventProposalFields } from "./api";
import { DeskProposals, type ProposalDesk } from "./ChatProposal";
import { eventBodies, eventParts, startsInPast, type EventPart } from "./eventProposalModel";
import { eventWhen } from "./format";
import { t, type MessageKey } from "./i18n";
import { DetailRead, ProposalDone, ProposalFrame, useCardStore, useDetailRead, type CardState } from "./proposalCards";

export type EventProposalCard = CardState & { proposal: EventProposal };

type Apply = { id: string; listingId: string; eventId: string | null; after: EventProposalFields; change: ReturnType<typeof eventBodies> | null; events: ProposalDesk["events"] };

/** The cards for viewings and deadlines of one conversation. */
export function useEventProposalCards() {
  const store = useCardStore<EventProposalCard>();
  // What each card would send now, so that a toast's Retry undoes to what the entry holds then.
  const latest = useRef(new Map<string, Apply>());

  function apply(sent: Apply) {
    const { id, listingId, eventId, after, change, events } = sent;
    const actions = events(listingId);
    store.run(
      id,
      async () => {
        if (eventId && change) {
          await actions.save(eventId, change.body);
          return { undo: () => actions.save(eventId, change.back) };
        }
        const added = await actions.add(after);
        return { undo: () => actions.remove(added.id) };
      },
      () => apply(latest.current.get(id) ?? sent),
    );
  }

  return {
    cards: store.cards,
    add: (at: number, proposals: EventProposal[]) =>
      store.add(
        at,
        proposals.map((proposal): EventProposalCard => ({ proposal, at, phase: "open", error: null })),
      ),
    dismiss: store.dismiss,
    offer: (request: Apply) => void latest.current.set(request.id, request),
    apply,
    clear: store.clear,
  };
}

export type EventProposalCards = ReturnType<typeof useEventProposalCards>;

const PART_LABELS: Record<EventPart, MessageKey> = {
  kind: "events.kind",
  title: "proposal.event.name",
  when: "proposal.event.when",
  durationMinutes: "proposal.event.duration",
  note: "events.note",
};

function lengthText(event: EventProposalFields): string | null {
  if (event.allDay) return t("events.allDay");
  return event.durationMinutes ? t("events.minutes", { count: event.durationMinutes }) : null;
}

function partText(part: EventPart, event: EventProposalFields): string {
  const empty = t("proposal.empty");
  switch (part) {
    case "kind":
      return t(`event.${event.kind}`);
    case "title":
      return event.title || empty;
    case "when":
      return eventWhen(event);
    case "durationMinutes":
      return lengthText(event) ?? empty;
    case "note":
      return event.note || empty;
  }
}

/** One proposed viewing or deadline under the answer it came with. */
export function ChatEventProposal({ card, cards }: { card: EventProposalCard; cards: EventProposalCards }) {
  const desk = useContext(DeskProposals);
  const titleId = useId();
  const { proposal, phase } = card;
  const { listingId, eventId, before, after } = proposal;
  const open = phase === "open" || phase === "saving";
  const row = desk?.rows.find((item) => item.id === listingId);
  // Only the detail response carries the entries a change is for.
  const waiting = open && eventId != null && row != null && row.events === null;
  const read = useDetailRead(waiting, listingId, desk?.read);

  if (!desk) return null;
  const title = row?.listing.title ?? proposal.title;

  if (!open) {
    return <ProposalDone title={title} what={t(phase === "saved" ? (eventId ? "proposal.event.changed" : "proposal.event.added") : `proposal.${phase}`)} />;
  }

  const held = eventId ? row?.events?.find((event) => event.id === eventId) : undefined;
  const removed = eventId != null && row?.events != null && !held;
  const ready = row != null && (eventId == null || held != null);
  const request = ready
    ? { id: proposal.id, listingId, eventId, after, change: held && before ? eventBodies(before, after, held) : null, events: desk.events }
    : null;
  if (request) cards.offer(request);
  const source = `${t(`proposal.source.${proposal.source}`)}${proposal.note ? ` · ${proposal.note}` : ""}`;
  const heading: MessageKey = `proposal.event.${eventId ? "change" : "new"}.${(held ?? before ?? after).kind}`;

  return (
    <ProposalFrame
      titleId={titleId}
      title={t(heading, { title })}
      error={card.error}
      busy={phase === "saving"}
      apply={row && !removed ? { disabled: !request, run: () => request && cards.apply(request) } : null}
      onDismiss={() => cards.dismiss(proposal.id)}
    >
      {!row ? <p>{t("proposal.gone")}</p> : null}
      {removed ? <p>{t("proposal.event.gone")}</p> : null}
      {waiting ? <DetailRead read={read} /> : null}
      {row && !eventId ? (
        <div className="chat-proposal-entry">
          {after.title ? <p>{after.title}</p> : null}
          <p>
            <strong>{[eventWhen(after), lengthText(after)].filter(Boolean).join(" · ")}</strong>
          </p>
          {after.note ? <p className="chat-proposal-note">{after.note}</p> : null}
          <p className="meta">{source}</p>
          {startsInPast(after, Date.now()) ? <p className="chat-proposal-changed">{t("proposal.event.past")}</p> : null}
        </div>
      ) : null}
      {held && before ? (
        <>
          <ul>
            {eventParts(before, after, held).map(({ part, proposed, since }) => (
              <li key={part}>
                <p className="chat-proposal-field">{t(PART_LABELS[part])}</p>
                <p className="chat-proposal-values">
                  <span>{t("proposal.now", { value: partText(part, held) })}</span>
                  {proposed ? <strong>{t("proposal.new", { value: partText(part, after) })}</strong> : null}
                </p>
                {since ? <p className="chat-proposal-changed">{t("proposal.changed", { value: partText(part, before) })}</p> : null}
              </li>
            ))}
          </ul>
          <p className="meta">{source}</p>
        </>
      ) : null}
    </ProposalFrame>
  );
}
