import * as Radix from "@radix-ui/react-dialog";
import { useRef, useState, type KeyboardEventHandler, type ReactElement, type ReactNode, type RefObject } from "react";
import { t } from "../i18n";
import { useBackToClose, type AddressKey } from "./backToClose";
import { focusBack } from "./focusBack";

/**
 * A modal dialog, a bottom sheet on a phone. Focus stays inside and returns to the opener:
 * the trigger, or without one `returnFocus` (empty means the page's heading), or else what had the focus when it opened.
 * With `full` it covers the screen and draws no header of its own: the children do, and the title is only read out.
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
  const [own, setOwn] = useState(false);
  const shown = open ?? own;
  const change = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  useBackToClose(shown, () => change(false), address);
  return (
    <Radix.Root open={shown} onOpenChange={change}>
      {trigger ? <Radix.Trigger asChild>{trigger}</Radix.Trigger> : null}
      <Radix.Portal>
        <Radix.Overlay className="ui-scrim" />
        <Radix.Content
          className={full ? "ui-full" : "ui-dialog"}
          onKeyDown={onKeyDown}
          {...(description ? {} : { "aria-describedby": undefined })}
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
              <Radix.Title className="ui-hidden">{title}</Radix.Title>
              {children}
            </>
          ) : (
            <>
              <header className="ui-dialog-head">
                <Radix.Title className="ui-dialog-title">{title}</Radix.Title>
                {closable ? (
                  <Radix.Close className="ui-close" aria-label={closeLabel}>
                    ×
                  </Radix.Close>
                ) : null}
              </header>
              {description ? <Radix.Description className="ui-dialog-description">{description}</Radix.Description> : null}
              {children}
              {actions ? <div className="ui-dialog-actions">{actions}</div> : null}
            </>
          )}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
