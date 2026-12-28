/**
 * Changes the assistant proposes and the owner applies. Nothing here writes to the database: a proposal is
 * checked with `checkListingPatch`, kept for the length of one chat request and sent back with the answer.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings } from "../db/schema.js";
import { samePoint } from "../domain/merge.js";
import { parseUnitList } from "../domain/units.js";
import { parseValuation, VALUATION_KEYS } from "../domain/valuation/inputs.js";
import { LISTING_CHANGES_SCHEMA } from "../mcp/listing-changes.js";
import { checkListingPatch, type CheckedPatch } from "./listing-patch.js";

type Db = ReturnType<typeof getDb>;
type Row = typeof listings.$inferSelect;
type Changes = Record<string, unknown>;

export const PROPOSAL_SOURCES = ["listing", "description", "user"] as const;
export const MAX_SOURCE_NOTE = 200;

export type ProposalSource = (typeof PROPOSAL_SOURCES)[number];
type Sourced = { source: ProposalSource; note: string };

export type ProposalField = Sourced & { field: string; before: unknown; after: unknown };

export type ListingProposal = {
  id: string;
  listingId: string;
  title: string;
  fields: ProposalField[];
  /** A valid body for `PATCH /listings/:id`, holding only what `fields` names. */
  changes: Changes;
};

type Proposed = { ok: true; fields: ProposalField[] } | { ok: false; error: string };

