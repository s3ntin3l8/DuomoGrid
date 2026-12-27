import { useId, useState, type ReactNode } from "react";
import { cx } from "./cx";

/**
 * A collapsible section whose closed header shows a summary. The content stays mounted while
 * closed, so a half-filled field survives closing. As a `card` it is always open under a plain
 * heading; the content stays mounted when that changes.
 */
export function Disclosure({
  title,
  summary,
  children,
  defaultOpen = false,
  open: controlled,
  onOpenChange,
  className,
  card = false,
  id: sectionId,
}: {
  title: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Pass both to hold the state outside, for instance across a remount. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  card?: boolean;
  id?: string;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const id = useId();
  return (
    <section id={sectionId} className={cx(card ? "ui-card settings-card" : "ui-disclosure", className)}>
      {card ? (
        <h2>{title}</h2>
      ) : (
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
      )}
      <div className={card ? undefined : "ui-disclosure-body"} id={id} hidden={!card && !open}>
        {children}
      </div>
    </section>
  );
}
