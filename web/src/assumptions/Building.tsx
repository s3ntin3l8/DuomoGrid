import type { Assumptions } from "../api";
import { eur, upTo, withPercent } from "../format";
import { t } from "../i18n";
import { notNegative, positive, type Draft } from "./draft";
import { Field } from "./fields";

export function buildingSummary(draft: Assumptions): string {
  const parts = [
    draft.buildEurPerM2 == null ? null : `${eur(draft.buildEurPerM2)} / m²`,
    draft.buildExtraPercent == null ? null : `+${withPercent(upTo(draft.buildExtraPercent, 2), true)}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : t("settings.buildNone");
}

/** What a house on a plot costs. Both figures are the owner's: nothing is shipped or suggested. */
export function Building({ draft, set }: Draft) {
  return (
    <div className="fields">
      <p className="meta">{t("settings.buildingHint")}</p>
      <div className="pair">
        <Field
          name="buildEurPerM2"
          label={t("settings.buildPrice")}
          value={draft.buildEurPerM2}
          optional
          check={positive}
          onCommit={(value) => set("buildEurPerM2", value)}
        />
        <Field
          label={t("settings.buildExtra")}
          hint={t("settings.buildExtraHint")}
          value={draft.buildExtraPercent}
          optional
          check={notNegative}
          onCommit={(value) => set("buildExtraPercent", value)}
        />
      </div>
    </div>
  );
}
