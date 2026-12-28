import { Fragment, useContext, useState, type ReactNode } from "react";
import { bandRange } from "../../src/domain/analyze";
import type { Assumptions, DeskListing, Place } from "./api";
import { bestOf, columnOf, compareVerdict, monthlyOf, openPoints, rentOrBuy, runningOf } from "./compareModel";
import { area, eur, num, perM2Text, propertyLabel, withPercent } from "./format";
import { plural, t, type MessageKey } from "./i18n";
import { DeskPlaces, distanceText } from "./places";
import { TravelNote, travelText } from "./PlaceTravel";
import { formatRoute } from "./route";
import { ScoreBadge } from "./ScoreBadge";
import { Skeleton } from "./ui/Skeleton";
import { StoredImage } from "./StoredImage";
import { equityLabel, EQUITY_STEP, TrialControls } from "./TrialControls";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { cx } from "./ui/cx";
import { Dialog } from "./ui/Dialog";
import { LimitBar } from "./ui/LimitBar";
import { Tag } from "./ui/Tag";
import { useWide } from "./useWide";
import { termYearsToRepayment, trialAssumptions, tryNumbers, type Trial } from "./whatIf";
import "./compare.css";
import { shownFlag, shownVerdict } from "./analysisText";

export const MAX_COMPARED = 4;
/** The narrowest a column gets on a phone, from four columns on. */
const PHONE_COLUMN = 128;

const ENERGY_CLASSES = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];

type Best = "lowest" | "fewest" | "largest" | "most" | "best" | "highest" | "nearest";

type Cell = {
  /** What the cell says, which is also what makes it equal to another. */
  text: string;
  node?: ReactNode;
  /** Said under the figure and its tag. */
  below?: ReactNode;
  /** What the row ranks by. Null or left out is never the best. */
  rank?: number | null;
};

type Row = { key: string; label: string; cells: Cell[]; best?: Best };

type Group = { key: string; title: string; legend?: ReactNode; rows: Row[] };

type Props = {
  rows: DeskListing[];
  /** Every saved listing, for the picker. */
  saved: DeskListing[];
  /** The saved assumptions. Without them nothing can be tried. */
  assumptions: Assumptions | null;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  /** Opens the assistant about these listings. */
  onAsk?: (opener: HTMLElement) => void;
};

