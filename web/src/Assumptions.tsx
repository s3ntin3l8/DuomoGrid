import { useId, useState } from "react";
import type { Assumptions, EnergyRate, MarketSnapshot, Provenance, StateOption, Suggestion, Suggestions } from "./api";
import { say, t, type Message } from "./i18n";
import { useSaveToast } from "./ui/Toast";
import { useAutoSave } from "./ui/useAutoSave";

/** The fields that can follow the market. */
type MarketField = "interest" | "notary" | "register" | "commission" | EnergyRate;

/**
 * The heating rates, in the order they are shown. The texts are `field.<fuel>` and `fuel.<fuel>`.
 *
 * The first five cover the eight fuels the analysis knows: a heat pump, an electric heater and
 * night storage all burn electricity, and biogas is sold as gas. The last rate stands in for a
 * home that names no fuel at all.
 */
const ENERGY_FIELDS: EnergyRate[] = ["electric", "gas", "district", "oil", "biomass", "unknown"];

const SOURCE_KEYS = { user: "market.sourceUser", market: "market.sourceMarket", builtin: "market.sourceBuiltin" } as const;

type SaveOptions = { accept?: MarketField[]; pin?: MarketField[] };

/** The assumptions field each market-ish value and its origin are kept in. */
const FIELD_KEYS = {
  interest: ["interestPercent", "interestProvenance"],
  notary: ["notaryPercent", "notaryProvenance"],
  register: ["registerPercent", "registerProvenance"],
  commission: ["fallbackCommissionPercent", "commissionProvenance"],
} as const;

function valueOf(values: Assumptions, field: MarketField): number {
  if (field === "interest" || field === "notary" || field === "register" || field === "commission") return values[FIELD_KEYS[field][0]];
  return values.energyRates[field];
}

/** Where a market-ish field's value came from. */
function provenanceOf(values: Assumptions, field: MarketField): Provenance {
  if (field === "interest" || field === "notary" || field === "register" || field === "commission") return values[FIELD_KEYS[field][1]];
  return values.energyRates[`${field}Provenance`];
}

function withMarketValue(values: Assumptions, field: MarketField, value: number, provenance: Provenance): Assumptions {
  if (field === "interest" || field === "notary" || field === "register" || field === "commission") {
    const [key, origin] = FIELD_KEYS[field];
    return { ...values, [key]: value, [origin]: provenance };
  }
  return { ...values, energyRates: { ...values.energyRates, [field]: value, [`${field}Provenance`]: provenance } as Assumptions["energyRates"] };
}

