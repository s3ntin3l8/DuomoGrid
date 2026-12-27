import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import type { DeskListing, ListingPatch, ListingProposal, StateOption } from "./api";
import { eur, fixed, plain, propertyLabel, statusLabel, upTo, when, withPercent } from "./format";
import { plural, t, type MessageKey } from "./i18n";
import { applyBody, canonical, needsDetail, nowOf, together, undoBody, type ProposalField } from "./proposalModel";
import { Button } from "./ui/Button";
import { Failed } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";

/** What a card reads and writes. Without it the conversation shows no cards. */
export type ProposalDesk = {
  rows: DeskListing[];
  states: StateOption[];
  save: (id: string, body: ListingPatch) => Promise<void>;
  /** Reads the detail of a listing into the rows. */
  read: (id: string) => Promise<void>;
};

export const DeskProposals = createContext<ProposalDesk | null>(null);

/** A box the user set, and what the listing held then. A later change of the listing takes the choice back. */
type Choice = { checked: boolean; seen: string };

export type ProposalCard = {
  proposal: ListingProposal;
  /** The answer it came with, as its place in the conversation. */
  at: number;
  choices: Record<string, Choice>;
  phase: "open" | "saving" | "saved" | "dismissed" | "undone";
  count: number;
  error: string | null;
};

type Apply = { id: string; body: ListingPatch; back: ListingPatch | null; count: number; save: ProposalDesk["save"] };

/** The cards of one conversation and their state. They live with the conversation, not with the panel. */
export function useProposalCards() {
  const [cards, setCards] = useState<ProposalCard[]>([]);
  // A toast's Retry and Undo act on the cards as they are then, not as they were when it appeared.
  const held = useRef(cards);
  // What each card would send now, so that a toast's Retry follows the boxes.
  const latest = useRef(new Map<string, Apply>());
  const toast = useSaveToast();

  function change(next: (current: ProposalCard[]) => ProposalCard[]) {
    held.current = next(held.current);
    setCards(held.current);
  }
  const patch = (id: string, part: Partial<ProposalCard>) =>
    change((current) => current.map((card) => (card.proposal.id === id ? { ...card, ...part } : card)));

  function undo(id: string, back: ListingPatch, listingId: string, save: ProposalDesk["save"]) {
    void save(listingId, back).then(
      () => {
        patch(id, { phase: "undone" });
        toast.saved();
      },
      () => toast.failed({ retry: () => undo(id, back, listingId, save) }),
    );
  }

  function apply(sent: Apply) {
    const { id, body, back, count, save } = sent;
    const card = held.current.find((item) => item.proposal.id === id);
    if (card?.phase !== "open" || count === 0) return;
    const { listingId } = card.proposal;
    patch(id, { phase: "saving", error: null });
    void save(listingId, body).then(
      () => {
        patch(id, { phase: "saved", count });
        toast.saved({ undo: back ? () => undo(id, back, listingId, save) : undefined });
      },
      (reason: unknown) => {
        patch(id, { phase: "open", error: reason instanceof Error ? reason.message : t("correct.failed") });
        toast.failed({ retry: () => apply(latest.current.get(id) ?? sent) });
      },
    );
  }

  return {
    cards,
    add: (at: number, proposals: ListingProposal[]) =>
      change((current) => [
        // A question asked again is answered in the same place.
        ...current.filter((card) => card.at !== at),
        ...proposals.map((proposal): ProposalCard => ({ proposal, at, choices: {}, phase: "open", count: 0, error: null })),
      ]),
    choose: (id: string, choices: Record<string, Choice>) =>
      change((current) =>
        current.map((card) => (card.proposal.id === id ? { ...card, choices: { ...card.choices, ...choices } } : card)),
      ),
    dismiss: (id: string) => patch(id, { phase: "dismissed" }),
    offer: (request: Apply) => void latest.current.set(request.id, request),
    apply,
    clear: () => change(() => []),
  };
}

export type ProposalCards = ReturnType<typeof useProposalCards>;

