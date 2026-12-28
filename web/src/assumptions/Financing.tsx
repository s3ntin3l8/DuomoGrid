import { useId, useState } from "react";
import { fixed, upTo, withPercent } from "../format";
import { t } from "../i18n";
import type { Assumptions } from "../api";
import { termYearsToRepayment } from "../whatIf";
import { between, notNegative, positive, positiveUpTo, type MarketDraft } from "./draft";
import { Field, MarketFieldRow } from "./fields";

const repaymentOf = (draft: Assumptions) => termYearsToRepayment(draft.interestPercent, draft.termYears);

export function financingSummary(draft: Assumptions): string {
  const repayment = t("compare.repaymentChip", { percent: withPercent(fixed(repaymentOf(draft), 2), true) });
  return `${withPercent(fixed(draft.interestPercent, 2), true)} · ${repayment}`;
}

/** The second loan's name. It saves on Enter or on leaving the field. */
function LabelField({ value, onCommit }: { value: string | null; onCommit: (value: string | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  function commit() {
    if (typed == null) return;
    const next = typed.trim() || null;
    setTyped(null);
    if (next !== value) onCommit(next);
  }
  return (
    <div>
      <label>
        {t("settings.secondLoanLabel")}
        <input
          maxLength={40}
          value={typed ?? value ?? ""}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => event.key === "Enter" && commit()}
        />
      </label>
    </div>
  );
}

export function Financing({ setRepayment, ...form }: MarketDraft & { setRepayment: (percent: number) => void }) {
  const { draft, set } = form;
  const specialHint = useId();
  return (
    <div className="fields">
      <MarketFieldRow field="interest" label={t("field.interest")} form={form} />
      <div className="pair">
        <Field
          label={t("settings.repayment")}
          value={Number(repaymentOf(draft).toFixed(2))}
          format={(value) => fixed(value, 2)}
          check={positiveUpTo(20)}
          onCommit={(value) => value != null && setRepayment(value)}
        />
        <Field label={t("settings.termYears")} value={draft.termYears} format={(value) => upTo(value, 1)} check={positive} onCommit={(value) => value != null && set("termYears", value)} />
      </div>
      <p className="meta">{t("settings.repaymentHint")}</p>
      <Field label={t("settings.fixedYears")} value={draft.fixedYears} check={between(0, draft.termYears, true)} onCommit={(value) => value != null && set("fixedYears", value)} />
      <Field
        label={t("settings.specialRepayment")}
        value={draft.specialRepaymentEurYear}
        check={notNegative}
        describedBy={specialHint}
        onCommit={(value) => value != null && set("specialRepaymentEurYear", value)}
      />
      <p className="meta" id={specialHint}>
        {t("settings.specialRepaymentHint")}
      </p>
      <fieldset className="fields second-loan">
        <legend>{t("settings.secondLoan")}</legend>
        <p className="meta">{t("settings.secondLoanHint")}</p>
        <Field label={t("settings.secondLoanEur")} value={draft.secondLoanEur} optional check={notNegative} onCommit={(value) => set("secondLoanEur", value)} />
        <div className="pair">
          <Field
            label={t("settings.secondLoanInterest")}
            value={draft.secondLoanInterestPercent}
            check={notNegative}
            onCommit={(value) => value != null && set("secondLoanInterestPercent", value)}
          />
          <Field
            label={t("settings.secondLoanTerm")}
            value={draft.secondLoanTermYears}
            format={(value) => upTo(value, 1)}
            check={positive}
            onCommit={(value) => value != null && set("secondLoanTermYears", value)}
          />
        </div>
        <LabelField value={draft.secondLoanLabel} onCommit={(value) => set("secondLoanLabel", value)} />
      </fieldset>
    </div>
  );
}
