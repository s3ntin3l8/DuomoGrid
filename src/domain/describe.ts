import type { AiSettings, completeJson } from "./ai.js";
import { fuelOf } from "./analyze.js";
import { energySourceOf } from "./ingest.js";
import { sanitizeExtractedUnits, type Unit } from "./units.js";
import type { DetailPair, ListingDescription, ListingInput } from "./types.js";

/** A fact found in the description text. The snippet is the sentence it came from, as published. */
export type DescriptionFindingKey =
  | "heat_pump"
  | "underfloor_heating"
  | "full_refurbishment"
  | "kfw_standard"
  | "renovated"
  | "heating_replaced"
  | "special_levy"
  | "maintenance_reserve"
  | "leasehold"
  | "rented"
  | "monument";

export type DescriptionFinding = {
  key: DescriptionFindingKey;
  label: string;
  snippet: string;
  year?: number;
  amountEur?: number;
};

export type ExtractedFacts = {
  energySource?: string | null;
  heatingSystem?: string | null;
  yearRefurbished?: number | null;
  heatingReplacedYear?: number | null;
  leasehold?: boolean | null;
  groundRentEur?: number | null;
  monument?: boolean | null;
  tenantOccupied?: boolean | null;
  condoFeeEur?: number | null;
  coldRentEur?: number | null;
  parkingSpaces?: number | null;
  parkingPriceEur?: number | null;
};

export type DescriptionFindings = {
  items: DescriptionFinding[];
  renovatedYear: number | null;
  heatingReplacedYear: number | null;
  extractedFacts?: ExtractedFacts;
  filledFields?: string[];
  source?: "regex" | "llm";
  model?: string | null;
};

export type StoredLlmExtraction = {
  descriptionHash: string;
  model: string;
  extractedAt: string;
  items: DescriptionFinding[];
  renovatedYear: number | null;
  heatingReplacedYear: number | null;
  extractedFacts: ExtractedFacts;
};

const ALLOWED_FINDING_KEYS = new Set<DescriptionFindingKey>([
  "heat_pump",
  "underfloor_heating",
  "full_refurbishment",
  "kfw_standard",
  "renovated",
  "heating_replaced",
  "special_levy",
  "maintenance_reserve",
  "leasehold",
  "rented",
  "monument",
]);

