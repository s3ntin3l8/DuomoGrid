import { fixed, plain, withPercent } from "../format";
import { plural, t } from "../i18n";
import type { Assumptions } from "../api";
import { between, positive, type MarketDraft } from "./draft";
import { Field, MarketFieldRow } from "./fields";

export function financingSummary(draft: Assumptions): string {
  return `${withPercent(fixed(draft.interestPercent, 2), true)} · ${plural(draft.termYears, "summary.years.one", "summary.years.other", { count: plain(draft.termYears) })}`;
}

export function Financing(form: MarketDraft) {
  const { draft, set } = form;
  return (
    <div className="fields">
      <MarketFieldRow field="interest" label={t("field.interest")} form={form} />
      <div className="pair">
        <Field label={t("settings.termYears")} value={draft.termYears} check={positive} onCommit={(value) => value != null && set("termYears", value)} />
        <Field label={t("settings.fixedYears")} value={draft.fixedYears} check={between(0, draft.termYears, true)} onCommit={(value) => value != null && set("fixedYears", value)} />
      </div>
    </div>
  );
}
