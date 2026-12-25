import { plural, t } from "../i18n";
import { differs, ENERGY_FIELDS, positive, suggestionOf, valueOf, type MarketDraft } from "./draft";
import { MarketFieldRow } from "./fields";

export function heatingSummary({ draft, suggestions }: MarketDraft): string {
  const moved = ENERGY_FIELDS.filter((field) => differs(suggestionOf(suggestions, field), valueOf(draft, field))).length;
  const fuels = t("summary.fuels", { count: ENERGY_FIELDS.length });
  return moved ? `${fuels} · ${plural(moved, "summary.moved.one", "summary.moved.other")}` : fuels;
}

export function Heating(form: MarketDraft) {
  return (
    <>
      <p className="meta">{t("settings.heatingNote")}</p>
      <div className="fields">
        {ENERGY_FIELDS.map((field) => (
          <MarketFieldRow
            key={field}
            field={field}
            label={t("fuel.perKwh", { fuel: t(`field.${field}`) })}
            hint={t(`fuel.${field}`)}
            unit="perKwh"
            check={positive}
            form={form}
          />
        ))}
      </div>
    </>
  );
}