export function Compare({ rows, saved, assumptions, onAdd, onRemove, onAsk }: Props) {
  const wide = useWide();
  const places = useContext(DeskPlaces);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [differences, setDifferences] = useState(false);
  const [adding, setAdding] = useState(false);

  const purchases = rows.filter((row) => row.listing.offer === "buy");
  // A trial is for every purchase or for none, so it waits until each has what `analyze()` needs.
  const tryable = assumptions != null && purchases.every((row) => row.analysisInputs) && purchases.some((row) => row.analysis.cashToCloseEur != null);
  const next = tryable && trial ? trialAssumptions(assumptions, trial) : null;
  const shown = rows.map((row) => {
    const tried = next && row.listing.offer === "buy" ? tryNumbers(row, assumptions!, trial!) : null;
    return tried ? { ...row, analysis: tried } : row;
  });

  const limit = assumptions?.monthlyBudgetEur ?? null;
  const groups = tableGroups(shown, limit, next, places);
  const visible = groups
    .map((group) => ({ ...group, rows: differences ? group.rows.filter((row) => new Set(row.cells.map((cell) => cell.text)).size > 1) : group.rows }))
    .filter((group) => group.rows.length > 0);
  const scrolls = !wide && rows.length >= MAX_COMPARED;
  const others = saved.filter((row) => !rows.some((item) => item.id === row.id));

  return (
    <section className="compare cmp">
      <header className="cmp-head">
        <div className="cmp-intro">
          <h1>{t("compare.title")}</h1>
          {wide ? null : <p className="note">{t("picks.count", { count: rows.length })}</p>}
          <p className="cmp-verdict" role="status">
            {compareVerdict(shown.map(columnOf), limit)}
          </p>
        </div>
        <div className="cmp-actions">
          <Chip pressed={differences} onPressedChange={setDifferences}>
            {t("compare.differences")}
          </Chip>
          <Button variant="quiet" disabled={rows.length >= MAX_COMPARED} onClick={() => setAdding(true)}>
            {t("compare.add")}
          </Button>
          {onAsk ? (
            <Button variant="quiet" onClick={(event) => onAsk(event.currentTarget)}>
              {t("nav.askAssistant")}
            </Button>
          ) : null}
        </div>
      </header>

      {tryable ? (
        <TrySection purchases={purchases} assumptions={assumptions} trial={trial} onTrial={setTrial} wide={wide} />
      ) : null}

      <div className={cx("cmp-table", scrolls && "cmp-scrolls")}>
        <table style={scrolls ? { minWidth: rows.length * PHONE_COLUMN } : undefined}>
          <colgroup>
            {wide ? <col className="cmp-labels" /> : null}
            {shown.map((row) => (
              <col key={row.id} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {wide ? <td className="note">{t("compare.bestNote")}</td> : null}
              {shown.map((row) => (
                <th key={row.id} scope="col">
                  <ColumnHead row={row} onRemove={() => onRemove(row.id)} />
                </th>
              ))}
            </tr>
          </thead>
          {visible.map((group) => (
            <tbody key={group.key}>
              <tr className="cmp-group">
                <th colSpan={shown.length + (wide ? 1 : 0)} scope="rowgroup">
                  <span className="cmp-pinned">
                    <span>{group.title}</span>
                    {group.legend}
                  </span>
                </th>
              </tr>
              {group.rows.map((row) => {
                const best = row.best ? bestOf(row.cells.map((cell) => cell.rank ?? null), row.best === "lowest" || row.best === "fewest" || row.best === "nearest" ? "min" : "max") : [];
                return (
                  <Fragment key={row.key}>
                    {wide ? null : (
                      <tr className="cmp-label">
                        <th colSpan={shown.length}>
                          <span className="cmp-pinned">{row.label}</span>
                        </th>
                      </tr>
                    )}
                    <tr>
                      {wide ? <th scope="row">{row.label}</th> : null}
                      {row.cells.map((cell, index) => (
                        <td key={shown[index]!.id}>
                          {cell.node ?? cell.text}
                          {best[index] ? (
                            <>
                              {" "}
                              <Tag tone="good">{t(`compare.best.${row.best!}`)}</Tag>
                            </>
                          ) : null}
                          {cell.below}
                        </td>
                      ))}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {shown.some((row) => row.analysis.worksEur != null) ? <p className="note">{t("renovation.note")}</p> : null}
      {visible.some((group) => group.key === "location") ? <TravelNote rows={shown} /> : null}
      {differences && visible.length === 0 ? <p className="note">{t("compare.allEqual")}</p> : null}

      <Dialog open={adding} onOpenChange={setAdding} title={t("compare.add")}>
        {others.length === 0 ? <p>{t("compare.nothingToAdd")}</p> : null}
        <ul className="cmp-picker">
          {others.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(row.id);
                  setAdding(false);
                }}
              >
                <strong>{row.listing.title}</strong>
                <span className="note">{[row.listing.district || row.listing.city, propertyLabel(row.listing.propertyType)].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </section>
  );
}

/** The calculator's three controls, applied to every purchase column at once. */
function TrySection({
  purchases,
  assumptions,
  trial,
  onTrial,
  wide,
}: {
  purchases: DeskListing[];
  assumptions: Assumptions;
  trial: Trial | null;
  onTrial: (trial: Trial | null) => void;
  wide: boolean;
}) {
  const next = trialAssumptions(assumptions, trial ?? {});
  // While equity is saved as a percentage, each home's differs. The slider then starts at the first one's.
  const savedEquity = assumptions.equityMode === "eur" ? assumptions.equityEur : (purchases.find((row) => row.analysis.equityEur != null)?.analysis.equityEur ?? 0);
  const equity = trial?.equityEur ?? savedEquity;
  const most = Math.max(equity, savedEquity, ...purchases.map((row) => row.analysis.cashToCloseEur ?? 0));
  const change = (part: Trial) => onTrial({ ...trial, ...part });
  const title = purchases.length > 1 ? t("compare.tryAll", { count: purchases.length }) : t("compare.tryOne");
  return (
    <section className="cmp-try" aria-label={title}>
      {wide || trial ? (
        <div className="cmp-try-head">
          <p>
            <strong>{title}</strong> <span className="note">{t("compare.tryNote")}</span>
          </p>
          {trial ? (
            <Button variant="quiet" onClick={() => onTrial(null)}>
              {t("calc.reset")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="cmp-controls">
        <TrialControls
          compact={!wide}
          equity={equity}
          equityText={equityLabel(equity, trial?.equityEur == null && assumptions.equityMode === "percent" ? assumptions.equityPercent : null)}
          equityMax={Math.ceil(most / EQUITY_STEP) * EQUITY_STEP}
          interest={next.interestPercent}
          savedInterest={assumptions.interestPercent}
          repayment={trial?.repaymentPercent ?? termYearsToRepayment(assumptions.interestPercent, assumptions.termYears)}
          specialRepayment={next.specialRepaymentEurYear}
          onEquity={(equityEur) => change({ equityEur })}
          onInterest={(interestPercent) => change({ interestPercent })}
          onRepayment={(repaymentPercent) => change({ repaymentPercent })}
          onSpecialRepayment={(specialRepaymentEurYear) => change({ specialRepaymentEurYear })}
        />
      </div>
    </section>
  );
}

function ColumnHead({ row, onRemove }: { row: DeskListing; onRemove: () => void }) {
  const { listing, analysis } = row;
  const verdict = listing.offer === "rent" ? t("offer.rent") : analysis.score == null || listing.propertyType === "land" ? t("ui.notScored") : shownVerdict(analysis.verdict);
  return (
    <>
      <span className="cmp-head-line">
        {row.coverUrl ? (
          <StoredImage className="cmp-thumb" copyPath={row.coverCopyPath} url={row.coverUrl} alt="" retry="mark" />
        ) : (
          <span className="cmp-thumb" />
        )}
        <ScoreBadge row={row} />
        <button type="button" className="cmp-remove" aria-label={t("compare.remove", { title: listing.title })} onClick={onRemove}>
          ×
        </button>
      </span>
      <a className="cmp-title" href={formatRoute({ screen: "listing", id: row.id })} title={listing.title}>
        {listing.title}
      </a>
      <span className="cmp-sub">{[listing.district || listing.city, propertyLabel(listing.propertyType), verdict].filter(Boolean).join(" · ")}</span>
    </>
  );
}

const NOT_STATED = (): Cell => ({ text: t("ui.limit.notStated") });
/** A row that says nothing about this kind of listing, such as a loan for a rental. */
const NOT_APPLICABLE: Cell = { text: "—" };

function cell(value: number | null | undefined, write: (value: number) => string): Cell {
  return value == null ? NOT_STATED() : { text: write(value), rank: value };
}

const money = (value: number) => eur(value);

function tableGroups(rows: DeskListing[], limit: number | null, tried: Assumptions | null, places: Place[]): Group[] {
  // A rent and a price are no contest, so amounts are only ranked among one kind of offer.
  const oneOffer = new Set(rows.map((row) => row.listing.offer)).size === 1;
  const row = (key: string, label: MessageKey, of: (row: DeskListing) => Cell, best?: Best): Row => ({
    key,
    label: t(label),
    cells: rows.map(of),
    best,
  });
  const amount = (key: string, label: MessageKey, of: (row: DeskListing) => Cell, best: Best = "lowest") =>
    row(key, label, of, oneOffer ? best : undefined);

  // A rental's two parts are not a loan and running costs, so the legend says what the columns here hold.
  const rentals = rows.filter((item) => item.listing.offer === "rent").length;
  const [first, second] = (
    rentals === 0
      ? ["compare.legendLoan", "compare.legendRunning"]
      : rentals === rows.length
        ? ["compare.legendCold", "compare.legendExtra"]
        : ["compare.legendLoanOrCold", "compare.legendRunningOrExtra"]
  ) as [MessageKey, MessageKey];

  const points = new Map(rows.map((item) => [item.id, openPoints(item.analysis.flags)]));

  return [
    {
      key: "month",
      title: t("detail.eachMonth"),
      legend: (
        <span className="cmp-legend">
          <span className="cmp-key cmp-key-loan" aria-hidden="true" /> {t(first)}
          <span className="cmp-key cmp-key-running" aria-hidden="true" /> {t(second)}
          {limit != null ? (
            <>
              <span className="cmp-key cmp-key-limit" aria-hidden="true" /> {t("compare.legendLimit", { amount: eur(limit) })}
            </>
          ) : null}
        </span>
      ),
      rows: [
        row("all", "compare.allIn", (item) => monthCell(item, limit), "lowest"),
        amount("loan", "calc.loanPayment", (item) => (item.listing.offer === "rent" ? NOT_APPLICABLE : cell(item.analysis.monthlyDebt, money))),
        amount("running", "compare.running", (item) => {
          if (item.listing.offer === "rent") return NOT_APPLICABLE;
          const { value, partial } = runningOf(item);
          if (value == null) return NOT_STATED();
          return partial ? { text: t("ui.limit.knownSoFar", { amount: eur(value) }) } : cell(value, money);
        }),
      ],
    },
    {
      key: "cash",
      title: t("compare.group.cash"),
      rows: [
        amount("cash", "detail.cashToClose", (item) => {
          if (item.listing.offer === "buy") return cell(item.analysis.cashToCloseEur, money);
          const deposit = item.listing.depositEur;
          return deposit == null ? NOT_STATED() : { text: t("compare.deposit", { amount: eur(deposit) }) };
        }),
        amount("fees", "compare.ofThatFees", (item) => (item.listing.offer === "rent" ? NOT_APPLICABLE : cell(item.analysis.extraEur, money))),
        // Only there with a budget among them. A smaller one is no better, so nothing is ranked.
        ...(rows.some((item) => item.analysis.worksEur != null)
          ? [
              row("works", "compare.ofThatWorks", (item) => {
                if (item.listing.offer === "rent") return NOT_APPLICABLE;
                const works = item.analysis.worksEur;
                return { text: works == null ? t("renovation.none") : eur(works) };
              }),
            ]
          : []),
      ],
    },
    {
      key: "check",
      title: t("compare.group.check"),
      rows: [
        row("points", "compare.points", (item) => cell(points.get(item.id)!.length, (count) => String(count)), "fewest"),
        row("first", "compare.firstPoint", (item) => ({ text: points.get(item.id)![0] ? shownFlag(points.get(item.id)![0]!).title : t("compare.noPoint") })),
        row("rentOrBuy", "compare.rentOrBuy", (item) => {
          if (item.listing.offer === "rent") return NOT_APPLICABLE;
          const answer = rentOrBuy(item, tried);
          if (!answer) return { text: t("compare.unknownAnswer") };
          const [one, other] = answer.buying
            ? (["compare.buyingAheadOne", "compare.buyingAhead"] as const)
            : (["compare.rentingAheadOne", "compare.rentingAhead"] as const);
          return { text: plural(answer.years, one, other) };
        }),
      ],
    },
    {
      key: "price",
      title: t("detail.price"),
      rows: [
        amount("price", "compare.asking", (item) =>
          item.listing.offer === "buy"
            ? cell(item.listing.priceEur, money)
            : item.listing.priceEur == null
              ? NOT_STATED()
              : { text: t("compare.coldRentAmount", { amount: eur(item.listing.priceEur) }) },
        ),
        amount("perM2", "compare.perM2", (item) => {
          const buy = item.listing.offer === "buy";
          const value = buy ? item.analysis.pricePerLivingM2 : item.analysis.rentPerM2;
          return cell(value, (known) => perM2Text(buy, known)!);
        }),
        row("district", "compare.district", districtCell),
      ],
    },
    {
      key: "property",
      title: t("compare.group.property"),
      rows: [
        row("kind", "compare.kind", (item) => ({
          text: `${propertyLabel(item.listing.propertyType)} · ${t(item.listing.offer === "buy" ? "offer.buy" : "offer.rent")}`,
        })),
        row("area", "compare.livingArea", (item) => cell(item.listing.livingAreaM2, area), "largest"),
        row("rooms", "compare.rooms", (item) => cell(item.listing.rooms, (value) => num(value, value % 1 === 0 ? 0 : 1)), "most"),
        row("year", "compare.built", (item) => cell(item.listing.yearBuilt, String)),
        row("energy", "compare.energy", (item) => {
          const { energyClass, energyKwh } = item.listing;
          const rank = energyClass ? ENERGY_CLASSES.indexOf(energyClass) : -1;
          if (energyClass) return { text: energyClass, rank: rank < 0 ? null : -rank };
          return energyKwh == null ? NOT_STATED() : { text: `${num(energyKwh)} kWh/m²` };
        }, "best"),
        amount("condo", "detail.condoFee", condoCell),
        amount("yield", "compare.yield", (item) => cell(item.analysis.grossYield, (value) => withPercent(num(value, 1))), "highest"),
      ],
    },
    {
      key: "location",
      title: t("compare.group.location"),
      // A distance is the same contest for a rental and a purchase, so it is ranked across both.
      rows: places.map((place) => ({
        key: `place-${place.id}`,
        label: place.name,
        cells: rows.map((item) => placeCell(item, place.id)),
        best: "nearest",
      })),
    },
  ];
}

/** A bought house without a Hausgeld has none, which is not one the exposé left out. */
function condoCell(item: DeskListing): Cell {
  const { offer, propertyType, condoFeeEur } = item.listing;
  // The analysis also holds a fee read from the description. Its 0 for a home with none is not one.
  const fee = condoFeeEur ?? (item.analysis.monthlyCondoFee || null);
  if (offer === "buy" && fee == null) {
    // No fee is the lowest there is, so it is ranked as 0.
    if (propertyType === "house") return { text: t("compare.noCondoHouse"), rank: 0 };
    if (propertyType === "multi") return { text: t("compare.noCondoMulti"), rank: 0 };
  }
  return cell(fee, (value) => t("detail.perMonth", { amount: eur(value) }));
}

/** The straight-line distance to one of the household's places, and how long the way takes. A home without a point says so. */
function placeCell(item: DeskListing, placeId: string): Cell {
  if (!item.placeDistances) return { text: t("places.noPoint") };
  const distance = distanceText(item, placeId) ?? "—";
  const times = travelText(item, placeId);
  // `null` after a write that moved the pin: nothing has read the new point yet.
  if (times.length === 0 && (item.travelTimes === null || item.travelTimes?.status === "pending")) times.push(t("travel.unread"));
  return {
    text: [distance, ...times].join(" · "),
    node: distance,
    below: times.map((time) => (
      <div className="meta" key={time}>
        {time}
      </div>
    )),
    rank: item.placeDistances.find((found) => found.placeId === placeId)?.meters,
  };
}

/** The loan and the running costs against the limit. A rental's parts are its cold rent and what comes on top. */
function monthCell(item: DeskListing, limit: number | null): Cell {
  const { total, known } = monthlyOf(item);
  const rent = item.listing.offer === "rent";
  const cold = item.listing.coldRentEur ?? item.listing.priceEur;
  const running = runningOf(item);
  const incomplete = total == null || running.partial;
  const share = limit == null || rent ? null : item.analysis.monthlyOwnShareEur;
  if (share != null) {
    return {
      text: JSON.stringify(["share", share]),
      rank: share,
      node: (
        <>
          <LimitBar compact first={{ label: t("kind.ownShare"), value: share }} limit={limit} />
          <p className="note">{t("compare.ownShare")}</p>
        </>
      ),
    };
  }
  const first = rent ? (total == null ? cold : (cold ?? total)) : item.analysis.monthlyDebt;
  const second = rent ? (total == null || first == null ? null : total - first) : running.value;
  return {
    text: JSON.stringify([total, known, first, second, incomplete]),
    rank: total,
    node: (
      <LimitBar
        compact
        first={{ label: t(rent ? "detail.coldRent" : "calc.loanPayment"), value: first }}
        second={{ label: t("calc.limitRunning"), value: second, partial: incomplete }}
        limit={limit}
      />
    ),
  };
}

/** Where the price per m² lies against the district's sale band. */
function districtCell(item: DeskListing): Cell {
  const band = item.districtSaleBand;
  if (item.listing.offer !== "buy") return NOT_APPLICABLE;
  if (!band || band.kind !== item.listing.propertyType) return { text: t("compare.unknownAnswer") };
  const range = bandRange(band.band);
  const value = item.analysis.pricePerLivingM2;
  if (!range) return { text: band.band };
  const { floor, ceiling } = range;
  const figures =
    floor != null && ceiling != null
      ? t("compare.bandBetween", { floor: eur(floor), ceiling: eur(ceiling) })
      : floor != null
        ? t("compare.bandFrom", { floor: eur(floor) })
        : t("compare.bandUnder", { ceiling: eur(ceiling) });
  if (value == null) return { text: figures };
  const key = floor != null && value < floor ? "compare.below" : ceiling != null && value >= ceiling ? "compare.above" : "compare.inside";
  return { text: t(key, { band: figures }) };
}

/** The comparison while the listings load: the title and the row labels real, the columns and values placeholders. */
export function CompareSkeleton({ columns }: { columns: number }) {
  const wide = useWide();
  const cells = Array.from({ length: columns }, (_, index) => index);
  return (
    <section className="compare cmp" role="status">
      <span className="ui-hidden">{t("skeleton.fields")}</span>
      <header className="cmp-head">
        <div className="cmp-intro">
          <h1>{t("compare.title")}</h1>
        </div>
      </header>
      <div className="cmp-table">
        <table>
          <thead>
            <tr>
              {wide ? <td /> : null}
              {cells.map((index) => (
                <td key={index}>
                  <Skeleton className="sk-title sk-wide" />
                </td>
              ))}
            </tr>
          </thead>
          {tableGroups([], null, null, [])
            .filter((group) => group.rows.length > 0)
            .map((group) => (
              <tbody key={group.key}>
                <tr className="cmp-group">
                  <th colSpan={columns + (wide ? 1 : 0)} scope="rowgroup">
                    {group.title}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <Fragment key={row.key}>
                    {wide ? null : (
                      <tr className="cmp-label">
                        <th colSpan={columns}>{row.label}</th>
                      </tr>
                    )}
                    <tr>
                      {wide ? <th scope="row">{row.label}</th> : null}
                      {cells.map((index) => (
                        <td key={index}>
                          <Skeleton className="sk-line sk-half" />
                        </td>
                      ))}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            ))}
        </table>
      </div>
    </section>
  );
}
