import { useState } from "react";
import { shownFlag } from "../analysisText";
import type { DeskListing } from "../api";
import { eur } from "../format";
import { t } from "../i18n";
import { Line } from "./parts";

export function Overview({ row, notes, onNotes }: { row: DeskListing; notes: string; onNotes: (notes: string) => void }) {
  const { analysis } = row;
  return (
    <>
      {analysis.flags.length > 0 ? (
        <ul className="flags">
          {analysis.flags.map((flag) => {
            const { title, detail } = shownFlag(flag);
            return (
              <li key={flag.title} className={flag.severity}>
                <strong>{title}</strong>
                <span>{detail}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <MaxOffer row={row} />
      <section className="block">
        <h3>{t("detail.notes")}</h3>
        <Notes value={notes} onSave={onNotes} />
      </section>
    </>
  );
}

function MaxOffer({ row }: { row: DeskListing }) {
  const { maxOffer, listing } = row;
  if (listing.offer !== "buy" || !maxOffer) return null;
  const asking = listing.priceEur;
  const lines = [
    maxOffer.budgetPriceEur != null ? { label: t("maxOffer.budget"), price: maxOffer.budgetPriceEur } : null,
    maxOffer.scorePriceEur != null && listing.propertyType !== "land" ? { label: t("maxOffer.score", { score: maxOffer.scoreTarget ?? "" }), price: maxOffer.scorePriceEur } : null,
  ].filter((line): line is { label: string; price: number } => line != null);
  if (!lines.length) return null;
  const against = (price: number) => {
    if (asking == null) return eur(price);
    return t(price >= asking ? "maxOffer.above" : "maxOffer.below", { price: eur(price), difference: eur(Math.abs(price - asking)) });
  };
  return (
    <section className="block">
      <h3>{t("maxOffer.title")}</h3>
      <dl>
        {lines.map((line) => (
          <Line key={line.label} label={line.label} value={against(line.price)} />
        ))}
      </dl>
      <p className="note">{t("maxOffer.note")}</p>
    </section>
  );
}

/** The shared note saves on leaving the field or on Enter; Shift with Enter is a new line. */
function Notes({ value, onSave }: { value: string; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft == null) return;
    setDraft(null);
    onSave(draft);
  }
  return (
    <textarea
      name="notes"
      aria-label={t("detail.notes")}
      maxLength={4000}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        commit();
      }}
    />
  );
}
