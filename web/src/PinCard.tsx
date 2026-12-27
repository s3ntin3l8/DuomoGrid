import type { DeskListing } from "./api";
import { area, perM2Text } from "./format";
import { t } from "./i18n";
import { shownScore } from "./mapModel";
import { ScoreBadge } from "./ScoreBadge";
import { priceText } from "./ShortlistRow";
import { StoredImage } from "./StoredImage";
import { shownVerdict } from "./analysisText";

/** The card of the chosen listing, over the map. The other pins stay in view to compare against. */
export function PinCard({
  row,
  picked,
  full,
  onPick,
  onOpen,
  onClose,
}: {
  row: DeskListing;
  picked: boolean;
  /** As many are picked as the comparison holds. */
  full: boolean;
  onPick: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { listing, analysis } = row;
  const buy = listing.offer === "buy";
  const detail = [
    shownScore(row) == null ? null : shownVerdict(analysis.verdict),
    perM2Text(buy, buy ? analysis.pricePerLivingM2 : analysis.rentPerM2),
    listing.livingAreaM2 != null ? area(listing.livingAreaM2) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section
      className="pin-card"
      aria-label={listing.title}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="pin-card-head">
        {row.coverUrl ? <StoredImage className="sl-thumb" copyPath={row.coverCopyPath} url={row.coverUrl} alt="" retry="mark" /> : null}
        <div className="pin-card-text">
          <strong>{listing.title}</strong>
          <span className="pin-card-price">{priceText(row)}</span>
          <small>{[listing.district, listing.city].filter(Boolean).join(", ")}</small>
          {detail ? <small>{detail}</small> : null}
          {listing.locationPrecision === "approximate" ? <small>{t("map.approximate")}</small> : null}
        </div>
        <ScoreBadge row={row} />
        <button type="button" className="ui-close" aria-label={t("map.close")} onClick={onClose}>×</button>
      </div>
      <div className="pin-card-actions">
        <button type="button" className="ui-button ui-button-primary" onClick={onOpen}>{t("map.openListing")}</button>
        <button type="button" className="ui-button ui-button-quiet" aria-pressed={picked} disabled={!picked && full} onClick={onPick}>
          {t("card.compare")}
        </button>
      </div>
    </section>
  );
}
