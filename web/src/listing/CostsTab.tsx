import { useRef, useState, type ReactNode } from "react";
import type { ListingInput } from "../../../src/domain/types";
import type { Assumptions, DeskListing, FinancingOffer, ListingPatch, Provenance } from "../api";
import { eur, num } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { LimitBar } from "../ui/LimitBar";
import { Tag } from "../ui/Tag";
import { useSaveToast } from "../ui/Toast";
import { EQUITY_STEP, rateText, TrialControls } from "../TrialControls";
import { termYearsToRepayment, trialAssumptions, tryNumbers, type Trial } from "../whatIf";
import { Chip } from "../ui/Chip";
import { loanParts, secondLoanName } from "./secondLoan";
import { Costs } from "./Costs";
import { FinancingOffers, type OfferActions } from "./FinancingOffers";
import { HeatingInFee } from "./HeatingInFee";
import { MultiCosts, PlotCosts, RentCosts } from "./KindCosts";
import { Line, listingKind, money, reserveText } from "./parts";
import { Renovation } from "./Renovation";
import { homeRunning } from "./running";
import "./calc.css";

type Props = {
  row: DeskListing;
  /** The saved assumptions. Without them the figures are the server's and nothing can be tried. */
  assumptions: Assumptions | null;
  trial: Trial | null;
  onTrial: (trial: Trial | null) => void;
  /** Saves new assumptions. False when the list could not be read again afterwards. */
  onKeep?: (next: Assumptions) => Promise<boolean>;
  /** Saves the renovation budget, a plot's planned living area and a house's units. Without it there are no fields. */
  onPatch?: (body: ListingPatch) => Promise<unknown> | void;
  /** Writes the banks' offers. Without it they are only shown. */
  offers?: OfferActions;
};

/**
 * The Costs tab. A purchase of a home has the calculator; rentals, plots and multi-family houses have their own
 * blocks. Until the detail response is there, a purchase shows the plain tables: the list's row lacks the facts read
 * from the description, so it cannot say which running costs there are.
 */
export function CostsTab(props: Props) {
  const kind = listingKind(props.row.listing);
  if (kind === "rent") return <RentCosts row={props.row} budget={props.assumptions?.monthlyBudgetEur ?? null} />;
  const inputs = props.row.analysisInputs;
  let costs: ReactNode;
  if (kind === "plot") costs = <PlotCosts row={props.row} assumptions={props.assumptions} onPatch={props.onPatch} />;
  else if (kind === "multi") costs = <MultiCosts row={props.row} budget={props.assumptions?.monthlyBudgetEur ?? null} secondLabel={props.assumptions?.secondLoanLabel} onPatch={props.onPatch} />;
  else costs = inputs ? <Calculator {...props} facts={inputs.listing} /> : <Costs row={props.row} />;
  // The calculator holds the offers itself, right under its financing figures.
  const calculator = kind === "home" && inputs != null;
  return (
    <div className="calc-tab">
      {costs}
      {/* The two keys differ: with the same one, React leaves a section behind when the calculator takes over. */}
      {calculator ? null : <FinancingOffers key={`offers-${props.row.id}`} row={props.row} actions={props.offers} />}
      {props.onPatch ? <Renovation key={`renovation-${props.row.id}`} row={props.row} onPatch={props.onPatch} /> : null}
    </div>
  );
}

function Label({ text, note }: { text: string; note?: string | null }) {
  return (
    <>
      {text}
      {note ? <span className="calc-note"> {note}</span> : null}
    </>
  );
}

function source(provenance: Provenance | undefined): string | null {
  return provenance ? t(`calc.source.${provenance.source}`) : null;
}

const percent = (value: number | null | undefined, digits: number) => (value == null ? null : `${num(value, digits)}%`);
const notes = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");
const years = (value: number) => num(value, Number.isInteger(value) ? 0 : 1);

