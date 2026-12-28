import type { BroadbandSpeed, DeskListing } from "../api";
import { t } from "../i18n";
import { Failed } from "../ui/LoadState";

const SPEEDS: BroadbandSpeed[] = ["fibre", "1000", "200", "100", "50"];

/**
 * What the Breitbandatlas says about the 100 m cell around the listing's point. Nothing is shown without an exact
 * point or with the lookup off.
 */
export function Broadband({ row, onRetry }: { row: DeskListing; onRetry?: () => Promise<void> }) {
  const { broadband } = row;
  if (!broadband || broadband.status === "off" || broadband.status === "needsExactPoint") return null;
  const { status, shares, dataDate } = broadband;
  return (
    <section className="block">
      <h3>{t("broadband.title")}</h3>
      {status === "failed" ? <Failed compact title={t("broadband.failed")} onRetry={() => onRetry?.()} /> : null}
      {status === "pending" ? <p className="meta">{t("broadband.pending")}</p> : null}
      {shares ? (
        <>
          {SPEEDS.every((speed) => shares[speed] === "noHouseholds") ? (
            <p>{t("broadband.noHouseholds")}</p>
          ) : (
            SPEEDS.map((speed) => (
              <p key={speed}>
                <strong>{t(`broadband.speed.${speed}`)}</strong>: {t(`broadband.share.${shares[speed]}`)}
              </p>
            ))
          )}
          <p className="note">{t("broadband.limits")}</p>
          <p className="note">{t("broadband.source", { date: dataDate ?? "" })}</p>
        </>
      ) : null}
    </section>
  );
}
