import { useId } from "react";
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
    </div>
  );
}