function Calculator({ row, facts, assumptions, trial, onTrial, onKeep, onPatch, offers }: Props & { facts: ListingInput }) {
  // The server's own figures until something is tried.
  const tried = trial && assumptions ? tryNumbers(row, assumptions, trial) : null;
  const analysis = tried ?? row.analysis;
  const trying = tried != null;

  const budget = assumptions?.monthlyBudgetEur ?? null;
  const { lines: running, groundUnknown } = homeRunning(row, facts, analysis);
  const known = running.flatMap((part) => (part.value == null ? [] : [part.value]));
  const runningSum = known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  const runningComplete = running.every((part) => part.included || part.value != null);

  const monthly = analysis.monthlyTotal ?? analysis.monthlyPartial;
  const complete = analysis.monthlyTotal != null && !groundUnknown;
  const over = budget != null && monthly != null && monthly > budget;
  // A part of the cost that is under the limit says nothing about the whole.
  const under = budget != null && monthly != null && !over && complete;
  const base = row.listing.priceEur == null ? null : row.listing.priceEur + (analysis.parkingEur ?? 0);
  const loanToValue = base && analysis.loanEur != null ? (analysis.loanEur / base) * 100 : null;
  const buyingShare = base && analysis.extraEur != null ? (analysis.extraEur / base) * 100 : null;
  const stateNote =
    analysis.stateSource === "postal" ? t("calc.fromPostalCode") : analysis.stateSource === "default" ? t("calc.defaultState") : null;
  const stillOwed =
    analysis.remainingDebtEur == null ? null : t("detail.stillOwed", { years: years(analysis.fixedYears!) });

  // Equity is what the offer's loan leaves of the cash to close. The offer is one loan, so a second one is left out.
  const cashToClose = row.analysis.cashToCloseEur;
  const tryOffer =
    assumptions == null || cashToClose == null
      ? undefined
      : (offer: FinancingOffer) =>
          onTrial({
            ...trial,
            equityEur: Math.max(0, cashToClose - offer.loanEur),
            interestPercent: offer.interestPercent,
            repaymentPercent: offer.repaymentPercent,
            ...((assumptions.secondLoanEur ?? 0) > 0 ? { secondLoanOff: true } : {}),
          });

  return (
    <div className="calc">
      <div className="calc-band">
        {trying ? <Tag className="calc-trying">{t("calc.trying")}</Tag> : null}
        <dl>
          <div>
            <dt>{analysis.worksEur != null ? t("renovation.priceWith") : t("calc.priceWithCosts")}</dt>
            <dd>{money(analysis.cashToCloseEur)}</dd>
            {analysis.reserveAfterPurchaseEur != null ? <dd className="calc-sub">{reserveText(analysis)}</dd> : null}
          </div>
          <div>
            <dt>{t("detail.loan")}</dt>
            <dd>{money(analysis.loanEur)}</dd>
          </div>
          <div>
            <dt>{t("calc.allIn")}</dt>
            <dd>{money(monthly)}</dd>
            {monthly != null && !complete ? <dd className="calc-sub">{t("detail.knownSoFar")}</dd> : null}
          </div>
          <div>
            <dt>{over ? t("calc.overLimit") : under ? t("calc.underLimit") : t("calc.againstLimit")}</dt>
            <dd>{over || under ? eur(Math.abs(budget! - monthly!)) : budget == null ? t("calc.noLimit") : t("calc.open")}</dd>
            {budget != null ? <dd className="calc-sub">{t("listing.limit", { amount: eur(budget) })}</dd> : null}
          </div>
        </dl>
      </div>

      <div className="calc-blocks">
        <section className="block calc-buying">
          <h3>{t("calc.buying")}</h3>
          <p className="note">{t("calc.buyingNote")}</p>
          <dl>
            <Line
              label={<Label text={t("detail.transferTax")} note={notes(percent(analysis.transferTaxPercent, 1), analysis.stateName, stateNote)} />}
              value={money(analysis.transferTaxEur)}
            />
            <Line
              label={<Label text={t("detail.notary")} note={notes(percent(assumptions?.notaryPercent, 2), source(assumptions?.notaryProvenance))} />}
              value={money(analysis.notaryEur)}
            />
            <Line
              label={<Label text={t("detail.landRegister")} note={notes(percent(assumptions?.registerPercent, 2), source(assumptions?.registerProvenance))} />}
              value={money(analysis.registerEur)}
            />
            <Line
              label={
                <Label
                  text={t("detail.commission")}
                  note={notes(percent(analysis.commissionPercent, 2), analysis.commissionAssumed ? t("calc.assumed") : t("calc.stated"))}
                />
              }
              value={money(analysis.commissionEur)}
            />
            <Line
              label={<Label text={t("calc.buyingTotal")} note={buyingShare == null ? null : t("calc.ofPrice", { percent: num(buyingShare, 1) })} />}
              value={money(analysis.extraEur)}
              total
            />
            {analysis.parkingEur != null ? (
              <Line
                label={
                  <Label
                    text={t("detail.parking", { spaces: analysis.parkingSpaces ?? "", unit: eur(analysis.parkingUnitEur) })}
                    note={notes(analysis.parkingSpacesAssumed ? t("detail.parkingAssumed").trim() : null, t("calc.parkingNotCost"))}
                  />
                }
                value={money(analysis.parkingEur)}
              />
            ) : null}
            {analysis.worksEur != null ? (
              <Line label={<Label text={t("renovation.line")} note={t("renovation.noFees")} />} value={money(analysis.worksEur)} />
            ) : null}
          </dl>
        </section>

        <Financing row={row} assumptions={assumptions} trial={trial} onTrial={onTrial} onKeep={onKeep} trying={trying}>
          <dl>
            <Line
              label={<Label text={t("detail.loan")} note={loanToValue == null ? null : t("calc.ofPrice", { percent: num(loanToValue) })} />}
              value={money(analysis.loanEur)}
            />
            {loanParts(analysis, assumptions?.secondLoanLabel).map((part) => (
              <Line key={part.key} label={<Label text={part.label} note={part.note} />} value={t("detail.perMonth", { amount: eur(part.monthlyEur) })} />
            ))}
            {stillOwed ? <Line label={stillOwed} value={eur(analysis.remainingDebtEur)} /> : null}
            {analysis.debtFreeAfterYears != null ? (
              <Line label={t("detail.paidOffAfter")} value={t("detail.afterYears", { years: years(analysis.debtFreeAfterYears) })} />
            ) : null}
            <Line label={t("calc.loanPayment")} value={money(analysis.monthlyDebt)} total />
          </dl>
        </Financing>

        <section className="block calc-running">
          <h3>{t("calc.running")}</h3>
          <p className="note">{t("calc.runningNote")}</p>
          <dl>
            {running.map((part) => (
              <Line key={part.label} label={<Label text={part.label} note={part.note} />} value={part.included ? t("calc.inCondoFee") : money(part.value)} />
            ))}
            <Line label={runningComplete ? t("calc.runningTotal") : t("calc.runningKnown")} value={money(runningSum)} total />
          </dl>
          {onPatch ? <HeatingInFee key={row.id} row={row} onPatch={onPatch} /> : null}
          {row.analysis.grossYield != null ? <p className="note">{t("detail.grossYield", { yield: num(row.analysis.grossYield, 1) })}</p> : null}
        </section>
      </div>

      <FinancingOffers key={row.id} row={row} actions={offers} onTry={tryOffer} />

      <div className="calc-after">
        <section className="block">
          <h3>{t("calc.allIn")}</h3>
          <LimitBar
            first={{ label: t("calc.loanPayment"), value: analysis.monthlyDebt }}
            second={{ label: t("calc.limitRunning"), value: runningSum, partial: !runningComplete }}
            limit={budget}
          />
        </section>
        {analysis.refinanceMonthlyPlus1Eur != null || analysis.refinanceMonthlyPlus2Eur != null ? (
          <section className="block">
            <h3>{t("calc.afterFixed")}</h3>
            <dl>
              {analysis.refinanceMonthlyPlus1Eur != null ? (
                <Line label={t("detail.refinance1")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus1Eur) })} />
              ) : null}
              {analysis.refinanceMonthlyPlus2Eur != null ? (
                <Line label={t("detail.refinance2")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus2Eur) })} />
              ) : null}
            </dl>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** Block 2: the three controls, what they lead to, and what becomes of a trial. */
