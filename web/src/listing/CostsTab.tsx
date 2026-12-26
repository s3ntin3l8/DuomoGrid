import { useId, useRef, useState, type ReactNode } from "react";
import type { ListingInput } from "../../../src/domain/types";
import type { Assumptions, DeskListing, Provenance } from "../api";
import { eur, num } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Dialog } from "../ui/Dialog";
import { LimitBar } from "../ui/LimitBar";
import { Tag } from "../ui/Tag";
import { useSaveToast } from "../ui/Toast";
import { termYearsToRepayment, trialAssumptions, tryNumbers, type Trial } from "../whatIf";
import { Costs } from "./Costs";
import { MultiCosts, PlotCosts, RentCosts } from "./KindCosts";
import { Line, listingKind, money } from "./parts";
import "./calc.css";

const REPAYMENTS = [1, 2, 3, 4];
/** The step of the equity slider, in euros. */
const EQUITY_STEP = 1000;

type Props = {
  row: DeskListing;
  /** The saved assumptions. Without them the figures are the server's and nothing can be tried. */
  assumptions: Assumptions | null;
  trial: Trial | null;
  onTrial: (trial: Trial | null) => void;
  /** Saves new assumptions. False when the list could not be read again afterwards. */
  onKeep?: (next: Assumptions) => Promise<boolean>;
};

/**
 * The Costs tab. A purchase of a home has the calculator; rentals, plots and multi-family houses have their own
 * blocks. Until the detail response is there, a purchase shows the plain tables: the list's row lacks the facts read
 * from the description, so it cannot say which running costs there are.
 */
export function CostsTab(props: Props) {
  const kind = listingKind(props.row.listing);
  if (kind === "rent") return <RentCosts row={props.row} budget={props.assumptions?.monthlyBudgetEur ?? null} />;
  if (kind === "plot") return <PlotCosts row={props.row} />;
  if (kind === "multi") return <MultiCosts row={props.row} />;
  const inputs = props.row.analysisInputs;
  return inputs ? <Calculator {...props} facts={inputs.listing} /> : <Costs row={props.row} />;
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
const rate = (value: number) => `${num(value, Number.isInteger(Math.round(value * 1000) / 100) ? 1 : 2)}%`;
const years = (value: number) => num(value, Number.isInteger(value) ? 0 : 1);

/** How many steps a key moves a slider. Home and End go to the ends. */
const KEY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };

/**
 * A range input with a step would round its value to the step's grid, away from the saved figure (equity of €61,400,
 * interest of 3.65%). So the input takes any value, and the step is applied here, to what the user changes.
 */
