import { useContext, useId, useRef } from "react";
import type { ChecklistBatch, ChecklistProposal } from "./api";
import { DeskProposals, type ProposalDesk } from "./ChatProposal";
import * as store from "./checklist";
import { plural, t } from "./i18n";
import { ProposalDone, ProposalFrame, useCardStore, useDetailRead, type CardState } from "./proposalCards";
import { Failed } from "./ui/LoadState";

/** A box the user set, and what the checklist held then. A later change takes the choice back. */
type Choice = { checked: boolean; seen: string };

export type ChecklistProposalCard = CardState & {
  proposal: ChecklistProposal;
  choices: Record<string, Choice>;
  count: number;
};

type Entry = ChecklistProposal["answers"][number]["after"];

type Apply = {
  id: string;
  listingId: string;
  body: ChecklistBatch;
  count: number;
  checklist: ProposalDesk["checklist"];
};

/** What an Apply replaced: the server's answers, and what was typed over them without being saved. */
type Earlier = { answers: NonNullable<ChecklistBatch["answers"]>; drafts: [string, store.Draft][] };

const refOfAnswer = (answer: NonNullable<ChecklistBatch["answers"]>[number]) => ("key" in answer ? answer.key : answer.id);

/** Read when the batch goes out, after any answer on its way has arrived. */
function earlierThan({ listingId, body }: Apply): Earlier {
  const { items, drafts } = store.held(listingId);
  const answers = (body.answers ?? []).map((answer) => {
    // A standard question nobody has touched need not be in the list.
    const { state, note } = items?.find((item) => store.refOf(item) === refOfAnswer(answer)) ?? { state: "open" as const, note: "" };
    return { ...answer, state, note };
  });
  const typed = answers.map(refOfAnswer).flatMap((ref): Earlier["drafts"] => (drafts[ref] ? [[ref, drafts[ref]]] : []));
  return { answers, drafts: typed };
}

/** Puts the earlier answers back and removes the added entries, as far as those are still there. */
async function takeBack({ listingId, checklist }: Apply, back: Earlier, added: string[]) {
  const have = new Set((store.held(listingId).items ?? []).map(store.refOf));
  const answers = back.answers.filter((answer) => "key" in answer || have.has(answer.id));
  const remove = added.filter((itemId) => have.has(itemId));
  if (answers.length + remove.length === 0) return;
  await store.applyBatch(listingId, [...answers.map(refOfAnswer), ...remove], false, () =>
    checklist(listingId).batch({ answers, remove }),
  );
  for (const [ref, typed] of back.drafts) store.restoreDraft(listingId, ref, typed);
}

/** The cards for the viewing checklist of one conversation. */
export function useChecklistProposalCards() {
  const cards = useCardStore<ChecklistProposalCard>();
  // What each card would send now, so that a toast's Retry follows the boxes.
  const latest = useRef(new Map<string, Apply>());

  function apply(sent: Apply) {
    const { id, listingId, body, count, checklist } = sent;
    if (count === 0) return;
    cards.run(
      id,
      async () => {
        const refs = (body.answers ?? []).map(refOfAnswer);
        let back!: Earlier;
        const { added } = await store.applyBatch(listingId, refs, true, () => {
          back = earlierThan(sent);
          return checklist(listingId).batch(body);
        });
        return { keep: { count }, undo: () => takeBack(sent, back, added) };
      },
      () => apply(latest.current.get(id) ?? sent),
    );
  }

  return {
    cards: cards.cards,
    add: (at: number, proposals: ChecklistProposal[]) =>
      cards.add(
        at,
        proposals.map((proposal): ChecklistProposalCard => ({ proposal, at, choices: {}, phase: "open", count: 0, error: null })),
      ),
    choose: (id: string, key: string, choice: Choice) =>
      cards.change((current) =>
        current.map((card) => (card.proposal.id === id ? { ...card, choices: { ...card.choices, [key]: choice } } : card)),
      ),
    dismiss: cards.dismiss,
    offer: (request: Apply) => void latest.current.set(request.id, request),
    apply,
    clear: cards.clear,
  };
}

export type ChecklistProposalCards = ReturnType<typeof useChecklistProposalCards>;

const same = (left: Entry, right: Entry) => left.state === right.state && left.note === right.note;

const entryText = ({ state, note }: Entry) => [t(`checklist.state.${state}`), note].filter(Boolean).join(" · ");

