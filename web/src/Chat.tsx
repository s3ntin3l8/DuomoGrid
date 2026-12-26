import { useState } from "react";
import {
  sendChatMessage,
  type ChatMessage,
  type DeskListing,
} from "./api";
import { loadLanguage, t } from "./i18n";
import { Failed, failed, type Failure } from "./ui/LoadState";
import { usePressed } from "./ui/usePressed";

const LISTING_PROMPTS = ["chat.prompt.negotiate", "chat.prompt.risks", "chat.prompt.rates", "chat.prompt.questions"] as const;

const PORTFOLIO_PROMPTS = ["chat.prompt.topBuys", "chat.prompt.wealth", "chat.prompt.gaps"] as const;

export function ChatPanel({
  token,
  active,
  aiConfigured,
  onOpenAiSettings,
}: {
  token: string;
  active: DeskListing | null;
  aiConfigured: boolean;
  onOpenAiSettings: () => void;
}) {
  const [scope, setScope] = useState<"listing" | "portfolio">(active ? "listing" : "portfolio");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toolHistory, setToolHistory] = useState<Record<number, { name: string; summary: string }[]>>({});
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pressed, press] = usePressed<string>(busy);
  const [error, setError] = useState("");
  const [failedAt, setFailedAt] = useState<Failure | null>(null);

  const targetListingId = scope === "listing" && active ? active.id : null;
  const prompts = (targetListingId ? LISTING_PROMPTS : PORTFOLIO_PROMPTS).map((key) => t(key));

  async function submitPrompt(text: string, history: ChatMessage[] = messages) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const nextMessages: ChatMessage[] = [...history, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setError("");
    try {
      const res = await sendChatMessage(token, {
        messages: nextMessages,
        listingId: targetListingId,
        language: loadLanguage(),
      });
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
      setError(reason instanceof Error ? reason.message : t("chat.failed"));
      setFailedAt(failed(reason));
    } finally {
      setBusy(false);
    }
  }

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

  return (
    <section className="panel">
      <p className="kicker">{t("chat.kicker")}</p>
      <h2>{t("chat.title")}</h2>
      <p className="lede">{t("chat.lede")}</p>

      {active ? (
        <div className="filters" role="group" aria-label={t("chat.scope")} style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="chip"
            aria-pressed={scope === "listing"}
            onClick={() => setScope("listing")}
          >
            {t("chat.thisListing", { title: active.listing.title.slice(0, 36) })}
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={scope === "portfolio"}
            onClick={() => setScope("portfolio")}
          >
            {t("chat.allListings")}
          </button>
        </div>
      ) : null}

      <div className="filters" style={{ marginBottom: 12 }}>
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="chip"
            disabled={busy}
            aria-busy={pressed === prompt || undefined}
            onClick={() => {
              press(prompt);
              void submitPrompt(prompt);
            }}
          >
            {prompt}
          </button>
        ))}
      </div>

      {messages.length > 0 ? (
        <div className="chat-log" aria-live="polite">
          {messages.map((msg, idx) => (
            <div key={idx} className={`chat-bubble ${msg.role}`}>
              <p className="kicker" style={{ marginBottom: 4 }}>
                {msg.role === "user" ? t("chat.you") : t("chat.assistant")}
              </p>
              {toolHistory[idx]?.length ? (
                <div className="chat-tools">
                  {toolHistory[idx].map((tc, tIdx) => (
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
      ) : null}

      {error ? (
        <Failed
          compact
          title={t("chat.failed")}
          failure={failedAt && { ...failedAt, reason: { text: error } }}
          busy={busy}
          // The question that failed is the last one in the log, and is asked again in its place.
          onRetry={() => void submitPrompt(messages.at(-1)?.content ?? "", messages.slice(0, -1))}
        />
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submitPrompt(input);
        }}
      >
        <label>
          {t("chat.question")}
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              targetListingId
                ? t("chat.askAbout", { title: active?.listing.title ?? "" })
                : t("chat.askPortfolio")
            }
          />
        </label>
        <div className="row-actions" style={{ marginTop: 8 }}>
          <button className="primary" type="submit" disabled={busy || !input.trim()} aria-busy={(busy && pressed === null) || undefined}>
            {t("chat.ask")}
          </button>
          {messages.length > 0 ? (
            <button
              className="quiet"
              type="button"
              disabled={busy}
              onClick={() => {
                setMessages([]);
                setToolHistory({});
                setError("");
              }}
            >
              {t("chat.clear")}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
