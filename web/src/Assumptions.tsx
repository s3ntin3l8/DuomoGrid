import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { Assumptions, MarketSnapshot, Provenance, StateOption, Suggestion, Suggestions } from "./api";
import { Building, buildingSummary } from "./assumptions/Building";
import { BuyingCosts, buyingSummary } from "./assumptions/BuyingCosts";
import { AssumptionsLayout, SECTIONS, useCards, type Section } from "./assumptions/Layout";
import { valueOf, type MarketDraft, type MarketField } from "./assumptions/draft";
import { Financing, financingSummary } from "./assumptions/Financing";
import { Heating, heatingSummary } from "./assumptions/Heating";
import { Market, marketSummary } from "./assumptions/Market";
import { Money, moneySummary } from "./assumptions/Money";
import { Owning, owningSummary } from "./assumptions/Owning";
import type { PageEdits } from "./assumptions/Sets";
import { Where, whereSummary } from "./assumptions/Where";
import { t } from "./i18n";
import { Disclosure } from "./ui/Disclosure";
import { failed, type Failure } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";
import { useAutoSave } from "./ui/useAutoSave";
import { savedTermYears, trialAssumptions } from "./whatIf";
import "./assumptions.css";

type SaveOptions = { accept?: MarketField[]; pin?: MarketField[] };

/** The assumptions field each market-ish value and its origin are kept in. */
const FIELD_KEYS = {
  interest: ["interestPercent", "interestProvenance"],
  notary: ["notaryPercent", "notaryProvenance"],
  register: ["registerPercent", "registerProvenance"],
  commission: ["fallbackCommissionPercent", "commissionProvenance"],
  constructionCostIndex: ["constructionCostIndex", "constructionCostIndexProvenance"],
} as const;

function withMarketValue(values: Assumptions, field: MarketField, value: number, provenance: Provenance): Assumptions {
  if (field === "interest" || field === "notary" || field === "register" || field === "commission" || field === "constructionCostIndex") {
    const [key, origin] = FIELD_KEYS[field];
    return { ...values, [key]: value, [origin]: provenance };
  }
  return { ...values, energyRates: { ...values.energyRates, [field]: value, [`${field}Provenance`]: provenance } as Assumptions["energyRates"] };
}

/** Another rate keeps the repayment, so the term moves with it, as in the calculator. */
function atRate(values: Assumptions, field: MarketField, value: number): Assumptions {
  return field === "interest" ? trialAssumptions(values, { interestPercent: value }) : values;
}

