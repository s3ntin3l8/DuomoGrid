import * as Radix from "@radix-ui/react-dialog";
import { useRef, type ReactElement, type ReactNode } from "react";
import { t } from "../i18n";

/**
 * A modal dialog, a bottom sheet on a phone. Focus stays inside and returns to the opener:
 * the trigger, or without one whatever had the focus when it opened.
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
}: {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  closeLabel?: string;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Radix.Trigger asChild>{trigger}</Radix.Trigger> : null}
      <Radix.Portal>
        <Radix.Overlay className="ui-scrim" />
        <Radix.Content
          className="ui-dialog"
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={() => {
            // Runs before the focus moves into the dialog.
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            if (trigger) return;
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <header className="ui-dialog-head">
            <Radix.Title className="ui-dialog-title">{title}</Radix.Title>
            <Radix.Close className="ui-close" aria-label={closeLabel}>
              ×
            </Radix.Close>
          </header>
          {description ? <Radix.Description className="ui-dialog-description">{description}</Radix.Description> : null}
          {children}
          {actions ? <div className="ui-dialog-actions">{actions}</div> : null}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
