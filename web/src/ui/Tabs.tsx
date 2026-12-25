import * as Radix from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cx } from "./Button";

export type Tab = { id: string; label: ReactNode; content: ReactNode };

/** Tabs that move with the arrow keys. Only the open tab's content is rendered. */
export function Tabs({
  tabs,
  label,
  value,
  defaultValue,
  onValueChange,
  className,
  aside,
}: {
  tabs: Tab[];
  /** The accessible name of the tab list. */
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
  /** Shares the row of the tab list. */
  aside?: ReactNode;
}) {
  return (
    <Radix.Root
      className={cx("ui-tabs", className)}
      value={value}
      defaultValue={defaultValue ?? tabs[0]?.id}
      onValueChange={onValueChange}
    >
      <div className="ui-tabs-bar">
        <Radix.List className="ui-tabs-list" aria-label={label}>
          {tabs.map((tab) => (
            <Radix.Trigger key={tab.id} value={tab.id} className="ui-tabs-tab">
              {tab.label}
            </Radix.Trigger>
          ))}
        </Radix.List>
        {aside}
      </div>
      {tabs.map((tab) => (
        <Radix.Content key={tab.id} value={tab.id} className="ui-tabs-panel">
          {tab.content}
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
