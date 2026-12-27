import type { DeskListing } from "./api";
import { t } from "./i18n";
import { pinLook, shownScore } from "./mapModel";
import { shownVerdict } from "./analysisText";

/** The score in the colour of its band. A rental says "Rent" and a plot shows a dash, never a number. */
export function ScoreBadge({ row }: { row: DeskListing }) {
  const { verdict } = row.analysis;
  const score = shownScore(row);
  const rent = row.listing.offer === "rent";
  if (score == null) {
    return rent ? (
      <span className="sl-score band-rent">{t("offer.rent")}</span>
    ) : (
      <span className="sl-score sl-score-none" title={t("ui.notScored")}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("ui.notScored")}</span>
      </span>
    );
  }
  return (
    <span className={`sl-score ${pinLook(row).className}`} title={shownVerdict(verdict)}>
      {score}
      <span className="sr-only">, {shownVerdict(verdict)}</span>
    </span>
  );
}
