import type { ReactNode } from "react";
import type { ResolvedInput, Valuation, ValuationMethod } from "./api";
import { area, eur, fixed, num, upTo, withPercent } from "./format";
import { t } from "./i18n";
import { Tag } from "./ui/Tag";

type Origin = "yours" | "published" | "tax" | "saved" | "listing" | "assumed";

const ORIGINS: Record<NonNullable<ResolvedInput<unknown>["origin"]>, Origin> = {
  owner: "yours",
  // The owner types the index into the assumptions.
  assumptions: "yours",
  bodenrichtwert: "published",
  rentIndex: "published",
  census2022: "published",
  savedRentals: "saved",
  listing: "listing",
  default: "assumed",
};

type Step = { label: string; value: string; origin?: Origin | null; note?: string; total?: boolean };

function input<T>(label: string, resolved: ResolvedInput<T>, format: (value: T) => string): Step {
  const note = [resolved.count != null ? t("estimate.rentals", { count: resolved.count }) : "", resolved.caveat ?? ""].filter(Boolean).join(" ");
  return {
    label,
    value: resolved.value == null ? "—" : format(resolved.value),
    origin: resolved.origin ? ORIGINS[resolved.origin] : null,
    note: note || undefined,
  };
}

const perM2 = (value: number | null) => t("estimate.perM2", { amount: eur(value, value != null && value % 1 ? 2 : 0) });
const percent = (value: number) => withPercent(upTo(value, 2));
const years = (value: number) => t("estimate.years", { count: upTo(value, 1) });

function pointsStep({ inputs, modernisationPointsNeeded }: Valuation, yearBuilt: number | null): Step {
  if (!modernisationPointsNeeded) return { label: t("estimate.step.points"), value: t("estimate.points.notNeeded", { year: String(yearBuilt) }) };
  return input(t("estimate.step.points"), inputs.modernisationPoints, (value) => num(value));
}

function landSteps({ inputs }: Valuation, total: number): Step[] {
  return [
    input(t("estimate.step.landEurPerM2"), inputs.landEurPerM2, perM2),
    input(t("estimate.step.plot"), inputs.plotAreaM2, area),
    input(t("estimate.step.share"), inputs.ownershipShare, (value) => upTo(value, 5)),
    { label: t("estimate.step.land"), value: eur(total), total: true },
  ];
}

function costSteps(valuation: Valuation, cost: Extract<NonNullable<Valuation["cost"]>, { value: number }>, yearBuilt: number | null): Step[] {
  const { inputs } = valuation;
  const house = [
    inputs.kind.value ? t(`estimate.kind.${inputs.kind.value}`) : "",
    inputs.storeys.value ? t(`estimate.storeys.${inputs.storeys.value}`) : "",
    t(inputs.cellar.value ? "estimate.cellar.yes" : "estimate.cellar.no"),
    inputs.attic.value ? t(`estimate.attic.${inputs.attic.value}`) : "",
  ];
  return [
    ...landSteps(valuation, cost.landEur),
    { label: t("estimate.step.houseType"), value: house.join(" · "), origin: "yours" },
    input(t("estimate.step.level"), inputs.standardLevel, (value) => upTo(value, 2)),
    { label: t("estimate.step.costFigure"), value: perM2(cost.costFigureEurPerM2), origin: "published" },
    input(t("estimate.step.floorArea"), inputs.grossFloorAreaM2, area),
    input(t("estimate.step.index"), inputs.constructionCostIndex, (value) => upTo(value, 1)),
    { label: t("estimate.step.newBuild"), value: eur(cost.newBuildCostEur), total: true },
    input(t("estimate.step.age"), inputs.age, years),
    pointsStep(valuation, yearBuilt),
    { label: t("estimate.step.remaining"), value: years(cost.remainingLifeYears) },
    { label: t("estimate.step.ageFactor"), value: fixed(cost.ageFactor, 3), origin: "published" },
    { label: t("estimate.step.building"), value: eur(cost.buildingEur), total: true },
    {
      label: t("estimate.step.outdoor"),
      value: eur(cost.outdoorWorksEur),
      origin: cost.outdoorWorksGiven ? "yours" : null,
      note: cost.outdoorWorksGiven ? undefined : t("estimate.step.outdoorNone"),
    },
    { label: t("estimate.step.preliminary"), value: eur(cost.preliminaryEur), total: true },
    { label: t("estimate.step.marketFactor"), value: upTo(cost.marketFactor, 3), origin: cost.marketFactorSource === "owner" ? "yours" : "tax" },
    { label: t("estimate.method.cost"), value: eur(cost.value), total: true },
  ];
}

