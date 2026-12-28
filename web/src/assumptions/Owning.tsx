import { t } from "../i18n";
import { between, notNegative, yearly, type Draft } from "./draft";
import { Field } from "./fields";

const FIELDS = [
  { key: "maintenanceEurPerM2Year", label: "settings.maintenance", check: notNegative },
  { key: "propertyTaxEurYear", label: "settings.propertyTax", check: notNegative },
  { key: "apartmentPropertyTaxEurYear", label: "settings.apartmentPropertyTax", check: notNegative },
  { key: "insuranceEurPerM2Year", label: "settings.insurance", check: notNegative },
  { key: "horizonYears", label: "settings.horizon", check: between(0, 50, true) },
  { key: "equityReturnPercent", label: "settings.equityReturn", check: yearly },
  { key: "appreciationPercent", label: "settings.appreciation", check: yearly },
  { key: "rentGrowthPercent", label: "settings.rentGrowth", check: yearly },
] as const;

export const owningSummary = () => t("summary.figures", { count: FIELDS.length });

export function Owning({ draft, set }: Draft) {
  return (
    <div className="fields">
      <div className="pair">
        {FIELDS.map(({ key, label, check }) => (
          <Field key={key} label={t(label)} value={draft[key]} check={check} onCommit={(value) => value != null && set(key, value)} />
        ))}
      </div>
    </div>
  );
}
