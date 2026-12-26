import type { DeskListing, TravelMode } from "./api";
import { num } from "./format";
import { t } from "./i18n";

const MODES: TravelMode[] = ["car", "bicycle", "foot"];

/** "by car about 14 min", one for each mode the server has an answer for. */
export function travelText(row: DeskListing, placeId: string): string[] {
  const approximate = row.listing.locationPrecision === "approximate";
  return MODES.flatMap((mode) => {
    const found = row.travelTimes?.items.find((item) => item.placeId === placeId && item.mode === mode);
    if (!found) return [];
    if (found.seconds == null) return [t(`travel.${mode}.noRoute`)];
    const minutes = num(Math.max(1, Math.round(found.seconds / 60)));
    return [t(approximate ? `travel.${mode}.approx` : `travel.${mode}`, { minutes })];
  });
}

/** Where the times stand and what the service does not know. Nothing while travel times are off. */
export function TravelNote({ rows, failure = true }: { rows: DeskListing[]; failure?: boolean }) {
  const times = rows.flatMap((row) => (row.travelTimes && row.travelTimes.status !== "off" && row.placeDistances ? [row.travelTimes] : []));
  if (times.length === 0) return null;
  return (
    <p className="meta">
      {failure && times.some((item) => item.status === "failed") ? `${t("travel.failed")} ` : null}
      {t("travel.source")}
    </p>
  );
}
