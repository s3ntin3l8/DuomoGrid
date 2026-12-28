import type { ReactNode } from "react";
import type { DeskListing, Flag } from "../api";
import { area, eur, landDigits, num, perM2Text, statusLabel, STATUSES, when, eventName, eventWhen, withPercent } from "../format";
import { t } from "../i18n";
import { ScoreRing } from "../ui/ScoreRing";
import { Rating } from "./Rating";
import { cashToMoveIn, listingKind, money, stated, rentInSub } from "./parts";
import { shownFlag } from "../analysisText";

const SEVERITY: Flag["severity"][] = ["bad", "warn", "good", "info"];

/** The server gives no one-line reason, so the gravest flag's title stands for it. */
function reason(row: DeskListing): string | null {
  // "Rental listing" only repeats what the ring says.
  const flags = row.analysis.flags
    .filter((flag) => flag.code !== "rental_listing")
    .sort((left, right) => SEVERITY.indexOf(left.severity) - SEVERITY.indexOf(right.severity));
  return flags[0] ? shownFlag(flags[0]).title : null;
}

/** The newest step of the price: what changed, and on which day when the desk saw it. */
function lastChange(row: DeskListing): { text: string; down: boolean } | null {
  const { points, lastChangeAt } = row.priceHistory;
  if (points.length < 2) return null;
  const change = points[points.length - 1]!.priceEur - points[points.length - 2]!.priceEur;
  if (change === 0) return null;
  const amount = `${change < 0 ? "−" : "+"}${eur(Math.abs(change))}`;
  // A step from the portal's undated earlier price has no day.
  const at = points[points.length - 1]!.at;
  return { text: lastChangeAt && at ? t("listing.changeOn", { amount, date: when(lastChangeAt) }) : amount, down: change < 0 };
}

type FigureProps = { label: string; value: string; sub?: string | null; tone?: "down" | "up" };

function Figure({ label, value, sub, tone }: FigureProps) {
  return (
    <div className="lp-figure">
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        {sub ? <span className={tone ? `lp-sub ${tone}` : "lp-sub"}>{sub}</span> : null}
      </dd>
    </div>
  );
}

/** The newest price step, shown under the price. */
function changeSub(row: DeskListing): Pick<FigureProps, "sub" | "tone"> {
  const change = lastChange(row);
  return { sub: change?.text, tone: change ? (change.down ? "down" : "up") : undefined };
}

/** A figure the response does not carry is left out, with its label. */
function known(label: string, value: number | null | undefined, text: (value: number) => string, more: Pick<FigureProps, "sub" | "tone"> = {}): FigureProps | null {
  return value == null ? null : { label, value: text(value), ...more };
}

/** The district band, else the area the price per m² is worked out on. */
function perM2Sub({ districtSaleBand: band, listing }: DeskListing): string | null {
  if (band) return t("listing.district", { band: band.band });
  return listing.livingAreaM2 ? area(listing.livingAreaM2) : null;
}

/** "38 % of your income", or null while the income or the cost is unknown. */
function incomeShare({ analysis }: DeskListing): string | null {
  const share = analysis.incomeSharePercent;
  return share == null ? null : t("listing.ofIncome", { percent: withPercent(num(share, 0), true) });
}

function homeFigures(row: DeskListing, budgetEur: number | null): FigureProps[] {
  const { listing, analysis } = row;
  const monthly = analysis.monthlyTotal ?? analysis.monthlyPartial;
  const monthlySub = [
    analysis.monthlyTotal == null && monthly != null ? t("detail.knownSoFar") : null,
    budgetEur != null ? t("listing.limit", { amount: eur(budgetEur) }) : null,
    incomeShare(row),
  ]
    .filter(Boolean)
    .join(" · ");
  return [
    { label: t("detail.price"), value: money(listing.priceEur), ...changeSub(row) },
    { label: t("compare.perM2"), value: perM2Text(true, analysis.pricePerLivingM2) ?? t("ui.limit.notStated"), sub: perM2Sub(row) },
    { label: t("detail.eachMonth"), value: money(monthly), sub: monthlySub },
    { label: t("detail.cashToClose"), value: money(analysis.cashToCloseEur) },
  ];
}

/** The local comparative rent where the response carries it, else what a purchase shows there. */
function rentPerM2Sub(row: DeskListing): string | null {
  const range = row.localRentRange;
  return range ? t("listing.localRent", { low: num(range.lowEurPerM2, 2), high: num(range.highEurPerM2, 2) }) : perM2Sub(row);
}

function rentFigures(row: DeskListing): (FigureProps | null)[] {
  const { listing, analysis } = row;
  return [
    known(t("detail.coldRent"), stated(row).coldRentEur ?? listing.priceEur, eur, changeSub(row)),
    known(t("compare.perM2"), analysis.rentPerM2, (value) => perM2Text(false, value)!, { sub: rentPerM2Sub(row) }),
    known(t("detail.warmRent"), listing.warmRentEur, eur, { sub: incomeShare(row) }),
    known(t("kind.toMoveIn"), cashToMoveIn(listing), eur, { sub: t("kind.toMoveInSub") }),
  ];
}

