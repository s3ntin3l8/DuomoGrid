import { useRef, useState } from "react";
import type { DeskListing } from "../api";
import { plural, t } from "../i18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Popover } from "../ui/Popover";
import { useSaveToast } from "../ui/Toast";

/** What removing takes with it, as one phrase. */
function goesWith(row: DeskListing): string {
  const parts = [
    row.photoCount ? plural(row.photoCount, "detail.goes.photos.one", "detail.goes.photos.other") : null,
    row.floorPlanCount ? plural(row.floorPlanCount, "detail.goes.plans.one", "detail.goes.plans.other") : null,
    t("detail.goes.notes"),
    row.attachmentCount ? t("detail.goes.files") : null,
    // Loaded events follow edits made here; the list's row only has the count.
    (row.events ? row.events.filter((event) => event.origin !== "portal").length : row.eventCount) ? t("detail.goes.events") : null,
  ].filter(Boolean);
  return t("detail.goes.and", { first: parts.join(", "), last: t("detail.goes.history") });
}

/** The header's menu. Removing asks in a dialog first, which also offers to pass instead. */
export function RemoveMenu({
  row,
  onPass,
  onRemove,
  onPrint,
}: {
  row: DeskListing;
  onPass: () => void;
  onRemove: () => Promise<void>;
  /** Without it the listing has no summary to print. */
  onPrint?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const toast = useSaveToast();
  function remove() {
    setBusy(true);
    void onRemove()
      .then(() => toast.done({ key: "toast.removed" }))
      .catch(() => toast.failed({ retry: remove }))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  }
  return (
    <>
      <Popover
        label={t("listing.more")}
        open={menu}
        onOpenChange={setMenu}
        trigger={
          <button ref={more} className="quiet lp-more" type="button" aria-label={t("listing.more")}>
            ⋯
          </button>
        }
      >
        {onPrint ? (
          <button
            className="quiet"
            type="button"
            onClick={() => {
              setMenu(false);
              onPrint();
            }}
          >
            {t("print.menu")}
          </button>
        ) : null}
        <button
          className="quiet"
          type="button"
          onClick={() => {
            setMenu(false);
            setConfirming(true);
          }}
        >
          {t("detail.remove")}
        </button>
      </Popover>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        closable={false}
        initialFocus={keep}
        returnFocus={more}
        title={t("detail.removeConfirm")}
        description={t("detail.removeNote", { title: row.listing.title, items: goesWith(row) })}
        actions={
          <>
            <Button ref={keep} variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>
              {t("detail.keep")}
            </Button>
            {row.status === "pass" ? null : (
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  onPass();
                }}
              >
                {t("detail.toPassed")}
              </Button>
            )}
            <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={remove}>
              {t("detail.removeListing")}
            </Button>
          </>
        }
      />
    </>
  );
}