const LABELS: Record<string, MessageKey> = {
  status: "detail.status",
  notes: "detail.notes",
  offerEur: "decide.yourOffer",
  offerMadeOn: "decide.madeOn",
  offerAnswer: "decide.answer",
  counterEur: "decide.counter",
  passReason: "proposal.passReason",
  renovationEur: "renovation.budget",
  livingAreaM2: "correct.livingArea",
  plotAreaM2: "correct.plotArea",
  rooms: "correct.rooms",
  city: "correct.city",
  district: "correct.district",
  state: "correct.state",
  propertyType: "correct.type",
  yearBuilt: "correct.yearBuilt",
  energyClass: "correct.energyClass",
  condoFeeEur: "correct.condoFeeName",
  commissionPercent: "correct.commissionName",
  energySource: "correct.fuel",
  heatingSystem: "correct.heatingSystem",
  energyKwh: "correct.energyKwhName",
  yearRefurbished: "correct.yearRefurbished",
  street: "correct.street",
  postalCode: "correct.postalCode",
  latitude: "proposal.latitude",
  longitude: "proposal.longitude",
  clearPoint: "proposal.point",
  plannedLivingAreaM2: "project.area",
  units: "units.title",
  offline: "proposal.offline",
  valuation: "estimate.yourFigures",
  "valuation.rentIndex": "proposal.rentIndex",
};

function fieldName(field: string, rental: boolean): string {
  if (field === "priceEur") return t(rental ? "detail.coldRent" : "correct.price");
  const key = LABELS[field] ?? (field.startsWith("valuation.") ? (`estimate.field.${field.slice("valuation.".length)}` as MessageKey) : null);
  return key ? t(key) : field;
}

type Unit = { label: string; areaM2: number | null; coldRentEur: number | null; vacant: boolean };

/** A value in the words and units of the forms. */
function valueText(field: string, value: unknown, rental: boolean, states: StateOption[]): string {
  if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) return t("proposal.empty");
  const text = String(value);
  const amount = (figure: number) => eur(figure, Number.isInteger(figure) ? 0 : 2);
  switch (field) {
    case "status":
      return statusLabel(text, rental);
    case "offerAnswer":
      return t(`decide.answer.${text}` as MessageKey);
    case "passReason":
      return t(`decide.reason.${text}` as MessageKey);
    case "offerEur":
    case "counterEur":
    case "priceEur":
    case "renovationEur":
    case "condoFeeEur":
      return amount(value as number);
    case "offerMadeOn":
      // Local noon, so that no time zone moves the day.
      return when(`${text}T12:00:00`);
    case "propertyType":
      return propertyLabel(text);
    case "state":
      return states.find((state) => state.id === value)?.name ?? text;
    case "yearBuilt":
    case "yearRefurbished":
      return text;
    case "commissionPercent":
      return withPercent(plain(value as number));
    case "energyKwh":
      return `${upTo(value as number, 3)} kWh/m²·a`;
    case "latitude":
    case "longitude":
      return fixed(value as number, 5);
    case "clearPoint":
      return t(value ? "proposal.pointRemoved" : "proposal.pointSet");
    case "offline":
      return t(value ? "proposal.yes" : "proposal.no");
    case "units":
      return (value as Unit[])
        .map((unit) =>
          [
            unit.label || null,
            unit.areaM2 == null ? null : `${plain(unit.areaM2)} m²`,
            unit.vacant ? t("units.vacant") : unit.coldRentEur == null ? t("units.notStated") : amount(unit.coldRentEur),
          ]
            .filter(Boolean)
            .join(", "),
        )
        .join("; ");
    case "valuation":
      return Object.entries(value as Record<string, unknown>)
        .filter(([, figure]) => figure != null)
        .map(([key, figure]) => `${fieldName(`valuation.${key}`, rental)}: ${valueText(`valuation.${key}`, figure, rental, states)}`)
        .join("; ");
    case "valuation.kind":
      return t(`estimate.kind.${text}` as MessageKey);
    case "valuation.storeys":
      return t(`estimate.storeys.${text}` as MessageKey);
    case "valuation.cellar":
      return t(value ? "estimate.cellar.yes" : "estimate.cellar.no");
    case "valuation.attic":
      return t(`estimate.attic.${text}` as MessageKey);
    case "valuation.rentIndex": {
      const { id, options } = value as { id: string; options: string[] };
      return options.length ? `${id}: ${options.join(", ")}` : id;
    }
    default:
      if (typeof value !== "number") return text;
      // A share is small, so it keeps more digits.
      return field === "valuation.ownershipShare" ? upTo(value, 6) : upTo(value, 3);
  }
}

