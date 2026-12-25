import { useState } from "react";
import type { DeskListing, DueDiligenceInquiry, ListingPatch, StateOption } from "./api";
import { Gallery } from "./Gallery";
import { PriceHistoryBlock } from "./PriceHistory";
import { t } from "./i18n";
import { restorable, samePoint, type Point } from "./points";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { useSaveToast } from "./ui/Toast";
import { useAutoSave } from "./ui/useAutoSave";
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
  onSetPoint,
  landPending,
  landMiss,
  aiConfigured = false,
  onExtractAi,
  onLoadInquiry,
}: {
  row: DeskListing;
  states: StateOption[];
  onBack: () => void;
  onStatus: (status: string) => Promise<void> | void;
  onNotes: (notes: string) => Promise<void> | void;
  onCorrect: (body: ListingPatch) => Promise<void>;
  onRemove: () => Promise<void>;
  onClearPoint: () => Promise<void> | void;
  /** Puts a cleared point back. Without it clearing has no Undo. */
  onSetPoint?: (latitude: number, longitude: number) => Promise<void>;
  landPending: boolean;
  landMiss: boolean;
  aiConfigured?: boolean;
  onExtractAi?: () => Promise<void>;
  onLoadInquiry?: (useLlm?: boolean) => Promise<DueDiligenceInquiry>;
}) {
  const { listing, analysis } = row;
  const status = useAutoSave({ value: row.status, save: async (next) => void (await onStatus(next)) });
  const notes = useAutoSave({ value: row.notes, save: async (next) => void (await onNotes(next)) });
  const point = useAutoSave<Point | null>({
    value:
      listing.latitude != null && listing.longitude != null
        ? { latitude: listing.latitude, longitude: listing.longitude, approximate: listing.locationPrecision === "approximate" }
        : null,
    isEqual: samePoint,
    save: async (next) => {
      if (!next) await onClearPoint();
      else await onSetPoint?.(next.latitude, next.longitude);
    },
    canUndo: (previous) => Boolean(onSetPoint) && restorable(previous),
  });
  const at = point.value;
  const buy = listing.offer === "buy";
  const wholeBuilding = buy && listing.propertyType === "multi";
  const totalLabel = wholeBuilding
    ? analysis.monthlyTotal != null
      ? t("detail.wholeBuilding")
      : t("detail.wholeBuildingKnown")
    : analysis.monthlyTotal != null
      ? t("detail.total")
      : t("detail.knownSoFar");
  const place = [listing.district, listing.city, listing.postalCode].filter(Boolean).join(", ");
  return (
    <article className="detail">
      <div className="toolbar">
        <button className="quiet back" type="button" onClick={onBack}>
          {t("detail.back")}
        </button>
        <div className="hero-actions">
          <select aria-label={t("detail.status")} value={status.value} onChange={(event) => status.change(event.target.value)}>
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {statusLabel(item)}
              </option>
            ))}
          </select>
          {listing.sourceUrl ? (
            <a href={listing.sourceUrl} target="_blank" rel="noreferrer">
              {t("detail.openListing")}
            </a>
          ) : null}
        </div>
      </div>
      <p className="kicker">
        {buy ? t("offer.buy") : t("offer.rent")} · {propertyLabel(listing.propertyType)} · {statusLabel(status.value)}
      </p>
      <h2>{listing.title}</h2>
      <p className="meta">{place || t("detail.noPlace")}</p>
      {listing.street || at ? (
        <p className="meta">
          {[listing.street, at ? `${at.latitude.toFixed(5)}, ${at.longitude.toFixed(5)}${at.approximate ? t("detail.approximate") : ""}` : null]
            .filter(Boolean)
            .join(" · ")}
          {at ? (
            <button className="text-button" type="button" onClick={() => point.change(null)}>
              {t("detail.clearPoint")}
            </button>
          ) : null}
        </p>
      ) : null}
      <Gallery row={row} part="photos" />
      <div className="hero">
        <div>
          <p className="price">{eur(listing.priceEur)}</p>
          <p className="meta">
            {perM2Text(buy, buy ? analysis.pricePerLivingM2 : analysis.rentPerM2) ?? t("detail.noPerM2")}
            {listing.livingAreaM2 ? ` · ${area(listing.livingAreaM2)}` : ""}
            {listing.rooms ? ` · ${t("detail.rooms", { rooms: num(listing.rooms, 1) })}` : ""}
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
          <p className="verdict">{t("detail.rentNotScored")}</p>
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
            <h3>{t("detail.cashToClose")} {analysis.stateName ? `· ${analysis.stateName}` : ""}</h3>
            <dl>
              <Line label={t("detail.price")} value={eur(listing.priceEur)} />
              {analysis.parkingEur != null ? (
                <Line
                  label={`${t("detail.parking", { spaces: analysis.parkingSpaces ?? "", unit: eur(analysis.parkingUnitEur) })}${analysis.parkingSpacesAssumed ? t("detail.parkingAssumed") : ""}`}
                  value={eur(analysis.parkingEur)}
                />
              ) : null}
              <Line label={`${t("detail.transferTax")}${analysis.transferTaxPercent != null ? ` ${num(analysis.transferTaxPercent, 1)}%` : ""}`} value={eur(analysis.transferTaxEur)} />
              <Line label={t("detail.notary")} value={eur(analysis.notaryEur)} />
              <Line label={t("detail.landRegister")} value={eur(analysis.registerEur)} />
              <Line
                label={`${t("detail.commission")}${analysis.commissionAssumed ? t("detail.commissionAssumed") : ""}${analysis.commissionPercent != null ? ` ${num(analysis.commissionPercent, 2)}%` : ""}`}
                value={eur(analysis.commissionEur)}
              />
              <Line label={t("detail.extraCosts")} value={eur(analysis.extraEur)} />
              <Line label={t("detail.cashToClose")} value={eur(analysis.cashToCloseEur)} total />
              <Line label={t("detail.equity")} value={eur(analysis.equityEur)} />
              <Line label={t("detail.loan")} value={eur(analysis.loanEur)} />
              {analysis.remainingDebtEur != null ? (
                <Line label={t("detail.stillOwed", { years: num(analysis.fixedYears, Number.isInteger(analysis.fixedYears) ? 0 : 1) })} value={eur(analysis.remainingDebtEur)} />
              ) : null}
              {analysis.refinanceMonthlyPlus1Eur != null ? <Line label={t("detail.refinance1")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus1Eur) })} /> : null}
              {analysis.refinanceMonthlyPlus2Eur != null ? <Line label={t("detail.refinance2")} value={t("detail.perMonth", { amount: eur(analysis.refinanceMonthlyPlus2Eur) })} /> : null}
            </dl>
          </section>
        ) : (
          <section className="block">
            <h3>{t("detail.rent")}</h3>
            <dl>
              <Line label={t("detail.coldRent")} value={eur(listing.coldRentEur ?? listing.priceEur)} />
              <Line label={t("detail.warmRent")} value={eur(listing.warmRentEur)} />
              <Line label={t("detail.deposit")} value={eur(listing.depositEur)} />
              <Line label={t("detail.contract")} value={contractText(listing.rentContract)} />
            </dl>
          </section>
        )}
        <section className="block">
          <h3>{t("detail.eachMonth")}</h3>
          <dl>
            {buy ? <Line label={t("detail.loanPayment")} value={eur(analysis.monthlyDebt)} /> : null}
            <Line label={t("detail.heatingEstimate")} value={eur(analysis.monthlyHeating)} />
            <Line label={t("detail.condoFee")} value={eur(analysis.monthlyCondoFee)} />
            {listing.leasehold || row.descriptionFindings?.filledFields?.includes("leasehold") ? <Line label={t("detail.groundRent")} value={eur(analysis.monthlyGroundRent)} /> : null}
            {buy && (listing.propertyType === "house" || listing.propertyType === "multi") ? (
              <>
                {listing.condoFeeEur == null ? <Line label={t("detail.maintenance")} value={eur(analysis.monthlyMaintenance)} /> : null}
                <Line label={t("detail.propertyTax")} value={eur(analysis.monthlyPropertyTax)} />
                {listing.condoFeeEur == null ? <Line label={t("detail.insurance")} value={eur(analysis.monthlyInsurance)} /> : null}
              </>
            ) : null}
            <Line label={totalLabel} value={eur(analysis.monthlyTotal ?? analysis.monthlyPartial)} total />
            {wholeBuilding && analysis.monthlyRentEur != null ? (
              <>
                <Line label={t("detail.coldRent")} value={eur(analysis.monthlyRentEur)} />
                <Line label={t("detail.afterRent")} value={eur(analysis.monthlyAfterRentEur)} />
              </>
            ) : null}
          </dl>
          {wholeBuilding ? (
            <p className="note">
              {analysis.monthlyRentEur != null
                ? t("detail.wholeRentNote")
                : t("detail.wholeNoRentNote")}
            </p>
          ) : null}
          {analysis.grossYield != null ? <p className="note">{t("detail.grossYield", { yield: num(analysis.grossYield, 1) })}</p> : null}
          <MaxOffer row={row} />
          <Cohort row={row} />
        </section>
      </div>
      <section className="block">
        <h3>{t("detail.energy")}</h3>
        <p>
          {listing.energyClass ? t("detail.energyClass", { class: listing.energyClass }) : t("detail.noClass")}
          {listing.energyKwh != null ? ` · ${num(listing.energyKwh)} kWh/m²·a` : ""}
          {listing.energyCert ? ` · ${certText(listing.energyCert)}` : ""}
          {heatingText(listing) ? ` · ${heatingText(listing)}` : ""}
          {listing.yearBuilt ? ` · ${t("detail.built", { year: listing.yearBuilt })}` : ""}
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
        <h3>{t("detail.notes")}</h3>
        <Notes value={notes.value} onSave={notes.change} />
      </section>
      <section className="block">
        <h3>{t("detail.correct")}</h3>
        <p className="meta">{t("detail.correctNote")}</p>
        <CorrectForm row={row} states={states} onCorrect={onCorrect} />
      </section>
      <section className="block">
        <h3>{t("detail.remove")}</h3>
        <p className="meta">{t("detail.removeNote")}</p>
        <RemoveListing key={row.id} title={listing.title} onRemove={onRemove} />
      </section>
    </article>
  );
}

