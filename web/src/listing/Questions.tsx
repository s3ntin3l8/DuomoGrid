import { copyText } from "../copy";
import { useState } from "react";
import type { DeskListing, DueDiligenceInquiry } from "../api";
import { t } from "../i18n";

export function Questions({
  row,
  aiConfigured,
  onLoadInquiry,
  inquiry,
  onInquiry: setInquiry,
}: {
  row: DeskListing;
  aiConfigured: boolean;
  onLoadInquiry?: (useLlm?: boolean) => Promise<DueDiligenceInquiry>;
  /** Held by the page, so a draft outlives a change of tab. */
  inquiry: DueDiligenceInquiry | null;
  onInquiry: (inquiry: DueDiligenceInquiry) => void;
}) {
  /** Which of the two buttons is waiting. */
  const [asked, setAsked] = useState<"plain" | "llm" | null>(null);
  const busy = asked != null;
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  if (!onLoadInquiry) return null;

  async function copyMessage(text: string) {
    setError("");
    const ok = await copyText(text);
    setCopied(ok);
    if (!ok) setError(t("inquiry.copyFailed"));
  }

  function fetchInquiry(useLlm: boolean) {
    if (!onLoadInquiry) return;
    setAsked(useLlm ? "llm" : "plain");
    setError("");
    setCopied(false);
    void onLoadInquiry(useLlm)
      .then((res) => setInquiry(res))
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("inquiry.failed"));
      })
      .finally(() => setAsked(null));
  }

  return (
    <section className="block lp-questions">
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>
          {t("inquiry.title")}
          {inquiry?.source === "llm" ? ` · AI${inquiry.model ? ` (${inquiry.model})` : ""}` : ""}
        </h3>
        <div className="row-actions">
          <button
            className="chip"
            type="button"
            disabled={busy}
            aria-busy={asked === "plain" || undefined}
            onClick={() => fetchInquiry(false)}
          >
            {inquiry ? t("inquiry.refresh") : t("inquiry.draft")}
          </button>
          {aiConfigured ? (
            <button
              className="chip"
              type="button"
              disabled={busy}
              aria-busy={asked === "llm" || undefined}
              onClick={() => fetchInquiry(true)}
            >
              {t("inquiry.tailor")}
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {!inquiry ? (
        <p className="meta">{t("inquiry.intro", { title: row.listing.title })}</p>
      ) : (
        <>
          <ul className="findings">
            {inquiry.checklist.map((item) => (
              <li key={item.key}>
                <strong>{item.title}</strong>
                <span className="meta">{item.whyEnglish}</span>
                <span>{item.questionGerman}</span>
              </li>
            ))}
          </ul>
          <details className="fold" open>
            <summary>{t("inquiry.summary")}</summary>
            <textarea
              readOnly
              aria-label={t("inquiry.messageLabel")}
              value={inquiry.messageGerman}
              style={{ marginTop: 8, minHeight: 150 }}
            />
            <div className="row-actions" style={{ marginTop: 8 }}>
              <button
                className="quiet"
                type="button"
                onClick={() => {
                  void copyMessage(inquiry.messageGerman);
                }}
              >
                {copied ? t("inquiry.copied") : t("inquiry.copy")}
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
