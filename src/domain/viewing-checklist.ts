import type { Offer, PropertyType } from "./types.js";

export type ChecklistGroup = "all" | "apartment" | "house" | "land" | "rental" | "missing" | "own";
export type ChecklistState = "open" | "ok" | "problem";

export type ChecklistQuestion = { key: string; group: ChecklistGroup; text: string };

/** A stored row: an answer to a question (`key`), or an entry of one's own (`text`). */
export type ChecklistRow = {
  id: string;
  key: string | null;
  text: string | null;
  state: string;
  note: string;
  updatedAt: string;
};

export type ChecklistItem = {
  /** `null` for a question nobody has touched. */
  id: string | null;
  /** `null` for an entry of one's own. */
  key: string | null;
  group: ChecklistGroup;
  text: string;
  state: ChecklistState;
  note: string;
  updatedAt: string | null;
};

export const NOTE_MAX = 500;
export const TEXT_MAX = 200;
const STATES: readonly ChecklistState[] = ["open", "ok", "problem"];

const questions = (group: ChecklistGroup, list: [string, string][]): ChecklistQuestion[] =>
  list.map(([name, text]) => ({ key: `${group}.${name}`, group, text }));

// The keys are stored with the answers: never rename or reuse one.
const ALL = questions("all", [
  ["noise", "Noise with the windows open"],
  ["reception", "Mobile reception"],
  ["light", "Daylight"],
  ["damp", "Damp or mould"],
  ["neighbourhood", "Neighbourhood"],
  ["parking", "Parking"],
]);
const APARTMENT = questions("apartment", [
  ["minutes", "Minutes of the last three owners' meetings"],
  ["reserve", "Maintenance reserve"],
  ["levies", "Planned special levies"],
  ["shared", "Cellar and shared areas"],
]);
const HOUSE = questions("house", [
  ["roof", "Roof"],
  ["cellar_walls", "Cellar walls"],
  ["windows", "Windows"],
  ["heating_year", "Year of the heating system"],
  ["wiring", "Wiring and pipes"],
  ["drainage", "Drainage"],
  ["building_charges", "Building charges (Baulasten)"],
]);
const LAND = questions("land", [
  ["slope_soil", "Slope and soil"],
  ["access", "Access"],
  ["connections", "Utility connections at the boundary"],
  ["development_plan", "Development plan (Bebauungsplan)"],
  ["trees", "Trees"],
  ["neighbouring_buildings", "Neighbouring buildings"],
]);
const RENTAL = questions("rental", [
  ["deposit", "Deposit"],
  ["operating_costs", "Operating costs"],
  ["contract_term", "Contract term"],
  ["pets", "Pets"],
  ["kitchen", "Kitchen"],
]);

type Fact = {
  text: string;
  /** The standard questions that already ask this. When the listing has one of them, the fact is not added. */
  coveredBy?: string[];
};

/** The due-diligence items of `buildDueDiligenceInquiry`, by their keys. */
const FACTS: Record<string, Fact> = {
  energy_certificate: { text: "Energy certificate (missing in the listing)" },
  heating_age: { text: "Heating system: fuel and year of installation", coveredBy: ["house.heating_year"] },
  condo_fee_and_weg: { text: "Monthly condo fee (Hausgeld), missing in the listing" },
  weg_reserve_and_minutes: {
    text: "Maintenance reserve and owners' meeting minutes",
    coveredBy: ["apartment.reserve", "apartment.minutes"],
  },
  special_levy: { text: "The special levy named in the listing: amount and who pays", coveredBy: ["apartment.levies"] },
  leasehold_terms: { text: "Leasehold: remaining term, ground rent and its adjustment" },
  tenancy_details: { text: "Existing tenancy: cold rent, start and rent changes" },
  refurbishment_history: {
    text: "What was modernised, and when",
    coveredBy: ["house.roof", "house.windows", "house.wiring"],
  },
  warm_rent_breakdown: { text: "Utility prepayment and whether heating is included", coveredBy: ["rental.operating_costs"] },
  rent_contract_type: { text: "Stepped or index-linked rent, minimum term", coveredBy: ["rental.contract_term"] },
};

const factKey = (name: string) => `missing.${name}`;

