import * as Radix from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cx } from "./cx";

type TabName = { id: string; label: ReactNode };
export type Tab = TabName & { content: ReactNode };

type TabsProps = {
  /** The accessible name of the tab list. */
  label: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
  /** Shares the row of the tab list. */
  aside?: ReactNode;
} & (
  | { tabs: Tab[]; value?: string; panel?: never }
  | { tabs: (TabName & { content?: never })[]; value: string; panel: Exclude<ReactNode, undefined> }
);

/**
 * Tabs that move with the arrow keys. Only the open tab's content is rendered. With `panel`, one panel serves every
 * tab and stays mounted across a switch, for tabs that only filter what is already there; it needs `value`.
 */
export function Tabs(props: TabsProps) {
  const { tabs, label, value, defaultValue, onValueChange, className, aside } = props;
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
      {props.panel !== undefined ? (
        <Radix.Content value={props.value} className="ui-tabs-panel">
          {props.panel}
        </Radix.Content>
      ) : (
        props.tabs.map((tab) => (
          <Radix.Content key={tab.id} value={tab.id} className="ui-tabs-panel">
            {tab.content}
          </Radix.Content>
        ))
      )}
    </Radix.Root>
  );
}
