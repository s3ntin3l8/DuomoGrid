import { useRef, useState, type ReactNode } from "react";
import type { DeskListing, ListingPatch, StateOption } from "../api";
import { Gallery } from "../Gallery";
import { eur, longDay, num, propertyLabel, when, parseNumber, plain } from "../format";
import { t } from "../i18n";
import { useSaveToast } from "../ui/Toast";
import { heatingText, Line, listingKind, stated } from "./parts";
import { shownSubscore } from "../analysisText";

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
                <span>{shownSubscore(part).label}</span>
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
        <CorrectForm key={row.id} row={row} states={states} onCorrect={onCorrect} />
      </section>
    </>
  );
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
  add(t("facts.applicationDeadline"), listing.applicationDeadline ? longDay(listing.applicationDeadline) : null);
  add(t("facts.buildingObligation"), listing.buildingObligation);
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

/** The labels `energySourceOf` (`src/domain/ingest.ts`) returns, copied by hand. A desk test holds them to it. */
export const FUEL_OPTIONS = ["Gas", "Öl", "Fernwärme", "Wärmepumpe", "Erdwärme", "Pellets", "Holz", "Strom", "Solar"];

function readNumber(value: string, label: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const parsed = parseNumber(text);
  if (parsed === undefined) throw new Error(t("correct.notNumber", { label }));
  return parsed;
}

type Field =
  | "city"
  | "district"
  | "state"
  | "propertyType"
  | "livingAreaM2"
  | "plotAreaM2"
  | "rooms"
  | "yearBuilt"
  | "energyClass"
  | "priceEur"
  | "condoFeeEur"
  | "commissionPercent"
  | "energySource"
  | "heatingSystem"
  | "energyKwh"
  | "yearRefurbished"
  | "street"
  | "postalCode";

/** The text of each field that differs from what is saved. */
type Drafts = Partial<Record<Field, string>>;

/** The fields as the saved listing fills them. */
function savedFields(listing: DeskListing["listing"]): Record<Field, string> {
  const number = (value: number | null | undefined) => (value == null ? "" : plain(value));
  return {
    city: listing.city,
    district: listing.district ?? "",
    state: listing.state ?? "",
    propertyType: listing.propertyType,
    livingAreaM2: number(listing.livingAreaM2),
    plotAreaM2: number(listing.plotAreaM2),
    rooms: number(listing.rooms),
    yearBuilt: String(listing.yearBuilt ?? ""),
    energyClass: listing.energyClass ?? "",
    priceEur: number(listing.priceEur),
    condoFeeEur: number(listing.condoFeeEur),
    commissionPercent: number(listing.commissionPercent),
    energySource: listing.energySource ?? "",
    heatingSystem: listing.heatingSystem ?? "",
    energyKwh: number(listing.energyKwh),
    yearRefurbished: String(listing.yearRefurbished ?? ""),
    street: listing.street ?? "",
    postalCode: listing.postalCode ?? "",
  };
}

