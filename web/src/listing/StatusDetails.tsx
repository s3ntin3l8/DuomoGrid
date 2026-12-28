import { useId, useRef, useState, type ReactNode } from "react";
import type { Assumptions, DeskListing, ListingPatch } from "../api";
import { eur, num, parseNumber, withPercent } from "../format";
import { loadLanguage, t } from "../i18n";
import { Chip } from "../ui/Chip";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { useSaveToast } from "../ui/Toast";
import { useAutoSave } from "../ui/useAutoSave";
import { monthlyAtPrice } from "../whatIf";

type Patch = (body: ListingPatch) => Promise<unknown>;
type Answer = NonNullable<NonNullable<DeskListing["offer"]>["answer"]>;

const ANSWERS: Answer[] = ["waiting", "countered", "accepted", "declined"];
const REASONS = ["price", "condition", "location", "gone", "other"] as const;

/** Whole euros, with or without the separators of either language. "" clears; undefined is not an amount. */
export function readAmount(text: string): number | null | undefined {
  const value = parseNumber(text, { whole: true });
  if (value == null) return value;
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/**
 * A field that saves on leaving it. What was typed stays until the server has it, so a failed save
 * keeps the input. `stored` is the value the desk holds now.
 */
export function useDraft<T>(stored: T, parse: (text: string) => T | undefined, save: (next: T) => Promise<unknown>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<"failed" | "invalid" | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef<string | null>(null);
  const toast = useSaveToast();

  async function send(text: string, next: T, previous: T) {
    sending.current = text;
    setSaving(true);
    try {
      await save(next);
      setDraft((current) => (current === text ? null : current));
      setError(null);
      toast.saved({ undo: () => void send("", previous, next) });
    } catch {
      setError("failed");
      toast.failed({ retry: () => void send(text, next, previous) });
    } finally {
      if (sending.current === text) {
        sending.current = null;
        setSaving(false);
      }
    }
  }

  return {
    draft,
    error,
    saving,
    change(text: string) {
      setDraft(text);
      setError(null);
    },
    commit() {
      if (draft == null || sending.current === draft) return;
      const next = parse(draft);
      if (next === undefined) return setError("invalid");
      if (next === stored) {
        setDraft(null);
        return setError(null);
      }
      void send(draft, next, stored);
    },
    /** Saves a value the field offered and nobody typed, with the same toast and error as a typed one. */
    offer(next: NonNullable<T>) {
      setDraft(String(next));
      void send(String(next), next, stored);
    },
    clear() {
      setDraft(null);
      setError(null);
    },
  };
}

function errorText(error: "failed" | "invalid" | null): string | null {
  if (error === "failed") return t("toast.failed");
  return error === "invalid" ? t("decide.amountInvalid") : null;
}

/** The choices of one value, as buttons that can be pressed again to take the choice back. */
function Choices<T extends string>({
  label,
  options,
  value,
  text,
  onChange,
  className,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  text: (option: T) => ReactNode;
  onChange: (next: T | null) => void;
  className: string;
}) {
  const id = useId();
  return (
    <div className="lp-choice">
      <span className="lp-choice-label" id={id}>
        {label}
      </span>
      <div className={className} role="group" aria-labelledby={id}>
        {options.map((option) => (
          <Chip key={option} pressed={value === option} onPressedChange={(pressed) => onChange(pressed ? option : null)}>
            {text(option)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/**
 * "€1,557 a month, €93 under your limit" for a price, or null when the loan cannot be worked out. A multi-family house
 * with rents is checked with the owner's share, and the line says so.
 */
function monthly(row: DeskListing, priceEur: number, assumptions: Assumptions | null) {
  const found = assumptions ? monthlyAtPrice(row, priceEur, assumptions) : null;
  if (!found) return null;
  const budget = assumptions!.monthlyBudgetEur;
  let limit: string | null = null;
  const share = found.ownShareEur;
  // Before the detail response the share at this price is unknown, and the whole building's cost must not stand in for it.
  const shareUnknown = !row.analysisInputs && row.analysis.monthlyRentEur != null;
  if (budget != null && share != null) {
    const amount = { share: eur(share), amount: eur(Math.abs(budget - share)), limit: eur(budget) };
    limit = t(share > budget ? "decide.shareOverLimit" : "decide.shareUnderLimit", amount);
  } else if (budget != null && !shareUnknown) {
    const amount = { amount: eur(Math.abs(budget - found.eur)), limit: eur(budget) };
    if (found.eur > budget) limit = t("decide.overLimit", amount);
    // A part of the cost that is under the limit says nothing about the whole.
    else if (found.complete) limit = t("decide.underLimit", amount);
  }
  return { amount: eur(found.eur), known: found.complete ? null : t("detail.knownSoFar"), limit };
}

/** Typed text whose field went away with a change of status, to save or to drop. */
function Unsaved({ label, field, multiline, type }: { label: string; field: ReturnType<typeof useDraft<unknown>>; multiline?: boolean; type?: string }) {
  const id = useId();
  // A save under way says nothing yet. It comes back here if it fails.
  if (field.draft == null || field.saving) return null;
  const input = { id, className: "ui-field-input", value: field.draft, "aria-describedby": `${id}-hint` };
  const change = (event: { target: { value: string } }) => field.change(event.target.value);
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? <textarea {...input} onChange={change} /> : <input {...input} type={type} onChange={change} />}
      <p className={field.error ? "ui-field-error" : "ui-field-hint"} id={`${id}-hint`} role="status">
        {field.error === "invalid" ? t("decide.unsavedInvalid") : t("decide.unsaved")}
      </p>
      <div className="row-actions">
        <Button variant="quiet" aria-label={t("decide.saveNamed", { name: label })} onClick={field.commit}>
          {t("comments.save")}
        </Button>
        <Button variant="quiet" aria-label={t("decide.discardNamed", { name: label })} onClick={field.clear}>
          {t("comments.discard")}
        </Button>
      </div>
    </div>
  );
}

function Offer({ shown, row, assumptions, onPatch }: { shown: boolean; row: DeskListing; assumptions: Assumptions | null; onPatch: Patch }) {
  const offer = row.offer;
  const asking = row.listing.priceEur;
  const amount = useDraft(offer?.eur ?? null, readAmount, (offerEur) => onPatch({ offerEur }));
  const madeOn = useDraft(offer?.madeOn ?? null, (text) => text || null, (offerMadeOn) => onPatch({ offerMadeOn }));
  const counter = useDraft(offer?.counterEur ?? null, readAmount, (counterEur) =>
    // The answer goes along while the server does not have it yet: it refuses a counter-offer without one.
    onPatch(counterEur != null && offer?.answer !== "countered" ? { counterEur, offerAnswer: "countered" } : { counterEur }),
  );
  const answer = useAutoSave<{ answer: Answer | null; counterEur: number | null }>({
    value: { answer: offer?.answer ?? null, counterEur: offer?.counterEur ?? null },
    isEqual: (left, right) => left.answer === right.answer && left.counterEur === right.counterEur,
    save: async (next) =>
      void (await onPatch(
        next.answer === "countered" && next.counterEur == null
          ? { offerAnswer: next.answer }
          : { offerAnswer: next.answer, counterEur: next.counterEur },
      )),
  });

  const typed = amount.draft == null ? undefined : readAmount(amount.draft);
  const offered = typed === undefined ? (offer?.eur ?? null) : typed;
  const atOffer = offered == null ? null : monthly(row, offered, assumptions);
  const against =
    offered == null || asking == null || asking <= 0
      ? null
      : offered === asking
        ? t("decide.atAsking")
        : t(offered < asking ? "decide.underAsking" : "decide.overAsking", {
            // The German sentence sets the sign apart in either number style.
            percent: withPercent(num((Math.abs(asking - offered) / asking) * 100, 1), loadLanguage() === "de"),
          });

  const typedCounter = counter.draft == null ? undefined : readAmount(counter.draft);
  const countered = typedCounter === undefined ? (offer?.counterEur ?? null) : typedCounter;
  const atCounter = countered == null ? null : monthly(row, countered, assumptions);
  const counterHint =
    countered == null
      ? null
      : [
          offered == null || countered === offered
            ? null
            : t(countered > offered ? "decide.aboveOffer" : "decide.belowOffer", { amount: eur(Math.abs(countered - offered)) }),
          atCounter ? [t(atCounter.known ? "row.knownSoFar" : "row.month", { amount: atCounter.amount }), atCounter.limit].filter(Boolean).join(", ") : null,
        ]
          .filter(Boolean)
          .join(" · ");

  const counterShown = shown && answer.value.answer === "countered";
  const left = [
    shown ? null : <Unsaved key="amount" label={t("decide.yourOffer")} field={amount} />,
    shown ? null : <Unsaved key="madeOn" label={t("decide.madeOn")} field={madeOn} type="date" />,
    counterShown ? null : <Unsaved key="counter" label={t("decide.counter")} field={counter} />,
  ];
  if (!shown) return <>{left}</>;

  return (
    <div className="lp-details">
      <div className="lp-pair">
        <Field
          label={t("decide.yourOffer")}
          inputMode="numeric"
          value={amount.draft ?? (offer?.eur != null ? eur(offer.eur) : "")}
          onChange={(event) => amount.change(event.target.value)}
          onBlur={amount.commit}
          onKeyDown={(event) => event.key === "Enter" && amount.commit()}
          hint={against}
          error={errorText(amount.error)}
        />
        <Field
          label={t("decide.madeOn")}
          type="date"
          value={madeOn.draft ?? offer?.madeOn ?? ""}
          onChange={(event) => madeOn.change(event.target.value)}
          onBlur={madeOn.commit}
          error={errorText(madeOn.error)}
        />
      </div>
      {atOffer ? (
        <p className="lp-at-offer">
          <span>{t("decide.atOffer")}</span>
          <strong>{atOffer.amount}</strong> <span>{[atOffer.known, atOffer.limit].filter(Boolean).join(" · ")}</span>
        </p>
      ) : null}
      <Choices
        label={t("decide.answer")}
        className="lp-answers"
        options={ANSWERS}
        value={answer.value.answer}
        text={(option) => t(`decide.answer.${option}`)}
        onChange={(next) => {
          if (next !== "countered") counter.clear();
          answer.change({ answer: next, counterEur: next === "countered" ? answer.value.counterEur : null });
        }}
      />
      {counterShown ? (
        <Field
          label={t("decide.counter")}
          inputMode="numeric"
          value={counter.draft ?? (offer?.counterEur != null ? eur(offer.counterEur) : "")}
          onChange={(event) => counter.change(event.target.value)}
          onBlur={counter.commit}
          onKeyDown={(event) => event.key === "Enter" && counter.commit()}
          hint={counterHint}
          error={errorText(counter.error)}
        />
      ) : null}
      {offer?.eur != null ? (
        <p className="meta lp-shown">
          {t("decide.shownAs", {
            text: [t("row.offer", { amount: eur(offer.eur) }), offer.answer ? t(`row.answer.${offer.answer}`) : null]
              .filter(Boolean)
              .join(", "),
          })}
        </p>
      ) : null}
      {left}
    </div>
  );
}

/** What was agreed on for a home bought or rented. An accepted offer is suggested as the price, and saved only when asked. */
function Won({ shown, row, onPatch }: { shown: boolean; row: DeskListing; onPatch: Patch }) {
  const rental = row.listing.offer === "rent";
  const price = useDraft(row.agreedPriceEur, readAmount, (agreedPriceEur) => onPatch({ agreedPriceEur }));
  const date = useDraft(row.agreedOn, (text) => text || null, (agreedOn) => onPatch({ agreedOn }));
  const label = t(rental ? "decide.agreedRent" : "decide.agreedPrice");
  if (!shown) {
    return (
      <>
        <Unsaved label={label} field={price} />
        <Unsaved label={t("decide.agreedOn")} field={date} type="date" />
      </>
    );
  }
  const suggested = row.offer?.answer === "accepted" ? (row.offer.counterEur ?? row.offer.eur) : null;
  const suggestion = row.agreedPriceEur == null && price.draft == null ? suggested : null;
  const saveSuggestion = () => {
    if (suggestion == null) price.commit();
    else price.offer(suggestion);
  };
  return (
    <div className="lp-details">
      <div className="lp-pair">
        <Field
          label={label}
          inputMode="numeric"
          value={price.draft ?? (row.agreedPriceEur != null ? eur(row.agreedPriceEur) : suggestion != null ? eur(suggestion) : "")}
          onChange={(event) => price.change(event.target.value)}
          onBlur={price.commit}
          onKeyDown={(event) => event.key === "Enter" && saveSuggestion()}
          hint={suggestion != null ? t("decide.fromOffer") : null}
          error={errorText(price.error)}
        />
        <Field
          label={t("decide.agreedOn")}
          type="date"
          value={date.draft ?? row.agreedOn ?? ""}
          onChange={(event) => date.change(event.target.value)}
          onBlur={date.commit}
          error={errorText(date.error)}
        />
      </div>
      {suggestion != null ? (
        <div className="row-actions">
          <Button variant="quiet" onClick={saveSuggestion}>
            {t("decide.saveSuggestion", { amount: eur(suggestion) })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const NOTES_MAX = 4000;

function Pass({ shown, row, notes, onPatch }: { shown: boolean; row: DeskListing; notes: string; onPatch: Patch }) {
  const reason = useAutoSave({
    value: row.passReason,
    save: async (passReason) => void (await onPatch({ passReason })),
  });
  // The box only adds to the listing's notes, so it starts empty and empties once the line is there.
  const note = useDraft(
    notes,
    (text) => {
      if (!text.trim()) return notes;
      const next = [notes.trimEnd(), text.trim()].filter(Boolean).join("\n");
      return next.length > NOTES_MAX ? undefined : next;
    },
    (next) => onPatch({ notes: next }),
  );
  const id = useId();
  if (!shown) return <Unsaved label={t("decide.note")} field={note} multiline />;
  return (
    <div className="lp-details">
      <Choices
        label={t("decide.why")}
        className="lp-reasons"
        options={REASONS}
        value={reason.value}
        text={(option) => t(`decide.reason.${option}`)}
        onChange={reason.change}
      />
      <div className="ui-field">
        <label className="ui-field-label" htmlFor={id}>
          {t("decide.note")}
        </label>
        <textarea
          id={id}
          className="ui-field-input"
          value={note.draft ?? ""}
          readOnly={note.saving}
          aria-invalid={note.error ? true : undefined}
          aria-describedby={`${id}-hint`}
          onChange={(event) => note.change(event.target.value)}
          onBlur={note.commit}
        />
        <p className={note.error ? "ui-field-error" : "ui-field-hint"} id={`${id}-hint`}>
          {note.error === "failed" ? t("toast.failed") : note.error === "invalid" ? t("decide.notesFull") : t("decide.noteHint")}
        </p>
      </div>
    </div>
  );
}

/** What opens under the status buttons: the visit's pointer, the offer, what was agreed, or the reason for passing. */
export function StatusDetails({
  row,
  notes,
  assumptions,
  onPatch,
  onVisit,
}: {
  row: DeskListing;
  /** The listing's notes as the page shows them, which a pass note is added to. */
  notes: string;
  assumptions: Assumptions | null;
  onPatch: Patch;
  /** Opens the viewings. Without it, there is no such section to point to. */
  onVisit?: () => void;
}) {
  // The offer, the agreed figures and the pass note stay mounted whatever the status, so another device changing it drops no typed text.
  return (
    <>
      {row.status === "visit" && onVisit ? (
        <p className="meta lp-visit">
          {t("decide.visitHint")}{" "}
          <button type="button" className="quiet" onClick={onVisit}>
            {t("decide.visitOpen")}
          </button>
        </p>
      ) : null}
      {row.listing.offer === "buy" ? <Offer shown={row.status === "offer"} row={row} assumptions={assumptions} onPatch={onPatch} /> : null}
      <Won shown={row.status === "won"} row={row} onPatch={onPatch} />
      <Pass shown={row.status === "pass"} row={row} notes={notes} onPatch={onPatch} />
    </>
  );
}
