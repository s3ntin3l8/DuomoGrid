import { monthDay } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";

/** Says that the portal no longer has the listing, and offers to pass it unless that is done. */
export function OfflineBanner({ since, onPass }: { since: string; onPass?: () => void }) {
  return (
    <div className="lp-offline">
      <p>
        <strong>{t("offline.since", { date: monthDay(since) })}</strong>
        <span>{t("offline.copy")}</span>
      </p>
      {onPass ? (
        <Button variant="quiet" onClick={onPass}>
          {t("offline.toPassed")}
        </Button>
      ) : null}
    </div>
  );
}