export function AssumptionsForm({
  initial,
  states,
  market,
  suggestions,
  onSave,
  onRefresh,
  section,
  sets,
}: {
  /** The row of named sets, which has to know about the edits on this page. */
  sets?: (page: PageEdits) => ReactNode;
  /** The section the address names. The market and the building costs have links to them. */
  section?: string;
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
    // A typed figure stays in its field. Taking or pinning a market figure goes back.
    keepOnFailure: (next) => !asks.has(next),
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
  const fields = useRef<HTMLDivElement>(null);
  // Another set is being taken, so nothing may be changed meanwhile.
  const [held, setHeld] = useState(false);
  // Discarding starts the fields over, which drops what was typed into them and refused.
  const [generation, setGeneration] = useState(0);
  const page: PageEdits = {
    unsaved: () => form.unsaved() || fields.current?.querySelector('[aria-invalid="true"]') != null,
    canSave: form.unsaved,
    save: form.resend,
    discard: () => {
      form.discard();
      setGeneration((current) => current + 1);
    },
    settled: form.settled,
    hold: setHeld,
  };
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailure, setRefreshFailure] = useState<Failure | null>(null);
  const toast = useSaveToast();
  const [open, setOpen] = useState<Record<Section, boolean>>({
    money: true,
    financing: true,
    buying: false,
    heating: false,
    owning: false,
    building: section === "building",
    market: section === "market",
    where: false,
  });
  // The form stays mounted when only the address changes. Set while rendering, so the field is visible when it gets the focus.
  const [named, setNamed] = useState(section);
  if (named !== section) {
    setNamed(section);
    if (section === "building" || section === "market") setOpen((current) => ({ ...current, [section]: true }));
  }

  // The value estimate links here for the construction price index, and a plot's costs for the building price.
  useEffect(() => {
    const name = section === "market" ? "constructionCostIndex" : section === "building" ? "buildEurPerM2" : null;
    if (name) document.querySelector<HTMLElement>(`input[name="${name}"]`)?.focus();
  }, [section]);

  // A section the page does not have shows its top.
  useEffect(() => {
    if (section && !SECTIONS.some((item) => item.id === section)) window.scrollTo?.(0, 0);
  }, [section]);
  const cards = useCards();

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
    form.change(withMarketValue(atRate(draft, field, value), field, value, { source: "user", asOf: null, note: null }));
  }

  function setRepayment(percent: number) {
    const termYears = savedTermYears(draft.interestPercent, percent);
    // A fixed-rate period longer than the loan is the whole loan.
    form.change({ ...draft, termYears, fixedYears: Math.min(draft.fixedYears, termYears) });
  }

  function accept(field: MarketField, suggestion: Suggestion) {
    const provenance: Provenance = { source: "market", asOf: suggestion.asOf || null, note: suggestion.source };
    const next = withMarketValue(atRate(draft, field, suggestion.value), field, suggestion.value, provenance);
    asks.set(next, { accept: [field] });
    form.change(next);
  }

  function pin(field: MarketField) {
    const value = valueOf(draft, field);
    // An empty field has nothing to keep.
    if (value == null) return;
    const next = withMarketValue(draft, field, value, { source: "user", asOf: null, note: null });
    asks.set(next, { pin: [field] });
    form.change(next);
  }

  /** No index has no origin. */
  function clearIndex() {
    form.change({ ...draft, constructionCostIndex: null, constructionCostIndexProvenance: { source: "builtin", asOf: null, note: null } });
  }

  function refresh() {
    setRefreshing(true);
    void onRefresh()
      .then(() => {
        setRefreshFailure(null);
        toast.done({ key: "settings.reread" });
      })
      .catch((reason: unknown) => {
        setRefreshFailure(failed(reason));
        toast.failed({ retry: refresh });
      })
      .finally(() => setRefreshing(false));
  }

  const marketForm: MarketDraft = { draft, set, suggestions, setValueOf, accept, pin };
  const figures: Record<Section, string> = {
    money: moneySummary(draft),
    financing: financingSummary(draft),
    buying: buyingSummary(draft, states),
    heating: heatingSummary(marketForm),
    owning: owningSummary(),
    building: buildingSummary(draft),
    market: marketSummary(market),
    where: whereSummary(draft, states),
  };
  const content: Record<Section, ReactNode> = {
    money: <Money draft={draft} set={set} />,
    financing: <Financing {...marketForm} setRepayment={setRepayment} />,
    buying: <BuyingCosts {...marketForm} states={states} />,
    heating: <Heating {...marketForm} />,
    owning: <Owning draft={draft} set={set} />,
    building: <Building draft={draft} set={set} />,
    market: <Market form={marketForm} onClearIndex={clearIndex} market={market} refreshing={refreshing} failure={refreshFailure} onRefresh={refresh} />,
    where: <Where draft={draft} set={set} states={states} />,
  };

  return (
    <AssumptionsLayout section={section} figures={figures}>
      <h1>{t("settings.title")}</h1>
      <p className="lede">{t("settings.lede")}</p>
      {sets?.(page)}

      <div className="assumptions-sections" ref={fields} inert={held}>
        {SECTIONS.map((item) => (
          <Fragment key={item.id}>
            {item.id === "buying" ? <h2 className="assumptions-rare">{t("settings.rare")}</h2> : null}
            <Disclosure
              card={cards}
              id={`assumptions-${item.id}`}
              title={t(item.title)}
              summary={figures[item.id]}
              open={open[item.id]}
              onOpenChange={(next) => setOpen((current) => ({ ...current, [item.id]: next }))}
            >
              <Fragment key={generation}>{content[item.id]}</Fragment>
            </Disclosure>
          </Fragment>
        ))}
      </div>
    </AssumptionsLayout>
  );
}
