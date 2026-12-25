import { useState } from "react";
import type { DeskListing, DueDiligenceInquiry, ListingPatch, StateOption } from "./api";
import { Gallery } from "./Gallery";
import { PriceHistoryBlock } from "./PriceHistory";
import { area, eur, num, perM2Text, propertyLabel, statusLabel, STATUSES, when } from "./format";

export function Detail({
  row,
  states,
  onBack,
  onStatus,
  onNotes,
  onCorrect,
  onRemove,
  onClearPoint,
  landPending,
  landMiss,
  aiConfigured = false,
  onExtractAi,
  onLoadInquiry,
}: {
  row: DeskListing;
  states: StateOption[];
  onBack: () => void;
  onStatus: (status: string) => void;
  onNotes: (notes: string) => void;
  onCorrect: (body: ListingPatch) => Promise<void>;
  onRemove: () => Promise<void>;
  onClearPoint: () => void;
  landPending: boolean;
  landMiss: boolean;
  aiConfigured?: boolean;
  onExtractAi?: () => Promise<void>;
  onLoadInquiry?: (useLlm?: boolean) => Promise<DueDiligenceInquiry>;
}) {
  const { listing, analysis } = row;
  const buy = listing.offer === "buy";
  const wholeBuilding = buy && listing.propertyType === "multi";
  const totalLabel = wholeBuilding
    ? analysis.monthlyTotal != null
      ? "Whole building"
      : "Whole building, known so far"
    : analysis.monthlyTotal != null
      ? "Total"
      : "Known so far";
  const place = [listing.district, listing.city, listing.postalCode].filter(Boolean).join(", ");
  return (
    <article className="detail">
      <div className="toolbar">
        <button className="quiet back" type="button" onClick={onBack}>
          Back
        </button>
        <div className="hero-actions">
          <select aria-label="Status" value={row.status} onChange={(event) => onStatus(event.target.value)}>
            {STATUSES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          {listing.sourceUrl ? (
            <a href={listing.sourceUrl} target="_blank" rel="noreferrer">
              Open listing
            </a>
          ) : null}
        </div>
      </div>
      <p className="kicker">
        {buy ? "Buy" : "Rent"} · {propertyLabel(listing.propertyType)} · {statusLabel(row.status)}
      </p>
      <h2>{listing.title}</h2>
      <p className="meta">{place || "Place not detected"}</p>
      {listing.street || (listing.latitude != null && listing.longitude != null) ? (
        <p className="meta">
          {[
            listing.street,
            listing.latitude != null && listing.longitude != null
              ? `${listing.latitude.toFixed(5)}, ${listing.longitude.toFixed(5)}${listing.locationPrecision === "approximate" ? " (approximate)" : ""}`
              : null,
          ].filter(Boolean).join(" · ")}
          {listing.latitude != null && listing.longitude != null ? (
            <button className="text-button" type="button" onClick={onClearPoint}>
              Clear point
            </button>
          ) : null}
        </p>
      ) : null}
      <Gallery row={row} part="photos" />
      <div className="hero">
        <div>
          <p className="price">{eur(listing.priceEur)}</p>
          <p className="meta">
            {perM2Text(buy, buy ? analysis.pricePerLivingM2 : analysis.rentPerM2) ?? "— / m²"}
            {listing.livingAreaM2 ? ` · ${area(listing.livingAreaM2)}` : ""}
            {listing.rooms ? ` · ${num(listing.rooms, 1)} rooms` : ""}
          </p>
        </div>
        {analysis.score != null ? (
          <div>
            <div className="score" style={{ ["--p" as string]: String(analysis.score) }}>
              <b>{analysis.score}</b>
            </div>
            <p className="verdict">{analysis.verdict}</p>
          </div>
        ) : (
          <p className="verdict">Rent is not scored against purchases.</p>
        )}
      </div>
      {analysis.flags.length > 0 ? (
        <ul className="flags">
          {analysis.flags.map((flag) => (
            <li key={flag.title} className={flag.severity}>
              <strong>{flag.title}</strong>
              <span>{flag.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <LandValue row={row} pending={landPending} miss={landMiss} />
      <DistrictBand row={row} />
      <div className="cols">
        {buy ? (
          <section className="block">
            <h3>Cash to close {analysis.stateName ? `· ${analysis.stateName}` : ""}</h3>
            <dl>
              <Line label="Price" value={eur(listing.priceEur)} />
              {analysis.parkingEur != null ? (
                <Line
                  label={`Parking, ${analysis.parkingSpaces}× ${eur(analysis.parkingUnitEur)}${analysis.parkingSpacesAssumed ? " (one assumed)" : ""}`}
                  value={eur(analysis.parkingEur)}
                />
              ) : null}
              <Line label={`Transfer tax${analysis.transferTaxPercent != null ? ` ${num(analysis.transferTaxPercent, 1)}%` : ""}`} value={eur(analysis.transferTaxEur)} />
              <Line label="Notary" value={eur(analysis.notaryEur)} />
              <Line label="Land register" value={eur(analysis.registerEur)} />
              <Line
                label={`Commission${analysis.commissionAssumed ? " (assumed)" : ""}${analysis.commissionPercent != null ? ` ${num(analysis.commissionPercent, 2)}%` : ""}`}
                value={eur(analysis.commissionEur)}
              />
              <Line label="Extra costs" value={eur(analysis.extraEur)} />
              <Line label="Cash to close" value={eur(analysis.cashToCloseEur)} total />
              <Line label="Equity" value={eur(analysis.equityEur)} />
              <Line label="Loan" value={eur(analysis.loanEur)} />
              {analysis.remainingDebtEur != null ? (
                <Line label={`Still owed after ${num(analysis.fixedYears, Number.isInteger(analysis.fixedYears) ? 0 : 1)} years`} value={eur(analysis.remainingDebtEur)} />
              ) : null}
              {analysis.refinanceMonthlyPlus1Eur != null ? <Line label="Then, rate +1 point" value={`${eur(analysis.refinanceMonthlyPlus1Eur)} / month`} /> : null}
              {analysis.refinanceMonthlyPlus2Eur != null ? <Line label="Then, rate +2 points" value={`${eur(analysis.refinanceMonthlyPlus2Eur)} / month`} /> : null}
            </dl>
          </section>
        ) : (
          <section className="block">
            <h3>Rent</h3>
            <dl>
              <Line label="Cold rent" value={eur(listing.coldRentEur ?? listing.priceEur)} />
              <Line label="Warm rent" value={eur(listing.warmRentEur)} />
              <Line label="Deposit" value={eur(listing.depositEur)} />
              <Line label="Contract" value={listing.rentContract ?? "—"} />
            </dl>
          </section>
        )}
        <section className="block">
          <h3>Each month</h3>
          <dl>
            {buy ? <Line label="Loan" value={eur(analysis.monthlyDebt)} /> : null}
            <Line label="Heating estimate" value={eur(analysis.monthlyHeating)} />
            <Line label="Condo fee" value={eur(analysis.monthlyCondoFee)} />
            {listing.leasehold || row.descriptionFindings?.filledFields?.includes("leasehold") ? <Line label="Ground rent" value={eur(analysis.monthlyGroundRent)} /> : null}
            {buy && (listing.propertyType === "house" || listing.propertyType === "multi") ? (
              <>
                {listing.condoFeeEur == null ? <Line label="Maintenance" value={eur(analysis.monthlyMaintenance)} /> : null}
                <Line label="Property tax" value={eur(analysis.monthlyPropertyTax)} />
                {listing.condoFeeEur == null ? <Line label="Insurance" value={eur(analysis.monthlyInsurance)} /> : null}
              </>
            ) : null}
            <Line label={totalLabel} value={eur(analysis.monthlyTotal ?? analysis.monthlyPartial)} total />
            {wholeBuilding && analysis.monthlyRentEur != null ? (
              <>
                <Line label="Cold rent" value={eur(analysis.monthlyRentEur)} />
                <Line label="After rent, without heating" value={eur(analysis.monthlyAfterRentEur)} />
              </>
            ) : null}
          </dl>
          {wholeBuilding ? (
            <p className="note">
              {analysis.monthlyRentEur != null
                ? "Heating is left out because tenants pay it. Vacancy is not counted, and part of the property tax and insurance can usually be passed on."
                : "The exposé states no rent, so this is the cost of the whole building, not your own share."}
            </p>
          ) : null}
          {analysis.grossYield != null ? <p className="note">Gross yield {num(analysis.grossYield, 1)}% on the cold rent you entered.</p> : null}
          <MaxOffer row={row} />
          <Cohort row={row} />
        </section>
      </div>
      <section className="block">
        <h3>Energy</h3>
        <p>
          {listing.energyClass ? `Class ${listing.energyClass}` : "No class"}
          {listing.energyKwh != null ? ` · ${num(listing.energyKwh)} kWh/m²·a` : ""}
          {listing.energyCert ? ` · ${listing.energyCert} certificate` : ""}
          {heatingText(listing) ? ` · ${heatingText(listing)}` : ""}
          {listing.yearBuilt ? ` · built ${listing.yearBuilt}` : ""}
        </p>
        {analysis.subscores.some((part) => part.applicable) ? (
          <div className="bars">
            {analysis.subscores.filter((part) => part.applicable).map((part) => (
              <div className="bar-row" key={part.key}>
                <span>{part.label}</span>
                <div className="track"><span style={{ width: `${part.score}%` }} /></div>
                <span>{part.score}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      <Facts row={row} />
      <Gallery row={row} part="floorplans" />
      <Findings row={row} aiConfigured={aiConfigured} onExtractAi={onExtractAi} />
      <DescriptionText row={row} />
      <MaklerInquiry row={row} aiConfigured={aiConfigured} onLoadInquiry={onLoadInquiry} />
      <PriceHistoryBlock row={row} />
      <section className="block">
        <h3>Notes</h3>
        <Notes initial={row.notes} onSave={onNotes} />
      </section>
      <section className="block">
        <h3>Correct</h3>
        <p className="meta">A later save from the exposé replaces these. Warm rent and the condo fee stay as saved.</p>
        <CorrectForm row={row} states={states} onCorrect={onCorrect} />
      </section>
      <section className="block">
        <h3>Remove</h3>
        <p className="meta">Pass keeps the listing. Remove deletes it and its price history.</p>
        <RemoveListing key={row.id} onRemove={onRemove} />
      </section>
    </article>
  );
}

function heatingText(listing: DeskListing["listing"]): string {
  const parts = [listing.heatingSystem, listing.energySource].filter(Boolean);
  return parts.length ? parts.join(", ") : (listing.heating ?? "");
}

const PARKING_LABEL: Record<string, string> = {
  garage: "garage",
  underground: "underground garage",
  carport: "carport",
  outdoor: "outdoor space",
  other: "parking",
};

function parkingText(listing: DeskListing["listing"]): string | null {
  const parts: string[] = [];
  if (listing.parkingSpaces != null) parts.push(`${listing.parkingSpaces}×`);
  if (listing.parkingType) parts.push(PARKING_LABEL[listing.parkingType] ?? listing.parkingType);
  if (listing.parkingPriceEur != null) parts.push(`+${eur(listing.parkingPriceEur)} on the price`);
  return parts.length ? parts.join(" ") : null;
}

function Facts({ row }: { row: DeskListing }) {
  const { listing } = row;
  const lines: [string, string][] = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value) lines.push([label, value]);
  };
  add("Bedrooms", listing.bedrooms != null ? String(listing.bedrooms) : null);
  add("Bathrooms", listing.bathrooms != null ? String(listing.bathrooms) : null);
  add("Parking", parkingText(listing));
  add("Floor", listing.floor);
  add("Condition", listing.condition);
  add("Heating", heatingText(listing) || null);
  add("Available from", listing.availableFrom);
  add("On the portal since", listing.listedAt ? when(listing.listedAt) : null);
  add("Portal's earlier price", listing.portalPreviousPriceEur != null ? eur(listing.portalPreviousPriceEur) : null);
  if (listing.portalMarketEurPerM2 != null) {
    const range =
      listing.portalMarketLowEurPerM2 != null && listing.portalMarketHighEurPerM2 != null
        ? ` (${eur(listing.portalMarketLowEurPerM2)} to ${eur(listing.portalMarketHighEurPerM2)})`
        : "";
    add("Portal's own estimate", `${eur(listing.portalMarketEurPerM2)} / m²${range}`);
  }
  const groups = new Map<string, string[]>();
  for (const pair of listing.details) groups.set(pair.label, [...(groups.get(pair.label) ?? []), pair.value]);
  if (lines.length === 0 && groups.size === 0) return null;
  return (
    <section className="block">
      <h3>Details</h3>
      {lines.length > 0 ? (
        <dl>
          {lines.map(([label, value]) => (
            <Line key={label} label={label} value={value} />
          ))}
        </dl>
      ) : null}
      {listing.portalMarketEurPerM2 != null ? (
        <p className="meta">The portal's estimate is its own model for similar objects. It does not say which area it covers, and it is not part of the score.</p>
      ) : null}
      {groups.size > 0 ? (
        <details className="fold">
          <summary>Everything the exposé lists</summary>
          <dl>
            {[...groups.entries()].map(([label, values]) => (
              <Line key={label} label={label} value={values.join(" · ")} />
            ))}
          </dl>
        </details>
      ) : null}
    </section>
  );
}

function Findings({
  row,
  aiConfigured,
  onExtractAi,
}: {
  row: DeskListing;
  aiConfigured: boolean;
  onExtractAi?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const findings = row.descriptionFindings;
  const items = findings?.items ?? [];
  const filled = findings?.filledFields ?? [];
  const description = row.listing.description;
  const hasDescription = Boolean(
    description && (description.object || description.furnishing || description.location || description.other),
  );
  if (items.length === 0 && !(aiConfigured && hasDescription && onExtractAi)) return null;
  return (
    <section className="block">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          Read from the description
          {findings?.source === "llm" ? ` · AI${findings.model ? ` (${findings.model})` : ""}` : ""}
        </h3>
        {aiConfigured && hasDescription && onExtractAi ? (
          <button
            className="chip"
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError("");
              void onExtractAi()
                .catch((reason: unknown) => {
                  setError(reason instanceof Error ? reason.message : "AI extraction failed.");
                })
                .finally(() => setBusy(false));
            }}
          >
            {busy ? "Extracting…" : findings?.source === "llm" ? "Re-extract with AI" : "Extract with AI"}
          </button>
        ) : null}
      </div>
      {items.length > 0 ? (
        <ul className="findings">
          {items.map((item) => (
            <li key={item.key}>
              <strong>{item.label}</strong>
              <span className="meta">{item.snippet}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">No findings matched the rules yet. Use Extract with AI to read the seller&apos;s text with your configured model.</p>
      )}
      {filled.length > 0 ? (
        <p className="note">Filled missing fields from the description: {filled.join(", ")}. Stored portal or corrected values always take precedence.</p>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <p className="meta">Picked out of the seller&apos;s text. Sentences that say &quot;no&quot; or &quot;not&quot; are skipped. Check the exposé before relying on any of it.</p>
    </section>
  );
}

function MaklerInquiry({
  row,
  aiConfigured,
  onLoadInquiry,
}: {
  row: DeskListing;
  aiConfigured: boolean;
  onLoadInquiry?: (useLlm?: boolean) => Promise<DueDiligenceInquiry>;
}) {
  const [inquiry, setInquiry] = useState<DueDiligenceInquiry | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  if (!onLoadInquiry) return null;

  async function copyMessage(text: string) {
    setError("");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        return;
      }
    } catch {
      /* fall through to textarea fallback */
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      if (ok) {
        setCopied(true);
        return;
      }
    } catch {
      /* fall through */
    }
    setCopied(false);
    setError("Could not copy automatically — select the text above and copy manually.");
  }

  function fetchInquiry(useLlm: boolean) {
    if (!onLoadInquiry) return;
    setBusy(true);
    setError("");
    setCopied(false);
    void onLoadInquiry(useLlm)
      .then((res) => setInquiry(res))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Could not generate questions.");
      })
      .finally(() => setBusy(false));
  }

  return (
    <section className="block">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          Questions for the agent
          {inquiry?.source === "llm" ? ` · AI${inquiry.model ? ` (${inquiry.model})` : ""}` : ""}
        </h3>
        <div className="row-actions">
          <button
            className="chip"
            type="button"
            disabled={busy}
            onClick={() => fetchInquiry(false)}
          >
            {busy && !inquiry ? "Building…" : inquiry ? "Refresh checklist" : "Draft questions"}
          </button>
          {aiConfigured ? (
            <button
              className="chip"
              type="button"
              disabled={busy}
              onClick={() => fetchInquiry(true)}
            >
              {busy ? "Tailoring…" : "Tailor with AI"}
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {!inquiry ? (
        <p className="meta">
          Build an English due-diligence checklist and a ready-to-send German inquiry message based on missing fields and warning flags on {row.listing.title}.
        </p>
      ) : (
        <>
          <ul className="findings">
            {inquiry.checklist.map((item) => (
              <li key={item.key}>
                <strong>{item.title}</strong>
                <span className="meta">{item.whyEnglish}</span>
                <span>{item.questionGerman}</span>
              </li>
            ))}
          </ul>
          <details className="fold" open>
            <summary>German message to the Makler</summary>
            <textarea
              readOnly
              aria-label="German inquiry message"
              value={inquiry.messageGerman}
              style={{ marginTop: 8, minHeight: 150 }}
            />
            <div className="row-actions" style={{ marginTop: 8 }}>
              <button
                className="quiet"
                type="button"
                onClick={() => {
                  void copyMessage(inquiry.messageGerman);
                }}
              >
                {copied ? "Copied" : "Copy German text"}
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

const DESCRIPTION_PARTS = [
  ["object", "Description"],
  ["furnishing", "Features"],
  ["location", "Location"],
  ["other", "Other"],
] as const;

function DescriptionText({ row }: { row: DeskListing }) {
  const description = row.listing.description;
  if (!description) return null;
  const parts = DESCRIPTION_PARTS.filter(([key]) => description[key]);
  if (parts.length === 0) return null;
  return (
    <section className="block">
      <h3>Seller's text</h3>
      {parts.map(([key, label]) => (
        <details className="fold" key={key} open={key === "object"}>
          <summary>{label}</summary>
          <p className="prose">{description[key]}</p>
        </details>
      ))}
      <p className="meta">As published, in German.</p>
    </section>
  );
}

const BAND_GROUPS: Record<NonNullable<DeskListing["districtSaleBand"]>["group"], string> = {
  apartment: "used apartments",
  detached: "detached one- and two-family houses",
  terraced: "terraced and semi-detached houses",
  smallMulti: "multi-family houses with 3 to 6 homes",
  largeMulti: "multi-family houses with 7 to 20 homes",
};

function DistrictBand({ row }: { row: DeskListing }) {
  const band = row.districtSaleBand;
  if (!band) return null;
  return (
    <section className="block">
      <h3>District sale band</h3>
      <p>
        {band.name} · {band.band} EUR/m² · {band.year}
      </p>
      <p className="meta">
        Published sale band for {BAND_GROUPS[band.group]} in this district. Not the value of this building, and not the asking-price guide.
        {band.group === "detached" && " Terraced and semi-detached houses are not in this figure."}
      </p>
      <p className="meta">AK OGA, Immobilienmarktbericht Deutschland 2025.</p>
    </section>
  );
}

function landDigits(value: number | null): number {
  if (value == null) return 0;
  const cents = Math.round(value * 100);
  if (cents % 100 === 0) return 0;
  if (cents % 10 === 0) return 1;
  return 2;
}

function LandValue({ row, pending, miss }: { row: DeskListing; pending: boolean; miss: boolean }) {
  const land = row.bodenrichtwert;
  const service = row.bodenrichtwertService;
  const approximate = row.listing.locationPrecision === "approximate";
  if (land?.status === "published" || land?.status === "unpublished") {
    return (
      <section className="block">
        <h3>Land value</h3>
        <p className="meta">
          Bodenrichtwert for this plot, in EUR per m² of land. Not the asking price per living m², and not a Kaufwert.
        </p>
        <p>
          Zone {land.zone}
          {land.status === "published" ? ` · ${eur(land.eurPerM2, landDigits(land.eurPerM2))} / m² of land` : " · value not published"}
          {land.stichtag ? ` · as of ${land.stichtag}` : ""}
        </p>
        <p className="meta">
          {land.status === "unpublished"
            ? "The committee does not publish a figure for this zone. Nothing here is stored as zero. "
            : `Published standard land value from ${service?.name ?? "the state's service"} for private viewing. `}
          Not the official paid Auskunft.
        </p>
        {service?.attribution ? (
          <p className="meta">
            <a href="https://www.govdata.de/dl-de/by-2-0" target="_blank" rel="noreferrer">
              {service.attribution}
            </a>
          </p>
        ) : null}
        {approximate ? (
          <p className="meta">
            Approximate location: the portal does not publish the address, so this zone may not be the one the building is in. Drag the pin on the map to the building to look it up again.
          </p>
        ) : null}
      </section>
    );
  }
  if (pending) return <p className="meta">Looking up the land value from {service?.name ?? "the state's service"}…</p>;
  if (miss) return <p className="meta">The land value could not be loaded. The listing itself is unchanged.</p>;
  return null;
}

function Line({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={total ? "line total" : "line"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function MaxOffer({ row }: { row: DeskListing }) {
  const { maxOffer, listing } = row;
  if (listing.offer !== "buy" || !maxOffer) return null;
  const asking = listing.priceEur;
  const lines = [
    maxOffer.budgetPriceEur != null ? { label: "Highest price inside your monthly budget", price: maxOffer.budgetPriceEur } : null,
    maxOffer.scorePriceEur != null ? { label: `Highest price that still scores ${maxOffer.scoreTarget}`, price: maxOffer.scorePriceEur } : null,
  ].filter((line): line is { label: string; price: number } => line != null);
  if (!lines.length) return null;
  const against = (price: number) => {
    if (asking == null) return eur(price);
    return `${eur(price)} (${price >= asking ? `${eur(price - asking)} above` : `${eur(asking - price)} below`} the asking price)`;
  };
  return (
    <>
      <dl>
        {lines.map((line) => (
          <Line key={line.label} label={line.label} value={against(line.price)} />
        ))}
      </dl>
      <p className="note">The score and the monthly total are recalculated at each price.</p>
    </>
  );
}

function Cohort({ row }: { row: DeskListing }) {
  const { cohort, rentComparison, listing } = row;
  if (cohort.count < 2) {
    return <p className="note">No similar saved listing in {listing.city || "this place"} yet.</p>;
  }
  const delta = cohort.deltaPct == null ? "" : cohort.deltaPct > 0 ? `${num(cohort.deltaPct, 0)}% above` : `${num(Math.abs(cohort.deltaPct), 0)}% below`;
  return (
    <>
      <p className="note">
        {cohort.count} similar saved {listing.offer === "buy" ? "purchases" : "rentals"}. Median {eur(cohort.medianEurPerM2)} / m²
        {delta ? `, this one is ${delta}` : ""}.
      </p>
      {rentComparison && rentComparison.rentCount > 0 && rentComparison.medianColdRentEur != null ? (
        <p className="note">
          Saved rentals nearby of a similar size ask about {eur(rentComparison.medianColdRentEur)} cold.
          {rentComparison.horizon
            ? ` Over ${num(rentComparison.horizon.horizonYears)} years, buying costs about ${eur(rentComparison.horizon.unrecoverableBuyMonthlyEur)} a month that you do not get back (interest, upkeep, purchase costs and what your equity would have earned), against rent averaging ${eur(rentComparison.horizon.averageRentMonthlyEur)} (before any change in the home's price). Net wealth after that time: ${eur(rentComparison.horizon.netWealthBuyEur)} buying, ${eur(rentComparison.horizon.netWealthRentEur)} renting and investing the difference, so buying ends ${eur(Math.abs(rentComparison.horizon.buyAdvantageEur))} ${rentComparison.horizon.buyAdvantageEur >= 0 ? "ahead" : "behind"}. This depends on the price, return and rent assumptions. It leaves out selling costs, counts the whole Hausgeld although a renter pays operating costs too, holds your running costs flat while the rent rises, and keeps today's interest rate for the whole loan.`
            : " The cost of owning is incomplete, so there is no comparison."}
        </p>
      ) : null}
    </>
  );
}

function Notes({ initial, onSave }: { initial: string; onSave: (notes: string) => void }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onSave(String(data.get("notes") ?? ""));
      }}
    >
      <textarea key={initial} name="notes" defaultValue={initial} aria-label="Notes" />
      <div className="row-actions" style={{ marginTop: 8 }}>
        <button className="primary" type="submit">Save notes</button>
      </div>
    </form>
  );
}

const PROPERTY_OPTIONS = [
  ["apartment", "Apartment"],
  ["house", "House"],
  ["land", "Plot"],
  ["multi", "Multi-family"],
  ["other", "Other"],
] as const;

const ENERGY_OPTIONS = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];

function readNumber(value: FormDataEntryValue | null, label: string): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a number, or empty.`);
  return parsed;
}

function CorrectForm({
  row,
  states,
  onCorrect,
}: {
  row: DeskListing;
  states: StateOption[];
  onCorrect: (body: ListingPatch) => Promise<void>;
}) {
  const listing = row.listing;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      key={`${row.id}:${row.updatedAt}`}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        let body: ListingPatch;
        try {
          body = {
            city: String(data.get("city") ?? ""),
            district: String(data.get("district") ?? ""),
            state: String(data.get("state") ?? "") || null,
            propertyType: String(data.get("propertyType") ?? ""),
            livingAreaM2: readNumber(data.get("livingAreaM2"), "Living area"),
            plotAreaM2: readNumber(data.get("plotAreaM2"), "Plot area"),
            rooms: readNumber(data.get("rooms"), "Rooms"),
            yearBuilt: readNumber(data.get("yearBuilt"), "Year built"),
            energyClass: String(data.get("energyClass") ?? "") || null,
            priceEur: readNumber(data.get("priceEur"), "Price"),
          };
        } catch (reason: unknown) {
          setError(reason instanceof Error ? reason.message : "Could not save.");
          return;
        }
        setBusy(true);
        setError("");
        void onCorrect(body)
          .catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : "Could not save.");
          })
          .finally(() => setBusy(false));
      }}
    >
      <div className="facts">
        <label>
          City
          <input name="city" defaultValue={listing.city} />
        </label>
        <label>
          District
          <input name="district" defaultValue={listing.district ?? ""} />
        </label>
        <label>
          State
          <select name="state" defaultValue={listing.state ?? ""}>
            <option value="">Unknown</option>
            {states.map((state) => (
              <option key={state.id} value={state.id}>
                {state.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select name="propertyType" defaultValue={listing.propertyType}>
            {PROPERTY_OPTIONS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Living area, m²
          <input name="livingAreaM2" type="number" step="any" defaultValue={listing.livingAreaM2 ?? ""} />
        </label>
        <label>
          Plot area, m²
          <input name="plotAreaM2" type="number" step="any" defaultValue={listing.plotAreaM2 ?? ""} />
        </label>
        <label>
          Rooms
          <input name="rooms" type="number" step="any" defaultValue={listing.rooms ?? ""} />
        </label>
        <label>
          Year built
          <input name="yearBuilt" type="number" step="1" defaultValue={listing.yearBuilt ?? ""} />
        </label>
        <label>
          Energy class
          <select name="energyClass" defaultValue={listing.energyClass ?? ""}>
            <option value="">None</option>
            {ENERGY_OPTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Price, euro
          <input name="priceEur" type="number" step="any" defaultValue={listing.priceEur ?? ""} />
        </label>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="row-actions">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save correction"}
        </button>
      </div>
    </form>
  );
}

function RemoveListing({ onRemove }: { onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) {
    return (
      <button className="quiet" type="button" onClick={() => setConfirming(true)}>
        Remove
      </button>
    );
  }
  return (
    <div className="row-actions">
      <button className="quiet" type="button" disabled={busy} onClick={() => setConfirming(false)}>
        Keep
      </button>
      <button
        className="primary"
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onRemove().catch(() => setBusy(false));
        }}
      >
        Remove listing
      </button>
    </div>
  );
}
