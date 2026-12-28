import type { ReactNode } from "react";
import type { DeskListing } from "../api";
import { eur } from "../format";
import { t } from "../i18n";

export function Line({ label, value, total = false }: { label: ReactNode; value: string; total?: boolean }) {
  return (
    <div className={total ? "line total" : "line"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** What is left of the savings, for under the cash to close. Null while the savings are not set. */
export function reserveText(analysis: { reserveAfterPurchaseEur: number | null }): string | null {
  const reserve = analysis.reserveAfterPurchaseEur;
  return reserve == null ? null : t("detail.reserve", { amount: eur(reserve) });
}

/** Which page a listing gets. A home bought to live in is the one the page was built for. */
type ListingKind = "rent" | "plot" | "multi" | "home";

export function listingKind(listing: DeskListing["listing"]): ListingKind {
  if (listing.offer === "rent") return "rent";
  if (listing.propertyType === "land") return "plot";
  return listing.propertyType === "multi" ? "multi" : "home";
}

/** What stands under "Rent coming in": with the units' sum in use, how many of them are let. */
export function rentInSub(row: DeskListing): string {
  if (row.coldRentSource !== "units" || !row.units) return t("kind.rentInSub");
  const count = row.units.filter((unit) => !unit.vacant).length;
  return count === 1 ? t("units.rentInOne") : t("units.rentIn", { count });
}

/** What the analysis read: the listing with the facts from its description filled in. */
export const stated = (row: DeskListing) => row.analysisInputs?.listing ?? row.listing;

/** Deposit and the first warm month. Unknown when either is. */
export function cashToMoveIn(listing: DeskListing["listing"]): number | null {
  return listing.depositEur == null || listing.warmRentEur == null ? null : listing.depositEur + listing.warmRentEur;
}

export function heatingText(listing: DeskListing["listing"]): string {
  const parts = [listing.heatingSystem, listing.energySource].filter(Boolean);
  return parts.length ? parts.join(", ") : (listing.heating ?? "");
}

/** A figure that is not known is said so, never shown as zero. */
export function money(value: number | null | undefined): string {
  return value == null ? t("ui.limit.notStated") : eur(value);
}
