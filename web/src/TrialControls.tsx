import { useId, useState, type ReactNode } from "react";
import { eur, num, parseNumber, plain, withPercent } from "./format";
import { t } from "./i18n";
import { Chip } from "./ui/Chip";
import { Field } from "./ui/Field";
import { Popover } from "./ui/Popover";
import "./listing/calc.css";

const REPAYMENTS = [1, 2, 3, 4];
/** The step of the equity slider, in euros. */
export const EQUITY_STEP = 1000;

/** An interest rate, with as many decimals as it needs. */
export const rateText = (value: number) => withPercent(num(value, Number.isInteger(Math.round(value * 1000) / 100) ? 1 : 2));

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

/** The typed special repayment. It counts on Enter or on leaving the field; a negative or unreadable one is kept out. */
function SpecialRepayment({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<"settings.notNumber" | "settings.notNegative" | null>(null);
  function commit() {
    if (draft == null) return;
    const next = parseNumber(draft.trim());
    const problem = next == null ? "settings.notNumber" : next < 0 ? "settings.notNegative" : null;
    setError(problem);
    if (problem || next == null) return;
    setDraft(null);
    if (next !== value) onChange(next);
  }
  return (
    <div className="calc-control">
      <Field
        label={t("calc.specialRepayment")}
        inputMode="decimal"
        value={draft ?? plain(value)}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && commit()}
        error={error ? t(error) : null}
      />
    </div>
  );
}

/** A control as it is, or behind a chip that shows its figure (`compact`, for a phone). */
function Control({ compact, label, chip, children }: { compact: boolean; label: string; chip: string; children: ReactNode }) {
  if (!compact) return children;
  return (
    <Popover
      label={label}
      trigger={
        <button type="button" className="ui-chip">
          {chip} <span aria-hidden="true">▾</span>
        </button>
      }
    >
      <div className="calc-popover">{children}</div>
    </Popover>
  );
}

/** The equity slider, the interest slider, the repayment buttons and the special repayment of a trial. The caller holds the figures. */
export function TrialControls({
  equity,
  equityText,
  equityMax,
  interest,
  savedInterest,
  repayment,
  specialRepayment,
  onEquity,
  onInterest,
  onRepayment,
  onSpecialRepayment,
  compact = false,
}: {
  equity: number;
  equityText: string;
  equityMax: number;
  interest: number;
  /** The saved rate, which the slider's range has to hold. */
  savedInterest: number;
  repayment: number;
  /** Euro per year. A typed figure: it has no natural upper end for a slider. */
  specialRepayment: number;
  onEquity: (next: number) => void;
  onInterest: (next: number) => void;
  onRepayment: (next: number) => void;
  onSpecialRepayment: (next: number) => void;
  compact?: boolean;
}) {
  const repaymentLabel = useId();
  return (
    <>
      <Control compact={compact} label={t("detail.equity")} chip={`${t("detail.equity")} ${equityText}`}>
        <Slider label={t("detail.equity")} value={equity} text={equityText} min={0} max={equityMax} step={EQUITY_STEP} onChange={onEquity} />
      </Control>
      <Control compact={compact} label={t("calc.interest")} chip={rateText(interest)}>
        <Slider
          label={t("calc.interest")}
          value={interest}
          text={rateText(interest)}
          min={Math.min(1, Math.floor(savedInterest), Math.floor(interest))}
          max={Math.max(7, Math.ceil(savedInterest), Math.ceil(interest))}
          step={0.1}
          onChange={onInterest}
        />
      </Control>
      <Control compact={compact} label={t("calc.repayment")} chip={t("compare.repaymentChip", { percent: withPercent(num(repayment, 1)) })}>
        <div className="calc-control">
          <div className="calc-control-head">
            <span id={repaymentLabel}>{t("calc.repayment")}</span>
            <strong>{withPercent(num(repayment, 1))}</strong>
          </div>
          <div className="calc-choices" role="group" aria-labelledby={repaymentLabel}>
            {REPAYMENTS.map((option) => (
              <Chip key={option} pressed={Math.abs(repayment - option) < 0.005} onPressedChange={() => onRepayment(option)}>
                {withPercent(String(option))}
              </Chip>
            ))}
          </div>
        </div>
      </Control>
      <Control compact={compact} label={t("calc.specialRepayment")} chip={t("compare.specialChip", { amount: eur(specialRepayment) })}>
        <SpecialRepayment value={specialRepayment} onChange={onSpecialRepayment} />
      </Control>
    </>
  );
}

/** The euro figure of equity, or the saved percentage while a percentage is what is saved. */
export function equityLabel(equityEur: number, savedPercent: number | null): string {
  return savedPercent == null ? eur(equityEur) : withPercent(num(savedPercent, Number.isInteger(savedPercent) ? 0 : 1));
}
