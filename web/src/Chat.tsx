import { useRef, useState } from "react";
import {
  sendChatMessage,
  type ChatMessage,
  type DeskListing,
} from "./api";
import { loadLanguage, t } from "./i18n";
import { Failed, failed, type Failure } from "./ui/LoadState";
import { usePressed } from "./ui/usePressed";

const PROMPTS = {
  listing: [
    "chat.prompt.agent",
    "chat.prompt.fair",
    "chat.prompt.negotiate",
    "chat.prompt.risks",
    "chat.prompt.rates",
    "chat.prompt.questions",
  ],
  compare: ["chat.prompt.best", "chat.prompt.differ", "chat.prompt.agents"],
  portfolio: ["chat.prompt.topBuys", "chat.prompt.wealth", "chat.prompt.gaps"],
} as const;

/** The server takes 24 messages. An odd number keeps a question first. */
const SENT_MESSAGES = 23;

export type ScopeKind = keyof typeof PROMPTS;

/** What a question is about. */
export type Scope = { kind: ScopeKind; listingId: string | null; listingIds?: string[] };

/**
 * The scope that was chosen, as far as the listings at hand allow it. Nothing chosen, or a choice whose listings
 * are gone, is the listing when there is one, else everything saved.
 */
export function scopeFor(wanted: ScopeKind | null, active: DeskListing | null, compared: DeskListing[]): Scope {
  if (wanted === "compare" && compared.length >= 2) {
    return { kind: "compare", listingId: null, listingIds: compared.map((row) => row.id) };
  }
  if (wanted !== "portfolio" && active) return { kind: "listing", listingId: active.id };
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
  // Counts the clearings, so an answer to a cleared conversation is dropped.
  const generation = useRef(0);

  async function submit(token: string, text: string, scope: Scope, history: ChatMessage[] = messages) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const asked = generation.current;
    const nextMessages: ChatMessage[] = [...history, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setError("");
    try {
      const res = await sendChatMessage(token, {
        messages: nextMessages.slice(-SENT_MESSAGES),
        listingId: scope.listingId,
        ...(scope.listingIds ? { listingIds: scope.listingIds } : {}),
        language: loadLanguage(),
      });
      if (asked !== generation.current) return;
      const assistantIndex = nextMessages.length;
      setFailedAt(null);
      setMessages([...nextMessages, { role: "assistant", content: res.reply }]);
      if (res.toolCalls.length > 0) {
        setToolHistory((current) => ({
          ...current,
          [assistantIndex]: res.toolCalls.map((tc) => ({ name: tc.name, summary: tc.summary })),
        }));
      }
    } catch (reason: unknown) {
      if (asked !== generation.current) return;
      setError(reason instanceof Error ? reason.message : t("chat.failed"));
      setFailedAt(failed(reason));
    } finally {
      if (asked === generation.current) setBusy(false);
    }
  }

  function clear() {
    generation.current += 1;
    setMessages([]);
    setToolHistory({});
    setInput("");
    setBusy(false);
    setError("");
  }

  return { wanted, setWanted, messages, toolHistory, input, setInput, busy, pressed, press, error, failedAt, submit, clear };
}

export type Conversation = ReturnType<typeof useConversation>;

export function ChatStarters({ chat, token, scope }: { chat: Conversation; token: string; scope: Scope }) {
  return (
    <>
      {PROMPTS[scope.kind].map((key) => {
        const prompt = t(key);
        return (
          <button
            key={key}
            type="button"
            className="chip"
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
        <div key={idx} className={`chat-bubble ${msg.role}`}>
          <p className="kicker" style={{ marginBottom: 4 }}>
            {msg.role === "user" ? t("chat.you") : t("chat.assistant")}
          </p>
          {chat.toolHistory[idx]?.length ? (
            <div className="chat-tools">
              {chat.toolHistory[idx].map((tc, tIdx) => (
                <span key={tIdx} className="badge">
                  {tc.name}: {tc.summary}
                </span>
              ))}
            </div>
          ) : null}
          <p className="prose" style={{ marginTop: 0 }}>{msg.content}</p>
        </div>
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

export function ChatPanel({
  token,
  active,
  compared = [],
  conversation,
  aiConfigured,
  onOpenAiSettings,
}: {
  token: string;
  active: DeskListing | null;
  compared?: DeskListing[];
  /** The desk's conversation. Without one the screen keeps its own. */
  conversation?: Conversation;
  aiConfigured: boolean;
  onOpenAiSettings: () => void;
}) {
  const own = useConversation();
  const chat = conversation ?? own;
  const scope = scopeFor(chat.wanted, active, compared);
  const { busy, input, messages, pressed } = chat;

  if (!aiConfigured) {
    return (
      <section className="panel">
        <p className="kicker">{t("chat.kickerSetup")}</p>
        <h2>{t("chat.title")}</h2>
        <p className="lede">{t("chat.setupText")}</p>
        <button className="primary" type="button" onClick={onOpenAiSettings}>
          {t("chat.configure")}
        </button>
      </section>
    );
  }

  const placeholder = {
    listing: t("chat.askAbout", { title: active?.listing.title ?? "" }),
    compare: t("chat.askCompared"),
    portfolio: t("chat.askPortfolio"),
  }[scope.kind];

  return (
    <section className="panel">
      <p className="kicker">{t("chat.kicker")}</p>
      <h2>{t("chat.title")}</h2>
      <p className="lede">{t("chat.lede")}</p>

      {active || compared.length >= 2 ? (
        <div className="filters" role="group" aria-label={t("chat.scope")} style={{ marginBottom: 10 }}>
          {active ? (
            <button type="button" className="chip" aria-pressed={scope.kind === "listing"} onClick={() => chat.setWanted("listing")}>
              {t("chat.thisListing", { title: active.listing.title.slice(0, 36) })}
            </button>
          ) : null}
          {compared.length >= 2 ? (
            <button type="button" className="chip" aria-pressed={scope.kind === "compare"} onClick={() => chat.setWanted("compare")}>
              {t("chat.compared")}
            </button>
          ) : null}
          <button type="button" className="chip" aria-pressed={scope.kind === "portfolio"} onClick={() => chat.setWanted("portfolio")}>
            {t("chat.allListings")}
          </button>
        </div>
      ) : null}

      <ChatLog chat={chat} />
      <ChatFailed chat={chat} token={token} scope={scope} />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void chat.submit(token, input, scope);
        }}
      >
        <label>
          {t("chat.question")}
          <textarea value={input} onChange={(event) => chat.setInput(event.target.value)} placeholder={placeholder} />
        </label>
        <div className="filters" style={{ marginTop: 8 }}>
          <ChatStarters chat={chat} token={token} scope={scope} />
        </div>
        <div className="row-actions" style={{ marginTop: 8 }}>
          <button className="primary" type="submit" disabled={busy || !input.trim()} aria-busy={(busy && pressed === null) || undefined}>
            {t("chat.ask")}
          </button>
          {messages.length > 0 ? (
            <button className="quiet" type="button" disabled={busy} onClick={chat.clear}>
              {t("chat.clear")}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