function Slider({
  label,
  value,
  text,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  const id = useId();
  // Without the rounding, 3.6 + 0.1 is not 3.7.
  const settle = (next: number) => onChange(Math.min(max, Math.max(min, Math.round(next * 1000) / 1000)));
  return (
    <div className="calc-control">
      <div className="calc-control-head">
        <label htmlFor={id}>{label}</label>
        <strong>{text}</strong>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step="any"
        value={value}
        aria-valuetext={text}
        onChange={(event) => settle(min + Math.round((Number(event.target.value) - min) / step) * step)}
        onKeyDown={(event) => {
          const steps = KEY_STEPS[event.key];
          const next = event.key === "Home" ? min : event.key === "End" ? max : steps == null ? null : value + steps * step;
          if (next == null || event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          settle(next);
        }}
      />
    </div>
  );
}

function Calculator({ row, facts, assumptions, trial, onTrial, onKeep }: Props & { facts: ListingInput }) {
  // The server's own figures until something is tried.
  const tried = trial && assumptions ? tryNumbers(row, assumptions, trial) : null;
  const analysis = tried ?? row.analysis;
  const trying = tried != null;

  const budget = assumptions?.monthlyBudgetEur ?? null;
  const house = row.listing.propertyType === "house";
  const ownUpkeep = house && facts.condoFeeEur == null;
  // The server counts an unstated ground rent as 0 in its total, so the total is then only what is known.
  const groundUnknown = facts.leasehold && facts.groundRentEur == null;
  const running: { label: string; note: string | null; value: number | null }[] = [
    // A house without a Hausgeld has no condo fee, which is not an unknown one.
    ...(ownUpkeep ? [] : [{ label: t("detail.condoFee"), note: analysis.monthlyCondoFee == null ? null : t("calc.stated"), value: analysis.monthlyCondoFee }]),
    { label: t("calc.heating"), note: analysis.monthlyHeating == null ? null : t("calc.estimated"), value: analysis.monthlyHeating },
    ...(facts.leasehold
      ? [{ label: t("detail.groundRent"), note: groundUnknown ? null : t("calc.stated"), value: groundUnknown ? null : analysis.monthlyGroundRent }]
      : []),
    ...(ownUpkeep ? [{ label: t("detail.maintenance"), note: t("calc.estimated"), value: analysis.monthlyMaintenance }] : []),
    ...(house ? [{ label: t("detail.propertyTax"), note: t("calc.estimated"), value: analysis.monthlyPropertyTax }] : []),
    ...(ownUpkeep ? [{ label: t("detail.insurance"), note: t("calc.estimated"), value: analysis.monthlyInsurance }] : []),
  ];
  const known = running.flatMap((part) => (part.value == null ? [] : [part.value]));
  const runningSum = known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  const runningComplete = known.length === running.length;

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

  return (
    <div className="calc">
      <div className="calc-band">
        {trying ? <Tag className="calc-trying">{t("calc.trying")}</Tag> : null}
        <dl>
          <div>
            <dt>{t("calc.priceWithCosts")}</dt>
            <dd>{money(analysis.cashToCloseEur)}</dd>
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
          </dl>
        </section>

        <Financing row={row} assumptions={assumptions} trial={trial} onTrial={onTrial} onKeep={onKeep} trying={trying}>
          <dl>
            <Line
              label={<Label text={t("detail.loan")} note={loanToValue == null ? null : t("calc.ofPrice", { percent: num(loanToValue) })} />}
              value={money(analysis.loanEur)}
            />
            {stillOwed ? <Line label={stillOwed} value={eur(analysis.remainingDebtEur)} /> : null}
            <Line label={t("calc.loanPayment")} value={money(analysis.monthlyDebt)} total />
          </dl>
        </Financing>

        <section className="block calc-running">
          <h3>{t("calc.running")}</h3>
          <p className="note">{t("calc.runningNote")}</p>
          <dl>
            {running.map((part) => (
              <Line key={part.label} label={<Label text={part.label} note={part.note} />} value={money(part.value)} />
            ))}
            <Line label={runningComplete ? t("calc.runningTotal") : t("calc.runningKnown")} value={money(runningSum)} total />
          </dl>
          {row.analysis.grossYield != null ? <p className="note">{t("detail.grossYield", { yield: num(row.analysis.grossYield, 1) })}</p> : null}
        </section>
      </div>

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
  const repaymentLabel = useId();
  // Without a price and a state there is no loan to try anything on.
  const usable = assumptions != null && row.analysis.cashToCloseEur != null;
  const next = assumptions ? trialAssumptions(assumptions, trial ?? {}) : null;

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
        <Slider
          label={t("detail.equity")}
          value={equity}
          text={eur(equity)}
          min={0}
          max={Math.ceil(Math.max(row.analysis.cashToCloseEur!, row.analysis.equityEur ?? 0) / EQUITY_STEP) * EQUITY_STEP}
          step={EQUITY_STEP}
          onChange={(equityEur) => change({ equityEur })}
        />
        <Slider
          label={t("calc.interest")}
          value={interest}
          text={rate(interest)}
          min={Math.min(1, Math.floor(assumptions.interestPercent))}
          max={Math.max(7, Math.ceil(assumptions.interestPercent))}
          step={0.1}
          onChange={(interestPercent) => change({ interestPercent })}
        />
        <div className="calc-control">
          <div className="calc-control-head">
            <span id={repaymentLabel}>{t("calc.repayment")}</span>
            <strong>{`${num(repayment, 1)}%`}</strong>
          </div>
          <div className="calc-choices" role="group" aria-labelledby={repaymentLabel}>
            {REPAYMENTS.map((option) => (
              <Chip key={option} pressed={Math.abs(repayment - option) < 0.005} onPressedChange={() => change({ repaymentPercent: option })}>
                {`${option}%`}
              </Chip>
            ))}
          </div>
        </div>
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
            <Button ref={keepButton} disabled={saving} onClick={() => setConfirming(true)}>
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
          description={t("calc.confirmText", {
            equity: next.equityMode === "eur" ? eur(next.equityEur) : `${num(next.equityPercent, 1)}%`,
            interest: rate(next.interestPercent),
            years: years(next.termYears),
          })}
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
