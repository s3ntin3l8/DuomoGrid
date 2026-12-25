import { t } from "./i18n";
import { Button } from "./ui/Button";

/** Under the navigation while the server does not answer. What is on screen stays usable. */
export function Unreachable({ loadedAt, busy, onRetry }: { loadedAt: Date | null; busy: boolean; onRetry: () => void }) {
  const time = loadedAt ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(loadedAt) : null;
  return (
    <div className="unreachable" role="alert">
      <p>
        <strong>{t("unreachable.title")}</strong>
        <span>{time ? t("unreachable.loadedAt", { time }) : t("unreachable.nothing")}</span>
      </p>
      <Button variant="quiet" disabled={busy} onClick={onRetry}>
        {t("unreachable.retry")}
      </Button>
    </div>
  );
}
