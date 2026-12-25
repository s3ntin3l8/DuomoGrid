import { upTo, withPercent } from "../format";
import { t } from "../i18n";
import type { Assumptions, StateOption } from "../api";
import type { MarketDraft } from "./draft";
import { MarketFieldRow } from "./fields";

const percent = (value: number) => withPercent(upTo(value, 2), true);

/** The share of the price the fees take. The transfer tax is the state's, so without a state it is named, not counted. */
export function buyingSummary(draft: Assumptions, states: StateOption[]): string {
  const fees = draft.notaryPercent + draft.registerPercent + draft.fallbackCommissionPercent;
  const state = states.find((item) => item.id === draft.defaultState);
  return state
    ? t("summary.buyingIn", { percent: percent(fees + state.tax), state: state.name })
    : t("summary.buyingPlusTax", { percent: percent(fees) });
}

export function BuyingCosts({ states, ...form }: MarketDraft & { states: StateOption[] }) {
  const state = states.find((item) => item.id === form.draft.defaultState);
  return (
    <>
      <p className="meta">{t("settings.buyingCostsNote")}</p>
      <div className="fields">
        {state ? <p>{t("settings.transferTax", { percent: percent(state.tax), state: state.name })}</p> : null}
        <MarketFieldRow field="notary" label={t("field.notary")} form={form} />
        <MarketFieldRow field="register" label={t("field.register")} form={form} />
        <MarketFieldRow field="commission" label={t("field.commission")} form={form} />
      </div>
    </>
  );
}
