/** A final estimate is not more exact than the nearest 1,000 EUR. */
export function roundToThousand(value: number): number {
  return Math.round(value / 1000) * 1000;
}
