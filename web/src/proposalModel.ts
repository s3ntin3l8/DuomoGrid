/**
 * What a proposal's fields are on the listing the desk holds, and the request bodies that apply and undo them.
 * Pure, so the card only draws.
 */
import type { DeskListing, ListingPatch, ListingProposal } from "./api";

export type ProposalField = ListingProposal["fields"][number];

const VALUATION = "valuation.";

/** Fields whose value now only the detail response carries. */
export function needsDetail(proposal: ListingProposal): boolean {
  return proposal.fields.some(({ field }) => field === "units" || field === "valuation" || field.startsWith(VALUATION));
}

function ownFigure(valuation: NonNullable<DeskListing["valuation"]>, key: string): unknown {
  const input = (valuation.inputs as Record<string, { origin: string | null; value: unknown } | undefined>)[key];
  return input?.origin === "owner" ? input.value : null;
}

/** The value the listing holds now; `undefined` when the desk does not know it. `before` names the figures of a cleared estimate. */
export function nowOf(row: DeskListing, { field, before }: ProposalField): unknown {
  if (field.startsWith(VALUATION)) return row.valuation ? ownFigure(row.valuation, field.slice(VALUATION.length)) : undefined;
  switch (field) {
    case "valuation": {
      const { valuation } = row;
      if (!valuation) return undefined;
      const keys = new Set([...Object.keys(valuation.inputs), ...Object.keys((before as object | null) ?? {})]);
      const own = [...keys].map((key) => [key, ownFigure(valuation, key)] as const).filter(([, value]) => value != null);
      return own.length ? Object.fromEntries(own) : null;
    }
    case "units":
      if (row.descriptionFindings == null) return undefined;
      return (row.units ?? []).map(({ label, areaM2, coldRentEur, vacant }) => ({ label, areaM2, coldRentEur, vacant }));
    case "status":
      return row.status;
    case "notes":
      return row.notes;
    case "offerEur":
      return row.offer?.eur ?? null;
    case "offerMadeOn":
      return row.offer?.madeOn ?? null;
    case "offerAnswer":
      return row.offer?.answer ?? null;
    case "counterEur":
      return row.offer?.counterEur ?? null;
    case "passReason":
    case "agreedPriceEur":
    case "agreedOn":
    case "renovationEur":
    case "heatingInCondoFee":
    case "plannedLivingAreaM2":
      return row[field] ?? null;
    case "offline":
      return row.offlineSince != null;
    case "clearPoint":
      return row.listing.latitude == null;
    default:
      return (row.listing as Record<string, unknown>)[field] ?? null;
  }
}

/** One text for equal values, whatever the order of their keys. An empty text is an empty field. */
export function canonical(value: unknown): string {
  return JSON.stringify(value === "" || value === undefined ? null : value, (_, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );
}

const isPoint = (field: string) => field === "latitude" || field === "longitude";

/** The fields that only go together: the server takes a point as two numbers. */
export function together(proposal: ListingProposal, field: string): string[] {
  return isPoint(field) ? proposal.fields.map((item) => item.field).filter(isPoint) : [field];
}

/** The body that applies the chosen fields, from the proposal's own changes. */
export function applyBody(proposal: ListingProposal, chosen: ProposalField[]): ListingPatch {
  const body: Record<string, unknown> = {};
  const valuation: Record<string, unknown> = {};
  for (const { field } of chosen) {
    if (field.startsWith(VALUATION)) {
      const key = field.slice(VALUATION.length);
      valuation[key] = (proposal.changes.valuation as Record<string, unknown>)[key];
      body.valuation = valuation;
    } else if (isPoint(field)) {
      body.latitude = proposal.changes.latitude;
      body.longitude = proposal.changes.longitude;
    } else body[field] = proposal.changes[field];
  }
  return body as ListingPatch;
}

/**
 * The body that puts back what the listing held before the chosen fields were applied. `null` when it cannot be
 * put back: an approximate point would come back as an exact one.
 */
export function undoBody(row: DeskListing, chosen: ProposalField[]): ListingPatch | null {
  const body: Record<string, unknown> = {};
  const valuation: Record<string, unknown> = {};
  const { latitude, longitude, locationPrecision } = row.listing;
  for (const item of chosen) {
    const { field } = item;
    const known = nowOf(row, item);
    const value = known === undefined ? item.before : known;
    if (field.startsWith(VALUATION)) {
      valuation[field.slice(VALUATION.length)] = value;
      body.valuation = valuation;
    } else if (isPoint(field) || field === "clearPoint") {
      if (latitude != null && locationPrecision === "approximate") return null;
      if (latitude == null || longitude == null) body.clearPoint = true;
      else Object.assign(body, { latitude, longitude });
    } else if (field === "city" || field === "notes") body[field] = value ?? "";
    else if (field === "units") body.units = value ?? [];
    else body[field] = value;
  }
  return body as ListingPatch;
}