/** The server's codes for a certificate and a contract. An unknown one is shown as it came. */
function certText(cert: string): string {
  return cert === "demand" || cert === "consumption" ? t(`energyCert.${cert}`) : cert;
}

function contractText(contract: string | null): string {
  if (contract === "open" || contract === "fixed" || contract === "stepped" || contract === "indexed") return t(`contract.${contract}`);
  return contract ?? "—";
}

function heatingText(listing: DeskListing["listing"]): string {
  const parts = [listing.heatingSystem, listing.energySource].filter(Boolean);
  return parts.length ? parts.join(", ") : (listing.heating ?? "");
}

function parkingTypeText(type: string): string {
  if (type === "garage" || type === "underground" || type === "carport" || type === "outdoor" || type === "other") return t(`parking.${type}`);
  return type;
}

function parkingText(listing: DeskListing["listing"]): string | null {
  const parts: string[] = [];
  if (listing.parkingSpaces != null) parts.push(`${listing.parkingSpaces}×`);
  if (listing.parkingType) parts.push(parkingTypeText(listing.parkingType));
  if (listing.parkingPriceEur != null) parts.push(t("parking.onPrice", { price: eur(listing.parkingPriceEur) }));
  return parts.length ? parts.join(" ") : null;
}

function Facts({ row }: { row: DeskListing }) {
  const { listing } = row;
  const lines: [string, string][] = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value) lines.push([label, value]);
  };
  add(t("facts.bedrooms"), listing.bedrooms != null ? String(listing.bedrooms) : null);
  add(t("facts.bathrooms"), listing.bathrooms != null ? String(listing.bathrooms) : null);
  add(t("facts.parking"), parkingText(listing));
  add(t("facts.floor"), listing.floor);
  add(t("facts.condition"), listing.condition);
  add(t("facts.heating"), heatingText(listing) || null);
  add(t("facts.availableFrom"), listing.availableFrom);
  add(t("facts.listedSince"), listing.listedAt ? when(listing.listedAt) : null);
  add(t("facts.previousPrice"), listing.portalPreviousPriceEur != null ? eur(listing.portalPreviousPriceEur) : null);
  if (listing.portalMarketEurPerM2 != null) {
    const range =
      listing.portalMarketLowEurPerM2 != null && listing.portalMarketHighEurPerM2 != null
        ? t("facts.range", { low: eur(listing.portalMarketLowEurPerM2), high: eur(listing.portalMarketHighEurPerM2) })
        : "";
    add(t("facts.portalEstimate"), `${t("facts.perM2", { amount: eur(listing.portalMarketEurPerM2) })}${range}`);
  }
  const groups = new Map<string, string[]>();
  for (const pair of listing.details) groups.set(pair.label, [...(groups.get(pair.label) ?? []), pair.value]);
  if (lines.length === 0 && groups.size === 0) return null;
  return (
    <section className="block">
      <h3>{t("facts.title")}</h3>
      {lines.length > 0 ? (
        <dl>
          {lines.map(([label, value]) => (
            <Line key={label} label={label} value={value} />
          ))}
        </dl>
      ) : null}
      {listing.portalMarketEurPerM2 != null ? (
        <p className="meta">{t("facts.estimateNote")}</p>
      ) : null}
      {groups.size > 0 ? (
        <details className="fold">
          <summary>{t("facts.everything")}</summary>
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
  const toast = useSaveToast();
  const findings = row.descriptionFindings;
  const items = findings?.items ?? [];
  const filled = findings?.filledFields ?? [];
  const description = row.listing.description;
  const hasDescription = Boolean(
    description && (description.object || description.furnishing || description.location || description.other),
  );
  if (items.length === 0 && !(aiConfigured && hasDescription && onExtractAi)) return null;
  function extract(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    void run()
      .then(() => toast.done({ key: "toast.extracted" }))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("findings.failed"));
        toast.failed({ retry: () => extract(run) });
      })
      .finally(() => setBusy(false));
  }
  return (
    <section className="block">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          {t("findings.title")}
          {findings?.source === "llm" ? ` · AI${findings.model ? ` (${findings.model})` : ""}` : ""}
        </h3>
        {aiConfigured && hasDescription && onExtractAi ? (
          <button
            className="chip"
            type="button"
            disabled={busy}
            onClick={() => extract(onExtractAi)}
          >
            {busy ? t("findings.extracting") : findings?.source === "llm" ? t("findings.reextract") : t("findings.extract")}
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
        <p className="meta">{t("findings.none")}</p>
      )}
      {filled.length > 0 ? (
        <p className="note">{t("findings.filled", { fields: filled.join(", ") })}</p>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <p className="meta">{t("findings.note")}</p>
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
    setError(t("inquiry.copyFailed"));
  }

  function fetchInquiry(useLlm: boolean) {
    if (!onLoadInquiry) return;
    setBusy(true);
    setError("");
    setCopied(false);
    void onLoadInquiry(useLlm)
      .then((res) => setInquiry(res))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("inquiry.failed"));
      })
      .finally(() => setBusy(false));
  }

  return (
    <section className="block">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          {t("inquiry.title")}
          {inquiry?.source === "llm" ? ` · AI${inquiry.model ? ` (${inquiry.model})` : ""}` : ""}
        </h3>
        <div className="row-actions">
          <button
            className="chip"
            type="button"
            disabled={busy}
            onClick={() => fetchInquiry(false)}
          >
            {busy && !inquiry ? t("inquiry.building") : inquiry ? t("inquiry.refresh") : t("inquiry.draft")}
          </button>
          {aiConfigured ? (
            <button
              className="chip"
              type="button"
              disabled={busy}
              onClick={() => fetchInquiry(true)}
            >
              {busy ? t("inquiry.tailoring") : t("inquiry.tailor")}
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {!inquiry ? (
        <p className="meta">{t("inquiry.intro", { title: row.listing.title })}</p>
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
            <summary>{t("inquiry.summary")}</summary>
            <textarea
              readOnly
              aria-label={t("inquiry.messageLabel")}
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
                {copied ? t("inquiry.copied") : t("inquiry.copy")}
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

const DESCRIPTION_PARTS = ["object", "furnishing", "location", "other"] as const;

function DescriptionText({ row }: { row: DeskListing }) {
  const description = row.listing.description;
  if (!description) return null;
  const parts = DESCRIPTION_PARTS.filter((key) => description[key]);
  if (parts.length === 0) return null;
  return (
    <section className="block">
      <h3>{t("description.title")}</h3>
      {parts.map((key) => (
        <details className="fold" key={key} open={key === "object"}>
          <summary>{t(`description.${key}`)}</summary>
          <p className="prose">{description[key]}</p>
        </details>
      ))}
      <p className="meta">{t("description.published")}</p>
    </section>
  );
}

function DistrictBand({ row }: { row: DeskListing }) {
  const band = row.districtSaleBand;
  if (!band) return null;
  return (
    <section className="block">
      <h3>{t("band.title")}</h3>
      <p>
        {band.name} · {band.band} {"EUR/m²"} · {band.year}
      </p>
      <p className="meta">
        {t("band.note", { group: t(`band.${band.group}`) })}
        {band.group === "detached" && t("band.detachedNote")}
      </p>
      <p className="meta">{t("band.source")}</p>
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
        <h3>{t("land.title")}</h3>
        <p className="meta">{t("land.intro")}</p>
        <p>
          {t("land.zone", { zone: land.zone ?? "" })}
          {` · ${land.status === "published" ? t("land.value", { amount: eur(land.eurPerM2, landDigits(land.eurPerM2)) }) : t("land.unpublished")}`}
          {land.stichtag ? ` · ${t("land.asOf", { date: land.stichtag })}` : ""}
        </p>
        <p className="meta">
          {land.status === "unpublished"
            ? t("land.unpublishedNote")
            : t("land.publishedNote", { service: service?.name ?? t("land.stateService") })}{" "}
          {t("land.notOfficial")}
        </p>
        {service?.attribution ? (
          <p className="meta">
            <a href="https://www.govdata.de/dl-de/by-2-0" target="_blank" rel="noreferrer">
              {service.attribution}
            </a>
          </p>
        ) : null}
        {approximate ? (
          <p className="meta">{t("land.approximate")}</p>
        ) : null}
      </section>
    );
  }
  if (pending) return <p className="meta">{t("land.pending", { service: service?.name ?? t("land.stateService") })}</p>;
  if (miss) return <p className="meta">{t("land.miss")}</p>;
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
    maxOffer.budgetPriceEur != null ? { label: t("maxOffer.budget"), price: maxOffer.budgetPriceEur } : null,
    maxOffer.scorePriceEur != null ? { label: t("maxOffer.score", { score: maxOffer.scoreTarget ?? "" }), price: maxOffer.scorePriceEur } : null,
  ].filter((line): line is { label: string; price: number } => line != null);
  if (!lines.length) return null;
  const against = (price: number) => {
    if (asking == null) return eur(price);
    return t(price >= asking ? "maxOffer.above" : "maxOffer.below", { price: eur(price), difference: eur(Math.abs(price - asking)) });
  };
  return (
    <>
      <dl>
        {lines.map((line) => (
          <Line key={line.label} label={line.label} value={against(line.price)} />
        ))}
      </dl>
      <p className="note">{t("maxOffer.note")}</p>
    </>
  );
}

function Cohort({ row }: { row: DeskListing }) {
  const { cohort, rentComparison, listing } = row;
  if (cohort.count < 2) {
    return <p className="note">{t("cohort.none", { city: listing.city || t("cohort.thisPlace") })}</p>;
  }
  const delta = cohort.deltaPct == null ? "" : t(cohort.deltaPct > 0 ? "cohort.above" : "cohort.below", { pct: num(Math.abs(cohort.deltaPct), 0) });
  return (
    <>
      <p className="note">
        {t(listing.offer === "buy" ? "cohort.purchases" : "cohort.rentals", { count: cohort.count, median: eur(cohort.medianEurPerM2), delta })}
      </p>
      {rentComparison && rentComparison.rentCount > 0 && rentComparison.medianColdRentEur != null ? (
        <p className="note">
          {t("cohort.nearbyRent", { amount: eur(rentComparison.medianColdRentEur) })}{" "}
          {rentComparison.horizon
            ? t("cohort.horizon", {
                years: num(rentComparison.horizon.horizonYears),
                buy: eur(rentComparison.horizon.unrecoverableBuyMonthlyEur),
                rent: eur(rentComparison.horizon.averageRentMonthlyEur),
                wealthBuy: eur(rentComparison.horizon.netWealthBuyEur),
                wealthRent: eur(rentComparison.horizon.netWealthRentEur),
                advantage: eur(Math.abs(rentComparison.horizon.buyAdvantageEur)),
                side: t(rentComparison.horizon.buyAdvantageEur >= 0 ? "cohort.ahead" : "cohort.behind"),
              })
            : t("cohort.incomplete")}
        </p>
      ) : null}
    </>
  );
}

/** The shared note saves on leaving the field or on Enter; Shift with Enter is a new line. */
function Notes({ value, onSave }: { value: string; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft == null) return;
    setDraft(null);
    onSave(draft);
  }
  return (
    <textarea
      name="notes"
      aria-label={t("detail.notes")}
      maxLength={4000}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        commit();
      }}
    />
  );
}