function plotFigures(row: DeskListing): (FigureProps | null)[] {
  const { listing, analysis, bodenrichtwert: land } = row;
  let value = land?.status === "published" && land.eurPerM2 != null ? t("kind.landValue", { amount: eur(land.eurPerM2, landDigits(land.eurPerM2)) }) : null;
  if (value && listing.locationPrecision === "approximate") value += t("detail.approximate");
  const base = listing.priceEur == null ? null : listing.priceEur + (analysis.parkingEur ?? 0);
  const share = base && analysis.extraEur != null ? (analysis.extraEur / base) * 100 : null;
  return [
    known(t("detail.price"), listing.priceEur, eur, changeSub(row)),
    known(t("kind.perM2Land"), analysis.pricePerPlotM2, eur, { sub: value }),
    known(t("calc.buyingTotal"), analysis.extraEur, eur, { sub: share == null ? null : t("calc.ofPrice", { percent: num(share, 1) }) }),
    known(t("detail.cashToClose"), analysis.cashToCloseEur, eur),
  ];
}

function multiFigures(row: DeskListing, budgetEur: number | null): (FigureProps | null)[] {
  const { listing, analysis } = row;
  const share = incomeShare(row);
  return [
    known(t("detail.price"), listing.priceEur, eur, changeSub(row)),
    // The share is of the whole building's cost, so that cost is shown with it, apart from the owner's share.
    share == null ? null : known(t("detail.eachMonth"), analysis.monthlyTotal, eur, { sub: share }),
    known(t("compare.perM2"), analysis.pricePerLivingM2, (value) => perM2Text(true, value)!, { sub: perM2Sub(row) }),
    known(t("kind.rentIn"), analysis.monthlyRentEur, eur, { sub: rentInSub(row) }),
    known(t("kind.ownShare"), analysis.monthlyOwnShareEur, eur, { sub: budgetEur == null ? null : t("listing.limit", { amount: eur(budgetEur) }) }),
    known(t("kind.grossYield"), analysis.grossYield, (value) => withPercent(num(value, 1))),
    known(t("kind.netYield"), analysis.netYield, (value) => withPercent(num(value, 1))),
  ];
}

export function VerdictCard({
  row,
  budgetEur,
  onStatus,
  onQuestions,
  onAsk,
  details,
}: {
  row: DeskListing;
  /** The household's monthly limit, when one is set. */
  budgetEur: number | null;
  onStatus: (status: string) => void;
  onQuestions: () => void;
  /** On a phone the listing's own bar has this button instead. */
  onAsk: (opener: HTMLElement) => void;
  /** What the chosen status holds, under its buttons. */
  details?: ReactNode;
}) {
  const { listing, analysis } = row;
  const kind = listingKind(listing);
  let found: (FigureProps | null)[];
  if (kind === "rent") found = rentFigures(row);
  else if (kind === "plot") found = plotFigures(row);
  else if (kind === "multi") found = multiFigures(row, budgetEur);
  else found = homeFigures(row, budgetEur);
  const figures = found.filter((figure): figure is FigureProps => figure != null);
  const why = reason(row);
  const next = row.nextEvent;
  return (
    <aside className="lp-card" aria-label={t("listing.verdictCard")}>
      <Rating row={row} />
      <div className="lp-verdict">
        {kind === "rent" || kind === "plot" ? (
          <p className="lp-unscored">{t(kind === "rent" ? "kind.rentNotScored" : "kind.plotNotScored")}</p>
        ) : (
          <ScoreRing score={analysis.score} verdict={analysis.score == null ? undefined : analysis.verdict} />
        )}
        {why ? <p className="lp-reason">{why}</p> : null}
        {analysis.scoreCappedByBudget ? <p className="lp-capped">{t(analysis.monthlyOwnShareEur != null ? "listing.scoreCappedByShare" : "listing.scoreCappedByBudget", { score: num(analysis.score!, 0) })}</p> : null}
      </div>
      {figures.length > 0 ? (
        <dl className="lp-figures">
          {figures.map((figure) => (
            <Figure key={figure.label} {...figure} />
          ))}
        </dl>
      ) : null}
      <div className="lp-decide">
        <div className="lp-status" role="group" aria-label={t("detail.status")}>
          {STATUSES.map((status) => (
            <button key={status} type="button" aria-pressed={row.status === status} onClick={() => row.status !== status && onStatus(status)}>
              {statusLabel(status, kind === "rent")}
            </button>
          ))}
        </div>
        {details}
        {next ? (
          <p className="meta lp-next">
            {eventName(next)} · {eventWhen(next)}
          </p>
        ) : null}
        <button className="lp-accent" type="button" onClick={onQuestions}>
          {t("listing.draftQuestions")}
        </button>
        <button className="quiet lp-ask" type="button" onClick={(event) => onAsk(event.currentTarget)}>
          {t("nav.askAssistant")}
        </button>
      </div>
    </aside>
  );
}
