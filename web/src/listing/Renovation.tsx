import type { DeskListing, ListingPatch } from "../api";
import { eur } from "../format";
import { t } from "../i18n";
import { Field } from "../ui/Field";
import { readAmount, useDraft } from "./StatusDetails";

/** The owner's renovation budget for a purchase, and what the figures do with it. */
export function Renovation({ row, onPatch }: { row: DeskListing; onPatch: (body: ListingPatch) => Promise<unknown> | void }) {
  const budget = useDraft(row.renovationEur ?? null, readAmount, async (renovationEur) => void (await onPatch({ renovationEur })));
  return (
    <section className="block calc-renovation">
      <h3>{t("renovation.title")}</h3>
      <Field
        label={t("renovation.budget")}
        inputMode="numeric"
        value={budget.draft ?? (row.renovationEur != null ? eur(row.renovationEur) : "")}
        onChange={(event) => budget.change(event.target.value)}
        onBlur={budget.commit}
        onKeyDown={(event) => event.key === "Enter" && budget.commit()}
        hint={t("renovation.note")}
        error={budget.error === "failed" ? t("toast.failed") : budget.error === "invalid" ? t("decide.amountInvalid") : null}
      />
    </section>
  );
}