function isObject(value: unknown): value is Changes {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function has(body: Changes, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

/** The names a source is given under: `valuation.<key>` for each key of `valuation`, otherwise the key itself. */
function fieldNames(changes: Changes): string[] {
  return Object.entries(changes).flatMap(([key, value]) =>
    key === "valuation" && isObject(value) ? Object.keys(value).map((inner) => `valuation.${inner}`) : [key],
  );
}

/** What `checkListingPatch` would silently ignore. A proposal has to say what it means. */
function refusedShape(changes: Changes): string | null {
  const unknown = Object.keys(changes).find((key) => !Object.hasOwn(LISTING_CHANGES_SCHEMA.properties, key));
  if (unknown !== undefined) return `changes has no field "${unknown}".`;
  const statuses = LISTING_CHANGES_SCHEMA.properties.status.enum;
  if (has(changes, "status") && !(statuses as readonly unknown[]).includes(changes.status)) return `status must be one of ${statuses.join(", ")}.`;
  if (has(changes, "notes") && typeof changes.notes !== "string") return "notes must be text.";
  if (has(changes, "clearPoint") && typeof changes.clearPoint !== "boolean") return "clearPoint must be true or false.";
  return null;
}

function readSources(value: unknown): { ok: true; sources: Map<string, Sourced> } | { ok: false; error: string } {
  if (!Array.isArray(value)) return { ok: false, error: "sources must be a list of { field, source, note }." };
  const sources = new Map<string, Sourced>();
  for (const entry of value) {
    if (!isObject(entry) || typeof entry.field !== "string") return { ok: false, error: "Every source needs a field." };
    const source = PROPOSAL_SOURCES.find((item) => item === entry.source);
    if (!source) return { ok: false, error: `The source of ${entry.field} must be one of ${PROPOSAL_SOURCES.join(", ")}.` };
    const note = entry.note ?? "";
    if (typeof note !== "string" || note.length > MAX_SOURCE_NOTE) {
      return { ok: false, error: `The note on ${entry.field} must be text of at most ${MAX_SOURCE_NOTE} characters.` };
    }
    sources.set(entry.field, { source, note });
  }
  return { ok: true, sources };
}

/** A later proposal for the same listing wins. `valuation` is merged key by key, as `PATCH` does. */
function mergeChanges(earlier: Changes, later: Changes): Changes {
  const base = { ...earlier };
  if (later.clearPoint === true) {
    delete base.latitude;
    delete base.longitude;
  }
  if (has(later, "latitude") || has(later, "longitude")) delete base.clearPoint;
  const merged = { ...base, ...later };
  if (isObject(later.valuation) && base.valuation !== undefined) {
    // After `valuation: null`, every key not named again stays cleared.
    const kept = isObject(base.valuation) ? base.valuation : Object.fromEntries(VALUATION_KEYS.map((key) => [key, null]));
    merged.valuation = { ...kept, ...later.valuation };
  }
  return merged;
}

/** Units without their origin, which the server sets and a caller does not send. */
function unitsOf(json: string | null) {
  return parseUnitList(json).units.map(({ label, areaM2, coldRentEur, vacant }) => ({ label, areaM2, coldRentEur, vacant }));
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

type Difference = { field: string; before: unknown; after: unknown };

/** What applying the checked changes would alter, and the part of them that does it. */
function differences(row: Row, changes: Changes, checked: CheckedPatch): { differences: Difference[]; changes: Changes } {
  const columns = checked.columns as Record<string, unknown>;
  const stored = row as unknown as Record<string, unknown>;
  const found: Difference[] = [];
  const kept: Changes = {};
  const add = (field: string, before: unknown, after: unknown) => {
    if (same(before, after)) return false;
    found.push({ field, before, after });
    return true;
  };
  // As `checkListingPatch` judges it. `samePoint` is false without a point, so no point before and after is compared first.
  const unchanged = row.latitude === columns.latitude && row.longitude === columns.longitude;
  const moved = !unchanged && !samePoint(row.latitude, row.longitude, checked.columns.latitude ?? null, checked.columns.longitude ?? null);

  for (const [key, value] of Object.entries(changes)) {
    let changed: boolean;
    if (key === "valuation") {
      const before = parseValuation(row.valuationJson);
      const after = parseValuation(checked.columns.valuationJson ?? null);
      if (isObject(value)) {
        const inner: Changes = {};
        for (const name of VALUATION_KEYS) {
          if (has(value, name) && add(`valuation.${name}`, before[name], after[name])) inner[name] = value[name];
        }
        if (Object.keys(inner).length > 0) kept.valuation = inner;
        continue;
      }
      const set = Object.fromEntries(Object.entries(before).filter(([, figure]) => figure != null));
      changed = add(key, Object.keys(set).length > 0 ? set : null, null);
    } else if (key === "units") {
      changed = add(key, unitsOf(row.unitsJson), unitsOf(checked.columns.unitsJson ?? null));
    } else if (key === "priceEur") {
      changed = checked.priceChange != null && add(key, checked.priceChange.from, checked.priceChange.to);
    } else if (key === "offline") {
      changed = add(key, row.offlineSince != null, checked.offline);
    } else if (key === "clearPoint") {
      changed = value === true && moved && add(key, false, true);
    } else if (key === "latitude" || key === "longitude") {
      // PATCH takes the two together, so both stay when the point moves.
      if (moved) {
        kept[key] = value;
        add(key, stored[key], columns[key]);
      }
      continue;
    } else {
      changed = add(key, stored[key], columns[key]);
    }
    if (changed) kept[key] = value;
  }
  return { differences: found, changes: kept };
}

/**
 * The proposals of one chat request. `allowed` holds the listings the request named; `null` when it named
 * none, which allows every listing.
 */
export function createProposalCollector(db: Db, allowed: ReadonlySet<string> | null) {
  const byListing = new Map<string, { changes: Changes; sources: Map<string, Sourced>; proposal: ListingProposal | null }>();

  function propose(args: Record<string, unknown>): Proposed {
    const listingId = typeof args.id === "string" ? args.id.trim() : "";
    if (allowed && !allowed.has(listingId)) {
      return { ok: false, error: `Listing "${listingId}" is not part of this conversation. Propose only for: ${[...allowed].join(", ")}.` };
    }
    const row = db.select().from(listings).where(eq(listings.id, listingId)).all()[0];
    if (!row) return { ok: false, error: `Listing "${listingId}" not found.` };
    if (!isObject(args.changes) || Object.keys(args.changes).length === 0) {
      return { ok: false, error: "changes must be an object with at least one field." };
    }
    const shape = refusedShape(args.changes);
    if (shape) return { ok: false, error: shape };
    const read = readSources(args.sources);
    if (!read.ok) return read;
    const unsourced = fieldNames(args.changes).find((field) => !read.sources.has(field));
    if (unsourced !== undefined) return { ok: false, error: `${unsourced} has no source. Give one in sources for every field.` };

    // Clearing the whole object clears each key, so its source stands for each, also in a merged proposal.
    const whole = read.sources.get("valuation");
    if (args.changes.valuation === null && whole) {
      for (const key of VALUATION_KEYS) read.sources.set(`valuation.${key}`, whole);
    }

    const earlier = byListing.get(listingId);
    const changes = earlier ? mergeChanges(earlier.changes, args.changes) : args.changes;
    const sources = new Map([...(earlier?.sources ?? []), ...read.sources]);
    // Checked as one body, so a field may depend on one proposed before it.
    const checked = checkListingPatch(db, row, changes);
    if (!checked.ok) return checked;

    const difference = differences(row, changes, checked);
    // Each field was sourced above or in an earlier call.
    const fields = difference.differences.map((item) => ({ ...item, ...(sources.get(item.field) as Sourced) }));
    const proposal = fields.length
      ? { id: earlier?.proposal?.id ?? randomUUID(), listingId, title: row.title, fields, changes: difference.changes }
      : null;
    byListing.set(listingId, { changes, sources, proposal });
    return { ok: true, fields };
  }

  return {
    propose,
    list: (): ListingProposal[] => [...byListing.values()].flatMap((entry) => entry.proposal ?? []),
  };
}

export type ProposalCollector = ReturnType<typeof createProposalCollector>;
