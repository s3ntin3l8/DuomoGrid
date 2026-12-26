import { clockTime } from "./format";
import { t } from "./i18n";
import { Button } from "./ui/Button";

/** Under the navigation while the server does not answer. What is on screen stays usable. */
export function Unreachable({ loadedAt, busy, onRetry }: { loadedAt: Date | null; busy: boolean; onRetry: () => void }) {
  const time = loadedAt ? clockTime(loadedAt) : null;
  return (
    <div className="unreachable" role="alert">
      <p>
        <strong>{t("unreachable.title")}</strong>
        <span>{time ? t("unreachable.loadedAt", { time }) : t("unreachable.nothing")}</span>
      </p>
      <Button variant="quiet" disabled={busy} aria-busy={busy || undefined} onClick={onRetry}>
        {t("unreachable.retry")}
      </Button>
    </div>
  );
}