/** One proposal under the answer it came with. */
export function ChatProposal({ card, cards }: { card: ProposalCard; cards: ProposalCards }) {
  const desk = useContext(DeskProposals);
  const titleId = useId();
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { proposal, phase } = card;
  const row = desk?.rows.find((item) => item.id === proposal.listingId);
  const waiting = phase === "open" && row != null && row.descriptionFindings == null && needsDetail(proposal);

  useEffect(() => {
    if (!waiting || !desk) return;
    setReadFailed(false);
    desk.read(proposal.listingId).catch(() => setReadFailed(true));
  }, [waiting, proposal.listingId, attempt]);

  if (!desk) return null;
  const title = row?.listing.title ?? proposal.title;

  if (phase !== "open" && phase !== "saving") {
    return (
      <p className="chat-proposal chat-proposal-done" role="status">
        {title}
        {": "}
        {phase === "saved" ? plural(card.count, "proposal.saved.one", "proposal.saved.other") : t(`proposal.${phase}`)}
      </p>
    );
  }

  const rental = row?.listing.offer === "rent";
  const text = (field: string, value: unknown) => valueText(field, value, rental, desk.states);
  const fields = proposal.fields.map((item) => {
    const known = row && !waiting ? nowOf(row, item) : undefined;
    const now = known === undefined ? item.before : known;
    const seen = canonical(now);
    const changed = seen !== canonical(item.before);
    const choice = card.choices[item.field];
    const checked = choice?.seen === seen ? choice.checked : !changed;
    return { item, now, seen, changed, checked };
  });
  const chosen: ProposalField[] = fields.filter((field) => field.checked).map((field) => field.item);
  const busy = phase === "saving";
  const request =
    row && !waiting
      ? { id: proposal.id, body: applyBody(proposal, chosen), back: undoBody(row, chosen), count: chosen.length, save: desk.save }
      : null;
  if (request) cards.offer(request);

  function check(field: string, checked: boolean) {
    const linked = together(proposal, field);
    cards.choose(
      proposal.id,
      Object.fromEntries(fields.filter((other) => linked.includes(other.item.field)).map((other) => [other.item.field, { checked, seen: other.seen }])),
    );
  }

  return (
    <section className="chat-proposal" aria-labelledby={titleId}>
      <h3 id={titleId}>{t("proposal.title", { title })}</h3>
      {!row ? <p>{t("proposal.gone")}</p> : null}
      {waiting && readFailed ? <Failed compact title={t("proposal.readFailed")} onRetry={() => setAttempt((held) => held + 1)} /> : null}
      {waiting && !readFailed ? <p className="meta">{t("proposal.reading")}</p> : null}
      {row && !waiting ? (
        <ul>
          {fields.map(({ item, now, changed, checked }) => (
            <li key={item.field}>
              <label>
                <input type="checkbox" checked={checked} disabled={busy} onChange={(event) => check(item.field, event.target.checked)} />
                <span>{fieldName(item.field, rental)}</span>
              </label>
              <p className="chat-proposal-values">
                <span>{t("proposal.now", { value: text(item.field, now) })}</span>
                <strong>{t("proposal.new", { value: text(item.field, item.after) })}</strong>
              </p>
              <p className="meta">
                {t(`proposal.source.${item.source}`)}
                {item.note ? ` · ${item.note}` : ""}
              </p>
              {changed ? <p className="chat-proposal-changed">{t("proposal.changed", { value: text(item.field, item.before) })}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {card.error ? (
        <p className="error" role="alert">
          {card.error}
        </p>
      ) : null}
      <div className="row-actions">
        {row ? (
          <Button
            disabled={busy || waiting || chosen.length === 0}
            aria-busy={busy || undefined}
            aria-describedby={titleId}
            onClick={() => request && cards.apply(request)}
          >
            {t(card.error ? "toast.retry" : "proposal.apply")}
          </Button>
        ) : null}
        <Button variant="quiet" disabled={busy} aria-describedby={titleId} onClick={() => cards.dismiss(proposal.id)}>
          {t("proposal.dismiss")}
        </Button>
      </div>
    </section>
  );
}
