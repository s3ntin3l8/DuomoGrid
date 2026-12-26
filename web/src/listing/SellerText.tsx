import { useState } from "react";
import type { DeskListing } from "../api";
import { t } from "../i18n";
import { useSaveToast } from "../ui/Toast";

const DESCRIPTION_PARTS = ["object", "furnishing", "location", "other"] as const;

function DescriptionText({ row }: { row: DeskListing }) {
  const description = row.listing.description;
  if (!description) return null;
  const parts = DESCRIPTION_PARTS.filter((key) => description[key]);
  if (parts.length === 0) return null;
  return (
    <section className="block">
      <h3>{t("description.title")}</h3>
      {parts.map((key) => (
        <details className="fold" key={key} open={key === "object"}>
          <summary>{t(`description.${key}`)}</summary>
          <p className="prose">{description[key]}</p>
        </details>
      ))}
      <p className="meta">{t("description.published")}</p>
    </section>
  );
}

/** Whether the seller wrote anything that can be shown or read. */
export function hasSellerText(row: DeskListing): boolean {
  const description = row.listing.description;
  const written = Boolean(description && DESCRIPTION_PARTS.some((key) => description[key]));
  return written || (row.descriptionFindings?.items.length ?? 0) > 0;
}

export function SellerText({ row, aiConfigured, onExtractAi }: { row: DeskListing; aiConfigured: boolean; onExtractAi?: () => Promise<void> }) {
  return (
    <>
      <DescriptionText row={row} />
      <Findings row={row} aiConfigured={aiConfigured} onExtractAi={onExtractAi} />
    </>
  );
}

function Findings({
  row,
  aiConfigured,
  onExtractAi,
}: {
  row: DeskListing;
  aiConfigured: boolean;
  onExtractAi?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useSaveToast();
  const findings = row.descriptionFindings;
  const items = findings?.items ?? [];
  const filled = findings?.filledFields ?? [];
  const description = row.listing.description;
  const hasDescription = Boolean(
    description && (description.object || description.furnishing || description.location || description.other),
  );
  if (items.length === 0 && !(aiConfigured && hasDescription && onExtractAi)) return null;
  function extract(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    void run()
      .then(() => toast.done({ key: "toast.extracted" }))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("findings.failed"));
        toast.failed({ retry: () => extract(run) });
      })
      .finally(() => setBusy(false));
  }
  return (
    <section className="block">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          {t("findings.title")}
          {findings?.source === "llm" ? ` · AI${findings.model ? ` (${findings.model})` : ""}` : ""}
        </h3>
        {aiConfigured && hasDescription && onExtractAi ? (
          <button
            className="chip"
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => extract(onExtractAi)}
          >
            {findings?.source === "llm" ? t("findings.reextract") : t("findings.extract")}
          </button>
        ) : null}
      </div>
      {items.length > 0 ? (
        <ul className="findings">
          {items.map((item) => (
            <li key={item.key}>
              <strong>{item.label}</strong>
              <span className="meta">{item.snippet}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">{t("findings.none")}</p>
      )}
      {filled.length > 0 ? (
        <p className="note">{t("findings.filled", { fields: filled.join(", ") })}</p>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <p className="meta">{t("findings.note")}</p>
    </section>
  );
}
