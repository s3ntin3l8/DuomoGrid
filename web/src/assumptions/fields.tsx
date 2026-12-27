import { useId, useState } from "react";
import { fixed, parseNumber, plain } from "../format";
import { say, t, type Message } from "../i18n";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { differs, notNegative, provenanceOf, suggestionOf, valueOf, type Check, type MarketDraft, type MarketField } from "./draft";

const SOURCE_KEYS = { user: "market.sourceUser", market: "market.sourceMarket", builtin: "market.sourceBuiltin" } as const;
const SOURCE_TONES = { user: "info", market: "good", builtin: "neutral" } as const;

/**
 * A field that can follow the market. The value, where it came from, and the figure on offer.
 */
export function MarketFieldRow({
  field,
  label,
  hint,
  unit = "percent",
  check = notNegative,
  onClear,
  form,
}: {
  field: MarketField;
  label: string;
  /** A line that says what the field is for, shown under it. */
  hint?: string;
  /** How the value reads: a percentage, a price per kWh or an index. */
  unit?: "percent" | "perKwh" | "index";
  check?: Check;
  /** Given for a value that may be left empty: what emptying the field does. */
  onClear?: () => void;
  form: MarketDraft;
}) {
  const value = valueOf(form.draft, field);
  const provenance = provenanceOf(form.draft, field);
  const suggestion = suggestionOf(form.suggestions, field);
  const source = provenance.source;
  const moved = differs(suggestion, value, field);
  const hintId = useId();
  return (
    <div className="market-field">
      <div className="market-field-head">
        <Field
          label={label}
          value={value}
          name={field}
          check={check}
          optional={onClear != null}
          describedBy={hint ? hintId : undefined}
          onCommit={(next) => (next != null ? form.setValueOf(field, next) : onClear?.())}
        />
        <Tag tone={SOURCE_TONES[source]}>{t(SOURCE_KEYS[source])}</Tag>
      </div>
      {hint ? (
        <p className="meta" id={hintId}>
          {hint}
        </p>
      ) : null}
      {provenance.asOf ? <p className="meta">{t("market.from", { note: provenance.note ?? t("market.theMarket"), date: provenance.asOf })}</p> : null}
      {suggestion ? (
        <div className="market-field-market">
          <p className="meta">{suggestion.detail}</p>
          <p className="meta">
            {t(
              suggestion.asOf
                ? suggestion.preliminary ? "market.asOfProvisional" : "market.sourceAsOf"
                : suggestion.preliminary ? "market.provisional" : "market.source",
              { source: suggestion.source, date: suggestion.asOf },
            )}
          </p>
          <div className="row-actions">
            {moved ? (
              <Button variant="quiet" onClick={() => form.accept(field, suggestion)}>
                {unit === "index"
                  ? t("market.useIndex", { value: fixed(suggestion.value, 1) })
                  : t("market.use", { value: fixed(suggestion.value, unit === "perKwh" ? 4 : 2), unit: unit === "perKwh" ? "€/kWh" : "%" })}
              </Button>
            ) : null}
            {source !== "user" && value != null ? (
              <Button variant="quiet" onClick={() => form.pin(field)}>
                {t("market.keepMine")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {source === "market" && !moved ? <p className="note">{t("market.following")}</p> : null}
    </div>
  );
}

/** A number that saves on Enter or on leaving the field, when it changed and is valid. */
export function Field({
  label,
  value,
  onCommit,
  check,
  optional = false,
  name,
  hint,
  describedBy,
  format = plain,
}: {
  /** How the figure is written while it is not being edited. */
  format?: (value: number) => string;
  name?: string;
  /** Where to find the figure. */
  hint?: string;
  /** The id of a text outside the field that describes it. */
  describedBy?: string;
  label: string;
  value: number | null;
  onCommit: (value: number | null) => void;
  check?: Check;
  optional?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const errorId = useId();
  const hintId = useId();

  function commit() {
    if (draft == null) return;
    const text = draft.trim();
    const parsed = parseNumber(text);
    const unreadable = parsed === undefined || (parsed === null && !optional);
    const problem: Message | null = unreadable ? { key: "settings.notNumber" } : parsed == null ? null : (check?.(parsed) ?? null);
    setError(problem);
    if (problem || parsed === undefined) return;
    setDraft(null);
    // The shown figure may be rounded: typing it again is no change.
    if (parsed !== value && (value == null || text !== format(value))) onCommit(parsed);
  }

  return (
    <div>
      <label>
        {label}
        <input
          name={name}
          inputMode="decimal"
          value={draft ?? (value == null ? "" : format(value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={[describedBy, hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      </label>
      {hint ? (
        <p className="meta" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="error" id={errorId}>
          {say(error)}
        </p>
      ) : null}
    </div>
  );
}