/** "kein", "nicht", "ohne": a sentence that says no never produces a finding. */
const NEGATION = /\b(kein|keine|keinen|keiner|keinem|nicht|ohne|frei von|entf(ä|ae)llt)\b/i;
/** A possibility or a plan is not a fact about the building. Only the positive findings skip these. Copied in extension/extract.js; change them together. */
const HYPOTHETICAL = /\b(geeignet|vorbereitet|vorbereitung|nachr(ü|ue)stbar|nachr(ü|ue)stung|m(ö|oe)glich|m(ö|oe)glichkeit|optional|auf wunsch|denkbar|k(ö|oe)nnte|k(ö|oe)nnen|kann|geplant|plant)\b/i;
/** A calendar year that is not part of a longer number such as 2.500 or 20.000. */
const YEAR = /(?<![\d.,])((?:19|20)\d{2})(?![\d]|[.,]\d{3})/g;
const RENOVATION_VERB = /\b(renoviert|saniert|modernisiert|erneuert|umgebaut)\b/i;
const HEATING_WORD = /heizung|heizkessel|heizanlage|gastherme|brennwert/i;
const HEATING_VERB = /erneuer|ausgetauscht|installiert|eingebaut/i;
const PER_UNIT = /monatlich|mtl\.|pro monat|\/\s*monat|pro m²|\/\s*m²|je m²|pro qm|\/\s*qm/i;
const RESERVE_MIN_EUR = 500;
const TEXT_FLAGS = [
  { flag: "tenantOccupied", key: "rented", label: "Rented out" },
  { flag: "leasehold", key: "leasehold", label: "Leasehold mentioned" },
  { flag: "monument", key: "monument", label: "Listed building mentioned" },
] as const;
/** A heat pump that only makes hot water, and a heat pump tumble dryer, do not heat the home. */
const NOT_HEATING_PUMP = /(brauch|warm)wasser[\s-]*w(ä|ae)rmepumpen?|w(ä|ae)rmepumpen?[\s-]*(wäsche)?trockner/gi;
/** "Die Wärmepumpe erwärmt nur das Warmwasser": the sentence limits something to hot water, so its heat pump does not count. */
const HOT_WATER_ONLY = /\b(nur|ausschlie(ß|ss)lich|lediglich)\b(?:(?!heizung)[^,;])*(warm|brauch)wasser/i;
/** A clause that says the heat pump itself heats. It counts even when another clause limits something to hot water. */
const PUMP_HEATS = /w(ä|ae)rmepumpe.*\b(be)?heizt\b|\b(be)?heizt\b.*w(ä|ae)rmepumpe/i;
/** The first three can fill the fuel. The others are only recognised so that a text naming two fuels fills none. */
const HEATING_FUELS: { fuel: string; fills: boolean; pattern: RegExp }[] = [
  { fuel: "Wärmepumpe", fills: true, pattern: /w(ä|ae)rmepumpe/i },
  { fuel: "Pellets", fills: true, pattern: /pellet/i },
  { fuel: "Fernwärme", fills: true, pattern: /fernw(ä|ae)rme|fernheizung/i },
  { fuel: "Gas", fills: false, pattern: /gas[\s-]*(zentral[\s-]*)?heizung|gas[\s-]*therme|gas[\s-]*brennwert|erdgas/i },
  { fuel: "Öl", fills: false, pattern: /(öl|oel)[\s-]*(zentral[\s-]*)?heizung|heiz(ö|oe)l/i },
  { fuel: "Strom", fills: false, pattern: /nachtspeicher|elektro[\s-]*heizung|strom[\s-]*heizung|elektrische[nr]?\s+(fu(ß|ss)boden)?heizung|infrarot[\s-]*heizung|direkt[\s-]*heizung|speicher[\s-]*heizung/i },
  { fuel: "Kohle", fills: false, pattern: /kohle[\s-]*(zentral[\s-]*)?(heizung|(ö|oe|o)fen)/i },
];

/** Copied in extension/extract.js; change them together. */
function sentences(text: string): string[] {
  return text
    // A sentence ends before a capital. "ca. 2015" and "ca. im Jahr" do not end one.
    .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])|\n+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => part.length > 0);
}

/** Clauses split on commas, semicolons and "und", so a year only pairs with the verb in its own clause. */
function clauses(sentence: string): string[] {
  return sentence.split(/[;,]|\bund\b|\bsowie\b/i).map((part) => part.trim()).filter((part) => part.length > 0);
}

export type TextFlag = "leasehold" | "monument" | "tenantOccupied";

const FLAG_MENTION: Record<TextFlag, RegExp> = {
  leasehold: /erbbaurecht|erbpacht/gi,
  monument: /denkmalschutz|denkmalgesch(ü|ue)tzt/gi,
  tenantOccupied: /\bvermietet\b/gi,
};
/** "kein", "ohne": up to two words of the same clause may stand between it and the mention. A lone dash is no word. */
const NEGATED_BEFORE = /\b(kein|keine|keinen|keinem|keiner|ohne|frei von)\s+(?:[^\s,;.!?:]*[\p{L}\d][^\s,;.!?:]*\s+){0,2}$/iu;
const PAST_TENANCY = /\b(war|zuletzt|ehemals|früher|vormals)\b/i;

/**
 * The first sentence that says the listing has this flag, or null. Same rule as `flagSentence` in
 * extension/extract.js. Change them together.
 */
