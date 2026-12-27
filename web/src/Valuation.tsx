import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DeskListing, ListingPatch, RentIndex, Valuation as Estimate, ValuationMethod } from "./api";
import { eur, upTo, withPercent } from "./format";
import { t } from "./i18n";
import { Button } from "./ui/Button";
import { RentIndexPanel } from "./RentIndexPanel";
import { formatRoute } from "./route";
import { askingWording, disagrees, gaps, METHODS, rangeOf, type EstimateDraft, type Span, type Target } from "./valuationModel";
import { ValuationForm } from "./ValuationForm";
import { ValuationSteps } from "./ValuationSteps";
import "./valuation.css";

export type ValuationProps = {
  row: DeskListing;
  /** Figures typed and not saved. The page holds them, so they outlive a change of tab. */
  draft: EstimateDraft;
  onDraft: (next: (current: EstimateDraft) => EstimateDraft) => void;
  onSave: (body: ListingPatch) => Promise<void>;
  /** Opens a fact of the listing where it is corrected. */
  onFact: (name: string) => void;
  /** The owner's Mietspiegel tables. */
  rentIndexes?: RentIndex[];
  /** Asks the assistant for the missing figures. Without an AI model there is none. */
  onFill?: (opener: HTMLElement) => void;
};

/** What the server estimates a purchase is worth. It is shown only; no score reads it. */
export function Valuation({ row, draft, onDraft, onSave, onFact, rentIndexes = [], onFill }: ValuationProps) {
  const { valuation, listing } = row;
  const [formOpen, setFormOpen] = useState(() => Object.keys(draft).length > 0);
  const [wanted, setWanted] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);

  // The form opens in the same render, so its field can take the focus afterwards.
  useEffect(() => {
    if (!wanted) return;
    section.current?.querySelector<HTMLElement>(`[name="valuation.${wanted}"]`)?.focus();
    setWanted(null);
  }, [wanted]);

  if (!valuation) return null;

  function open(target: Target) {
    if ("fact" in target) onFact(target.fact);
    else if ("field" in target) {
      setFormOpen(true);
      setWanted(target.field);
    }
  }

  const leasehold = valuation.reason === "leasehold";
  return (
    <section className="block estimate" ref={section}>
      <h3>{t("estimate.title")}</h3>
      {leasehold ? (
        <p>{t("estimate.leasehold")}</p>
      ) : (
        <>
          <Headline valuation={valuation} parkingEur={row.analysis.parkingEur} priceEur={listing.priceEur} />
          <ul className="estimate-methods">
            {METHODS.filter((method) => valuation[method]).map((method) => (
              <Method key={method} method={method} valuation={valuation} yearBuilt={listing.yearBuilt ?? null} onOpen={open}>
                {method === "income" ? (
                  <RentIndexPanel
                    estimate={valuation.rentIndex}
                    indexes={rentIndexes}
                    stored={valuation.inputs.rentIndex?.value?.options ?? []}
                    home={{ livingAreaM2: listing.livingAreaM2, yearBuilt: listing.yearBuilt ?? null, propertyType: listing.propertyType }}
                    ownRent={valuation.inputs.rentEurPerM2.origin === "owner"}
                    onSave={onSave}
                    onOwnRent={() => open({ field: "rentEurPerM2" })}
                  />
                ) : null}
              </Method>
            ))}
          </ul>
          {onFill && METHODS.some((method) => valuation[method]?.value === null) ? (
            <Button variant="quiet" onClick={(event) => onFill(event.currentTarget)}>
              {t("chat.prompt.estimate")}
            </Button>
          ) : null}
          <details className="estimate-form" open={formOpen} onToggle={(event) => setFormOpen(event.currentTarget.open)}>
            <summary>{t("estimate.yourFigures")}</summary>
            <ValuationForm propertyType={listing.propertyType} yearBuilt={listing.yearBuilt ?? null} valuation={valuation} draft={draft} onDraft={onDraft} onSave={onSave} />
          </details>
        </>
      )}
      <ul className="estimate-notes">
        <li>{t("estimate.note.estimate")}</li>
        <li>{t("estimate.note.inspected")}</li>
        <li>{t("estimate.note.burdens")}</li>
        <li>{t("estimate.note.tax")}</li>
      </ul>
    </section>
  );
}

function amount({ low, high }: Span): string {
  if (low != null && high != null) return low === high ? eur(low) : t("estimate.range", { low: eur(low), high: eur(high) });
  if (low != null) return t("estimate.from", { amount: eur(low) });
  return t("estimate.upTo", { amount: eur(high) });
}

function Headline({ valuation, parkingEur, priceEur }: { valuation: Estimate; parkingEur: number | null; priceEur: number | null }) {
  const { lead, low, high, askingVsLeadPercent } = valuation;
  const range = lead ? rangeOf(valuation[lead]) : null;
  if (!lead || !range) return <p>{t("estimate.none")}</p>;
  const asking = askingVsLeadPercent == null ? null : askingWording(askingVsLeadPercent, range.low !== range.high);
  // The server adds the parking price to the asking price when the leading value holds parking.
  const withParking =
    priceEur != null && !!parkingEur && (lead === "comparison" || (lead === "income" && (valuation.inputs.parkingRentEur.value ?? 0) > 0));
  const spread = METHODS.filter((method) => rangeOf(valuation[method])).length > 1;
  return (
    <div className="estimate-top">
      <p className="estimate-value">{amount(range)}</p>
      <p className="meta">{t("estimate.leadsBy", { method: t(`estimate.method.${lead}`) })}</p>
      {valuation.reason === "standIn" ? <p className="meta">{t("estimate.standIn")}</p> : null}
      {asking ? (
        <p>
          {"percent" in asking
            ? t(`estimate.asking.${asking.kind}${asking.range ? "Range" : ""}`, { percent: withPercent(upTo(asking.percent, 1)) })
            : t(`estimate.asking.${asking.kind}`)}
          {withParking ? ` ${t("estimate.asking.parking")}` : ""}
        </p>
      ) : null}
      {spread && (low != null || high != null) ? <p className="meta">{t("estimate.span", { span: amount({ low, high }) })}</p> : null}
      {disagrees(valuation) ? <p className="estimate-weak">{t("estimate.disagree")}</p> : null}
    </div>
  );
}

function Method({
  method,
  valuation,
  yearBuilt,
  onOpen,
  children,
}: {
  method: ValuationMethod;
  valuation: Estimate;
  yearBuilt: number | null;
  onOpen: (target: Target) => void;
  children?: ReactNode;
}) {
  const result = valuation[method]!;
  const range = rangeOf(result);
  return (
    <li>
      <div className="estimate-method">
        <strong>{t(`estimate.method.${method}`)}</strong>
        <span>{range ? amount(range) : t("estimate.noValue")}</span>
      </div>
      {result.value === null ? (
        <>
          <p className="meta">{t("estimate.needs")}</p>
          <ul className="estimate-gaps">
            {gaps(result.missing, valuation.inputs).map(({ need, target }) => (
              <li key={need}>
                {"index" in target ? (
                  <a href={formatRoute({ screen: "assumptions", section: "market" })}>{t(`estimate.need.${need}`)}</a>
                ) : (
                  <button type="button" className="estimate-gap" onClick={() => onOpen(target)}>
                    {t(`estimate.need.${need}`)}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <details>
          <summary>{t("estimate.calculation", { method: t(`estimate.method.${method}`) })}</summary>
          <ValuationSteps method={method} valuation={valuation} yearBuilt={yearBuilt} />
        </details>
      )}
      {children}
    </li>
  );
}
