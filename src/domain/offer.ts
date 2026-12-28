import { isCalendarDate } from "./events.js";

/**
 * The household's one offer on a listing, what was agreed in the end, and why it was passed over. All are kept apart
 * from the status:
 * setting the status never fills them, and clearing them never changes the status.
 */
export const OFFER_ANSWERS = ["waiting", "countered", "accepted", "declined"] as const;
export const PASS_REASONS = ["price", "condition", "location", "gone", "other"] as const;

export type OfferAnswer = (typeof OFFER_ANSWERS)[number];
export type PassReason = (typeof PASS_REASONS)[number];

export type OfferColumns = {
  offerEur: number | null;
  offerMadeOn: string | null;
  offerAnswer: string | null;
  counterEur: number | null;
  passReason: string | null;
  /** The purchase price agreed on, or for a rental the cold rent. */
  agreedPriceEur: number | null;
  agreedOn: string | null;
};

type Read<T> = { ok: true; value: T | null } | { ok: false; error: string };

function amount(value: unknown, label: string): Read<number> {
  if (value === null) return { ok: true, value: null };
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return { ok: true, value };
  return { ok: false, error: `${label} must be a positive whole number of euros, or null.` };
}

function day(value: unknown, label: string): Read<string> {
  if (value === null) return { ok: true, value: null };
  if (typeof value === "string" && isCalendarDate(value)) return { ok: true, value };
  return { ok: false, error: `${label} must be a date written YYYY-MM-DD, or null.` };
}

function choice<T extends string>(value: unknown, allowed: readonly T[], label: string): Read<T> {
  if (value === null) return { ok: true, value: null };
  const found = allowed.find((item) => item === value);
  if (found) return { ok: true, value: found };
  return { ok: false, error: `${label} must be one of ${allowed.join(", ")}, or null.` };
}

/**
 * The offer columns a PATCH changes. Only keys present on the body are written. `row` is the stored listing:
 * the counter-offer rule holds for what would be stored, so a counter amount can be changed on its own, and
 * moving the answer away from "countered" has to clear the amount in the same call.
 */
export function readOffer(
  body: Record<string, unknown>,
  row: OfferColumns & { offer: string },
): { ok: true; changes: Partial<OfferColumns> } | { ok: false; error: string } {
  const changes: Partial<OfferColumns> = {};
  const has = (key: keyof OfferColumns) => Object.prototype.hasOwnProperty.call(body, key);

  if (has("offerEur")) {
    const read = amount(body.offerEur, "The offer");
    if (!read.ok) return read;
    if (read.value !== null && row.offer === "rent") return { ok: false, error: "A rental has no purchase offer." };
    changes.offerEur = read.value;
  }
  if (has("offerMadeOn")) {
    const read = day(body.offerMadeOn, "The offer date");
    if (!read.ok) return read;
    changes.offerMadeOn = read.value;
  }
  if (has("offerAnswer")) {
    const read = choice(body.offerAnswer, OFFER_ANSWERS, "The offer answer");
    if (!read.ok) return read;
    changes.offerAnswer = read.value;
  }
  if (has("counterEur")) {
    const read = amount(body.counterEur, "The counter-offer");
    if (!read.ok) return read;
    changes.counterEur = read.value;
  }
  if (has("passReason")) {
    const read = choice(body.passReason, PASS_REASONS, "The reason for passing");
    if (!read.ok) return read;
    changes.passReason = read.value;
  }
  if (has("agreedPriceEur")) {
    const read = amount(body.agreedPriceEur, "The agreed price");
    if (!read.ok) return read;
    changes.agreedPriceEur = read.value;
  }
  if (has("agreedOn")) {
    const read = day(body.agreedOn, "The agreed date");
    if (!read.ok) return read;
    changes.agreedOn = read.value;
  }

  if (has("counterEur") || has("offerAnswer")) {
    const counter = changes.counterEur !== undefined ? changes.counterEur : row.counterEur;
    const answer = changes.offerAnswer !== undefined ? changes.offerAnswer : row.offerAnswer;
    if (counter !== null && answer !== "countered") {
      return { ok: false, error: 'A counter-offer needs the answer "countered". Send counterEur: null to remove it.' };
    }
  }
  return { ok: true, changes };
}

/** The offer as the API shows it, or null when nothing about an offer is stored. */
export function offerView(row: OfferColumns) {
  const { offerEur: eur, offerMadeOn: madeOn, offerAnswer: answer, counterEur } = row;
  if (eur === null && madeOn === null && answer === null && counterEur === null) return null;
  return { eur, madeOn, answer: answer as OfferAnswer | null, counterEur };
}
