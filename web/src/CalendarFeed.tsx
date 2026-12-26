import { useState } from "react";
import { createCalendarFeed, loadCalendarFeed, removeCalendarFeed } from "./api";
import { copyText } from "./copy";
import { t } from "./i18n";
import { FieldsSkeleton } from "./Skeleton";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Failed, LoadState, useLoad } from "./ui/LoadState";
import { useSaveToast } from "./ui/Toast";

/** The settings card for the calendar feed. The server says the address once, so only a new one can be copied. */
export function CalendarFeed({ token }: { token: string }) {
  const toast = useSaveToast();
  const feed = useLoad(() => loadCalendarFeed(token), token);
  const enabled = feed.data?.enabled ?? null;
  const setEnabled = (next: boolean) => feed.set({ enabled: next });
  const [address, setAddress] = useState<string | null>(null);
  const [asking, setAsking] = useState<"replace" | "off" | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);

  async function write(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      toast.saved();
    } catch {
      toast.failed();
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  const create = () =>
    write(async () => {
      const { path } = await createCalendarFeed(token);
      setAddress(new URL(path, window.location.origin).href);
      setCopied(null);
      setEnabled(true);
    });

  const turnOff = () =>
    write(async () => {
      await removeCalendarFeed(token);
      setAddress(null);
      setEnabled(false);
    });

  return (
    <>
      <h2>{t("calendar.title")}</h2>
      <p className="meta">{t("calendar.intro")}</p>
      {/* A later read that failed leaves the last answer on screen. */}
      {feed.failure && enabled !== null ? <Failed compact title={t("calendar.loadFailed")} busy={feed.pending} onRetry={feed.retry} /> : null}
      {enabled === null ? (
        <LoadState load={feed} compact title={t("calendar.loadFailed")} onRetry={feed.retry} placeholder={<FieldsSkeleton rows={1} />} />
      ) : (
        <div className="settings-row">
          <div>
            <strong>{t(enabled ? "calendar.on" : "calendar.off")}</strong>
            <p className="meta">{t("calendar.warning")}</p>
            {enabled && !address ? <p className="meta">{t("calendar.once")}</p> : null}
          </div>
          <div className="row-actions">
            {enabled ? (
              <>
                <Button variant="quiet" disabled={busy} onClick={() => setAsking("replace")}>
                  {t("calendar.replace")}
                </Button>
                <Button variant="quiet" disabled={busy} onClick={() => setAsking("off")}>
                  {t("calendar.turnOff")}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => void create()} aria-busy={busy || undefined}>
                {t("calendar.create")}
              </Button>
            )}
          </div>
        </div>
      )}
      {address ? (
        <div className="snippet">
          <p className="note">{t("calendar.newAddress")}</p>
          <pre className="code-box calendar-address" aria-label={t("calendar.address")}>
            {address}
          </pre>
          <div className="row-actions">
            <Button variant="quiet" onClick={() => void copyText(address).then(setCopied)}>
              {t("calendar.copyAddress")}
            </Button>
            <span className={copied === false ? "error" : "meta"} role="status">
              {copied == null ? "" : copied ? t("copy.done") : t("copy.failed")}
            </span>
          </div>
        </div>
      ) : null}
      <Dialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={t(asking === "off" ? "calendar.offConfirm" : "calendar.replaceConfirm")}
        description={t(asking === "off" ? "calendar.offNote" : "calendar.replaceNote")}
        actions={
          <>
            <Button variant="quiet" disabled={busy} onClick={() => setAsking(null)}>
              {t("calendar.cancel")}
            </Button>
            <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={() => void (asking === "off" ? turnOff() : create())}>
              {t(asking === "off" ? "calendar.turnOff" : "calendar.replace")}
            </Button>
          </>
        }
      />
    </>
  );
}
