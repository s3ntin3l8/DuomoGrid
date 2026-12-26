import { eur } from "../format";
import { t } from "../i18n";
import { cx } from "./cx";

/** `value` is null when the amount is unknown. It is never drawn or counted as 0. */
/** `partial` marks a value that is only what is known of the part. */
export type LimitPart = { label: string; value: number | null; partial?: boolean };

/**
 * Two stacked parts against a limit line, with the same figures as text below. With an unknown
 * part the sum is only "known so far": it can show that the limit is passed, never that it is kept.
 */
export function LimitBar({
  first,
  second,
  limit,
  format = eur,
  compact = false,
  className,
}: {
  first: LimitPart;
  /** Left out when the first part is all there is to show. Mark that one `partial` if it is not the whole. */
  second?: LimitPart;
  limit: number | null;
  format?: (value: number) => string;
  /** The sum and how it stands to the limit, without naming the parts: for a column of a table. */
  compact?: boolean;
  className?: string;
}) {
  const parts = second ? [first, second] : [first];
  const known = parts.flatMap((part) => (part.value == null ? [] : [part.value]));
  const sum = known.reduce((total, value) => total + value, 0);
  const complete = known.length === parts.length && !parts.some((part) => part.partial);
  const over = limit != null && known.length > 0 && sum > limit;
  const scale = Math.max(sum, limit ?? 0);
  const width = (value: number) => `${scale > 0 ? (value / scale) * 100 : 0}%`;

  const words = parts.map((part) => `${part.label} ${part.value == null ? t("ui.limit.notStated") : format(part.value)}`);
  if (known.length > 0) words.push(t(complete ? "ui.limit.total" : "ui.limit.knownSoFar", { amount: format(sum) }));
  if (limit != null) {
    words.push(t("ui.limit.limit", { amount: format(limit) }));
    if (over) words.push(t("ui.limit.over", { amount: format(sum - limit) }));
    else if (complete) words.push(t("ui.limit.under", { amount: format(limit - sum) }));
  }
  const text = words.join(", ");

  return (
    <div className={cx("ui-limit", over && "ui-limit-over", className)}>
      <div className="ui-limit-bar" aria-hidden="true">
        {first.value != null ? <span className="ui-limit-first" style={{ width: width(first.value) }} /> : null}
        {second?.value != null ? <span className="ui-limit-second" style={{ width: width(second.value) }} /> : null}
        {limit != null ? <span className="ui-limit-line" style={{ left: width(limit) }} /> : null}
      </div>
      {compact ? (
        <p className="ui-limit-text">
          <strong>{known.length === 0 ? t("ui.limit.notStated") : complete ? format(sum) : t("ui.limit.knownSoFar", { amount: format(sum) })}</strong>
          {limit != null && over ? <span className="ui-limit-bad"> · {t("ui.limit.over", { amount: format(sum - limit) })}</span> : null}
          {limit != null && !over && complete ? <span className="ui-limit-good"> · {t("ui.limit.under", { amount: format(limit - sum) })}</span> : null}
        </p>
      ) : (
        <p className="ui-limit-text">{text.charAt(0).toUpperCase() + text.slice(1)}</p>
      )}
    </div>
  );
}