function incomeSteps(valuation: Valuation, income: Extract<NonNullable<Valuation["income"]>, { value: number }>, yearBuilt: number | null): Step[] {
  const { inputs } = valuation;
  const parking = inputs.parkingRentEur.value;
  return [
    input(t("estimate.step.rent"), inputs.rentEurPerM2, perM2),
    input(t("estimate.step.living"), inputs.livingAreaM2, area),
    ...(parking != null ? [input(t("estimate.step.parkingRent"), inputs.parkingRentEur, (value) => eur(value))] : []),
    { label: t("estimate.step.grossRent"), value: eur(income.grossRentEur), total: true },
    { label: t("estimate.step.administration"), value: eur(-income.costs.administrationEur), origin: "published" },
    { label: t("estimate.step.upkeep"), value: eur(-income.costs.upkeepEur), origin: "published" },
    {
      label: t("estimate.step.rentLoss"),
      value: eur(-income.costs.rentLossEur),
      origin: "published",
      note: t("estimate.step.costsNote", { year: income.costs.year }),
    },
    { label: t("estimate.step.netRent"), value: eur(income.netRentEur), total: true },
    ...landSteps(valuation, income.landValueEur),
    { label: t("estimate.step.yield"), value: percent(income.yieldPercent), origin: income.yieldBasis === "owner" ? "yours" : "tax" },
    { label: t("estimate.step.landReturn"), value: eur(-income.landReturnEur) },
    { label: t("estimate.step.buildingRent"), value: eur(income.buildingNetRentEur), total: true },
    pointsStep(valuation, yearBuilt),
    { label: t("estimate.step.remaining"), value: years(income.remainingLifeYears) },
    { label: t("estimate.step.factor"), value: fixed(income.annuityFactor, 2) },
    { label: t("estimate.step.building"), value: eur(income.buildingValueEur), total: true },
    { label: t("estimate.step.plusLand"), value: eur(income.landValueEur) },
    {
      label: t("estimate.method.income"),
      value: eur(income.value),
      total: true,
      note: income.landReturnNotCovered ? t("estimate.step.notCovered") : undefined,
    },
  ];
}

function comparisonSteps(valuation: Valuation, comparison: Extract<NonNullable<Valuation["comparison"]>, { basis: string }>): Step[] {
  const span = (range: { low: number | null; high: number | null }, format: (value: number) => string) => {
    if (range.low != null && range.high != null) return t("estimate.range", { low: format(range.low), high: format(range.high) });
    if (range.low != null) return t("estimate.from", { amount: format(range.low) });
    return t("estimate.upTo", { amount: format(range.high!) });
  };
  const money = (value: number) => eur(value);
  const price: Step =
    comparison.basis === "salePrices"
      ? {
          label: t("estimate.step.salePrice"),
          value: span(comparison.eurPerM2, perM2),
          origin: "published",
          note: t("estimate.step.saleBand", { name: comparison.band.name, year: comparison.band.year, group: t(`band.${comparison.band.group}`) }),
        }
      : comparison.basis === "askingPrices"
        ? {
            label: t("estimate.step.askingPrice"),
            value: perM2(comparison.eurPerM2),
            origin: "saved",
            note: t("estimate.step.askingNote", { count: comparison.count }),
          }
        : { label: t("estimate.step.comparable"), value: perM2(comparison.eurPerM2), origin: "yours" };
  return [
    price,
    input(t("estimate.step.living"), valuation.inputs.livingAreaM2, area),
    {
      label: t("estimate.step.home"),
      value: comparison.basis === "salePrices" ? span(comparison.homeEur, money) : eur(comparison.homeEur),
      total: true,
    },
    ...(comparison.parkingEur != null ? [{ label: t("estimate.step.parking"), value: eur(comparison.parkingEur), origin: "listing" as const }] : []),
    {
      label: t("estimate.method.comparison"),
      value: comparison.basis === "salePrices" ? span(comparison.value, money) : eur(comparison.value),
      total: true,
    },
  ];
}

function stepsOf(method: ValuationMethod, valuation: Valuation, yearBuilt: number | null): Step[] {
  const { cost, income, comparison } = valuation;
  if (method === "cost") return cost && cost.value !== null ? costSteps(valuation, cost, yearBuilt) : [];
  if (method === "income") return income && income.value !== null ? incomeSteps(valuation, income, yearBuilt) : [];
  return comparison && comparison.value !== null ? comparisonSteps(valuation, comparison) : [];
}

/** A method's calculation, line by line, each figure that goes in with where it comes from. */
export function ValuationSteps({ method, valuation, yearBuilt }: { method: ValuationMethod; valuation: Valuation; yearBuilt: number | null }): ReactNode {
  return (
    <dl className="estimate-steps">
      {stepsOf(method, valuation, yearBuilt).map((step) => (
        <div key={step.label} className={step.total ? "estimate-step total" : "estimate-step"}>
          <dt>{step.label}</dt>
          <dd>
            <span>{step.value}</span>
            {step.origin ? <Tag tone={step.origin === "yours" ? "info" : "neutral"}>{t(`estimate.origin.${step.origin}`)}</Tag> : null}
          </dd>
          {step.note ? <dd className="estimate-step-note">{step.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
