import { Fragment, useEffect, useRef, useState } from "react";
import {
  ApiError,
  sendChatMessage,
  storedPerson,
  type ChatMessage,
  type DeskListing,
} from "./api";
import { ChatChecklistProposal, useChecklistProposalCards } from "./ChatChecklistProposal";
import { ChatEventProposal, useEventProposalCards } from "./ChatEventProposal";
import { ChatProposal, useProposalCards } from "./ChatProposal";
import { loadLanguage, t } from "./i18n";
import { formatRoute } from "./route";
import { Failed, failed, type Failure } from "./ui/LoadState";
import { usePressed } from "./ui/usePressed";
import { useMedia, useWide } from "./useWide";
import "./ask.css";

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

/** The server takes 24 messages. An odd number keeps a question first. */
const SENT_MESSAGES = 23;

/** From here the full page has a column beside the conversation (docs/design/DESIGN.md, "Widths"). */
const BESIDE = "(min-width: 1200px)";

export type ScopeKind = keyof typeof PROMPTS;

/** What a question is about. */
export type Scope = { kind: ScopeKind; listingId: string | null; listingIds?: string[]; /** One listing, for sale. */ forSale?: true };

/**
 * The scope that was chosen, as far as the listings at hand allow it. Nothing chosen, or a choice whose listings
 * are gone, is the listing when there is one, else everything saved.
 */
export function scopeFor(wanted: ScopeKind | null, active: DeskListing | null, compared: DeskListing[]): Scope {
  if (wanted === "compare" && compared.length >= 2) {
    return { kind: "compare", listingId: null, listingIds: compared.map((row) => row.id) };
  }
  if (wanted !== "portfolio" && active) {
    return { kind: "listing", listingId: active.id, ...(active.listing.offer === "buy" ? { forSale: true as const } : {}) };
  }
  return { kind: "portfolio", listingId: null };
}

/**
 * The one conversation with the assistant. The desk holds it, so the panel and the full page show the same, and it
 * outlives both, an answer on its way included.
 */
export function useConversation() {
  const [wanted, setWanted] = useState<ScopeKind | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toolHistory, setToolHistory] = useState<Record<number, { name: string; summary: string }[]>>({});
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pressed, press] = usePressed<string>(busy);
  const [error, setError] = useState("");
  const [failedAt, setFailedAt] = useState<Failure | null>(null);
  const proposals = useProposalCards();
  const eventProposals = useEventProposalCards();
  const checklistProposals = useChecklistProposalCards();
  // Counts the clearings, so an answer to a cleared conversation is dropped.
  const generation = useRef(0);
  // The saved conversation this one is, and who on this device it was begun by.
  const saved = useRef<{ id: string; person: string } | null>(null);

  async function submit(token: string, text: string, scope: Scope, history: ChatMessage[] = messages) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const asked = generation.current;
    const nextMessages: ChatMessage[] = [...history, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setError("");
    const person = storedPerson();
    if (saved.current && saved.current.person !== person) saved.current = null;
    try {
      const res = await sendChatMessage(token, {
        conversationId: saved.current?.id ?? null,
        messages: nextMessages.slice(-SENT_MESSAGES),
        listingId: scope.listingId,
        ...(scope.listingIds ? { listingIds: scope.listingIds } : {}),
        language: loadLanguage(),
      });
      if (asked !== generation.current) return;
      saved.current = res.conversationId ? { id: res.conversationId, person } : null;
      const assistantIndex = nextMessages.length;
      setFailedAt(null);
      setMessages([...nextMessages, { role: "assistant", content: res.reply }]);
      proposals.add(assistantIndex, res.proposals ?? []);
      eventProposals.add(assistantIndex, res.eventProposals ?? []);
      checklistProposals.add(assistantIndex, res.checklistProposals ?? []);
      if (res.toolCalls.length > 0) {
        setToolHistory((current) => ({
          ...current,
          [assistantIndex]: res.toolCalls.map((tc) => ({ name: tc.name, summary: tc.summary })),
        }));
      }
    } catch (reason: unknown) {
      if (asked !== generation.current) return;
      // Removed elsewhere: asking again begins a new conversation instead of failing for good.
      if (reason instanceof ApiError && reason.status === 404) saved.current = null;
      setError(reason instanceof Error ? reason.message : t("chat.failed"));
      setFailedAt(failed(reason));
    } finally {
      if (asked === generation.current) setBusy(false);
    }
  }

  function clear() {
    generation.current += 1;
    saved.current = null;
    setMessages([]);
    setToolHistory({});
    proposals.clear();
    eventProposals.clear();
    checklistProposals.clear();
    setInput("");
    setBusy(false);
    setError("");
  }

  return { wanted, setWanted, messages, toolHistory, input, setInput, busy, pressed, press, error, failedAt, submit, clear, proposals, eventProposals, checklistProposals };
}