/** Only what was typed, so nothing saved elsewhere is overwritten with what these fields showed before. */
function patchOf(drafts: Drafts): ListingPatch {
  const body: ListingPatch = {};
  const { city, district, state, propertyType, energyClass, energySource, heatingSystem, street, postalCode } = drafts;
  if (city !== undefined) body.city = city;
  if (district !== undefined) body.district = district;
  if (state !== undefined) body.state = state || null;
  if (propertyType !== undefined) body.propertyType = propertyType;
  if (energyClass !== undefined) body.energyClass = energyClass || null;
  if (energySource !== undefined) body.energySource = energySource || null;
  if (heatingSystem !== undefined) body.heatingSystem = heatingSystem;
  if (street !== undefined) body.street = street;
  if (postalCode !== undefined) body.postalCode = postalCode.trim();
  const numbers = [
    ["livingAreaM2", "correct.livingAreaName"],
    ["plotAreaM2", "correct.plotAreaName"],
    ["rooms", "correct.rooms"],
    ["yearBuilt", "correct.yearBuilt"],
    ["priceEur", "correct.priceName"],
    ["condoFeeEur", "correct.condoFeeName"],
    ["commissionPercent", "correct.commissionName"],
    ["energyKwh", "correct.energyKwhName"],
    ["yearRefurbished", "correct.yearRefurbished"],
  ] as const;
  for (const [name, label] of numbers) {
    const typed = drafts[name];
    if (typed !== undefined) body[name] = readNumber(typed, t(label));
  }
  return body;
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
  // Only the typed fields are held; the others follow the saved listing, also after another device changed it.
  const [drafts, setDrafts] = useState<Drafts>({});
  // For a retry from the toast, which has to send what the fields hold then.
  const latest = useRef(drafts);
  latest.current = drafts;
  const sending = useRef<Drafts>({});
  const saved = savedFields(row.listing);
  const value = (name: Field) => drafts[name] ?? saved[name];

  function change(name: Field, text: string) {
    setDrafts((current) => {
      const next = { ...current };
      // What is saved now is no change, unless a save under way is about to replace it.
      if (text === saved[name] && sending.current[name] === undefined) delete next[name];
      else next[name] = text;
      return next;
    });
  }

  function send() {
    const sent = latest.current;
    let body: ListingPatch;
    try {
      body = patchOf(sent);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : t("correct.failed"));
      return;
    }
    setError("");
    if (Object.keys(body).length === 0) return void toast.done({ key: "toast.saved" });
    setBusy(true);
    sending.current = sent;
    void onCorrect(body)
      .then(() => {
        // What was saved follows the listing again. A field typed in since stays.
        setDrafts((current) => {
          const next = { ...current };
          for (const name of Object.keys(sent) as Field[]) if (next[name] === sent[name]) delete next[name];
          return next;
        });
        toast.done({ key: "toast.saved" });
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("correct.failed"));
        toast.failed({ retry: send });
      })
      .finally(() => {
        sending.current = {};
        setBusy(false);
      });
  }

  const input = (name: Field) => ({
    name,
    value: value(name),
    onChange: (event: { target: { value: string } }) => change(name, event.target.value),
  });

  const kind = listingKind(row.listing);
  const buy = kind !== "rent";
  const heated = kind !== "plot";

  // The field stays empty, so saving does not turn a figure from the description into a correction.
  const hinted = (name: "condoFeeEur" | "energySource" | "heatingSystem" | "yearRefurbished", label: string, control: (describedBy: string | undefined) => ReactNode) => {
    const found = row.descriptionFindings?.filledFields?.includes(name) ? stated(row)[name] : null;
    const id = `correct-${name}-hint`;
    const describedBy = found == null ? undefined : id;
    return (
      <div className="correct-field">
        <label>
          {label}
          {control(describedBy)}
        </label>
        {found == null ? null : (
          <p className="meta" id={id}>
            {t("correct.fromDescription", { value: typeof found === "number" ? plain(found) : found })}
          </p>
        )}
      </div>
    );
  };

  const fuel = value("energySource");
  // A stored label the list does not have is shown and kept.
  const fuels = [...new Set([...FUEL_OPTIONS, saved.energySource, fuel])].filter(Boolean);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <fieldset className="correct-group">
        <legend>{t("correct.place")}</legend>
        <div className="facts">
          <label>
            {t("correct.city")}
            <input {...input("city")} />
          </label>
          <label>
            {t("correct.district")}
            <input {...input("district")} />
          </label>
          <label>
            {t("correct.street")}
            <input {...input("street")} maxLength={120} />
          </label>
          <label>
            {t("correct.postalCode")}
            <input {...input("postalCode")} inputMode="numeric" />
          </label>
          <label>
            {t("correct.state")}
            <select {...input("state")}>
              <option value="">{t("correct.unknown")}</option>
              {states.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset className="correct-group">
        <legend>{t("correct.home")}</legend>
        <div className="facts">
          <label>
            {t("correct.type")}
            <select {...input("propertyType")}>
              {PROPERTY_OPTIONS.map((id) => (
                <option key={id} value={id}>
                  {propertyLabel(id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("correct.livingArea")}
            <input {...input("livingAreaM2")} inputMode="decimal" />
          </label>
          <label>
            {t("correct.plotArea")}
            <input {...input("plotAreaM2")} inputMode="decimal" />
          </label>
          <label>
            {t("correct.rooms")}
            <input {...input("rooms")} inputMode="decimal" />
          </label>
          <label>
            {t("correct.yearBuilt")}
            <input {...input("yearBuilt")} type="number" step="1" />
          </label>
          {heated
            ? hinted("yearRefurbished", t("correct.yearRefurbished"), (describedBy) => (
                <input {...input("yearRefurbished")} type="number" step="1" aria-describedby={describedBy} />
              ))
            : null}
        </div>
      </fieldset>
      <fieldset className="correct-group">
        <legend>{t("correct.costs")}</legend>
        <div className="facts">
          <label>
            {t("correct.price")}
            <input {...input("priceEur")} inputMode="decimal" />
          </label>
          {buy ? (
            <>
              {hinted("condoFeeEur", t("correct.condoFee"), (describedBy) => (
                <input {...input("condoFeeEur")} inputMode="decimal" aria-describedby={describedBy} />
              ))}
              <label>
                {t("correct.commission")}
                <input {...input("commissionPercent")} inputMode="decimal" />
              </label>
            </>
          ) : null}
          {heated ? (
            <>
              <label>
                {t("correct.energyClass")}
                <select {...input("energyClass")}>
                  <option value="">{t("correct.none")}</option>
                  {ENERGY_OPTIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("correct.energyKwh")}
                <input {...input("energyKwh")} inputMode="decimal" />
              </label>
              {hinted("heatingSystem", t("correct.heatingSystem"), (describedBy) => (
                <input {...input("heatingSystem")} maxLength={80} aria-describedby={describedBy} />
              ))}
              {hinted("energySource", t("correct.fuel"), (describedBy) => (
                <select {...input("energySource")} aria-describedby={describedBy}>
                  <option value="">{t("correct.unknown")}</option>
                  {fuels.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              ))}
            </>
          ) : null}
        </div>
      </fieldset>
      {error ? <p className="error">{error}</p> : null}
      <div className="row-actions">
        <button className="primary" type="submit" disabled={busy} aria-busy={busy || undefined}>
          {t("correct.save")}
        </button>
      </div>
    </form>
  );
}
