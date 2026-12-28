/** Whether the Hausgeld already holds the heating. The owner says so, nothing is read or guessed, and only PATCH writes it. */
export function readHeatingInFee(
  body: Record<string, unknown>,
  row: { offer: string; condoFeeEur: number | null },
): { ok: true; changes: { heatingInCondoFee?: boolean | null } } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(body, "heatingInCondoFee")) return { ok: true, changes: {} };
  const value = body.heatingInCondoFee;
  if (value === null) return { ok: true, changes: { heatingInCondoFee: null } };
  if (typeof value !== "boolean") return { ok: false, error: "heatingInCondoFee must be true, false or null." };
  if (row.offer === "rent") return { ok: false, error: "A rental has no condo fee that could include heating." };
  if (row.condoFeeEur == null) return { ok: false, error: "Only a listing with a condo fee can include heating in it." };
  return { ok: true, changes: { heatingInCondoFee: value } };
}