export type Conversation = ReturnType<typeof useConversation>;

export function ChatStarters({
  chat,
  token,
  scope,
  className,
}: {
  chat: Conversation;
  token: string;
  scope: Scope;
  className: string;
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
              void chat.submit(token, prompt, scope);
            }}
          >
            {prompt}
          </button>
        );
      })}
    </>
  );
}

export function ChatLog({ chat }: { chat: Conversation }) {
  if (chat.messages.length === 0) return null;
  return (
    <div className="chat-log" aria-live="polite">
      {chat.messages.map((msg, idx) => (
        <Fragment key={idx}>
          <div className={`chat-bubble ${msg.role}`}>
            <span className="ui-hidden">{msg.role === "user" ? t("chat.you") : t("chat.assistant")}</span>
            <p className="prose">{msg.content}</p>
            {chat.toolHistory[idx]?.length ? (
              <p className="chat-tools">{t("chat.tools", { tools: chat.toolHistory[idx].map((tc) => tc.summary).join("; ") })}</p>
            ) : null}
          </div>
          {chat.proposals.cards
            .filter((card) => card.at === idx)
            .map((card) => (
              <ChatProposal key={card.proposal.id} card={card} cards={chat.proposals} />
            ))}
          {chat.eventProposals.cards
            .filter((card) => card.at === idx)
            .map((card) => (
              <ChatEventProposal key={card.proposal.id} card={card} cards={chat.eventProposals} />
            ))}
          {chat.checklistProposals.cards
            .filter((card) => card.at === idx)
            .map((card) => (
              <ChatChecklistProposal key={card.proposal.id} card={card} cards={chat.checklistProposals} />
            ))}
        </Fragment>
      ))}
    </div>
  );
}

export function ChatFailed({ chat, token, scope }: { chat: Conversation; token: string; scope: Scope }) {
  if (!chat.error) return null;
  return (
    <Failed
      compact
      title={t("chat.failed")}
      failure={chat.failedAt && { ...chat.failedAt, reason: { text: chat.error } }}
      busy={chat.busy}
      // The question that failed is the last one in the log, and is asked again in its place.
      onRetry={() => void chat.submit(token, chat.messages.at(-1)?.content ?? "", scope, chat.messages.slice(0, -1))}
    />
  );
}

/** The full page's heading and, beside or under it, what is passed in. */
export function ChatHeading({ children }: { children?: React.ReactNode }) {
  const wide = useWide();
  return (
    <header className="assistant-head">
      <div className="assistant-title">
        <h1>{wide ? t("chat.title") : t("nav.ask")}</h1>
        {children}
      </div>
      <p className="assistant-lede">{t("chat.lede")}</p>
    </header>
  );
}

