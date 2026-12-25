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
  open: controlled,
  onOpenChange,
  className,
}: {
  title: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Pass both to hold the state outside, for instance across a remount. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const id = useId();
  return (
    <section className={cx("ui-disclosure", className)}>
      <button
        type="button"
        className="ui-disclosure-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOwn(!open);
          onOpenChange?.(!open);
        }}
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