const PROPERTY_OPTIONS = ["apartment", "house", "land", "multi", "other"] as const;

const ENERGY_OPTIONS = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];

function readNumber(value: FormDataEntryValue | null, label: string): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) throw new Error(t("correct.notNumber", { label }));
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
  const toast = useSaveToast();
  function send(body: ListingPatch) {
    setBusy(true);
    setError("");
    void onCorrect(body)
      .then(() => toast.done({ key: "toast.saved" }))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("correct.failed"));
        toast.failed({ retry: () => send(body) });
      })
      .finally(() => setBusy(false));
  }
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
            livingAreaM2: readNumber(data.get("livingAreaM2"), t("correct.livingAreaName")),
            plotAreaM2: readNumber(data.get("plotAreaM2"), t("correct.plotAreaName")),
            rooms: readNumber(data.get("rooms"), t("correct.rooms")),
            yearBuilt: readNumber(data.get("yearBuilt"), t("correct.yearBuilt")),
            energyClass: String(data.get("energyClass") ?? "") || null,
            priceEur: readNumber(data.get("priceEur"), t("correct.priceName")),
          };
        } catch (reason: unknown) {
          setError(reason instanceof Error ? reason.message : t("correct.failed"));
          return;
        }
        send(body);
      }}
    >
      <div className="facts">
        <label>
          {t("correct.city")}
          <input name="city" defaultValue={listing.city} />
        </label>
        <label>
          {t("correct.district")}
          <input name="district" defaultValue={listing.district ?? ""} />
        </label>
        <label>
          {t("correct.state")}
          <select name="state" defaultValue={listing.state ?? ""}>
            <option value="">{t("correct.unknown")}</option>
            {states.map((state) => (
              <option key={state.id} value={state.id}>
                {state.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("correct.type")}
          <select name="propertyType" defaultValue={listing.propertyType}>
            {PROPERTY_OPTIONS.map((id) => (
              <option key={id} value={id}>
                {propertyLabel(id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("correct.livingArea")}
          <input name="livingAreaM2" type="number" step="any" defaultValue={listing.livingAreaM2 ?? ""} />
        </label>
        <label>
          {t("correct.plotArea")}
          <input name="plotAreaM2" type="number" step="any" defaultValue={listing.plotAreaM2 ?? ""} />
        </label>
        <label>
          {t("correct.rooms")}
          <input name="rooms" type="number" step="any" defaultValue={listing.rooms ?? ""} />
        </label>
        <label>
          {t("correct.yearBuilt")}
          <input name="yearBuilt" type="number" step="1" defaultValue={listing.yearBuilt ?? ""} />
        </label>
        <label>
          {t("correct.energyClass")}
          <select name="energyClass" defaultValue={listing.energyClass ?? ""}>
            <option value="">{t("correct.none")}</option>
            {ENERGY_OPTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("correct.price")}
          <input name="priceEur" type="number" step="any" defaultValue={listing.priceEur ?? ""} />
        </label>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="row-actions">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? t("common.saving") : t("correct.save")}
        </button>
      </div>
    </form>
  );
}

function RemoveListing({ title, onRemove }: { title: string; onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();
  function remove() {
    setBusy(true);
    void onRemove()
      .then(() => toast.done({ key: "toast.removed" }))
      .catch(() => toast.failed({ retry: remove }))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  }
  return (
    <Dialog
      open={confirming}
      onOpenChange={setConfirming}
      trigger={
        <button className="quiet" type="button">
          {t("detail.remove")}
        </button>
      }
      title={t("detail.removeConfirm", { title })}
      description={t("detail.removeNote")}
      actions={
        <>
          <Button variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>
            {t("detail.keep")}
          </Button>
          <Button variant="danger" disabled={busy} onClick={remove}>
            {t("detail.removeListing")}
          </Button>
        </>
      }
    />
  );
}
