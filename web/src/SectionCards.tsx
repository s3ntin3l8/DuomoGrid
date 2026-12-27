/** A page of cards and, from 1100 px, the list of them on the left. The settings and the assumptions use it. */
import { useEffect, type ReactNode } from "react";
import { cx } from "./ui/cx";
import "./settings.css";

export type SectionEntry = {
  id: string;
  href: string;
  title: string;
  /** The key figure of the section, shown under its name. */
  figure?: string;
};

export function SectionCards({
  list = true,
  label,
  entries,
  current,
  prefix,
  note,
  className,
  children,
}: {
  /** False leaves the list out. What is below stays mounted when this changes. */
  list?: boolean;
  label: string;
  entries: readonly SectionEntry[];
  /** The section the address names. */
  current?: string;
  /** The card of a section has the id `<prefix>-<section>`. */
  prefix: string;
  /** Shown under the list. */
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const present = list && entries.some((entry) => entry.id === current);

  useEffect(() => {
    if (current && present) document.getElementById(`${prefix}-${current}`)?.scrollIntoView?.();
  }, [prefix, current, present]);

  return (
    <div className={list ? "settings" : undefined}>
      {list ? (
        <nav className="settings-nav" aria-label={label}>
          {entries.map((entry) => (
            <a
              key={entry.id}
              className={entry.figure == null ? undefined : "settings-nav-figured"}
              href={entry.href}
              aria-current={current === entry.id ? "true" : undefined}
            >
              {entry.figure == null ? (
                entry.title
              ) : (
                <>
                  <span>{entry.title}</span>
                  <span className="meta">{entry.figure}</span>
                </>
              )}
            </a>
          ))}
          {note}
        </nav>
      ) : null}
      <div className={cx(list && "settings-cards", className)}>{children}</div>
    </div>
  );
}
