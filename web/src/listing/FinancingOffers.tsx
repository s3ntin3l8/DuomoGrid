import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DeskListing, FinancingOffer, FinancingOfferInput } from "../api";
import { eur, num, parseNumber, plain, when, withPercent } from "../format";
import { failure, say, t, type Message } from "../i18n";
import { FieldsSkeleton } from "../Skeleton";
import { rateText } from "../TrialControls";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Field } from "../ui/Field";
import { Tag } from "../ui/Tag";
import { useSaveToast } from "../ui/Toast";
import "./offers.css";

export type OfferActions = {
  add: (body: FinancingOfferInput) => Promise<void>;
  save: (offerId: string, body: FinancingOfferInput) => Promise<void>;
  remove: (offerId: string) => Promise<void>;
};

/** The bank's own monthly figure, or the annuity the server worked out. */
const monthlyOf = (offer: FinancingOffer) => offer.monthlyEur ?? offer.computedMonthlyEur;
const percentText = (value: number) => withPercent(num(value, Number.isInteger(value) ? 0 : 2));

type Props = {
  row: DeskListing;
  actions?: OfferActions;
  /** Puts an offer's terms into the calculator. Without it there is no calculator on the page to try them on. */
  onTry?: (offer: FinancingOffer) => void;
};

/** The banks' offers for this home. Kept beside the analysis, which reads none of them. */
export function FinancingOffers({ row, actions, onTry }: Props) {
  const offers = row.financingOffers;
  /** `"new"`, the id of the offer being changed, or nothing. */
  const [editing, setEditing] = useState<string | null>(null);
  /** The offer asked about. It outlives its row, so the dialog can leave after the row has gone. */
  const [asked, setAsked] = useState<{ id: string; lender: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const toast = useSaveToast();
  // The keyboard does not stay on a form that is gone.
  useEffect(() => {
    if (wasEditing.current && editing == null) add.current?.focus();
    wasEditing.current = editing != null;
  }, [editing]);

  const cheapest = offers && offers.length > 1 ? Math.min(...offers.map(monthlyOf)) : null;
  const edited = offers?.find((offer) => offer.id === editing) ?? null;

  function remove(id: string) {
    setRemoving(true);
    void actions!
      .remove(id)
      .then(() => {
        setEditing((current) => (current === id ? null : current));
        toast.done({ key: "offers.deleted" });
      })
      .catch(() => toast.failed({ retry: () => remove(id) }))
      .finally(() => {
        setRemoving(false);
        setAsking(false);
      });
  }

  return (
    <section className="block offers">
      <h3>{t("offers.title")}</h3>
      {offers == null ? <FieldsSkeleton rows={1} /> : null}
      {offers?.length === 0 ? <p className="note">{t("offers.none")}</p> : null}
      {offers?.length ? (
        <div className="offers-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("offers.lender")}</th>
                <th scope="col">{t("offers.loan")}</th>
                <th scope="col">{t("offers.rate")}</th>
                <th scope="col">{t("offers.fixedYears")}</th>
                <th scope="col">{t("offers.repayment")}</th>
                <th scope="col">{t("offers.monthly")}</th>
                <th scope="col">{t("offers.validUntil")}</th>
              </tr>
            </thead>
            {offers.map((offer) => (
              <tbody key={offer.id} className={monthlyOf(offer) === cheapest ? "offers-cheapest" : undefined}>
                <tr>
                  <th scope="row">{offer.lender}</th>
                  <td data-label={t("offers.loan")}>{eur(offer.loanEur)}</td>
                  <td data-label={t("offers.rate")}>{rateText(offer.interestPercent)}</td>
                  <td data-label={t("offers.fixedYears")}>{t("offers.years", { years: offer.fixedYears })}</td>
                  <td data-label={t("offers.repayment")}>{percentText(offer.repaymentPercent)}</td>
                  <td data-label={t("offers.monthly")}>
                    <strong>{eur(monthlyOf(offer))}</strong>
                    {offer.monthlyEur == null ? <span className="offers-mark">{t("offers.calculated")}</span> : null}
                    {monthlyOf(offer) === cheapest ? <Tag tone="good">{t("offers.cheapest")}</Tag> : null}
                  </td>
                  <td data-label={t("offers.validUntil")}>{offer.validUntil ? when(`${offer.validUntil}T12:00:00Z`) : "—"}</td>
                </tr>
                <tr>
                  <td colSpan={7} className="offers-more">
                    {offer.note ? <p className="note">{offer.note}</p> : null}
                    <div className="row-actions">
                      {onTry && offer.repaymentPercent > 0 ? (
                        <Button variant="quiet" aria-label={t("offers.tryOf", { lender: offer.lender })} onClick={() => onTry(offer)}>
                          {t("offers.try")}
                        </Button>
                      ) : null}
                      {actions ? (
                        <>
                          <Button variant="quiet" aria-label={t("offers.editOf", { lender: offer.lender })} onClick={() => setEditing(offer.id)}>
                            {t("offers.edit")}
                          </Button>
                          <Button
                            variant="quiet"
                            aria-label={t("offers.deleteOf", { lender: offer.lender })}
                            onClick={(clicked) => {
                              // A click does not focus a button in every browser, and the dialog gives the focus back to what had it.
                              clicked.currentTarget.focus();
                              setAsked({ id: offer.id, lender: offer.lender });
                              setAsking(true);
                            }}
                          >
                            {t("offers.delete")}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              </tbody>
            ))}
          </table>
        </div>
      ) : null}
      {actions && offers && editing != null ? (
        <OfferForm
          key={editing}
          offer={edited}
          onCancel={() => setEditing(null)}
          onSubmit={async (body) => {
            await (edited ? actions.save(edited.id, body) : actions.add(body));
            setEditing(null);
          }}
        />
      ) : null}
      {actions && offers && editing == null ? (
        <button ref={add} type="button" className="ui-button ui-button-quiet offers-add" onClick={() => setEditing("new")}>
          {t("offers.add")}
        </button>
      ) : null}
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={t("offers.deleteConfirm", { lender: asked?.lender ?? "" })}
        description={t("offers.deleteNote")}
        actions={
          <>
            <Button variant="quiet" disabled={removing} onClick={() => setAsking(false)}>
              {t("offers.keep")}
            </Button>
            <Button variant="danger" disabled={removing} aria-busy={removing || undefined} onClick={() => asked && remove(asked.id)}>
              {t("offers.delete")}
            </Button>
          </>
        }
      />
    </section>
  );
}

type Draft = Record<keyof FinancingOfferInput, string>;

const draftOf = (offer: FinancingOffer | null): Draft => ({
  lender: offer?.lender ?? "",
  loanEur: offer ? plain(offer.loanEur) : "",
  interestPercent: offer ? plain(offer.interestPercent) : "",
  fixedYears: offer ? plain(offer.fixedYears) : "",
  repaymentPercent: offer ? plain(offer.repaymentPercent) : "",
  monthlyEur: offer?.monthlyEur != null ? plain(offer.monthlyEur) : "",
  validUntil: offer?.validUntil ?? "",
  note: offer?.note ?? "",
});

type Problems = Partial<Record<keyof FinancingOfferInput, Message>>;

/** The request body for what the form holds, or what is wrong with which field. The limits are the server's. */
function read(draft: Draft): { body: FinancingOfferInput } | { problems: Problems } {
  const problems: Problems = {};
  const number = (key: "loanEur" | "interestPercent" | "fixedYears" | "repaymentPercent" | "monthlyEur", fits: (value: number) => boolean, problem: Message) => {
    const value = parseNumber(draft[key]);
    if (value == null || !fits(value)) problems[key] = problem;
    return value ?? 0;
  };
  const amount: Message = { key: "offers.badAmount" };
  const percent: Message = { key: "offers.badPercent" };
  const percentFits = (value: number) => value >= 0 && value <= 20;
  const lender = draft.lender.trim();
  if (!lender) problems.lender = { key: "offers.needLender" };
  const body: FinancingOfferInput = {
    lender,
    loanEur: number("loanEur", (value) => value > 0, amount),
    interestPercent: number("interestPercent", percentFits, percent),
    fixedYears: number("fixedYears", (value) => Number.isInteger(value) && value >= 1 && value <= 40, { key: "offers.badYears" }),
    repaymentPercent: number("repaymentPercent", percentFits, percent),
    // Left empty is not stated, never 0.
    monthlyEur: draft.monthlyEur.trim() ? number("monthlyEur", (value) => value > 0, amount) : null,
    validUntil: draft.validUntil || null,
    note: draft.note.trim() || null,
  };
  return Object.keys(problems).length ? { problems } : { body };
}

function OfferForm({ offer, onSubmit, onCancel }: { offer: FinancingOffer | null; onSubmit: (body: FinancingOfferInput) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState(() => draftOf(offer));
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();

  const field = (key: keyof Draft) => ({
    value: draft[key],
    error: problems[key] ? say(problems[key]) : null,
    onChange: (changed: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: changed.target.value })),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A half-typed date reads as empty, which would drop the one that is stored.
    const partial = [...event.currentTarget.querySelectorAll("input")].some((input) => input.validity.badInput);
    const result = read(draft);
    const found: Problems = { ...("problems" in result ? result.problems : {}), ...(partial ? { validUntil: { key: "offers.badDate" } as const } : {}) };
    setProblems(found);
    setError(null);
    if (!("body" in result) || partial) return;
    setBusy(true);
    void onSubmit(result.body)
      .then(() => toast.saved())
      .catch((reason: unknown) => {
        setError(failure(reason, "toast.failed"));
        toast.failed();
      })
      .finally(() => setBusy(false));
  }

  return (
    <form className="offers-form" noValidate onSubmit={submit} onKeyDown={(event) => event.key === "Escape" && onCancel()}>
      <h4>{offer ? t("offers.editTitle") : t("offers.addTitle")}</h4>
      <Field label={t("offers.lender")} maxLength={80} autoFocus {...field("lender")} />
      <Field label={t("offers.loanField")} inputMode="decimal" {...field("loanEur")} />
      <Field label={t("offers.rateField")} inputMode="decimal" {...field("interestPercent")} />
      <Field label={t("offers.fixedYearsField")} inputMode="numeric" {...field("fixedYears")} />
      <Field label={t("offers.repaymentField")} inputMode="decimal" {...field("repaymentPercent")} />
      <Field label={t("offers.monthlyField")} hint={t("offers.monthlyHint")} inputMode="decimal" {...field("monthlyEur")} />
      <Field label={t("offers.validUntil")} type="date" {...field("validUntil")} />
      <label className="ui-field offers-wide">
        <span className="ui-field-label">{t("offers.note")}</span>
        <textarea className="ui-field-input" maxLength={500} value={draft.note} onChange={field("note").onChange} />
      </label>
      {error ? (
        <p className="error offers-wide" role="alert">
          {say(error)}
        </p>
      ) : null}
      <div className="row-actions offers-wide">
        <Button type="submit" disabled={busy} aria-busy={busy || undefined}>
          {t("offers.save")}
        </Button>
        <Button variant="quiet" disabled={busy} onClick={onCancel}>
          {t("offers.cancel")}
        </Button>
      </div>
    </form>
  );
}
