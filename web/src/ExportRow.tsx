import { useState } from "react";
import { exportListings, exportPath } from "./api";
import { t } from "./i18n";
import { exportInApp } from "./nativeFiles";
import { Button } from "./ui/Button";
import { useSaveToast } from "./ui/Toast";

const FORMATS = ["csv", "json"] as const;
type Format = (typeof FORMATS)[number];

/** How long the browser has to read the file before its address is taken back. */
const SAVE_MS = 60_000;

export function ExportRow({ token }: { token: string }) {
  const [busy, setBusy] = useState<Format | null>(null);
  const toast = useSaveToast();

  async function save(format: Format) {
    // An app fetches the file itself, and says so itself when that fails.
    if (exportInApp(exportPath(format))) return;
    setBusy(format);
    try {
      const { blob, name } = await exportListings(token, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), SAVE_MS);
    } catch {
      toast.failed({ message: { key: "desk.exportFailed" }, retry: () => void save(format) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="settings-row">
      <div>
        <strong>{t("desk.exportTitle")}</strong>
        <p className="meta">{t("desk.exportText")}</p>
      </div>
      <div className="row-actions" role="group" aria-label={t("desk.exportTitle")}>
        {FORMATS.map((format) => (
          <Button key={format} variant="quiet" disabled={busy != null} aria-busy={busy === format} onClick={() => void save(format)}>
            {format.toUpperCase()}
          </Button>
        ))}
      </div>
    </div>
  );
}
