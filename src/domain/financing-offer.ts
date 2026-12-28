import { isCalendarDate } from "./events.js";

/**
 * A bank's or broker's financing offer for a purchase. It is the household's record of what was offered:
 * no analysis, score or monthly cost of the listing reads it.
 */
export type FinancingOfferInput = {
  lender: string;
  loanEur: number;
  interestPercent: number;
  fixedYears: number;
  /** The first year's repayment. */
  repaymentPercent: number;
  /** The bank's own monthly figure. */
  monthlyEur: number | null;
  validUntil: string | null;
  note: string | null;
};

type Read<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_LENDER = 80;
const MAX_NOTE = 500;

const fail = (error: string) => ({ ok: false as const, error });

function amount(value: unknown, label: string): Read<number> {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? { ok: true, value } : fail(`${label} must be a positive number of euros.`);
}

function percent(value: unknown, label: string): Read<number> {
  return typeof value === "number" && value >= 0 && value <= 20 ? { ok: true, value } : fail(`${label} must be a percentage from 0 to 20.`);
}

function text(value: unknown, max: number, label: string): Read<string> {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length >= 1 && trimmed.length <= max ? { ok: true, value: trimmed } : fail(`${label} must be 1 to ${max} characters.`);
}

/** Each field's check. A missing required field fails its check; a missing optional one is `null`. */
const FIELDS: { [K in keyof FinancingOfferInput]: (value: unknown) => Read<FinancingOfferInput[K]> } = {
  lender: (value) => text(value, MAX_LENDER, "The lender"),
  loanEur: (value) => amount(value, "The loan"),
  interestPercent: (value) => percent(value, "The interest rate"),
  fixedYears: (value) =>
    typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 40
      ? { ok: true, value }
      : fail("The fixed-rate period must be a whole number of years from 1 to 40."),
  repaymentPercent: (value) => percent(value, "The repayment"),
  monthlyEur: (value) => (value == null ? { ok: true, value: null } : amount(value, "The monthly payment")),
  validUntil: (value) =>
    value == null || value === ""
      ? { ok: true, value: null }
      : typeof value === "string" && isCalendarDate(value)
        ? { ok: true, value }
        : fail("The last day of the offer must be a date written YYYY-MM-DD, or null."),
  note: (value) => {
    if (value == null || (typeof value === "string" && !value.trim())) return { ok: true, value: null };
    return text(value, MAX_NOTE, "The note");
  },
};

/** A whole offer, for a new one, or with `partial` only the keys the body has. Other keys are ignored. */
export function readFinancingOffer(body: unknown, partial: false): { ok: true; offer: FinancingOfferInput } | { ok: false; error: string };
export function readFinancingOffer(body: unknown, partial: true): { ok: true; offer: Partial<FinancingOfferInput> } | { ok: false; error: string };
export function readFinancingOffer(body: unknown, partial: boolean) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Send the offer as an object.");
  const given = body as Record<string, unknown>;
  const offer: Record<string, unknown> = {};
  for (const [key, check] of Object.entries(FIELDS)) {
    if (partial && !Object.prototype.hasOwnProperty.call(given, key)) continue;
    const read = check(given[key]);
    if (!read.ok) return read;
    offer[key] = read.value;
  }
  return { ok: true as const, offer };
}

/** The annuity from the offer's own rate and first-year repayment, so that an offer without the bank's figure still compares. */
export function computedMonthlyEur(offer: Pick<FinancingOfferInput, "loanEur" | "interestPercent" | "repaymentPercent">): number {
  return Math.round((offer.loanEur * (offer.interestPercent + offer.repaymentPercent)) / 100 / 12);
}
