import * as Radix from "@radix-ui/react-popover";
import { useState, type ReactElement, type ReactNode } from "react";

/** A floating panel beside its trigger, without a scrim. While it leaves it is inert. */
export function Popover({
  trigger,
  label,
  children,
  open,
  onOpenChange,
  modal,
}: {
  trigger: ReactElement;
  /** The accessible name of the panel. */
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Over a modal dialog a panel has to be modal too, or it cannot be scrolled. */
  modal?: boolean;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = open ?? ownOpen;
  return (
    <Radix.Root
      open={isOpen}
      modal={modal}
      onOpenChange={(next) => {
        setOwnOpen(next);
        onOpenChange?.(next);
      }}
    >
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content className="ui-popover" aria-label={label} sideOffset={4} collisionPadding={8} inert={!isOpen}>
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
