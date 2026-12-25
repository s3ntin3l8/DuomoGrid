import type { DeskListing } from "../api";
import { when } from "../format";
import { t } from "../i18n";
import { PriceHistoryBlock } from "../PriceHistory";
import { Line, money } from "./parts";

export function hasHistory(row: DeskListing): boolean {
  return row.priceHistory.points.length > 0 || row.observations.length > 0;
}

export function History({ row }: { row: DeskListing }) {
  return (
    <>
      <PriceHistoryBlock row={row} />
      {row.observations.length > 0 ? (
        <section className="block">
          <h3>{t("history.observations")}</h3>
          <details className="fold">
            <summary>{t("history.observationsShow", { count: row.observations.length })}</summary>
            <dl>
              {row.observations.map((observation, index) => (
                <Line key={`${observation.seenAt}-${index}`} label={when(observation.seenAt)} value={money(observation.priceEur)} />
              ))}
            </dl>
          </details>
        </section>
      ) : null}
    </>
  );
}
