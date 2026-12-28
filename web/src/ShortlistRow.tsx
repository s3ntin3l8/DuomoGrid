import { useContext, type Ref } from "react";
import type { DeskListing } from "./api";
import { area, eur, eventSoon, historyText, historyTone, monthDay, perM2Text, propertyLabel, plain } from "./format";
import { t } from "./i18n";
import { OpinionMarks } from "./OpinionMarks";
import { DeskHousehold } from "./opinions";
import { PriceTrend } from "./PriceTrend";
import { formatRoute } from "./route";
import { ScoreBadge } from "./ScoreBadge";
import { StoredImage } from "./StoredImage";

/** Where it is, what it is and how big: whatever the exposé stated. */
export function facts(row: DeskListing, withRooms = true): string {
  const { district, city, propertyType, livingAreaM2, plotAreaM2, rooms } = row.listing;
  const size =
    propertyType === "land"
      ? plotAreaM2 != null ? t("row.landArea", { area: area(plotAreaM2) }) : null
      : livingAreaM2 != null ? area(livingAreaM2) : null;
  return [
    [district, city].filter(Boolean).join(", "),
    propertyLabel(propertyType),
    size,
    withRooms && rooms != null ? t("detail.rooms", { rooms: plain(rooms) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function priceText(row: DeskListing): string {
  const { priceEur } = row.listing;
  return priceEur == null ? t("row.priceNotStated") : eur(priceEur);
}

/** The price, and what comes with it each month: the cost of a purchase, or cold and warm rent. */
function PriceLine({ row }: { row: DeskListing }) {
  const { offer, priceEur, warmRentEur, propertyType } = row.listing;
  const { monthlyTotal, monthlyPartial } = row.analysis;
  if (offer === "rent") {
    const cold = priceEur == null ? t("row.priceNotStated") : t("row.cold", { amount: eur(priceEur) });
    return (
      <span className="sl-price">
        {cold}
        {warmRentEur != null ? <small> · {t("row.warm", { amount: eur(warmRentEur) })}</small> : null}
      </span>
    );
  }
  const monthly =
    propertyType === "land"
      ? null
      : monthlyTotal != null
        ? t("row.month", { amount: eur(monthlyTotal) })
        : monthlyPartial != null
          ? t("row.knownSoFar", { amount: eur(monthlyPartial) })
          : null;
  return (
    <span className="sl-price">
      {priceText(row)}
      {monthly ? <small> · {monthly}</small> : null}
    </span>
  );
}

function PriceMove({ row }: { row: DeskListing }) {
  const buy = row.listing.offer === "buy";
  const figure = perM2Text(buy, buy ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2);
  const text = [figure, historyText(row.priceHistory)].filter(Boolean).join(" · ");
  if (!text) return null;
  const tone = historyTone(row.priceHistory);
  return <small className={tone ? `sl-move ${tone}` : "sl-move"}>{text}</small>;
}

/** What comes next and where an offer stands. */
function marks(row: DeskListing): string[] {
  const found: string[] = [];
  // Only a passed, bought or rented row gets here with a date: the others are drawn as `OfflineRow`.
  if (row.offlineSince) found.push(t("offline.tag", { date: monthDay(row.offlineSince) }));
  const event = row.nextEvent;
  if (event) {
    const when = eventSoon(event);
    if (event.kind === "viewing") found.push(t("row.viewing", { when }));
    else if (event.kind === "deadline") found.push(t("row.deadline", { when }));
    else found.push(`${event.title || t("row.appointment")} ${when}`);
  }
  const offer = row.offer;
  if (offer?.eur != null) {
    const made = t("row.offer", { amount: eur(offer.eur) });
    found.push(offer.answer ? `${made}, ${t(`row.answer.${offer.answer}`)}` : made);
  }
  if (row.status === "won" && row.agreedPriceEur != null) {
    found.push(t(row.listing.offer === "rent" ? "row.rented" : "row.bought", { amount: eur(row.agreedPriceEur) }));
  }
  // The reason outlives the status on the server, but only means something while the listing is passed.
  if (row.status === "pass" && row.passReason) found.push(t("row.passed", { reason: t(`row.reason.${row.passReason}`) }));
  return found;
}

export function ShortlistRow({
  row,
  selected,
  picked,
  onPick,
  onChoose,
  ref,
}: {
  row: DeskListing;
  selected: boolean;
  picked: boolean;
  onPick: () => void;
  /** A press on the row beside its title and checkbox, or the title taking focus. */
  onChoose: (how: "press" | "focus") => void;
  ref?: Ref<HTMLLIElement>;
}) {
  const next = marks(row);
  const household = useContext(DeskHousehold);
  const note = row.notes.split("\n").map((line) => line.trim()).find(Boolean);
  return (
    <li
      ref={ref}
      className={selected ? "sl-row on" : "sl-row"}
      onClick={(event) => {
        // The title, the checkbox and a failed cover's "Try again" do their own thing.
        if (!(event.target as Element).closest("a, label, button")) onChoose("press");
      }}
    >
      <label className="sl-pick">
        <input type="checkbox" aria-label={t("app.compareListing", { title: row.listing.title })} checked={picked} onChange={onPick} />
      </label>
      {row.coverUrl ? <StoredImage className="sl-thumb" copyPath={row.coverCopyPath} url={row.coverUrl} alt="" retry="mark" /> : <span className="sl-thumb" />}
      <span className="sl-text">
        <a className="sl-title" href={formatRoute({ screen: "listing", id: row.id })} onFocus={() => onChoose("focus")}>
          {row.listing.title}
        </a>
        <small>{facts(row)}</small>
        <span className="sl-priceline">
          <PriceLine row={row} />
          <PriceTrend row={row} />
        </span>
        <PriceMove row={row} />
        {note ? <small className="sl-note">{t("row.note", { note })}</small> : null}
        {next.length > 0 ? (
          <span className="sl-marks">
            {next.map((mark) => (
              <span key={mark} className="ui-tag ui-tag-neutral">{mark}</span>
            ))}
          </span>
        ) : null}
        <OpinionMarks row={row} people={household?.people ?? []} />
      </span>
      <ScoreBadge row={row} />
    </li>
  );
}
