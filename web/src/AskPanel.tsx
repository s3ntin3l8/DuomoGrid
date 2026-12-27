import * as Radix from "@radix-ui/react-dialog";
import { useEffect, useState, type RefObject } from "react";
import type { AiSettingsPublic, DeskListing } from "./api";
import { ChatFailed, ChatLog, ChatStarters, scopeFor, type Conversation, type ScopeKind } from "./Chat";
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
  const placeholder = {
    listing: t("ask.aboutListing"),
    compare: t("chat.askCompared"),
    portfolio: t("chat.askPortfolio"),
  }[scope.kind];

  // The newest message, or the failure under it, is in view.
  useEffect(() => {
    if (log) log.scrollTop = log.scrollHeight;
  }, [log, chat.messages.length, chat.error, settings?.configured]);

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
            <select
              className="ask-scope"
              aria-label={t("chat.scope")}
              value={scope.kind}
              onChange={(event) => chat.setWanted(event.target.value as ScopeKind)}
            >
              {active ? <option value="listing">{t("ask.thisListing")}</option> : null}
              {compared.length >= 2 ? <option value="compare">{t("chat.compared")}</option> : null}
              <option value="portfolio">{t("chat.allListings")}</option>
            </select>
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
                <ChatLog chat={chat} />
                <ChatFailed chat={chat} token={token} scope={scope} />
              </>
            )}
          </div>

          {settings?.configured ? (
            <form
              className="ask-foot"
              onSubmit={(event) => {
                event.preventDefault();
                void chat.submit(token, chat.input, scope);
              }}
            >
              <div className="ask-entry">
                <input
                  type="text"
                  aria-label={t("chat.question")}
                  value={chat.input}
                  placeholder={placeholder}
                  onChange={(event) => chat.setInput(event.target.value)}
                />
                <button
                  className="primary"
                  type="submit"
                  disabled={chat.busy || !chat.input.trim()}
                  aria-busy={(chat.busy && chat.pressed === null) || undefined}
                >
                  {t("ask.send")}
                </button>
              </div>
              <div className="ask-starters">
                <ChatStarters chat={chat} token={token} scope={scope} className="chip" />
              </div>
              <p className="note">
                {settings.model} · <a href={formatRoute({ screen: "ask" })}>{t("ask.fullPage")}</a>
              </p>
            </form>
          ) : null}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
