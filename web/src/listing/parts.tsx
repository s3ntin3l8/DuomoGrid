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

export function heatingText(listing: DeskListing["listing"]): string {
  const parts = [listing.heatingSystem, listing.energySource].filter(Boolean);
  return parts.length ? parts.join(", ") : (listing.heating ?? "");
}

/** A figure that is not known is said so, never shown as zero. */
export function money(value: number | null | undefined): string {
  return value == null ? t("ui.limit.notStated") : eur(value);
}
