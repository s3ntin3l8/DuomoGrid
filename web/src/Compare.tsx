import { useContext, type ReactNode } from "react";
import type { DeskListing } from "./api";
import { eur, num, withPercent } from "./format";
import { t } from "./i18n";
import { DeskPlaces, distanceText } from "./places";
import { TravelNote, travelText } from "./PlaceTravel";

export function Compare({ rows }: { rows: DeskListing[] }) {
  const places = useContext(DeskPlaces);
  const max = Math.max(
    ...rows.map((row) => row.analysis.pricePerLivingM2 ?? row.analysis.rentPerM2 ?? 0),
    1,
  );
  return (
    <section className="compare">
      <p className="kicker">{t("compare.kicker")}</p>
      <h2>{t("compare.title")}</h2>
      <div className="bars" style={{ margin: "16px 0 20px" }}>
        {rows.map((row) => {
          const value = row.listing.offer === "buy" ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2;
          const width = value == null ? 0 : Math.max(4, (value / max) * 100);
          return (
            <div className="bar-row" key={row.id} style={{ gridTemplateColumns: "140px 1fr auto" }}>
              <span>{row.listing.city || row.listing.title}</span>
              <div className="track"><span style={{ width: `${width}%` }} /></div>
              <span>{eur(value)}</span>
            </div>
          );
        })}
      </div>
      <table>
        <thead>
          <tr>
            <th />
            {rows.map((row) => (
              <th key={row.id}>{row.listing.title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <Metric label={t("compare.offer")} rows={rows} cell={(row) => (row.listing.offer === "buy" ? t("offer.buy") : t("offer.rent"))} />
          <Metric label={t("compare.price")} rows={rows} cell={(row) => eur(row.listing.priceEur)} />
          <Metric label={t("compare.perM2")} rows={rows} cell={(row) => eur(row.listing.offer === "buy" ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2)} />
          <Metric label={t("compare.score")} rows={rows} cell={(row) => (row.analysis.score == null ? "—" : String(row.analysis.score))} />
          <Metric label={t("compare.cashToClose")} rows={rows} cell={(row) => eur(row.analysis.cashToCloseEur)} />
          <Metric label={t("compare.monthly")} rows={rows} cell={(row) => eur(row.analysis.monthlyTotal ?? row.analysis.monthlyPartial)} />
          <Metric label={t("compare.energy")} rows={rows} cell={(row) => row.listing.energyClass ?? "—"} />
          <Metric label={t("compare.condoFee")} rows={rows} cell={(row) => eur(row.listing.condoFeeEur)} />
          <Metric label={t("compare.yield")} rows={rows} cell={(row) => (row.analysis.grossYield == null ? "—" : withPercent(num(row.analysis.grossYield, 1)))} />
          {places.map((place) => (
            <Metric
              key={place.id}
              label={place.name}
              rows={rows}
              cell={(row) =>
                row.placeDistances ? (
                  <>
                    {distanceText(row, place.id) ?? "—"}
                    {travelText(row, place.id).map((time) => (
                      <div className="meta" key={time}>
                        {time}
                      </div>
                    ))}
                    {/* `null` after a write that moved the pin: nothing has read the new point yet. */}
                    {(row.travelTimes === null || row.travelTimes?.status === "pending") && travelText(row, place.id).length === 0 ? (
                      <div className="meta">{t("travel.unread")}</div>
                    ) : null}
                  </>
                ) : (
                  t("places.noPoint")
                )
              }
            />
          ))}
        </tbody>
      </table>
      {places.length > 0 ? <TravelNote rows={rows} /> : null}
    </section>
  );
}

function Metric({
  label,
  rows,
  cell,
}: {
  label: string;
  rows: DeskListing[];
  cell: (row: DeskListing) => ReactNode;
}) {
  return (
    <tr>
      <td>{label}</td>
      {rows.map((row) => (
        <td key={row.id}>{cell(row)}</td>
      ))}
    </tr>
  );
}
