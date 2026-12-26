import { useRef, useState } from "react";
import type { DeskListing, ListingPatch, StateOption } from "../api";
import { Gallery } from "../Gallery";
import { eur, num, propertyLabel, when, parseNumber, plain } from "../format";
import { t } from "../i18n";
import { useSaveToast } from "../ui/Toast";
import { heatingText, Line, listingKind } from "./parts";

export function Property({ row, states, onCorrect }: { row: DeskListing; states: StateOption[]; onCorrect: (body: ListingPatch) => Promise<void> }) {
  const { listing, analysis } = row;
  const kind = listingKind(listing);
  // A plot without any of these would get a block that only says what a plot cannot have.
  const energy = kind !== "plot" || Boolean(listing.energyClass || listing.energyKwh != null || listing.energyCert || heatingText(listing));
  // Rentals and plots are not scored, so they get no subscore bars either.
  const parts = kind === "rent" || kind === "plot" ? [] : analysis.subscores.filter((part) => part.applicable);
  return (
    <>
      <Facts row={row} />
      {energy ? (
      <section className="block">
        <h3>{t("detail.energy")}</h3>
        <p>
          {listing.energyClass ? t("detail.energyClass", { class: listing.energyClass }) : t("detail.noClass")}
          {listing.energyKwh != null ? ` · ${num(listing.energyKwh)} kWh/m²·a` : ""}
          {listing.energyCert ? ` · ${certText(listing.energyCert)}` : ""}
          {heatingText(listing) ? ` · ${heatingText(listing)}` : ""}
          {listing.yearBuilt ? ` · ${t("detail.built", { year: listing.yearBuilt })}` : ""}
        </p>
        {parts.length > 0 ? (
          <div className="bars">
            {parts.map((part) => (
              <div className="bar-row" key={part.key}>
                <span>{part.label}</span>
                <div className="track"><span style={{ width: `${part.score}%` }} /></div>
                <span>{part.score}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      ) : null}
      <Gallery row={row} part="floorplans" />
      <section className="block">
        <h3>{t("detail.correct")}</h3>
        <p className="meta">{t("detail.correctNote")}</p>
        <CorrectForm row={row} states={states} onCorrect={onCorrect} />
      </section>
    </>
  );
}

function unchanged(field: HTMLInputElement | HTMLSelectElement): boolean {
  if (field instanceof HTMLInputElement) return field.value === field.defaultValue;
  const start = [...field.options].find((option) => option.defaultSelected) ?? field.options[0];
  return field.value === start?.value;
}

/** The server's codes for a certificate and a contract. An unknown one is shown as it came. */
function certText(cert: string): string {
  return cert === "demand" || cert === "consumption" ? t(`energyCert.${cert}`) : cert;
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
  add(t("facts.bedrooms"), listing.bedrooms != null ? plain(listing.bedrooms) : null);
  add(t("facts.bathrooms"), listing.bathrooms != null ? plain(listing.bathrooms) : null);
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

const PROPERTY_OPTIONS = ["apartment", "house", "land", "multi", "other"] as const;

const ENERGY_OPTIONS = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];

function readNumber(value: FormDataEntryValue | null, label: string): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = parseNumber(text);
  if (parsed === undefined) throw new Error(t("correct.notNumber", { label }));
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();
  // The fields start over when the listing changes, but not while something typed is unsaved. Until then they are
  // compared with what they were filled with, not with what another device has saved since.
  const edited = useRef(false);
  const typed = useRef(0);
  const filled = useRef(row);
  if (!edited.current) filled.current = row;
  const listing = filled.current.listing;
  const stamp = filled.current.updatedAt;
  /** `upTo` is how much had been typed when `body` was read from the fields. */
  function send(body: ListingPatch, upTo: number) {
    setBusy(true);
    setError("");
    void onCorrect(body)
      .then(() => {
        if (typed.current === upTo) edited.current = false;
        toast.done({ key: "toast.saved" });
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("correct.failed"));
        toast.failed({ retry: () => send(body, upTo) });
      })
      .finally(() => setBusy(false));
  }
  return (
    <form
      key={`${row.id}:${stamp}`}
      onChange={() => {
        edited.current = true;
        typed.current += 1;
      }}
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
        // The listing changed elsewhere since these fields were filled: only what was typed may overwrite it.
        if (stamp !== row.updatedAt) {
          for (const field of event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
            if (unchanged(field)) delete body[field.name as keyof ListingPatch];
          }
        }
        send(body, typed.current);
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
          <input name="livingAreaM2" inputMode="decimal" defaultValue={listing.livingAreaM2 == null ? "" : plain(listing.livingAreaM2)} />
        </label>
        <label>
          {t("correct.plotArea")}
          <input name="plotAreaM2" inputMode="decimal" defaultValue={listing.plotAreaM2 == null ? "" : plain(listing.plotAreaM2)} />
        </label>
        <label>
          {t("correct.rooms")}
          <input name="rooms" inputMode="decimal" defaultValue={listing.rooms == null ? "" : plain(listing.rooms)} />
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
          <input name="priceEur" inputMode="decimal" defaultValue={listing.priceEur == null ? "" : plain(listing.priceEur)} />
        </label>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="row-actions">
        <button className="primary" type="submit" disabled={busy} aria-busy={busy || undefined}>
          {t("correct.save")}
        </button>
      </div>
    </form>
  );
}
