import { useState } from "react";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Popover } from "../ui/Popover";
import { useSaveToast } from "../ui/Toast";

/** The header's menu. Removing still asks before it does it. */
export function RemoveMenu({ title, onRemove }: { title: string; onRemove: () => Promise<void> }) {
  return (
    <Popover
      label={t("listing.more")}
      trigger={
        <button className="quiet lp-more" type="button" aria-label={t("listing.more")}>
          ⋯
        </button>
      }
    >
      <RemoveListing title={title} onRemove={onRemove} />
    </Popover>
  );
}

function RemoveListing({ title, onRemove }: { title: string; onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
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
    <Dialog
      open={confirming}
      onOpenChange={setConfirming}
      trigger={
        <button className="quiet" type="button">
          {t("detail.remove")}
        </button>
      }
      title={t("detail.removeConfirm", { title })}
      description={t("detail.removeNote")}
      actions={
        <>
          <Button variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>
            {t("detail.keep")}
          </Button>
          <Button variant="danger" disabled={busy} onClick={remove}>
            {t("detail.removeListing")}
          </Button>
        </>
      }
    />
  );
}
