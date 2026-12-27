/** How two stored points are compared. Shared by the merge, the corrections and the lookups. */

export function precisionOf(value: string | null): "exact" | "approximate" | null {
  return value === "exact" || value === "approximate" ? value : null;
}

export function samePoint(
  leftLat: number | null,
  leftLng: number | null,
  rightLat: number | null,
  rightLng: number | null,
): boolean {
  if (leftLat == null || leftLng == null || rightLat == null || rightLng == null) return false;
  return Math.abs(leftLat - rightLat) < 1e-8 && Math.abs(leftLng - rightLng) < 1e-8;
}