/** The proposed checklist answers of one listing, under the answer they came with. */
export function ChatChecklistProposal({ card, cards }: { card: ChecklistProposalCard; cards: ChecklistProposalCards }) {
  const desk = useContext(DeskProposals);
  const titleId = useId();
  const { proposal, phase } = card;
  const { listingId } = proposal;
  const list = store.useChecklist(listingId);
  const open = phase === "open" || phase === "saving";
  const row = desk?.rows.find((item) => item.id === listingId);
  // Read also when the desk holds a list, which may be older than the proposal.
  const read = useDetailRead(open && row != null, listingId, async (id) => {
    if (!(await store.load(desk!.checklist(id), id, true))) throw new Error();
  });

  if (!desk) return null;
  const title = row?.listing.title ?? proposal.title;

  if (!open) {
    const what = phase === "saved" ? plural(card.count, "proposal.checklist.saved.one", "proposal.checklist.saved.other") : t(`proposal.${phase}`);
    return <ProposalDone title={title} what={what} />;
  }

  const items = list.items;
  const answers = proposal.answers.map((answer) => {
    const ref = (answer.key ?? answer.itemId)!;
    const item = items?.find((held) => store.refOf(held) === ref);
    const draft = list.drafts[ref];
    // A standard question nobody has touched need not be in the list.
    const stored: Entry = item ?? { state: "open", note: "" };
    const unsaved = draft != null && (draft.failed || !same(draft, stored));
    const now: Entry = draft ? { state: draft.state, note: draft.note } : { state: stored.state, note: stored.note };
    const gone = items != null && answer.key == null && !item;
    const changed = unsaved || !same(stored, answer.before);
    const seen = JSON.stringify([now.state, now.note, unsaved]);
    const choice = card.choices[ref];
    const checked = !gone && (choice?.seen === seen ? choice.checked : !changed);
    return { ref, answer, text: item?.text ?? answer.text, now, unsaved, changed, gone, seen, checked };
  });
  const added = proposal.add.map((entry) => {
    const key = `add:${entry.text}`;
    return { key, entry, checked: card.choices[key]?.checked ?? true };
  });

  const chosen = answers.filter((item) => item.checked);
  const chosenNew = added.filter((item) => item.checked);
  const count = chosen.length + chosenNew.length;
  const target = ({ answer }: (typeof chosen)[number]) => (answer.key != null ? { key: answer.key } : { id: answer.itemId! });
  const request: Apply | null =
    row && items
      ? {
          id: proposal.id,
          listingId,
          body: {
            answers: chosen.map((item) => ({ ...target(item), state: item.answer.after.state, note: item.answer.after.note })),
            add: chosenNew.map(({ entry: { text, state, note } }) => ({ text, state, note })),
          },
          count,
          checklist: desk.checklist,
        }
      : null;
  if (request) cards.offer(request);
  const busy = phase === "saving";
  const source = (from: ChecklistProposal["add"][number]["source"], note: string) =>
    `${t(`proposal.source.${from}`)}${note ? ` · ${note}` : ""}`;

  return (
    <ProposalFrame
      titleId={titleId}
      title={t("proposal.checklist.title", { title })}
      error={card.error}
      busy={busy}
      apply={row ? { disabled: !request || count === 0 || read.failed, run: () => request && cards.apply(request) } : null}
      onDismiss={() => cards.dismiss(proposal.id)}
    >
      {!row ? <p>{t("proposal.gone")}</p> : null}
      {row && read.failed ? (
        <Failed compact title={t("checklist.loadFailed")} onRetry={read.retry} />
      ) : row && !items ? (
        <p className="meta">{t("proposal.checklist.reading")}</p>
      ) : null}
      {row && items && answers.length ? (
        <ul>
          {answers.map(({ ref, answer, text, now, unsaved, changed, gone, seen, checked }) => (
            <li key={ref}>
              <label>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy || gone}
                  onChange={(event) => cards.choose(proposal.id, ref, { checked: event.target.checked, seen })}
                />
                <span>{text}</span>
              </label>
              <p className="chat-proposal-values">
                {gone ? null : <span>{t("proposal.now", { value: entryText(now) })}</span>}
                <strong>{t("proposal.new", { value: entryText(answer.after) })}</strong>
              </p>
              <p className="meta">{source(answer.source, answer.note)}</p>
              {gone ? (
                <p className="chat-proposal-changed">{t("proposal.event.gone")}</p>
              ) : unsaved ? (
                <p className="chat-proposal-changed">{t("proposal.checklist.unsaved")}</p>
              ) : changed ? (
                <p className="chat-proposal-changed">{t("proposal.changed", { value: entryText(answer.before) })}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {row && items && added.length ? (
        <>
          <h4>{t("proposal.checklist.new")}</h4>
          <ul>
            {added.map(({ key, entry, checked }) => (
              <li key={key}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={busy}
                    onChange={(event) => cards.choose(proposal.id, key, { checked: event.target.checked, seen: "" })}
                  />
                  <span>{entry.text}</span>
                </label>
                <p className="chat-proposal-values">
                  <strong>{t("proposal.new", { value: entryText(entry) })}</strong>
                </p>
                <p className="meta">{source(entry.source, entry.sourceNote)}</p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </ProposalFrame>
  );
}