function Financing({
  row,
  assumptions,
  trial,
  onTrial,
  onKeep,
  trying,
  children,
}: Props & { trying: boolean; children: ReactNode }) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const keepButton = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const toast = useSaveToast();
  // Without a price and a state there is no loan to try anything on.
  const usable = assumptions != null && row.analysis.cashToCloseEur != null;
  const next = assumptions ? trialAssumptions(assumptions, trial ?? {}) : null;
  // The switch shows only where this listing borrows from the second loan. Trying less equity can make it borrow,
  // and a switch that is off stays in sight.
  const withSecondLoan = trial && assumptions ? (tryNumbers(row, assumptions, { ...trial, secondLoanOff: false }) ?? row.analysis) : row.analysis;
  const secondLoanSwitch = (assumptions?.secondLoanEur ?? 0) > 0 && (withSecondLoan.secondLoan != null || trial?.secondLoanOff === true);

  async function keep(figures: Assumptions, previous: Assumptions | null) {
    setSaving(true);
    try {
      const read = await onKeep!(figures);
      // The trial is over once the saved figures show. Undoing later leaves whatever is being tried by then.
      if (read && previous) onTrial(null);
      toast.saved(previous ? { undo: () => void keep(previous, null) } : {});
    } catch {
      toast.failed({ retry: () => void keep(figures, previous) });
    } finally {
      setSaving(false);
    }
  }

  let controls = row.analysis.cashToCloseEur == null ? <p className="note">{t("calc.unavailable")}</p> : null;
  if (usable && next) {
    const equity = trial?.equityEur ?? row.analysis.equityEur ?? 0;
    const interest = next.interestPercent;
    const repayment = trial?.repaymentPercent ?? termYearsToRepayment(assumptions.interestPercent, assumptions.termYears);
    const change = (part: Trial) => onTrial({ ...trial, ...part });
    controls = (
      <>
        <TrialControls
          equity={equity}
          equityText={eur(equity)}
          equityMax={Math.ceil(Math.max(row.analysis.cashToCloseEur!, row.analysis.equityEur ?? 0) / EQUITY_STEP) * EQUITY_STEP}
          interest={interest}
          savedInterest={assumptions.interestPercent}
          repayment={repayment}
          specialRepayment={next.specialRepaymentEurYear}
          onEquity={(equityEur) => change({ equityEur })}
          onInterest={(interestPercent) => change({ interestPercent })}
          onRepayment={(repaymentPercent) => change({ repaymentPercent })}
          onSpecialRepayment={(specialRepaymentEurYear) => change({ specialRepaymentEurYear })}
        />
        {secondLoanSwitch ? (
          <div>
            <Chip pressed={!trial?.secondLoanOff} onPressedChange={(on) => change({ secondLoanOff: !on })}>
              {t("calc.secondLoan", { name: secondLoanName(assumptions.secondLoanLabel) })}
            </Chip>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <section className="block calc-financing">
      <h3>{t("calc.financing")}</h3>
      <p className="note">{t("calc.financingNote")}</p>
      {controls}
      {children}
      {trying && next ? (
        <div className="calc-actions">
          <Button variant="quiet" disabled={saving} onClick={() => onTrial(null)}>
            {t("calc.reset")}
          </Button>
          {onKeep ? (
            <Button ref={keepButton} disabled={saving} aria-busy={saving || undefined} onClick={() => setConfirming(true)}>
              {t("calc.keep")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {next ? (
        <Dialog
          open={confirming}
          onOpenChange={setConfirming}
          closable={false}
          initialFocus={cancel}
          returnFocus={keepButton}
          title={t("calc.confirmTitle")}
          description={[
            t("calc.confirmText", {
              equity: next.equityMode === "eur" ? eur(next.equityEur) : `${num(next.equityPercent, 1)}%`,
              interest: rateText(next.interestPercent),
              special: eur(next.specialRepaymentEurYear),
              years: years(next.termYears),
            }),
            trial?.secondLoanOff ? t("calc.confirmNoSecondLoan") : null,
          ]
            .filter(Boolean)
            .join(" ")}
          actions={
            <>
              <Button ref={cancel} variant="quiet" onClick={() => setConfirming(false)}>
                {t("calc.cancel")}
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  void keep(next, assumptions);
                }}
              >
                {t("calc.keep")}
              </Button>
            </>
          }
        />
      ) : null}
    </section>
  );
}