export function AssumptionsForm({
  initial,
  states,
  market,
  suggestions,
  onSave,
  onRefresh,
}: {
  initial: Assumptions;
  states: StateOption[];
  market: MarketSnapshot;
  suggestions: Suggestions;
  /** Resolves to what the server now holds, which may be a clamped figure. */
  onSave: (next: Assumptions, options?: SaveOptions) => Promise<Assumptions | void>;
  onRefresh: () => Promise<void>;
}) {
  // What a change asks of the server besides its values: to take, or to pin, a market figure.
  const [asks] = useState(() => new WeakMap<Assumptions, SaveOptions>());
  const form = useAutoSave({
    value: initial,
    isEqual: (left, right) => JSON.stringify(left) === JSON.stringify(right),
    save: async (next) => {
      const options = asks.get(next);
      const held = await onSave(next, { accept: options?.accept, pin: options?.pin });
      // Kept until it worked, for Retry. An Undo back to these values asks for nothing.
      asks.delete(next);
      return held;
    },
  });
  const draft = form.value;
  const [refreshing, setRefreshing] = useState(false);
  const toast = useSaveToast();

  function set<K extends keyof Assumptions>(key: K, value: Assumptions[K]) {
    form.change({ ...draft, [key]: value });
  }

  /**
   * Set a market-ish value.
   *
   * Typing a number makes it the owner's own. Without this a value that had been accepted from
   * the market would keep its `market` origin, and the next refresh would silently overwrite what
   * the owner just typed.
   */
  function setValueOf(field: MarketField, value: number) {
    form.change(withMarketValue(draft, field, value, { source: "user", asOf: null, note: null }));
  }

  function accept(field: MarketField, suggestion: Suggestion) {
    const provenance: Provenance = { source: "market", asOf: suggestion.asOf || null, note: suggestion.source };
    const next = withMarketValue(draft, field, suggestion.value, provenance);
    asks.set(next, { accept: [field] });
    form.change(next);
  }

  function pin(field: MarketField) {
    const next = withMarketValue(draft, field, valueOf(draft, field), { source: "user", asOf: null, note: null });
    asks.set(next, { pin: [field] });
    form.change(next);
  }

  function refresh() {
    setRefreshing(true);
    void onRefresh()
      .then(() => toast.done({ key: "settings.reread" }))
      .catch(() => toast.failed({ retry: refresh }))
      .finally(() => setRefreshing(false));
  }

  /** What a row of a market-ish field needs. */
  function marketRow(field: MarketField, suggestion: Suggestion | null | undefined) {
    return {
      value: valueOf(draft, field),
      provenance: provenanceOf(draft, field),
      suggestion: suggestion ?? null,
      onCommit: (value: number) => setValueOf(field, value),
      onAccept: () => suggestion && accept(field, suggestion),
      onPin: () => pin(field),
    };
  }

  return (
    <div className="panel">
      <p className="kicker">{t("settings.kicker")}</p>
      <h2>{t("settings.title")}</h2>
      <p className="lede">{t("settings.lede")}</p>

      <section className="block">
        <h3>{t("settings.market")}</h3>
        <RatesPanel market={market} />
        <div className="row-actions" style={{ marginTop: 10 }}>
          <button
            className="quiet"
            type="button"
            disabled={refreshing}
            onClick={refresh}
          >
            {refreshing ? t("settings.reading") : t("settings.readAgain")}
          </button>
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.money")}</h3>
        <div className="fields">
          <div className="choice">
            <label><input type="radio" name="equityMode" checked={draft.equityMode === "percent"} onChange={() => set("equityMode", "percent")} /> {t("settings.equityPercentMode")}</label>
            <label><input type="radio" name="equityMode" checked={draft.equityMode === "eur"} onChange={() => set("equityMode", "eur")} /> {t("settings.equityFixedMode")}</label>
          </div>
          {draft.equityMode === "percent" ? (
            <Field key="percent" label={t("settings.equityPercent")} value={draft.equityPercent} check={notNegative} onCommit={(value) => value != null && set("equityPercent", value)} />
          ) : (
            <Field key="eur" label={t("settings.equityEur")} value={draft.equityEur} check={notNegative} onCommit={(value) => value != null && set("equityEur", value)} />
          )}
          <Field label={t("settings.fixedYears")} value={draft.fixedYears} check={between(0, draft.termYears, true)} onCommit={(value) => value != null && set("fixedYears", value)} />
          <div className="pair">
            <Field label={t("settings.termYears")} value={draft.termYears} check={positive} onCommit={(value) => value != null && set("termYears", value)} />
            <Field label={t("settings.budget")} value={draft.monthlyBudgetEur} optional onCommit={(value) => set("monthlyBudgetEur", value)} />
            <Field label={t("settings.target")} value={draft.targetEurPerM2} optional onCommit={(value) => set("targetEurPerM2", value)} />
          </div>
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.buyingCosts")}</h3>
        <p className="meta">{t("settings.buyingCostsNote")}</p>
        <div className="fields">
          <MarketFieldRow label={t("field.notary")} {...marketRow("notary", suggestions.notary)} />
          <MarketFieldRow label={t("field.register")} {...marketRow("register", suggestions.register)} />
          <MarketFieldRow label={t("field.commission")} {...marketRow("commission", suggestions.commission)} />
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.financing")}</h3>
        <div className="fields">
          <MarketFieldRow label={t("field.interest")} {...marketRow("interest", suggestions.interest)} />
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.heating")}</h3>
        <p className="meta">{t("settings.heatingNote")}</p>
        <div className="fields">
          {ENERGY_FIELDS.map((field) => (
            <MarketFieldRow
              key={field}
              label={t("fuel.perKwh", { fuel: t(`field.${field}`) })}
              hint={t(`fuel.${field}`)}
              unit="perKwh"
              check={positive}
              {...marketRow(field, suggestions.energy?.[field])}
            />
          ))}
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.owning")}</h3>
        <div className="fields">
          <div className="pair">
            <Field label={t("settings.maintenance")} value={draft.maintenanceEurPerM2Year} check={notNegative} onCommit={(value) => value != null && set("maintenanceEurPerM2Year", value)} />
            <Field label={t("settings.propertyTax")} value={draft.propertyTaxEurYear} check={notNegative} onCommit={(value) => value != null && set("propertyTaxEurYear", value)} />
            <Field label={t("settings.insurance")} value={draft.insuranceEurPerM2Year} check={notNegative} onCommit={(value) => value != null && set("insuranceEurPerM2Year", value)} />
            <Field label={t("settings.horizon")} value={draft.horizonYears} check={between(0, 50, true)} onCommit={(value) => value != null && set("horizonYears", value)} />
            <Field label={t("settings.equityReturn")} value={draft.equityReturnPercent} check={yearly} onCommit={(value) => value != null && set("equityReturnPercent", value)} />
            <Field label={t("settings.appreciation")} value={draft.appreciationPercent} check={yearly} onCommit={(value) => value != null && set("appreciationPercent", value)} />
            <Field label={t("settings.rentGrowth")} value={draft.rentGrowthPercent} check={yearly} onCommit={(value) => value != null && set("rentGrowthPercent", value)} />
          </div>
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.valueEstimate")}</h3>
        <div className="fields">
          <Field
            label={t("settings.costIndex")}
            value={draft.constructionCostIndex}
            optional
            check={between(50, 500)}
            onCommit={(value) =>
              form.change({
                ...draft,
                constructionCostIndex: value,
                constructionCostIndexProvenance: { source: value == null ? "builtin" : "user", asOf: null, note: null },
              })
            }
          />
        </div>
      </section>

      <section className="block">
        <h3>{t("settings.context")}</h3>
        <div className="fields">
          <label>
            {t("settings.defaultState")}
            <select value={draft.defaultState ?? ""} onChange={(event) => set("defaultState", event.target.value || null)}>
              <option value="">{t("settings.none")}</option>
              {states.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.name} · {state.tax}%
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

    </div>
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

/**
 * A field that can follow the market. The value, where it came from, and the figure on offer.
 */
function MarketFieldRow({
  label,
  hint,
  value,
  provenance,
  suggestion,
  unit = "percent",
  check = notNegative,
  onCommit,
  onAccept,
  onPin,
}: {
  label: string;
  /** A line that says what the field is for, shown under it. */
  hint?: string;
  value: number;
  provenance: Provenance;
  suggestion: Suggestion | null;
  /** How the value reads: a percentage or a price per kWh. */
  unit?: "percent" | "perKwh";
  check?: Check;
  onCommit: (value: number) => void;
  onAccept: () => void;
  onPin: () => void;
}) {
  const source = provenance.source;
  // The fields carry different scales: a rate in percent and a price per kWh. A relative
  // comparison says "different" for both without a threshold per scale.
  const differs = suggestion != null && Math.abs(suggestion.value - value) > Math.max(Math.abs(value), Math.abs(suggestion.value)) * 0.001;
  return (
    <div className="market-field">
      <div className="market-field-head">
        <Field label={label} value={value} check={check} onCommit={(next) => next != null && onCommit(next)} />
        <span className={`badge ${source}`}>{t(SOURCE_KEYS[source])}</span>
      </div>
      {hint ? <p className="meta">{hint}</p> : null}
      {provenance.asOf ? <p className="meta">{t("market.from", { note: provenance.note ?? t("market.theMarket"), date: provenance.asOf })}</p> : null}
      {suggestion ? (
        <div className="market-field-market">
          <p className="meta">{suggestion.detail}</p>
          <p className="meta">
            {t(
              suggestion.asOf
                ? suggestion.preliminary ? "market.asOfProvisional" : "market.sourceAsOf"
                : suggestion.preliminary ? "market.provisional" : "market.source",
              { source: suggestion.source, date: suggestion.asOf },
            )}
          </p>
          <div className="row-actions">
            {differs ? (
              <button type="button" className="quiet" onClick={onAccept}>
                {t("market.use", { value: suggestion.value.toFixed(unit === "perKwh" ? 4 : 2), unit: unit === "perKwh" ? "€/kWh" : "%" })}
              </button>
            ) : null}
            {provenance.source !== "user" ? (
              <button type="button" className="quiet" onClick={onPin}>
                {t("market.keepMine")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {provenance.source === "market" && !differs ? <p className="note">{t("market.following")}</p> : null}
    </div>
  );
}

/** Why a typed number is not taken, or null when it is. The server would replace such a figure with a default. */
type Check = (value: number) => Message | null;

const notNegative: Check = (value) => (value >= 0 ? null : { key: "settings.notNegative" });
const positive: Check = (value) => (value > 0 ? null : { key: "settings.positive" });

/** From `min` to `max`; `open` leaves `min` itself out. */
function between(min: number, max: number, open = false): Check {
  return (value) => ((open ? value > min : value >= min) && value <= max ? null : { key: "settings.between", params: { min: open ? 1 : min, max } });
}

const yearly: Check = (value) => (value > -100 && value <= 1000 ? null : { key: "settings.between", params: { min: -99, max: 1000 } });

/** A number that saves on Enter or on leaving the field, when it changed and is valid. */
function Field({
  label,
  value,
  onCommit,
  check,
  optional = false,
}: {
  label: string;
  value: number | null;
  onCommit: (value: number | null) => void;
  check?: Check;
  optional?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const errorId = useId();

  function commit() {
    if (draft == null) return;
    const text = draft.trim();
    const parsed = text === "" ? null : Number(text);
    const problem: Message | null =
      parsed == null ? (optional ? null : { key: "settings.notNumber" }) : !Number.isFinite(parsed) ? { key: "settings.notNumber" } : (check?.(parsed) ?? null);
    setError(problem);
    if (problem) return;
    setDraft(null);
    if (parsed !== value) onCommit(parsed);
  }

  return (
    <div>
      <label>
        {label}
        <input
          inputMode="decimal"
          value={draft ?? value ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      </label>
      {error ? (
        <p className="error" id={errorId}>
          {say(error)}
        </p>
      ) : null}
    </div>
  );
}