export function flagSentence(text: string, flag: TextFlag): string | null {
  // A line that ends in a negation goes on in the next one. A list value ("Provision: keine") ends there.
  const unwrapped = text
    .replace(/\r\n?/g, "\n")
    .replace(/(?<!:[ \t]*)\b(nicht|nicht unter|kein|keine|keinen|keinem|keiner|ohne|frei von)[ \t]*\n[ \t]*/gi, "$1 ");
  for (const sentence of sentences(unwrapped)) {
    // A plan or a possibility says nothing about a listing or a tenancy. A leasehold "can be extended" and still is one.
    if (flag !== "leasehold" && HYPOTHETICAL.test(sentence)) continue;
    for (const match of sentence.matchAll(FLAG_MENTION[flag])) {
      const before = sentence.slice(0, match.index);
      const clause = before.split(/[;,]|\bund\b|\bsowie\b/i).at(-1) ?? "";
      // The word holding the mention may be a compound ("Bodendenkmalschutz"), so it is not one of the words between.
      if (NEGATED_BEFORE.test(clause.replace(/[^\s([]*$/, "")) || /\bnicht\b/i.test(clause)) continue;
      if (flag === "tenantOccupied" && PAST_TENANCY.test(clause)) continue;
      return sentence;
    }
  }
  return null;
}

/** Whether the text says the listing has this flag. A copy lives in extension/extract.js. Change them together. */
export function flagFromText(text: string, flag: TextFlag): boolean {
  return flagSentence(text, flag) != null;
}

function snippetOf(sentence: string): string {
  return sentence.length > 220 ? `${sentence.slice(0, 217)}...` : sentence;
}

/** The year closest to a verb in one clause, not later than `now`. A year of build or of tenancy sits in another clause. */
function yearNear(clause: string, verb: RegExp, now: number): number | null {
  const at = clause.search(verb);
  if (at < 0) return null;
  let best: { year: number; distance: number } | null = null;
  for (const match of clause.matchAll(YEAR)) {
    const year = Number(match[1]);
    if (year > now) continue;
    const distance = Math.abs((match.index ?? 0) - at);
    if (best == null || distance < best.distance) best = { year, distance };
  }
  return best?.year ?? null;
}

function germanAmount(raw: string): number | null {
  const text = raw.replace(/\s/g, "");
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, "") : text;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * The one heating fuel the text about the building names. Null when it names none, several, or one that is not read
 * from text (gas, oil, electric, coal). The location text is left out: it describes the neighbourhood.
 */
function describedFuel(description: ListingDescription): string | null {
  const text = [description.object, description.furnishing, description.other].filter(Boolean).join("\n");
  const named = new Set<(typeof HEATING_FUELS)[number]>();
  for (const sentence of sentences(text)) {
    if (NEGATION.test(sentence) || HYPOTHETICAL.test(sentence)) continue;
    const heating = sentence.replace(NOT_HEATING_PUMP, "");
    for (const entry of HEATING_FUELS) {
      const hotWaterOnly = HOT_WATER_ONLY.test(sentence) && !clauses(sentence).some((clause) => PUMP_HEATS.test(clause) && !HOT_WATER_ONLY.test(clause));
      if (entry.fuel === "Wärmepumpe" && hotWaterOnly) continue;
      if (entry.pattern.test(heating)) named.add(entry);
    }
  }
  const [only] = named;
  return named.size === 1 && only.fills ? only.fuel : null;
}

/**
 * Reads the long description for facts that are worth a second look. A sentence that says no, or only that something
 * is possible or planned, never produces a finding. Findings are shown. The renovation year (which only fills a missing
 * yearRefurbished), the heating renewal year (energy subscore), the heating fuel (only a fuel the exposé does not
 * state) and the leasehold, listed-building and tenant flags (only ever raised, see `flagSentence`) reach the analysis.
 */
export function describeFindings(description: ListingDescription | null, now = new Date().getUTCFullYear()): DescriptionFindings {
  const empty: DescriptionFindings = { items: [], renovatedYear: null, heatingReplacedYear: null };
  if (!description) return empty;
  const text = [description.object, description.furnishing, description.location, description.other].filter(Boolean).join("\n");
  if (!text) return empty;
  const found = new Map<DescriptionFinding["key"], DescriptionFinding>();
  const add = (finding: DescriptionFinding) => {
    if (!found.has(finding.key)) found.set(finding.key, finding);
  };
  let renovated: { year: number; snippet: string } | null = null;
  let heating: { year: number; snippet: string } | null = null;

  for (const sentence of sentences(text)) {
    const snippet = snippetOf(sentence);
    const negated = NEGATION.test(sentence);
    const positive = !negated && !HYPOTHETICAL.test(sentence);

    if (positive && /w(ä|ae)rmepumpe/i.test(sentence)) add({ key: "heat_pump", label: "Heat pump", snippet });
    if (positive && /fu(ß|ss)bodenheizung/i.test(sentence)) add({ key: "underfloor_heating", label: "Underfloor heating", snippet });
    if (positive && /kernsanier|komplettsanier|vollsanier|entkernt/i.test(sentence)) {
      add({ key: "full_refurbishment", label: "Full refurbishment", snippet });
    }
    const kfw = sentence.match(/kfw[\s-]*(?:effizienzhaus\s*)?(40|55|70|85|100)(?![.,]?\d)/i);
    if (positive && kfw) add({ key: "kfw_standard", label: `KfW ${kfw[1]} standard`, snippet });

    if (positive) {
      const isHeating = HEATING_WORD.test(sentence) && HEATING_VERB.test(sentence);
      for (const clause of clauses(sentence)) {
        if (isHeating && HEATING_WORD.test(clause) && HEATING_VERB.test(clause)) {
          const year = yearNear(clause, HEATING_VERB, now);
          if (year != null && (heating == null || year > heating.year)) heating = { year, snippet };
        } else if (!HEATING_WORD.test(clause)) {
          const year = yearNear(clause, RENOVATION_VERB, now);
          if (year != null && (renovated == null || year > renovated.year)) renovated = { year, snippet };
        }
      }
    }

    if (!negated && /sonderumlage/i.test(sentence)) add({ key: "special_levy", label: "Special levy mentioned", snippet });
    const reserve = sentence.match(/instandhaltungsr(ü|ue)cklage[^\n]{0,80}?(\d[\d.]*(?:,\d+)?)\s*(?:€|eur)/i);
    if (!negated && reserve && !PER_UNIT.test(sentence)) {
      const amount = germanAmount(reserve[2]);
      if (amount != null && amount >= RESERVE_MIN_EUR) {
        add({ key: "maintenance_reserve", label: `Maintenance reserve about ${new Intl.NumberFormat("de-DE").format(amount)} EUR`, snippet, amountEur: amount });
      }
    }
  }

  // The three flags reach the analysis, so the location text is left out: it describes the neighbourhood.
  const building = [description.object, description.furnishing, description.other].filter(Boolean).join("\n");
  const flagged: ExtractedFacts = {};
  for (const { flag, key, label } of TEXT_FLAGS) {
    const sentence = flagSentence(building, flag);
    if (sentence == null) continue;
    flagged[flag] = true;
    add({ key, label, snippet: snippetOf(sentence) });
  }

  if (heating) found.set("heating_replaced", { key: "heating_replaced", label: `Heating renewed ${heating.year}`, snippet: heating.snippet, year: heating.year });
  if (renovated) found.set("renovated", { key: "renovated", label: `Renovated ${renovated.year}`, snippet: renovated.snippet, year: renovated.year });
  const energySource = describedFuel(description);
  const extractedFacts: ExtractedFacts = { ...(energySource ? { energySource } : {}), ...flagged };
  return {
    ...(Object.keys(extractedFacts).length ? { extractedFacts } : {}),
    items: [...found.values()],
    renovatedYear: (renovated as { year: number } | null)?.year ?? null,
    heatingReplacedYear: (heating as { year: number } | null)?.year ?? null,
  };
}

type Sha256 = (text: string) => string;

export function descriptionDigest(sha256: Sha256, descriptionJson: string | null): string | null {
  if (!descriptionJson) return null;
  return sha256(descriptionJson);
}

function validYear(value: unknown, now: number): number | null {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isInteger(num) && num >= 1600 && num <= now ? num : null;
}

function validPositive(value: unknown, max = 100_000): number | null {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num > 0 && num <= max ? num : null;
}

function validCount(value: unknown, max: number): number | null {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isInteger(num) && num > 0 && num <= max ? num : null;
}

function validBoolOrNull(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

export function sanitizeExtractedFacts(raw: unknown, now = new Date().getUTCFullYear()): ExtractedFacts {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const energySource = obj.energySource != null ? energySourceOf(obj.energySource) : null;
  const heatingSystem =
    typeof obj.heatingSystem === "string" && obj.heatingSystem.trim()
      ? obj.heatingSystem.trim().slice(0, 80)
      : null;
  return {
    energySource,
    heatingSystem,
    yearRefurbished: validYear(obj.yearRefurbished, now),
    heatingReplacedYear: validYear(obj.heatingReplacedYear, now),
    leasehold: validBoolOrNull(obj.leasehold),
    groundRentEur: validPositive(obj.groundRentEur, 50_000),
    monument: validBoolOrNull(obj.monument),
    tenantOccupied: validBoolOrNull(obj.tenantOccupied),
    condoFeeEur: validPositive(obj.condoFeeEur, 25_000),
    coldRentEur: validPositive(obj.coldRentEur, 100_000),
    parkingSpaces: validCount(obj.parkingSpaces, 99),
    parkingPriceEur: validPositive(obj.parkingPriceEur, 500_000),
  };
}

/** An explicit yes or no from the model wins. Where it says nothing, the text rule decides. */
export function withTextFlags(facts: ExtractedFacts, fromText: ExtractedFacts | undefined): ExtractedFacts {
  return {
    ...facts,
    leasehold: facts.leasehold ?? fromText?.leasehold ?? null,
    monument: facts.monument ?? fromText?.monument ?? null,
    tenantOccupied: facts.tenantOccupied ?? fromText?.tenantOccupied ?? null,
  };
}

export async function extractDescriptionWithLlm(
  { sha256, complete }: { sha256: Sha256; complete: typeof completeJson },
  settings: AiSettings,
  description: ListingDescription | null,
  details: DetailPair[] = [],
  descriptionJson: string | null = null,
  now = new Date().getUTCFullYear(),
  wantUnits = false,
): Promise<StoredLlmExtraction & { units?: Unit[] }> {
  const hash =
    descriptionDigest(sha256, descriptionJson ?? (description ? JSON.stringify(description) : null)) ?? "empty";
  const regexResult = describeFindings(description, now);
  if (!description) {
    return {
      descriptionHash: hash,
      model: settings.model,
      extractedAt: new Date().toISOString(),
      items: [],
      renovatedYear: null,
      heatingReplacedYear: null,
      extractedFacts: {},
    };
  }

  const sections = [
    description.object ? `[Objektbeschreibung]\n${description.object}` : null,
    description.furnishing ? `[Ausstattung]\n${description.furnishing}` : null,
    description.location ? `[Lage]\n${description.location}` : null,
    description.other ? `[Sonstiges]\n${description.other}` : null,
    details.length
      ? `[Eckdaten]\n${details.map((pair) => `${pair.label}: ${pair.value}`).join("\n")}`
      : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  const systemPrompt = `You extract structured real-estate facts from German property listing descriptions for DuomoGrid.
Rules:
1. Ignore negated statements (e.g., "kein Erbbaurecht", "nicht vermietet", "ohne Denkmalschutz", "keine Sonderumlage") and hypothetical/future plans (e.g., "Wärmepumpe möglich", "Ausbau denkbar", "Sanierung geplant").
2. Never guess or invent numbers. Use null for any field not explicitly stated as an actual fact.
3. Return ONLY a JSON object with this exact shape:
{
  "items": [
    {
      "key": "heat_pump" | "underfloor_heating" | "full_refurbishment" | "kfw_standard" | "renovated" | "heating_replaced" | "special_levy" | "maintenance_reserve" | "leasehold" | "rented" | "monument",
      "label": "Short English label (e.g., 'Heat pump', 'Heating renewed 2019', 'Renovated 2016', 'Maintenance reserve about 45.000 EUR', 'Special levy mentioned')",
      "snippet": "Verbatim German sentence from the text proving this finding (max 220 chars)",
      "year": 2019,
      "amountEur": 45000
    }
  ],
  "facts": {
    "energySource": "Wärmepumpe" | "Erdwärme" | "Fernwärme" | "Pellets" | "Holz" | "Gas" | "Öl" | "Strom" | "Solar" | null,
    "heatingSystem": "Zentralheizung" | "Fußbodenheizung" | "Etagenheizung" | "Fernwärme" | "Ofenheizung" | null,
    "yearRefurbished": number | null,
    "heatingReplacedYear": number | null,
    "leasehold": boolean | null,
    "groundRentEur": number | null,
    "monument": boolean | null,
    "tenantOccupied": boolean | null,
    "condoFeeEur": number | null,
    "coldRentEur": number | null,
    "parkingSpaces": number | null,
    "parkingPriceEur": number | null
  }
}`;

  // Only a multi-family house for sale is asked for its units.
  const unitsPrompt = `
4. This is a multi-family house. Also add a "units" key to the JSON object: one entry for each unit (flat, shop or office) that the text states, and an empty array when it states none. Fill only what the text states for that unit. Never split a total area or rent among units. "coldRentEur" is the unit's monthly net cold rent, null when not stated and null when the unit is vacant.
"units": [{ "label": "Short name as in the text, max 60 chars (e.g., 'EG links')", "areaM2": number | null, "coldRentEur": number | null, "vacant": boolean }]`;

  const raw = await complete<{
    items?: unknown[];
    facts?: unknown;
    units?: unknown;
  }>(settings, wantUnits ? systemPrompt + unitsPrompt : systemPrompt, sections);
  const units = wantUnits ? sanitizeExtractedUnits(raw?.units) : undefined;

  const facts = sanitizeExtractedFacts(raw?.facts, now);
  const itemsByKey = new Map<DescriptionFindingKey, DescriptionFinding>();

  if (Array.isArray(raw?.items)) {
    for (const entry of raw.items) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const key = item.key as DescriptionFindingKey;
      if (!ALLOWED_FINDING_KEYS.has(key) || itemsByKey.has(key)) continue;
      const label = typeof item.label === "string" ? item.label.trim().slice(0, 120) : "";
      const snippet = typeof item.snippet === "string" ? snippetOf(item.snippet.trim()) : "";
      if (!label || !snippet) continue;
      const year = validYear(item.year, now) ?? undefined;
      const amountEur = validPositive(item.amountEur, 50_000_000) ?? undefined;
      itemsByKey.set(key, {
        key,
        label,
        snippet,
        ...(year != null ? { year } : {}),
        ...(amountEur != null ? { amountEur } : {}),
      });
    }
  }

  // Keep deterministic findings that the LLM did not emit, unless the LLM explicitly marked a boolean false.
  for (const fallbackItem of regexResult.items) {
    if (itemsByKey.has(fallbackItem.key)) continue;
    if (fallbackItem.key === "leasehold" && facts.leasehold === false) continue;
    if (fallbackItem.key === "monument" && facts.monument === false) continue;
    if (fallbackItem.key === "rented" && facts.tenantOccupied === false) continue;
    itemsByKey.set(fallbackItem.key, fallbackItem);
  }

  const renovatedYear =
    facts.yearRefurbished ??
    itemsByKey.get("renovated")?.year ??
    regexResult.renovatedYear ??
    null;
  const heatingReplacedYear =
    facts.heatingReplacedYear ??
    itemsByKey.get("heating_replaced")?.year ??
    regexResult.heatingReplacedYear ??
    null;

  return {
    ...(units ? { units } : {}),
    descriptionHash: hash,
    model: settings.model,
    extractedAt: new Date().toISOString(),
    items: [...itemsByKey.values()],
    renovatedYear,
    heatingReplacedYear,
    extractedFacts: {
      ...withTextFlags(facts, regexResult.extractedFacts),
      energySource: facts.energySource ?? regexResult.extractedFacts?.energySource ?? null,
      yearRefurbished: renovatedYear,
      heatingReplacedYear,
    },
  };
}

/**
 * Fills missing fields on `input` from description findings without ever overwriting a stored value
 * from the portal or a user PATCH correction.
 */
export function mergeExtractedFacts(
  input: ListingInput,
  findings: DescriptionFindings,
): { analysed: ListingInput; filledFields: string[] } {
  const analysed: ListingInput = { ...input };
  const filledFields: string[] = [];

  const targetRefurbished =
    findings.renovatedYear ?? findings.extractedFacts?.yearRefurbished ?? null;
  if (analysed.yearRefurbished == null && targetRefurbished != null) {
    analysed.yearRefurbished = targetRefurbished;
    filledFields.push("yearRefurbished");
  }

  const facts = findings.extractedFacts;
  if (!facts) {
    return { analysed, filledFields };
  }

  // A fuel named only in the combined heating label is stated too.
  // Solar and coal have no rate, so `fuelOf` does not know them.
  const stated = fuelOf(analysed) != null || energySourceOf(analysed.heating) === "Solar" || /kohle/i.test(analysed.heating ?? "");
  if (analysed.energySource == null && !stated && facts.energySource != null) {
    analysed.energySource = facts.energySource;
    filledFields.push("energySource");
  }
  if (analysed.heatingSystem == null && facts.heatingSystem != null) {
    analysed.heatingSystem = facts.heatingSystem;
    filledFields.push("heatingSystem");
  }
  if (analysed.condoFeeEur == null && facts.condoFeeEur != null && facts.condoFeeEur > 0) {
    analysed.condoFeeEur = facts.condoFeeEur;
    filledFields.push("condoFeeEur");
  }
  if (analysed.coldRentEur == null && facts.coldRentEur != null && facts.coldRentEur > 0) {
    analysed.coldRentEur = facts.coldRentEur;
    filledFields.push("coldRentEur");
  }
  if (analysed.groundRentEur == null && facts.groundRentEur != null && facts.groundRentEur > 0) {
    analysed.groundRentEur = facts.groundRentEur;
    filledFields.push("groundRentEur");
  }
  if (analysed.parkingSpaces == null && facts.parkingSpaces != null && facts.parkingSpaces > 0) {
    analysed.parkingSpaces = facts.parkingSpaces;
    filledFields.push("parkingSpaces");
  }
  if (analysed.parkingPriceEur == null && facts.parkingPriceEur != null && facts.parkingPriceEur > 0) {
    analysed.parkingPriceEur = facts.parkingPriceEur;
    filledFields.push("parkingPriceEur");
  }
  if (!analysed.leasehold && facts.leasehold === true) {
    analysed.leasehold = true;
    filledFields.push("leasehold");
  }
  if (!analysed.monument && facts.monument === true) {
    analysed.monument = true;
    filledFields.push("monument");
  }
  if (!analysed.tenantOccupied && facts.tenantOccupied === true) {
    analysed.tenantOccupied = true;
    filledFields.push("tenantOccupied");
  }

  return { analysed, filledFields };
}
