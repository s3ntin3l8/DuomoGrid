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
  | "priceEur";

/** A field's text and the saved text it was typed over. */
type Drafts = Partial<Record<Field, { text: string; base: string }>>;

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
  };
}

/** Only what was typed, so nothing saved elsewhere is overwritten with what these fields showed before. */
function patchOf(drafts: Drafts): ListingPatch {
  const body: ListingPatch = {};
  const city = drafts.city?.text;
  const district = drafts.district?.text;
  const state = drafts.state?.text;
  const propertyType = drafts.propertyType?.text;
  const energyClass = drafts.energyClass?.text;
  if (city !== undefined) body.city = city;
  if (district !== undefined) body.district = district;
  if (state !== undefined) body.state = state || null;
  if (propertyType !== undefined) body.propertyType = propertyType;
  if (energyClass !== undefined) body.energyClass = energyClass || null;
  const numbers = [
    ["livingAreaM2", "correct.livingAreaName"],
    ["plotAreaM2", "correct.plotAreaName"],
    ["rooms", "correct.rooms"],
    ["yearBuilt", "correct.yearBuilt"],
    ["priceEur", "correct.priceName"],
  ] as const;
  for (const [name, label] of numbers) {
    const typed = drafts[name]?.text;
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
  const value = (name: Field) => drafts[name]?.text ?? saved[name];

  function change(name: Field, text: string) {
    setDrafts((current) => {
      const base = current[name]?.base ?? saved[name];
      const next = { ...current };
      // Typed back to what it was is no change, unless a save under way is about to move what it was.
      if (text === base && !sending.current[name]) delete next[name];
      else next[name] = { text, base };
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
        // What was saved follows the listing again. A field typed in since stays, now over the saved value.
        setDrafts((current) => {
          const next = { ...current };
          for (const name of Object.keys(sent) as Field[]) {
            const held = next[name];
            const { text } = sent[name]!;
            if (held?.text === text) delete next[name];
            else if (held) next[name] = { text: held.text, base: text };
          }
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

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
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
          {t("correct.price")}
          <input {...input("priceEur")} inputMode="decimal" />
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
