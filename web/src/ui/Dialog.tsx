import * as Radix from "@radix-ui/react-dialog";
import { useRef, useState, type KeyboardEventHandler, type ReactElement, type ReactNode, type RefObject } from "react";
import { t } from "../i18n";
import { useBackToClose, type AddressKey } from "./backToClose";
import { focusBack } from "./focusBack";

/**
 * A modal dialog, a bottom sheet on a phone. Focus stays inside and returns to the opener:
 * the trigger, or without one `returnFocus` (empty means the page's heading), or else what had the focus when it opened.
 * With `full` it covers the screen and draws no header of its own: the children do, and the title is only read out.
 * While it leaves it is inert and shows what it showed when open: closing often clears what the text was about.
 */
export function Dialog({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  closeLabel = t("ui.close"),
  full = false,
  closable = true,
  initialFocus,
  returnFocus,
  onKeyDown,
  address,
}: {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  closeLabel?: string;
  full?: boolean;
  /** False leaves out the × button. Escape and the scrim still close. */
  closable?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  returnFocus?: RefObject<HTMLElement | null>;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  /** The address names this dialog, and `onOpenChange(false)` takes the name out. */
  address?: AddressKey;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = open ?? ownOpen;
  const change = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  useBackToClose(isOpen, () => change(false), address);
  const current = { title, description, children, actions };
  const held = useRef(current);
  if (isOpen) held.current = current;
  const shown = held.current;
  return (
    <Radix.Root open={isOpen} onOpenChange={change}>
      {trigger ? <Radix.Trigger asChild>{trigger}</Radix.Trigger> : null}
      <Radix.Portal>
        <Radix.Overlay className="ui-scrim" />
        <Radix.Content
          className={full ? "ui-full" : "ui-dialog"}
          onKeyDown={onKeyDown}
          inert={!isOpen}
          {...(shown.description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            // Runs before the focus moves into the dialog.
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            if (!initialFocus?.current) return;
            event.preventDefault();
            initialFocus.current.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (trigger) return;
            event.preventDefault();
            focusBack(returnFocus ? returnFocus.current : opener.current);
          }}
        >
          {full ? (
            <>
              <Radix.Title className="ui-hidden">{shown.title}</Radix.Title>
              {shown.children}
            </>
          ) : (
            <>
              <header className="ui-dialog-head">
                <Radix.Title className="ui-dialog-title">{shown.title}</Radix.Title>
                {closable ? (
                  <Radix.Close className="ui-close" aria-label={closeLabel}>
                    ×
                  </Radix.Close>
                ) : null}
              </header>
              {shown.description ? <Radix.Description className="ui-dialog-description">{shown.description}</Radix.Description> : null}
              {shown.children}
              {shown.actions ? <div className="ui-dialog-actions">{shown.actions}</div> : null}
            </>
          )}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