export function ChatPanel({
  token,
  active,
  compared = [],
  saved,
  conversation,
  aiConfigured,
  model,
  onOpenAiSettings,
}: {
  token: string;
  active: DeskListing | null;
  compared?: DeskListing[];
  /** How many listings are saved, once that is known. */
  saved?: number;
  /** The desk's conversation. Without one the screen keeps its own. */
  conversation?: Conversation;
  aiConfigured: boolean;
  /** The model that answers. */
  model?: string;
  onOpenAiSettings: () => void;
}) {
  const own = useConversation();
  const chat = conversation ?? own;
  const beside = useMedia(BESIDE);
  const scope = scopeFor(chat.wanted, active, compared);
  const { busy, input, messages, pressed } = chat;

  // The newest message, or the failure under it, is in view.
  useEffect(() => {
    if (messages.length > 0) document.documentElement.scrollTop = document.documentElement.scrollHeight;
  }, [messages.length, chat.error]);

  if (!aiConfigured) {
    return (
      <section className="assistant-page">
        <div className="assistant-main">
          <div className="assistant-column">
            <ChatHeading />
            <p>{t("chat.setupText")}</p>
            <button className="primary" type="button" onClick={onOpenAiSettings}>
              {t("chat.configure")}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const placeholder = {
    listing: t("ask.aboutListing"),
    compare: t("chat.askCompared"),
    portfolio: t("chat.askPortfolio"),
  }[scope.kind];

  const count = (n: number) => (n === 1 ? t("chat.oneListing") : t("chat.listingCount", { count: n }));
  const scopes: { kind: ScopeKind; label: string; about?: string }[] = [
    ...(active ? [{ kind: "listing" as const, label: t("ask.thisListing"), about: active.listing.title }] : []),
    ...(compared.length >= 2 ? [{ kind: "compare" as const, label: t("chat.compared"), about: count(compared.length) }] : []),
    { kind: "portfolio", label: t("chat.allListings"), about: saved === undefined ? undefined : count(saved) },
  ];

  const clear =
    messages.length > 0 ? (
      <button className="quiet assistant-clear" type="button" disabled={busy} onClick={chat.clear}>
        {t("chat.clear")}
      </button>
    ) : null;

  return (
    <section className="assistant-page">
      <div className="assistant-main">
        <div className="assistant-column">
          <ChatHeading>
            {beside ? null : (
              <select
                className="ask-scope"
                aria-label={t("chat.scope")}
                value={scope.kind}
                onChange={(event) => chat.setWanted(event.target.value as ScopeKind)}
              >
                {scopes.map((item) => (
                  <option key={item.kind} value={item.kind}>
                    {item.label}
                  </option>
                ))}
              </select>
            )}
          </ChatHeading>

          <div className="assistant-talk">
            <ChatLog chat={chat} />
            <ChatFailed chat={chat} token={token} scope={scope} />
            {beside ? null : clear}
          </div>

          <div className="assistant-foot">
            {beside ? null : (
              <div className="assistant-starters">
                <ChatStarters chat={chat} token={token} scope={scope} className="assistant-starter" />
              </div>
            )}
            <form
              className="ask-entry"
              onSubmit={(event) => {
                event.preventDefault();
                void chat.submit(token, input, scope);
              }}
            >
              <input
                type="text"
                aria-label={t("chat.question")}
                value={input}
                placeholder={placeholder}
                onChange={(event) => chat.setInput(event.target.value)}
              />
              <button className="primary" type="submit" disabled={busy || !input.trim()} aria-busy={(busy && pressed === null) || undefined}>
                {t("ask.send")}
              </button>
            </form>
            <p className="note">
              {model ? `${t("chat.answersOn", { model })} ` : null}
              <a href={formatRoute({ screen: "settings", section: "model" })}>{t("chat.changeModel")}</a>
            </p>
          </div>
        </div>
      </div>

      {beside ? (
        <aside className="assistant-side">
          <div className="assistant-side-inner">
            <div>
              <h2>{t("chat.talkingAbout")}</h2>
              <div className="assistant-scopes" role="radiogroup" aria-label={t("chat.scope")}>
                {scopes.map((item) => (
                  <label key={item.kind}>
                    <input
                      type="radio"
                      name="assistant-scope"
                      value={item.kind}
                      checked={scope.kind === item.kind}
                      onChange={() => chat.setWanted(item.kind)}
                    />
                    <span>
                      <strong>{item.label}</strong>
                      {item.about ? <small>{item.about}</small> : null}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h2>{t("chat.tryAsking")}</h2>
              <div className="assistant-prompts">
                <ChatStarters chat={chat} token={token} scope={scope} className="assistant-starter" />
              </div>
            </div>
            {clear}
          </div>
        </aside>
      ) : null}
    </section>
  );
}
