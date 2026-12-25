import type { MarketSnapshot } from "../api";
import { when } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { between, type Draft } from "./draft";
import { Field } from "./fields";

export function marketSummary(market: MarketSnapshot): string {
  const rate = market.rates?.secured10yPercent;
  if (rate == null) return t("summary.notAvailable");
  return `${rate.toFixed(2)} % · ${t("summary.readOn", { date: when(market.fetchedAt) })}`;
}

export function Market({
  draft,
  onIndex,
  market,
  refreshing,
  onRefresh,
}: {
  draft: Draft["draft"];
  /** The index and its origin move together. */
  onIndex: (value: number | null) => void;
  market: MarketSnapshot;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <>
      <RatesPanel market={market} />
      <div className="row-actions">
        <Button variant="quiet" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? t("settings.reading") : t("settings.readAgain")}
        </Button>
      </div>
      <div className="fields">
        <Field
          label={t("settings.costIndex")}
          value={draft.constructionCostIndex}
          optional
          check={between(50, 500)}
          onCommit={onIndex}
        />
      </div>
    </>
  );
}

/** The rates panel: what the market is doing, and where the numbers come from. */
function RatesPanel({ market }: { market: MarketSnapshot }) {
  const rates = market.rates;
  const oil = market.oil ? (
    <p className="meta">
      {t("rates.oil", {
        price: market.oil.eurPer1000Litres.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        date: market.oil.asOf,
        source: market.oil.source,
      })}
    </p>
  ) : null;
  if (!rates) {
    return (
      <>
        <p className="meta">{market.note ?? t("rates.unavailable")}</p>
        {oil}
      </>
    );
  }
  return (
    <div className="fields">
      <div className="pair">
        <Readout label={t("rates.secured")} value={rates.secured10yPercent != null ? `${rates.secured10yPercent.toFixed(2)} %` : "—"} />
        <Readout label={t("rates.unsecured")} value={rates.unsecured10yPercent != null ? `${rates.unsecured10yPercent.toFixed(2)} %` : "—"} />
        <Readout label={t("rates.allNew")} value={rates.allNewPercent != null ? `${rates.allNewPercent.toFixed(2)} %` : "—"} />
        <Readout label={t("rates.existing")} value={rates.floatingPercent != null ? `${rates.floatingPercent.toFixed(2)} %` : "—"} />
        <Readout label={t("rates.spread")} value={rates.spreadPercent != null ? `${rates.spreadPercent.toFixed(2)} %` : "—"} />
        <Readout
          label={t("rates.energyPrices")}
          value={
            market.energy
              ? [
                  market.energy.electricityEurPerKwh != null
                    ? t("rates.power", { price: (market.energy.electricityEurPerKwh * 100).toFixed(1) })
                    : null,
                  market.energy.gasEurPerKwh != null ? t("rates.gas", { price: (market.energy.gasEurPerKwh * 100).toFixed(1) }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || t("rates.nonePublished")
              : t("rates.notConfigured")
          }
        />
      </div>
      {market.energy ? (
        <p className="meta">
          {t("rates.household", {
            source: market.energy.source,
            dates:
              (market.energy.electricityAsOf ? t("rates.electricityAsOf", { date: market.energy.electricityAsOf }) : "") +
              (market.energy.gasAsOf ? t("rates.gasAsOf", { date: market.energy.gasAsOf }) : ""),
          })}
        </p>
      ) : null}
      {oil}
      {rates.history.length > 1 ? (
        <p className="meta">
          {t("rates.recent", { points: rates.history.map((point) => `${point.period} ${point.percent.toFixed(2)} %`).join(" · ") })}
        </p>
      ) : null}
      <p className="meta">
        {rates.source}
        {rates.asOf ? `, ${rates.asOf}` : ""}
        {rates.preliminary ? t("rates.provisional") : ""}. {market.note ?? ""}
      </p>
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="readout">
      <span className="meta">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
