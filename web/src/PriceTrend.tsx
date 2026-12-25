import type { DeskListing } from "./api";
import { eur } from "./format";
import { plural } from "./i18n";

const DAY_MS = 86_400_000;
const WIDTH = 56;
const HEIGHT = 20;

/** A step line of the prices, evenly spaced: the shape of the changes, not their dates. */
function linePoints(prices: number[]): string {
  const low = Math.min(...prices);
  const span = Math.max(...prices) - low;
  const y = (price: number) => (span === 0 ? HEIGHT / 2 : 5 + (1 - (price - low) / span) * (HEIGHT - 10));
  const step = (WIDTH - 4) / prices.length;
  return prices.map((price, index) => `${2 + index * step},${y(price)} ${2 + (index + 1) * step},${y(price)}`).join(" ");
}

/** The observed prices as a small line with the same in words. Nothing for a price that is not known. */
export function PriceTrend({ row }: { row: DeskListing }) {
  const { points, totalChangeEur, lastChangeAt } = row.priceHistory;
  if (row.listing.priceEur == null || points.length === 0) return null;
  const change = totalChangeEur ?? 0;
  let text: string;
  let tone = "";
  if (Math.abs(change) >= 0.5) {
    text = `${change < 0 ? "−" : "+"}${eur(Math.abs(change))}`;
    tone = change < 0 ? " down" : " up";
  } else {
    const since = lastChangeAt ?? points.find((point) => point.at != null)?.at;
    const days = since ? Math.floor((Date.now() - Date.parse(since)) / DAY_MS) : 0;
    // On the first day there is nothing to say yet.
    if (!(days >= 1)) return null;
    text = plural(days, "row.unchanged.one", "row.unchanged.other");
  }
  return (
    <span className={`sl-trend${tone}`}>
      <svg aria-hidden="true" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <polyline points={linePoints(points.map((point) => point.priceEur))} />
      </svg>
      <small>{text}</small>
    </span>
  );
}