/** Every question by key, whatever the property type, so a stored answer always finds its text. */
const KNOWN = new Map<string, ChecklistQuestion>(
  [
    ...ALL,
    ...APARTMENT,
    ...HOUSE,
    ...LAND,
    ...RENTAL,
    ...Object.entries(FACTS).map(([name, fact]) => ({ key: factKey(name), group: "missing" as const, text: fact.text })),
  ].map((question) => [question.key, question]),
);

export function isChecklistKey(key: string): boolean {
  return KNOWN.has(key);
}

function standardFor(offer: Offer, propertyType: PropertyType): ChecklistQuestion[] {
  // A tenant does not check what an owner pays for, so a rental gets its own list whatever the type.
  if (offer === "rent") return [...ALL, ...RENTAL];
  if (propertyType === "apartment") return [...ALL, ...APARTMENT];
  if (propertyType === "house" || propertyType === "multi") return [...ALL, ...HOUSE];
  if (propertyType === "land") return [...ALL, ...LAND];
  return ALL;
}

/** The questions for one listing: the fixed ones for its type, then the facts its due diligence misses. */
export function checklistQuestions(
  listing: { offer: Offer; propertyType: PropertyType },
  dueDiligenceKeys: string[],
): ChecklistQuestion[] {
  const standard = standardFor(listing.offer, listing.propertyType);
  const asked = new Set(standard.map((question) => question.key));
  const missing = [...new Set(dueDiligenceKeys)].flatMap((name) => {
    const fact = Object.hasOwn(FACTS, name) ? FACTS[name] : undefined;
    if (!fact || fact.coveredBy?.some((key) => asked.has(key))) return [];
    return [KNOWN.get(factKey(name))!];
  });
  return [...standard, ...missing];
}

const stateOf = (value: string): ChecklistState => STATES.find((state) => state === value) ?? "open";

export function checklistItem(row: ChecklistRow): ChecklistItem {
  const known = row.key == null ? null : KNOWN.get(row.key);
  return {
    id: row.id,
    key: row.key,
    group: row.key == null ? "own" : (known?.group ?? "missing"),
    text: row.key == null ? (row.text ?? "") : (known?.text ?? row.key),
    state: stateOf(row.state),
    note: row.note,
    updatedAt: row.updatedAt,
  };
}

/**
 * The listing's questions with their answers, then answered questions that no longer apply, then one's own entries
 * in the order given.
 */
export function mergeChecklist(asked: ChecklistQuestion[], rows: ChecklistRow[]): ChecklistItem[] {
  const byKey = new Map(rows.filter((row) => row.key != null).map((row) => [row.key!, row]));
  const current = asked.map((question): ChecklistItem => {
    const row = byKey.get(question.key);
    byKey.delete(question.key);
    return row ? checklistItem(row) : { id: null, ...question, state: "open", note: "", updatedAt: null };
  });
  const answered = [...byKey.values()].filter((row) => stateOf(row.state) !== "open" || row.note !== "").map(checklistItem);
  return [...current, ...answered, ...rows.filter((row) => row.key == null).map(checklistItem)];
}

export type ChecklistChange = { text?: string; state?: ChecklistState; note?: string };

/** The fields of a request body. `text` is read only for entries of one's own. */
export function readChecklistChange(
  body: unknown,
  own: boolean,
): { ok: true; change: ChecklistChange } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Send an object." };
  const { text, state, note } = body as Record<string, unknown>;
  const change: ChecklistChange = {};
  if (state !== undefined) {
    const found = STATES.find((item) => item === state);
    if (!found) return { ok: false, error: "state must be open, ok or problem." };
    change.state = found;
  }
  if (note !== undefined) {
    if (typeof note !== "string" || note.length > NOTE_MAX) {
      return { ok: false, error: `note must be text of at most ${NOTE_MAX} characters.` };
    }
    change.note = note;
  }
  if (text !== undefined) {
    if (!own) return { ok: false, error: "A standard question's text cannot be changed." };
    const trimmed = typeof text === "string" ? text.trim() : "";
    if (!trimmed || trimmed.length > TEXT_MAX) return { ok: false, error: `text must be 1 to ${TEXT_MAX} characters.` };
    change.text = trimmed;
  }
  if (Object.keys(change).length === 0) return { ok: false, error: "Nothing to change." };
  return { ok: true, change };
}
