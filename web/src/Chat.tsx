import { Fragment, useEffect, useRef, useState } from "react";
import {
  ApiError,
  sendChatMessage,
  storedPerson,
  type ChatMessage,
  type Conversation as SavedConversation,
  type DeskListing,
} from "./api";
import { ChatChecklistProposal, useChecklistProposalCards } from "./ChatChecklistProposal";
import { ChatEventProposal, useEventProposalCards } from "./ChatEventProposal";
import { ChatProposal, useProposalCards } from "./ChatProposal";
import { ChatEmpty, ChatStarters, Composer } from "./Composer";
import { HistoryLink } from "./HistoryLink";
import { loadLanguage, t } from "./i18n";
import { Markdown } from "./markdown";
import { formatRoute } from "./route";
import { Failed, failed, type Failure } from "./ui/LoadState";
import { usePressed } from "./ui/usePressed";
import { useKeyboard } from "./useKeyboardInset";
import { useMedia, useWide } from "./useWide";
import "./ask.css";

/** The server takes 24 messages. An odd number keeps a question first. */
const SENT_MESSAGES = 23;

/** From here the full page has a column beside the conversation (docs/design/DESIGN.md, "Widths"). */
const BESIDE = "(min-width: 1200px)";

export type ScopeKind = "listing" | "compare" | "portfolio";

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
  // The listings a reopened conversation was about. They stand in for the listing and the picks on screen.
  const [about, setAbout] = useState<string[] | null>(null);
  // The answers of a reopened conversation that came with proposals, by their place in the log.
  const [formerProposals, setFormerProposals] = useState<number[]>([]);
  const proposals = useProposalCards();
  const eventProposals = useEventProposalCards();
  const checklistProposals = useChecklistProposalCards();
  // Counts the clearings, so an answer to a cleared conversation is dropped.
  const generation = useRef(0);
  // The saved conversation this one is, and who on this device it was begun by.
  const saved = useRef<{ id: string; person: string } | null>(null);
  // The question on its way, and the log before it: what Stop needs.
  const sending = useRef<{ controller: AbortController; history: ChatMessage[]; text: string } | null>(null);

  async function submit(token: string, text: string, scope: Scope, history: ChatMessage[] = messages) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const asked = generation.current;
    const nextMessages: ChatMessage[] = [...history, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setError("");
    const controller = new AbortController();
    sending.current = { controller, history, text: trimmed };
    const person = storedPerson();
    if (saved.current && saved.current.person !== person) saved.current = null;
    try {
      const res = await sendChatMessage(token, {
        conversationId: saved.current?.id ?? null,
        messages: nextMessages.slice(-SENT_MESSAGES),
        listingId: scope.listingId,
        ...(scope.listingIds ? { listingIds: scope.listingIds } : {}),
        language: loadLanguage(),
      }, controller.signal);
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

  /** Gives up on the question on its way: it leaves the log and, unless something was typed since, is in the field again. */
  function stop() {
    const run = sending.current;
    if (!run || !busy) return;
    sending.current = null;
    // As after a clearing: an answer that still arrives is dropped.
    generation.current += 1;
    run.controller.abort();
    setMessages(run.history);
    setInput((typed) => (typed.trim() ? typed : run.text));
    setBusy(false);
    setError("");
  }

  function clear() {
    generation.current += 1;
    sending.current?.controller.abort();
    sending.current = null;
    saved.current = null;
    setAbout(null);
    setFormerProposals([]);
    setMessages([]);
    setToolHistory({});
    proposals.clear();
    eventProposals.clear();
    checklistProposals.clear();
    setInput("");
    setBusy(false);
    setError("");
  }

  /**
   * Makes a saved conversation the desk's one. An answer still on its way is dropped, and old proposals do not come
   * back: the listing may have changed since. The scope is the one it had, as far as its listings are still saved.
   */
  function reopen(found: SavedConversation) {
    clear();
    const ids = found.scope === "portfolio" ? [] : found.listings.map((listing) => listing.id);
    setWanted(ids.length === 0 ? "portfolio" : found.scope === "compare" && ids.length >= 2 ? "compare" : "listing");
    setAbout(ids.length ? ids : null);
    saved.current = { id: found.id, person: storedPerson() };
    setMessages(found.messages.map(({ role, content }) => ({ role, content })));
    setToolHistory(Object.fromEntries(found.messages.flatMap((message, at) => (message.toolCalls.length ? [[at, message.toolCalls]] : []))));
    setFormerProposals(found.messages.flatMap((message, at) => (message.hadProposals ? [at] : [])));
  }

  /** Whether this saved conversation is the one the desk holds. */
  const isOpen = (id: string) => saved.current?.id === id;

  return { about, setAbout, formerProposals, reopen, isOpen, wanted, setWanted, messages, toolHistory, input, setInput, busy, pressed, press, error, failedAt, submit, stop, clear, proposals, eventProposals, checklistProposals };
}

export type Conversation = ReturnType<typeof useConversation>;

export function ChatLog({ chat }: { chat: Conversation }) {
  return (
    <>
      {/* Stands before the first question, so that its change is announced; the line in the log is for the eyes. */}
      <p className="ui-hidden" role="status">
        {chat.busy ? t("chat.waiting") : ""}
      </p>
      {chat.messages.length === 0 ? null : (
    <div className="chat-log" aria-live="polite">
      {chat.messages.map((msg, idx) => (
        <Fragment key={idx}>
          <div className={`chat-bubble ${msg.role}`}>
            <span className="ui-hidden">{msg.role === "user" ? t("chat.you") : t("chat.assistant")}</span>
            {msg.role === "user" ? <p className="prose">{msg.content}</p> : <Markdown text={msg.content} />}
            {chat.toolHistory[idx]?.length ? (
              <p className="chat-tools">{t("chat.tools", { tools: chat.toolHistory[idx].map((tc) => tc.summary).join("; ") })}</p>
            ) : null}
          </div>
          {chat.formerProposals.includes(idx) ? <p className="chat-former">{t("conversations.formerProposal")}</p> : null}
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
      {chat.busy ? (
        <p className="chat-waiting" aria-hidden="true">
          <span className="chat-dots">
            <i />
            <i />
            <i />
          </span>
          {t("chat.waiting")}
        </p>
      ) : null}
    </div>
      )}
    </>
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
  const wide = useWide();
  const keyboard = useKeyboard();
  const scope = scopeFor(chat.wanted, active, compared);
  const { busy, messages } = chat;
  const talking = messages.length > 0;

  // The newest message, or the failure under it, is in view.
  const follow = () => {
    if (talking) document.documentElement.scrollTop = document.documentElement.scrollHeight;
  };
  useEffect(follow, [messages.length, chat.error, keyboard.open]);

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

  const count = (n: number) => (n === 1 ? t("chat.oneListing") : t("chat.listingCount", { count: n }));
  const scopes: { kind: ScopeKind; label: string; about?: string }[] = [
    ...(active ? [{ kind: "listing" as const, label: t("ask.thisListing"), about: active.listing.title }] : []),
    ...(compared.length >= 2 ? [{ kind: "compare" as const, label: t("chat.compared"), about: count(compared.length) }] : []),
    { kind: "portfolio", label: t("chat.allListings"), about: saved === undefined ? undefined : count(saved) },
  ];

  const clear =
    talking ? (
      <button className="quiet assistant-clear" type="button" disabled={busy} onClick={chat.clear}>
        {t("chat.clear")}
      </button>
    ) : null;

  const title = !talking
    ? wide
      ? t("chat.title")
      : t("nav.ask")
    : scope.kind === "listing"
      ? active!.listing.title
      : scope.kind === "compare"
        ? t("chat.compared")
        : t("nav.ask");

  return (
    <section
      className="assistant-page"
      data-keyboard={keyboard.open || undefined}
      style={{ "--ask-keyboard": `${keyboard.inset}px` } as React.CSSProperties}
    >
      <div className="assistant-main">
        <div className="assistant-column">
          <header className="assistant-head assistant-bar" data-talking={talking || undefined}>
            <div className="assistant-title">
              <h1>{title}</h1>
              {beside ? null : (
                <div className="assistant-actions">
                  <HistoryLink />
                  <button className="assistant-new" type="button" aria-label={t("chat.clear")} title={t("chat.clear")} disabled={busy || !talking} onClick={chat.clear}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          </header>

          <div className="assistant-talk">
            {talking ? null : <ChatEmpty chat={chat} token={token} scope={scope} starters={!beside} />}
            <ChatLog chat={chat} />
            <ChatFailed chat={chat} token={token} scope={scope} />
          </div>

          <div className="assistant-foot">
            <Composer chat={chat} token={token} scope={scope} scopes={beside ? undefined : scopes} bulb={!beside && talking} onGrow={follow} />
            {talking ? null : (
              <p className="note">
                {model ? `${t("chat.answersOn", { model })} ` : null}
                <a href={formatRoute({ screen: "settings", section: "model" })}>{t("chat.changeModel")}</a>
              </p>
            )}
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
            <div className="assistant-side-actions">
              <HistoryLink />
              {clear}
            </div>
          </div>
        </aside>
      ) : null}
    </section>
  );
}
