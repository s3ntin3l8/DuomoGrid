import type { DeskListing } from "./api";
import { eur, moveLabel, when } from "./format";
import { handMade } from "./handMade";
import { plural, t } from "./i18n";

type History = DeskListing["priceHistory"];
type Point = History["points"][number];

const WIDTH = 560;
const HEIGHT = 120;
const PAD = 10;
const PORTAL_GUTTER = 44;

/** A step line: a price holds until the next one is seen. Dated points sit on a time axis, the portal's undated one at the left. */
function StepChart({ history, label }: { history: History; label: string }) {
  const points = history.points;
  const prices = points.map((point) => point.priceEur);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const span = high - low || 1;
  // With one price throughout the line sits in the middle, not on the bottom edge.
  const y = (value: number) => (high === low ? HEIGHT / 2 : PAD + (1 - (value - low) / span) * (HEIGHT - 2 * PAD));
  const dated = points.filter((point): point is Point & { at: string } => point.at != null);
  const hasPortal = points.some((point) => point.at == null);
  const left = hasPortal ? PORTAL_GUTTER : PAD;
  const start = dated.length ? Date.parse(dated[0].at) : 0;
  const end = Math.max(Date.now(), dated.length ? Date.parse(dated[dated.length - 1].at) : 0);
  const range = end - start || 1;
  const x = (point: Point) => (point.at == null ? PAD : left + ((Date.parse(point.at) - start) / range) * (WIDTH - left - PAD));
  let path = "";
  points.forEach((point, index) => {
    path += index === 0 ? `M${x(point)},${y(point.priceEur)}` : `H${x(point)}V${y(point.priceEur)}`;
  });
  path += `H${WIDTH - PAD}`;
  return (
    <svg className="chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} preserveAspectRatio="none">
      <path d={path} />
      {/* A zero-length round-capped stroke stays a circle however the chart is stretched. */}
      {points.map((point, index) => (
        <g key={`${point.at ?? "portal"}-${index}`}>
          <path className="dot" d={`M${x(point)},${y(point.priceEur)}h0`} />
          {point.at == null ? <path className="dot hollow" d={`M${x(point)},${y(point.priceEur)}h0`} /> : null}
        </g>
      ))}
    </svg>
  );
}

export function PriceHistoryBlock({ row }: { row: DeskListing }) {
  const history = row.priceHistory;
  const rent = row.listing.offer === "rent";
  if (history.points.length === 0) return null;
  const noun = rent ? t("history.coldRent") : t("history.askingPrice");
  const cut = history.reductions;
  const summary: string[] = [];
  summary.push(
    history.startedBasis === "portal"
      ? plural(history.daysOnMarket, "history.onPortal.one", "history.onPortal.other", { date: when(history.startedAt) })
      : handMade(row.listing)
        ? plural(history.daysOnMarket, "add.inList.one", "add.inList.other")
        : plural(history.daysOnMarket, "history.inList.one", "history.inList.other"),
  );
  if (history.points.length < 2) summary.push(t("history.unchanged", { noun }));
  else if (history.totalChangeEur != null && history.firstKnownPriceEur != null) {
    const change = moveLabel(history.totalChangePct);
    const key = history.totalChangeEur < 0 ? "history.down" : history.totalChangeEur > 0 ? "history.up" : "history.same";
    summary.push(
      t(key, {
        noun,
        amount: eur(Math.abs(history.totalChangeEur)),
        change: change ? ` (${change})` : "",
        first: eur(history.firstKnownPriceEur),
      }),
    );
  }
  if (cut > 0) summary.push(plural(cut, "history.cut.one", "history.cut.other"));
  if (history.increases > 0) summary.push(plural(history.increases, "history.raised.one", "history.raised.other"));
  const prices = history.points.map((point) => eur(point.priceEur)).join(t("history.chartThen"));
  const chartLabel = t("history.chartLabel", { noun, prices });
  return (
    <section className="block">
      <h3>{t("history.title")}</h3>
      <p>{summary.join(" ")}</p>
      {history.points.length >= 2 ? <StepChart history={history} label={chartLabel} /> : null}
      <dl>
        {history.points.map((point, index) => {
          const previous = index > 0 ? history.points[index - 1].priceEur : null;
          const step = previous != null ? point.priceEur - previous : 0;
          const delta = previous != null && step !== 0 ? ` (${step < 0 ? "−" : "+"}${eur(Math.abs(step))})` : "";
          return (
            <div className="line" key={`${point.at ?? "portal"}-${index}`}>
              <dt>{point.at ? when(point.at) : t("history.earlierPortal")}</dt>
              <dd>
                {eur(point.priceEur)}
                {delta}
              </dd>
            </div>
          );
        })}
      </dl>
      {history.points.some((point) => point.at == null) ? (
        <p className="meta">{t("history.portalNote")}</p>
      ) : null}
      {history.points.length > 1 ? <p className="meta">{t("history.datedNote")}</p> : null}
    </section>
  );
}
