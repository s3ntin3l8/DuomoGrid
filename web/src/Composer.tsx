/**
 * Where a question is written, on the assistant's full page and in its panel: the growing field with the scope, the
 * suggestions and the send button in one card.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Conversation, Scope, ScopeKind } from "./Chat";
import { t } from "./i18n";
import { Popover } from "./ui/Popover";
import { useMedia } from "./useWide";

const PROMPTS = {
  listing: [
    "chat.prompt.agent",
    "chat.prompt.fair",
    "chat.prompt.negotiate",
    "chat.prompt.risks",
    "chat.prompt.rates",
    "chat.prompt.questions",
    "chat.prompt.viewing",
    "chat.prompt.notes",
  ],
  compare: ["chat.prompt.best", "chat.prompt.differ", "chat.prompt.agents"],
  portfolio: ["chat.prompt.topBuys", "chat.prompt.wealth", "chat.prompt.gaps"],
} as const;

const icon = (paths: React.ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {paths}
  </svg>
);
const BULB = icon(<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />);
const ARROW = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
const SQUARE = icon(<rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" />);
const LINE = icon(<path d="M5 5v6a3 3 0 0 0 3 3h11M15 10l4 4-4 4" />);

export function ChatStarters({
  chat,
  token,
  scope,
  className,
  onChoose,
}: {
  chat: Conversation;
  token: string;
  scope: Scope;
  /** `chat-suggestion` is a line with an icon. */
  className: string;
  onChoose?: () => void;
}) {
  return (
    <>
      {[...(scope.forSale ? (["chat.prompt.estimate"] as const) : []), ...PROMPTS[scope.kind]].map((key) => {
        const prompt = t(key);
        return (
          <button
            key={key}
            type="button"
            className={className}
            disabled={chat.busy}
            aria-busy={chat.pressed === prompt || undefined}
            onClick={() => {
              chat.press(prompt);
              onChoose?.();
              void chat.submit(token, prompt, scope);
            }}
          >
            {className === "chat-suggestion" ? LINE : null}
            {prompt}
          </button>
        );
      })}
    </>
  );
}

/** What an empty conversation shows above the field. `starters` is left out where they stand beside it. */
export function ChatEmpty({ chat, token, scope, starters }: { chat: Conversation; token: string; scope: Scope; starters: boolean }) {
  return (
    <div className="chat-empty">
      <p className="chat-hello">{t("chat.hello")}</p>
      <p className="chat-lede">{t("chat.lede")}</p>
      {starters ? (
        <div className="chat-suggestions">
          <ChatStarters chat={chat} token={token} scope={scope} className="chat-suggestion" />
        </div>
      ) : null}
    </div>
  );
}

export function Composer({
  chat,
  token,
  scope,
  scopes,
  bulb,
  onGrow,
}: {
  chat: Conversation;
  token: string;
  scope: Scope;
  /** The choices of the scope select; left out where the scope is chosen beside the field. */
  scopes?: { kind: ScopeKind; label: string }[];
  /** Whether the suggestions are reached from here. An empty conversation shows them as lines instead. */
  bulb: boolean;
  /** The field changed its height. */
  onGrow: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const height = useRef(0);
  const grown = useRef(onGrow);
  grown.current = onGrow;
  const [suggesting, setSuggesting] = useState(false);
  // Without a keyboard of its own a device has no Shift, so Enter starts a line there.
  const fine = useMedia("(pointer: fine)");
  const { busy, input } = chat;

  function measure() {
    const area = field.current;
    if (!area) return;
    area.style.height = "auto";
    // ask.css caps it at six lines.
    if (area.scrollHeight) area.style.height = `${area.scrollHeight}px`;
    if (height.current && height.current !== area.scrollHeight) grown.current();
    height.current = area.scrollHeight;
  }
  useLayoutEffect(measure, [input]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const send = () => void chat.submit(token, chat.input, scope);
  const placeholder = {
    listing: t("ask.aboutListing"),
    compare: t("chat.askCompared"),
    portfolio: t("chat.askPortfolio"),
  }[scope.kind];

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        ref={field}
        rows={1}
        aria-label={t("chat.question")}
        value={input}
        placeholder={placeholder}
        onChange={(event) => chat.setInput(event.target.value)}
        onKeyDown={(event) => {
          // Enter that confirms an input method's composition never sends; Safari reports it as key code 229.
          if (event.key !== "Enter" || event.shiftKey || !fine || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          send();
        }}
      />
      <div className="composer-row">
        {scopes ? (
          <select className="ask-scope" aria-label={t("chat.scope")} value={scope.kind} onChange={(event) => chat.setWanted(event.target.value as ScopeKind)}>
            {scopes.map((item) => (
              <option key={item.kind} value={item.kind}>
                {item.label}
              </option>
            ))}
          </select>
        ) : null}
        <span className="composer-space" />
        {bulb ? (
          <Popover
            label={t("chat.suggestions")}
            modal
            open={suggesting}
            onOpenChange={setSuggesting}
            trigger={
              <button type="button" className="composer-bulb" aria-label={t("chat.suggestions")}>
                {BULB}
              </button>
            }
          >
            <div className="chat-suggestions composer-suggestions">
              <ChatStarters chat={chat} token={token} scope={scope} className="chat-suggestion" onChoose={() => setSuggesting(false)} />
            </div>
          </Popover>
        ) : null}
        {/* Never a submit button: it would turn into one while its own press as Stop is still being handled. */}
        <button
          type="button"
          className="composer-send"
          aria-label={busy ? t("chat.stop") : t("ask.send")}
          disabled={!busy && !input.trim()}
          onClick={busy ? chat.stop : send}
        >
          {busy ? SQUARE : ARROW}
        </button>
      </div>
    </form>
  );
}
