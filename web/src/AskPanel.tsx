import * as Radix from "@radix-ui/react-dialog";
import { useEffect, useState, type RefObject } from "react";
import type { AiSettingsPublic, DeskListing } from "./api";
import { ChatFailed, ChatLog, scopeFor, type Conversation, type ScopeKind } from "./Chat";
import { ChatEmpty, Composer } from "./Composer";
import { HistoryLink } from "./HistoryLink";
import { t } from "./i18n";
import { formatRoute } from "./route";
import { FieldsSkeleton } from "./Skeleton";
import { LoadState, type Failure } from "./ui/LoadState";
import { useKeyboardInset } from "./useKeyboardInset";
import { useMedia } from "./useWide";
import { useBackToClose } from "./ui/backToClose";
import { focusBack } from "./ui/focusBack";
import "./ask.css";

/** From here the panel stands beside the page; below it lies over it (docs/design/DESIGN.md, "Widths"). */
const BESIDE = "(min-width: 1200px)";

/**
 * The assistant beside a listing or a comparison. From 1200 px the page stays usable next to it; below that it is a
 * modal dialog, and on a phone a sheet from the bottom (ask.css).
 */
export function AskPanel({
  open,
  token,
  chat,
  active,
  compared,
  settings,
  settingsFailure,
  onRetrySettings,
  onClose,
  returnFocus,
}: {
  /** False while it is closed or leaving. */
  open: boolean;
  token: string;
  chat: Conversation;
  /** The listing on screen, if the screen is a listing. */
  active: DeskListing | null;
  /** The listings picked for Compare. */
  compared: DeskListing[];
  /** `null` until read. */
  settings: AiSettingsPublic | null;
  settingsFailure: Failure | null;
  onRetrySettings: () => void;
  onClose: () => void;
  /** The control that opened the panel. */
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const beside = useMedia(BESIDE);
  const keyboard = useKeyboardInset();
  // State, not a ref: the panel's content mounts anew each time it opens.
  const [log, setLog] = useState<HTMLDivElement | null>(null);
  const scope = scopeFor(chat.wanted, active, compared);
  useBackToClose(open, onClose, "ask", beside);
  // The newest message, or the failure under it, is in view.
  const talking = chat.messages.length > 0;
  // An empty conversation reads from its top.
  const follow = () => {
    if (log && talking) log.scrollTop = log.scrollHeight;
  };
  useEffect(follow, [log, chat.messages.length, chat.error, settings?.configured, keyboard]);
  const scopes: { kind: ScopeKind; label: string }[] = [
    ...(active ? [{ kind: "listing" as const, label: t("ask.thisListing") }] : []),
    ...(compared.length >= 2 ? [{ kind: "compare" as const, label: t("chat.compared") }] : []),
    { kind: "portfolio", label: t("chat.allListings") },
  ];

  return (
    <Radix.Root open={open} modal={!beside} onOpenChange={(next) => !next && onClose()}>
      <Radix.Portal>
        {beside ? null : <Radix.Overlay className="ui-scrim" />}
        <Radix.Content
          className={beside ? "ask-panel ask-beside" : "ask-panel"}
          style={{ "--ask-keyboard": `${keyboard}px` } as React.CSSProperties}
          aria-describedby={undefined}
          inert={!open}
          // Beside the page, working on the page is not a reason to close.
          onInteractOutside={beside ? (event) => event.preventDefault() : undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focusBack(returnFocus.current);
            returnFocus.current = null;
          }}
        >
          <div className="ask-head">
            <Radix.Title className="ask-title">{t("ask.title")}</Radix.Title>
            {settings?.configured ? <HistoryLink /> : null}
            <Radix.Close className="ui-close" aria-label={t("ask.close")}>
              ×
            </Radix.Close>
          </div>

          <div className="ask-body" ref={setLog}>
            {!settings ? (
              <LoadState
                load={{ loaded: false, failure: settingsFailure, pending: !settingsFailure }}
                compact
                title={t("load.part", { name: t("ask.title") })}
                onRetry={onRetrySettings}
                placeholder={<FieldsSkeleton />}
              />
            ) : !settings.configured ? (
              <>
                <p>{t("chat.setupText")}</p>
                <a href={formatRoute({ screen: "settings" })}>{t("chat.configure")}</a>
              </>
            ) : (
              <>
                {talking ? null : <ChatEmpty chat={chat} token={token} scope={scope} starters />}
                <ChatLog chat={chat} />
                <ChatFailed chat={chat} token={token} scope={scope} />
              </>
            )}
          </div>

          {settings?.configured ? (
            <div className="ask-foot">
              <Composer chat={chat} token={token} scope={scope} scopes={scopes} bulb={talking} onGrow={follow} />
              <p className="note">
                {talking ? null : `${settings.model} · `}
                <a href={formatRoute({ screen: "ask" })}>{t("ask.fullPage")}</a>
              </p>
            </div>
          ) : null}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
