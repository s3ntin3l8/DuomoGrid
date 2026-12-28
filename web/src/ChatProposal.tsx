import { createContext, useContext, useId, useRef } from "react";
import type { ChecklistBatch, ChecklistItem, DeskListing, ListingPatch, ListingProposal, StateOption } from "./api";
import { eur, fixed, plain, propertyLabel, statusLabel, upTo, when, withPercent } from "./format";
import { plural, t, type MessageKey } from "./i18n";
import { applyBody, canonical, needsDetail, nowOf, together, undoBody, type ProposalField } from "./proposalModel";
import type { EventActions } from "./listing/Events";
import { DetailRead, ProposalDone, ProposalFrame, useCardStore, useDetailRead, type CardState } from "./proposalCards";

/** What a card reads and writes. Without it the conversation shows no cards. */
export type ProposalDesk = {
  rows: DeskListing[];
  states: StateOption[];
  save: (id: string, body: ListingPatch) => Promise<void>;
  /** Reads the detail of a listing into the rows. */
  read: (id: string) => Promise<void>;
  /** The writes of one listing's viewings and deadlines. */
  events: (listingId: string) => EventActions;
  /** The viewing checklist of one listing: its read, and several changes at once. */
  checklist: (listingId: string) => {
    load: () => Promise<ChecklistItem[]>;
    batch: (body: ChecklistBatch) => Promise<{ items: ChecklistItem[]; added: string[] }>;
  };
};

export const DeskProposals = createContext<ProposalDesk | null>(null);

/** A box the user set, and what the listing held then. A later change of the listing takes the choice back. */
type Choice = { checked: boolean; seen: string };

export type ProposalCard = CardState & {
  proposal: ListingProposal;
  choices: Record<string, Choice>;
  count: number;
};

type Apply = { id: string; body: ListingPatch; back: ListingPatch | null; count: number; save: ProposalDesk["save"] };

/** The cards of one conversation and their state. */
export function useProposalCards() {
  const store = useCardStore<ProposalCard>();
  // What each card would send now, so that a toast's Retry follows the boxes.
  const latest = useRef(new Map<string, Apply>());

  function apply(sent: Apply) {
    const { id, body, back, count, save } = sent;
    const card = store.cards.find((item) => item.proposal.id === id);
    if (!card || count === 0) return;
    const { listingId } = card.proposal;
    store.run(
      id,
      async () => {
        await save(listingId, body);
        return { keep: { count }, undo: back ? () => save(listingId, back) : undefined };
      },
      () => apply(latest.current.get(id) ?? sent),
    );
  }

  return {
    cards: store.cards,
    add: (at: number, proposals: ListingProposal[]) =>
      store.add(
        at,
        proposals.map((proposal): ProposalCard => ({ proposal, at, choices: {}, phase: "open", count: 0, error: null })),
      ),
    choose: (id: string, choices: Record<string, Choice>) =>
      store.change((current) =>
        current.map((card) => (card.proposal.id === id ? { ...card, choices: { ...card.choices, ...choices } } : card)),
      ),
    dismiss: store.dismiss,
    offer: (request: Apply) => void latest.current.set(request.id, request),
    apply,
    clear: store.clear,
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
  agreedPriceEur: "decide.agreedPrice",
  agreedOn: "decide.agreedOn",
  renovationEur: "renovation.budget",
  heatingInCondoFee: "calc.heatingInFee",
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
  if (field === "agreedPriceEur" && rental) return t("decide.agreedRent");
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
    case "agreedPriceEur":
    case "counterEur":
    case "priceEur":
    case "renovationEur":
    case "condoFeeEur":
      return amount(value as number);
    case "offerMadeOn":
    case "agreedOn":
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
    case "heatingInCondoFee":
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
  const { proposal, phase } = card;
  const row = desk?.rows.find((item) => item.id === proposal.listingId);
  const waiting = phase === "open" && row != null && row.descriptionFindings == null && needsDetail(proposal);

  const read = useDetailRead(waiting, proposal.listingId, desk?.read);

  if (!desk) return null;
  const title = row?.listing.title ?? proposal.title;

  if (phase !== "open" && phase !== "saving") {
    const what = phase === "saved" ? plural(card.count, "proposal.saved.one", "proposal.saved.other") : t(`proposal.${phase}`);
    return <ProposalDone title={title} what={what} />;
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
    <ProposalFrame
      titleId={titleId}
      title={t("proposal.title", { title })}
      error={card.error}
      busy={busy}
      apply={row ? { disabled: waiting || chosen.length === 0, run: () => request && cards.apply(request) } : null}
      onDismiss={() => cards.dismiss(proposal.id)}
    >
      {!row ? <p>{t("proposal.gone")}</p> : null}
      {waiting ? <DetailRead read={read} /> : null}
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
    </ProposalFrame>
  );
}
