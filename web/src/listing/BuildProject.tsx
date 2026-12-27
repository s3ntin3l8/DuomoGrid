import type { Assumptions, DeskListing, ListingPatch } from "../api";
import { eur, parseNumber, plain } from "../format";
import { t } from "../i18n";
import { formatRoute } from "../route";
import { Field } from "../ui/Field";
import { Line } from "./parts";
import { useDraft } from "./StatusDetails";

const readArea = (text: string) => {
  const value = parseNumber(text);
  return value == null || value > 0 ? value : undefined;
};

type Props = {
  row: DeskListing;
  assumptions: Assumptions | null;
  /** Saves the planned living area. Without it there is no field. */
  onPatch?: (body: ListingPatch) => Promise<unknown> | void;
};

/** What the plot costs with a house on it, beside the figures of the plot alone. The server works it out. */
export function BuildProject({ row, assumptions, onPatch }: Props) {
  const project = row.buildProject;
  const unset = assumptions != null && (assumptions.buildEurPerM2 == null || assumptions.buildExtraPercent == null);
  // The list's row carries no estimate, so nothing is said to be missing before the detail response is there.
  const unknown = !project && !unset && assumptions != null && row.analysisInputs != null && row.plannedLivingAreaM2 != null;
  return (
    <section className="block calc-project">
      <h3>{t("project.title")}</h3>
      <p className="note">{t("project.note")}</p>
      {onPatch ? <PlannedArea row={row} onPatch={onPatch} /> : null}
      {unset ? (
        <p className="note">
          {t("project.unset")} <a href={formatRoute({ screen: "assumptions", section: "building" })}>{t("project.settings")}</a>
        </p>
      ) : null}
      {unknown ? <p className="note">{t("project.unknown")}</p> : null}
      {project ? (
        <>
          <dl>
            <Line label={t("detail.price")} value={eur(row.listing.priceEur)} />
            {row.analysis.parkingEur != null ? <Line label={t("project.parking")} value={eur(row.analysis.parkingEur)} /> : null}
            <Line
              label={
                <>
                  {t("calc.buyingTotal")}
                  <span className="calc-note"> {t("project.ofThatTax", { amount: eur(project.transferTaxEur) })}</span>
                </>
              }
              value={eur(project.purchaseCostsEur)}
            />
            <Line label={t("project.building")} value={eur(project.buildingEur)} />
            <Line label={t("project.ancillary")} value={eur(project.ancillaryEur)} />
            <Line label={t("project.total")} value={eur(project.totalEur)} total />
            <Line label={t("detail.equity")} value={eur(project.equityEur)} />
            <Line label={t("detail.loan")} value={eur(project.loanEur)} />
            <Line label={t("calc.loanPayment")} value={t("detail.perMonth", { amount: eur(project.monthlyDebt) })} total />
          </dl>
          {row.analysis.worksEur != null ? <p className="note">{t("project.noRenovation")}</p> : null}
        </>
      ) : null}
      <p className="note">{t("project.tax")}</p>
      <p className="note">{t("project.notIncluded")}</p>
    </section>
  );
}

function PlannedArea({ row, onPatch }: { row: DeskListing; onPatch: NonNullable<Props["onPatch"]> }) {
  const planned = useDraft(row.plannedLivingAreaM2 ?? null, readArea, async (plannedLivingAreaM2) => void (await onPatch({ plannedLivingAreaM2 })));
  return (
    <Field
      label={t("project.area")}
      inputMode="decimal"
      value={planned.draft ?? (row.plannedLivingAreaM2 != null ? plain(row.plannedLivingAreaM2) : "")}
      onChange={(event) => planned.change(event.target.value)}
      onBlur={planned.commit}
      onKeyDown={(event) => event.key === "Enter" && planned.commit()}
      error={planned.error === "failed" ? t("toast.failed") : planned.error === "invalid" ? t("settings.positive") : null}
    />
  );
}
