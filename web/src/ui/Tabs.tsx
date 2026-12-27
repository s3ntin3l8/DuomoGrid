import * as Radix from "@radix-ui/react-tabs";
import { useState, type ReactNode } from "react";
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
 * tab and stays mounted across a switch, for tabs that only filter what is already there; it needs `value`, and what
 * should fade on a switch goes in a `CrossFade`.
 * Otherwise the panels lie in one place, so the one being left can fade out, inert, while the next one fades in.
 */
export function Tabs(props: TabsProps) {
  const { tabs, label, value, defaultValue, onValueChange, className, aside } = props;
  const [ownValue, setOwnValue] = useState(defaultValue ?? tabs[0]?.id ?? "");
  const current = value ?? ownValue;
  return (
    <Radix.Root
      className={cx("ui-tabs", className)}
      value={current}
      onValueChange={(next) => {
        setOwnValue(next);
        onValueChange?.(next);
      }}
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
        <div className="ui-tabs-panels">
          {props.tabs.map((tab) => (
            <Radix.Content key={tab.id} value={tab.id} className="ui-tabs-panel" inert={tab.id !== current}>
              {tab.content}
            </Radix.Content>
          ))}
        </div>
      )}
    </Radix.Root>
  );
}
