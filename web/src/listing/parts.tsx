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

/** Which page a listing gets. A home bought to live in is the one the page was built for. */
type ListingKind = "rent" | "plot" | "multi" | "home";

export function listingKind(listing: DeskListing["listing"]): ListingKind {
  if (listing.offer === "rent") return "rent";
  if (listing.propertyType === "land") return "plot";
  return listing.propertyType === "multi" ? "multi" : "home";
}

/** Deposit and the first warm month. Unknown when either is. */
/** What the analysis read: the listing with the facts from its description filled in. */
export const stated = (row: DeskListing) => row.analysisInputs?.listing ?? row.listing;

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
