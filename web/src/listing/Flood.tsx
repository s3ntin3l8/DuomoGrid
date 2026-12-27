import type { DeskListing } from "../api";
import { when } from "../format";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

/** The BfG's mapped river flood zones at the listing's point. A fact with its source, never a "no risk". */
export function Flood({ row, onRetry }: { row: DeskListing; onRetry?: () => Promise<void> }) {
  const { flood, listing } = row;
  if (!flood || flood.status === "off") return null;
  const { status, likelihood, checkedAt } = flood;
  const answered = status === "none" || status === "mapped";
  return (
    <section className="block">
      <h3>{t("flood.title")}</h3>
      {status === "failed" ? <Failed compact title={t("flood.failed")} onRetry={() => onRetry?.()} /> : null}
      {status === "needsExactPoint" || status === "pending" ? <p className="meta">{t(`flood.${status}`)}</p> : null}
      {status === "none" ? <p>{t("flood.none")}</p> : null}
      {status === "mapped" && likelihood ? <p>{t(`flood.mapped.${likelihood}`)}</p> : null}
      {/* The advice is for a purchase: a tenant has nothing to buy. */}
      {status === "mapped" && listing.offer === "buy" ? <p className="note">{t("flood.insure")}</p> : null}
      {answered && checkedAt ? <p className="note">{t("flood.source", { date: when(checkedAt) })}</p> : null}
    </section>
  );
}
