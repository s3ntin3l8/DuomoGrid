/**
 * Whether two sets of assumptions calculate alike. Where a figure came from does not count, so a market
 * figure read again under a new date leaves the set in use.
 */
export function sameValues(left: unknown, right: unknown): boolean {
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return left === right;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => !key.endsWith("Provenance"))
    .every((key) => sameValues(a[key], b[key]));
}
