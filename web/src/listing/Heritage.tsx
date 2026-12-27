import type { DeskListing } from "../api";
import { when } from "../format";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

/** What Bavaria's heritage map holds at the listing's point. A fact with its source, never a "not protected". */
export function Heritage({ row, onRetry }: { row: DeskListing; onRetry?: () => Promise<void> }) {
  const { heritage } = row;
  if (!heritage || heritage.status === "off" || heritage.status === "notCovered") return null;
  const { status, items, checkedAt } = heritage;
  return (
    <section className="block">
      <h3>{t("heritage.title")}</h3>
      {status === "failed" ? <Failed compact title={t("heritage.failed")} onRetry={() => onRetry?.()} /> : null}
      {status === "needsExactPoint" || status === "pending" ? <p className="meta">{t(`heritage.${status}`)}</p> : null}
      {status === "ready" && !items.length ? <p>{t("heritage.none")}</p> : null}
      {items.map((item) => (
        <div key={`${item.kind}-${item.id}`}>
          <p>
            <strong>{t(`heritage.${item.kind}`)}</strong>
          </p>
          {/* The name and address say whether this is the building the owner means. */}
          {item.name || item.address ? <p>{[item.name, item.address].filter(Boolean).join(", ")}</p> : null}
          <p>{t(`heritage.${item.kind}.note`)}</p>
          <p className="meta">{t("heritage.number", { id: item.id })}</p>
        </div>
      ))}
      {status === "ready" && checkedAt ? <p className="note">{t("heritage.source", { date: when(checkedAt) })}</p> : null}
    </section>
  );
}
