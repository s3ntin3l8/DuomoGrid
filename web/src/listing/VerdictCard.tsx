import type { ReactNode } from "react";
import type { DeskListing, Flag } from "../api";
import { area, eur, perM2Text, statusLabel, STATUSES, when, eventWhen } from "../format";
import { t } from "../i18n";
import { ScoreRing } from "../ui/ScoreRing";
import { money } from "./parts";

const SEVERITY: Flag["severity"][] = ["bad", "warn", "good", "info"];

/** The server gives no one-line reason, so the gravest flag's title stands for it. */
function reason(row: DeskListing): string | null {
  if (row.listing.offer === "rent") return t("detail.rentNotScored");
  const flags = [...row.analysis.flags].sort((left, right) => SEVERITY.indexOf(left.severity) - SEVERITY.indexOf(right.severity));
  return flags[0]?.title ?? null;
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

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string | null; tone?: "down" | "up" }) {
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

export function VerdictCard({
  row,
  budgetEur,
  onStatus,
  onQuestions,
  details,
}: {
  row: DeskListing;
  /** The household's monthly limit, when one is set. */
  budgetEur: number | null;
  onStatus: (status: string) => void;
  onQuestions: () => void;
  /** What the chosen status holds, under its buttons. */
  details?: ReactNode;
}) {
  const { listing, analysis, districtSaleBand: band } = row;
  const buy = listing.offer === "buy";
  const change = lastChange(row);
  const perM2 = buy ? analysis.pricePerLivingM2 : analysis.rentPerM2;
  const whole = buy && listing.propertyType === "multi";
  const monthly = buy ? (analysis.monthlyTotal ?? analysis.monthlyPartial) : listing.warmRentEur;
  const monthlySub = [
    !buy ? t("detail.warmRent") : null,
    whole ? t("detail.wholeBuilding") : null,
    buy && analysis.monthlyTotal == null && monthly != null ? t("detail.knownSoFar") : null,
    buy && budgetEur != null ? t("listing.limit", { amount: eur(budgetEur) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const why = reason(row);
  const next = row.nextEvent;
  return (
    <aside className="lp-card" aria-label={t("listing.verdictCard")}>
      <div className="lp-verdict">
        <ScoreRing score={analysis.score} verdict={analysis.score == null ? undefined : analysis.verdict} />
        {why ? <p className="lp-reason">{why}</p> : null}
      </div>
      <dl className="lp-figures">
        <Figure
          label={buy ? t("detail.price") : t("detail.coldRent")}
          value={money(listing.priceEur)}
          sub={change?.text}
          tone={change ? (change.down ? "down" : "up") : undefined}
        />
        <Figure
          label={t("compare.perM2")}
          value={perM2Text(buy, perM2) ?? t("ui.limit.notStated")}
          sub={buy && band ? t("listing.district", { band: band.band }) : listing.livingAreaM2 ? area(listing.livingAreaM2) : null}
        />
        <Figure label={t("detail.eachMonth")} value={money(monthly)} sub={monthlySub} />
        <Figure label={buy ? t("detail.cashToClose") : t("detail.deposit")} value={money(buy ? analysis.cashToCloseEur : listing.depositEur)} />
      </dl>
      <div className="lp-decide">
        <div className="lp-status" role="group" aria-label={t("detail.status")}>
          {STATUSES.map((status) => (
            <button key={status} type="button" aria-pressed={row.status === status} onClick={() => row.status !== status && onStatus(status)}>
              {statusLabel(status)}
            </button>
          ))}
        </div>
        {details}
        {next ? (
          <p className="meta lp-next">
            {next.title || t(`event.${next.kind}`)} · {eventWhen(next)}
          </p>
        ) : null}
        <button className="lp-accent" type="button" onClick={onQuestions}>
          {t("listing.draftQuestions")}
        </button>
      </div>
    </aside>
  );
}
