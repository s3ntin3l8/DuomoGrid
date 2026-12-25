import { useId, useState, type ReactNode } from "react";
import { cx } from "./Button";

/**
 * A collapsible section whose closed header shows a summary. The content stays mounted while
 * closed, so a half-filled field survives closing.
 */
export function Disclosure({
  title,
  summary,
  children,
  defaultOpen = false,
  className,
}: {
  title: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className={cx("ui-disclosure", className)}>
      <button
        type="button"
        className="ui-disclosure-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span className="ui-disclosure-title">{title}</span>
        {open ? null : <span className="ui-disclosure-summary">{summary}</span>}
        <span className="ui-disclosure-mark" aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </button>
      <div className="ui-disclosure-body" id={id} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
