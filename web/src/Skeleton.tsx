/**
 * Placeholders in the size and shape of what they stand for. `LoadState` decides when they are shown.
 */
import { t } from "./i18n";
import { Skeleton as Block } from "./ui/Skeleton";

export function ShortlistSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">{t("skeleton.shortlist")}</span>
      <ul className="sl-rows" aria-hidden="true">
        {[1, 2, 3, 4].map((row) => (
          <li key={row} className="sl-row sk-row">
            <Block className="sk-thumb" />
            <span className="sk-lines">
              <Block className="sk-line sk-wide" />
              <Block className="sk-line sk-half" />
              <Block className="sk-line sk-third" />
            </span>
            <Block className="sk-score" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Stands in while the map's code loads. No delay: it holds the map's room. */
export function MapSkeleton() {
  return (
    <div className="skeleton sk-map" role="status">
      <span className="sr-only">{t("skeleton.map")}</span>
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="detail listing-page" role="status">
      <span className="sr-only">{t("skeleton.listing")}</span>
      <div className="sk-lines">
        <Block className="sk-line sk-third" />
        <Block className="sk-title sk-half" />
        <Block className="sk-line sk-wide" />
      </div>
      <div className="lp-lead">
        <Block className="lp-cover sk-cover" />
        <div className="lp-card sk-verdict">
          <div className="sk-verdict-head">
            <Block className="sk-ring" />
            <span className="sk-lines">
              <Block className="sk-title sk-half" />
              <Block className="sk-line sk-wide" />
            </span>
          </div>
          <div className="lp-figures">
            {[1, 2, 3, 4].map((figure) => (
              <span key={figure} className="sk-lines">
                <Block className="sk-line sk-half" />
                <Block className="sk-title sk-wide" />
              </span>
            ))}
          </div>
          <Block className="sk-control" />
        </div>
      </div>
      <div className="sk-tabs">
        {[1, 2, 3, 4].map((tab) => (
          <Block key={tab} className="sk-tab" />
        ))}
      </div>
      {/* The open tab's blocks. */}
      {[1, 2].map((block) => (
        <FieldsSkeleton key={block} />
      ))}
    </div>
  );
}

/** A block of a tab or a card: a few lines of fields. */
export function FieldsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <span className="sk-fields" aria-hidden="true">
      {Array.from({ length: rows }, (_, row) => (
        <Block key={row} className="sk-control sk-wide" />
      ))}
    </span>
  );
}
