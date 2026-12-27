import type { MarketSnapshot } from "../api";
import { fixed, num, when, withPercent } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Failed, type Failure } from "../ui/LoadState";
import { between, type MarketDraft } from "./draft";
import { MarketFieldRow } from "./fields";

export function marketSummary(market: MarketSnapshot): string {
  const rate = market.rates?.secured10yPercent;
  if (rate == null) return t("summary.notAvailable");
  return `${withPercent(fixed(rate, 2), true)} · ${t("summary.readOn", { date: when(market.fetchedAt) })}`;
}

export function Market({
  form,
  onClearIndex,
  market,
  refreshing,
  failure,
  onRefresh,
}: {
  form: MarketDraft;
  /** The index is the one market value that may be empty. */
  onClearIndex: () => void;
  market: MarketSnapshot;
  refreshing: boolean;
  /** How the latest "read again" failed. */
  failure: Failure | null;
  onRefresh: () => void;
}) {
  return (
    <>
      <RatesPanel market={market} />
      {/* Without rates, the server's note is why they could not be read. */}
      {failure || (!market.rates && market.note) ? (
        <Failed compact title={market.rates ? t("load.part", { name: t("settings.market") }) : (market.note ?? t("rates.unavailable"))} failure={failure} busy={refreshing} onRetry={onRefresh} />
      ) : null}
      <div className="row-actions">
        <Button variant="quiet" disabled={refreshing} aria-busy={refreshing || undefined} onClick={onRefresh}>
          {t("settings.readAgain")}
        </Button>
      </div>
      <div className="fields">
        <MarketFieldRow
          field="constructionCostIndex"
          label={t("settings.costIndex")}
          hint={t("settings.costIndexHint")}
          unit="index"
          check={between(50, 500)}
          onClear={onClearIndex}
          form={form}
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
        price: num(market.oil.eurPer1000Litres, 2),
        date: market.oil.asOf,
        source: market.oil.source,
      })}
    </p>
  ) : null;
  if (!rates) {
    return (
      <>
        {market.note ? null : <p className="meta">{t("rates.unavailable")}</p>}
        {oil}
      </>
    );
  }
  return (
    <div className="fields">
      <div className="pair">
        <Readout label={t("rates.secured")} value={rates.secured10yPercent != null ? withPercent(fixed(rates.secured10yPercent, 2), true) : "—"} />
        <Readout label={t("rates.unsecured")} value={rates.unsecured10yPercent != null ? withPercent(fixed(rates.unsecured10yPercent, 2), true) : "—"} />
        <Readout label={t("rates.allNew")} value={rates.allNewPercent != null ? withPercent(fixed(rates.allNewPercent, 2), true) : "—"} />
        <Readout label={t("rates.existing")} value={rates.floatingPercent != null ? withPercent(fixed(rates.floatingPercent, 2), true) : "—"} />
        <Readout label={t("rates.spread")} value={rates.spreadPercent != null ? withPercent(fixed(rates.spreadPercent, 2), true) : "—"} />
        <Readout
          label={t("rates.energyPrices")}
          value={
            market.energy
              ? [
                  market.energy.electricityEurPerKwh != null
                    ? t("rates.power", { price: fixed(market.energy.electricityEurPerKwh * 100, 1) })
                    : null,
                  market.energy.gasEurPerKwh != null ? t("rates.gas", { price: fixed(market.energy.gasEurPerKwh * 100, 1) }) : null,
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
          {t("rates.recent", { points: rates.history.map((point) => `${point.period} ${withPercent(fixed(point.percent, 2), true)}`).join(" · ") })}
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
