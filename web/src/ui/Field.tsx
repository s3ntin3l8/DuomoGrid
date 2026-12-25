import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "./Button";

/** A labelled input. The hint and the error are read out with it. */
export function Field({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode; error?: ReactNode }) {
  const generated = useId();
  const inputId = id ?? generated;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = cx(props["aria-describedby"], hint ? hintId : null, error ? errorId : null);
  return (
    <div className={cx("ui-field", className)}>
      <label className="ui-field-label" htmlFor={inputId}>
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        className="ui-field-input"
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : props["aria-invalid"]}
      />
      {hint ? (
        <p className="ui-field-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="ui-field-error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
