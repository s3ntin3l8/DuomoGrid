import { eur, num, withPercent } from "../format";
import { t } from "../i18n";
import type { Assumptions } from "../api";
import { Button } from "../ui/Button";
import { notNegative, positive, type Draft } from "./draft";
import { Field } from "./fields";

export function moneySummary(draft: Assumptions): string {
  const equity = draft.equityMode === "eur" ? eur(draft.equityEur) : withPercent(num(draft.equityPercent, draft.equityPercent % 1 ? 1 : 0), true);
  return [equity, draft.monthlyBudgetEur == null ? null : t("summary.aMonth", { amount: eur(draft.monthlyBudgetEur) })]
    .filter(Boolean)
    .join(" · ");
}

const TARGET_FIELDS = [
  ["apartment", "settings.targetApartment"],
  ["house", "settings.targetHouse"],
  ["multi", "settings.targetMulti"],
] as const;

/** The rule of thumb for the cost of housing, as a share of the net household income. */
const BUDGET_SHARE = 0.35;

export function Money({ draft, set }: Draft) {
  const suggested = draft.netIncomeEurMonth == null ? null : Math.round(draft.netIncomeEurMonth * BUDGET_SHARE);
  return (
    <div className="fields">
      <div className="choice">
        <label><input type="radio" name="equityMode" checked={draft.equityMode === "percent"} onChange={() => set("equityMode", "percent")} /> {t("settings.equityPercentMode")}</label>
        <label><input type="radio" name="equityMode" checked={draft.equityMode === "eur"} onChange={() => set("equityMode", "eur")} /> {t("settings.equityFixedMode")}</label>
      </div>
      <div className="pair">
        {draft.equityMode === "percent" ? (
          <Field key="percent" label={t("settings.equityPercent")} value={draft.equityPercent} check={notNegative} onCommit={(value) => value != null && set("equityPercent", value)} />
        ) : (
          <Field key="eur" label={t("settings.equityEur")} value={draft.equityEur} check={notNegative} onCommit={(value) => value != null && set("equityEur", value)} />
        )}
        <div>
          <Field label={t("settings.budget")} value={draft.monthlyBudgetEur} optional onCommit={(value) => set("monthlyBudgetEur", value)} />
          {suggested != null ? (
            <div className="row-actions">
              <p className="meta">{t("settings.budgetSuggestion", { amount: eur(suggested) })}</p>
              <Button variant="quiet" onClick={() => set("monthlyBudgetEur", suggested)}>
                {t("settings.budgetUse")}
              </Button>
            </div>
          ) : null}
        </div>
        <Field label={t("settings.netIncome")} value={draft.netIncomeEurMonth} optional check={positive} onCommit={(value) => set("netIncomeEurMonth", value)} />
        <Field label={t("settings.savings")} value={draft.savingsEur} optional check={positive} onCommit={(value) => set("savingsEur", value)} />
        <Field label={t("settings.target")} value={draft.targetEurPerM2} optional onCommit={(value) => set("targetEurPerM2", value)} />
      </div>
      <div className="pair">
        {TARGET_FIELDS.map(([type, label]) => (
          <Field
            key={type}
            label={t(label)}
            hint={t("settings.targetByTypeHint")}
            value={draft.targetEurPerM2ByType[type]}
            optional
            check={positive}
            onCommit={(value) => set("targetEurPerM2ByType", { ...draft.targetEurPerM2ByType, [type]: value })}
          />
        ))}
      </div>
    </div>
  );
}
