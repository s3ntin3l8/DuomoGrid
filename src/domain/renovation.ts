/** The renovation budget the owner enters for a purchase. Nothing is estimated, and only PATCH writes it. */
export function readRenovation(
  body: Record<string, unknown>,
  row: { offer: string },
): { ok: true; changes: { renovationEur?: number | null } } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(body, "renovationEur")) return { ok: true, changes: {} };
  const value = body.renovationEur;
  if (value === null) return { ok: true, changes: { renovationEur: null } };
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return { ok: false, error: "The renovation budget must be a positive number of euros, or null." };
  }
  if (row.offer === "rent") return { ok: false, error: "A rental has no renovation budget." };
  return { ok: true, changes: { renovationEur: value } };
}
