/** The earlier conversations with the assistant, one person's at a time, newest first and grouped by Berlin day. */
import { useEffect, useRef, useState } from "react";
import { ApiError, loadConversation, loadConversations, removeConversation, type ConversationSummary, type PeopleResponse } from "./api";
import { berlinInputs, daysUntil } from "./berlin";
import type { Conversation } from "./Chat";
import { loadLanguage, t } from "./i18n";
import { PersonChoice } from "./People";
import { FieldsSkeleton } from "./Skeleton";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { LoadState, useLoad, type Failure } from "./ui/LoadState";
import { Popover } from "./ui/Popover";
import { useSaveToast } from "./ui/Toast";
import "./ask.css";

/** The heading an entry stands under: today, yesterday, the last week, then the month, with the year if not this one. */
function dayGroup(instant: string, now: number): string {
  const ago = -daysUntil({ startsAt: instant, allDay: false }, now);
  if (ago <= 0) return t("conversations.today");
  if (ago === 1) return t("conversations.yesterday");
  if (ago <= 7) return t("conversations.lastWeek");
  const day = berlinInputs(instant).date;
  return new Intl.DateTimeFormat(loadLanguage() === "de" ? "de-DE" : "en-GB", {
    month: "long",
    ...(day.slice(0, 4) === berlinInputs(now).date.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

/** What a conversation was last about. */
function subject(entry: ConversationSummary): string {
  if (entry.scope === "portfolio") return t("chat.allListings");
  if (entry.scope === "compare") return t("chat.compared");
  return entry.listings[0]?.title ?? t("conversations.removedListing");
}

type Props = {
  token: string;
  chat: Conversation;
  /** `null` until read. */
  people: PeopleResponse | null;
  peopleFailure: Failure | null;
  onPeople: () => Promise<void>;
  /** The chosen conversation is the desk's now. */
  onOpened: () => void;
};

export function History(props: Props) {
  const { token, people, peopleFailure, onPeople } = props;
  const me = people?.me?.id;
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, []);
  return (
    <section className="history">
      <h1>{t("conversations.title")}</h1>
      {!people ? (
        <LoadState
          load={{ loaded: false, failure: peopleFailure, pending: !peopleFailure }}
          compact
          title={t("load.part", { name: t("conversations.title") })}
          onRetry={onPeople}
          placeholder={<FieldsSkeleton />}
        />
      ) : me ? (
        // Keyed by the person, so nothing of the former one stays on screen.
        <List key={me} {...props} />
      ) : (
        <>
          <p>{t("conversations.perPerson")}</p>
          <PersonChoice token={token} people={people.people} onChanged={onPeople} />
        </>
      )}
    </section>
  );
}

function List({ token, chat, onOpened }: Props) {
  const list = useLoad(async () => (await loadConversations(token)).conversations, token);
  const [opening, setOpening] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<ConversationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toast = useSaveToast();
  // The menu button of the entry in the dialog. Emptied once the entry is gone, so the focus goes to the heading.
  const opener = useRef<HTMLElement | null>(null);
  const menus = useRef(new Map<string, HTMLButtonElement>());
  const keep = useRef<HTMLButtonElement>(null);
  const shown = useRef(list.data);
  shown.current = list.data;
  // Only the latest choice counts, and none once the list is left.
  const choice = useRef(0);
  const pending = useRef<string | null>(null);
  useEffect(() => () => void (choice.current += 1), []);

  /** Whatever is still being read is no longer wanted. */
  function cancelPending() {
    choice.current += 1;
    pending.current = null;
    setOpening(null);
  }

  function drop(id: string) {
    if (pending.current === id) cancelPending();
    if (chat.isOpen(id)) chat.clear();
    if (shown.current) list.set(shown.current.filter((entry) => entry.id !== id));
  }

  async function open(id: string) {
    cancelPending();
    // The one on the desk already has all it needs, its answer on the way and its cards included.
    if (chat.isOpen(id)) return onOpened();
    const chosen = choice.current;
    pending.current = id;
    setOpening(id);
    try {
      const found = await loadConversation(token, id);
      if (chosen !== choice.current) return;
      chat.reopen(found);
      onOpened();
    } catch (reason: unknown) {
      if (chosen !== choice.current) return;
      setOpening(null);
      // Deleted elsewhere since the list was read.
      const gone = reason instanceof ApiError && reason.status === 404;
      if (gone) drop(id);
      toast.failed({ message: { key: "conversations.openFailed" }, ...(gone ? {} : { retry: () => void open(id) }) });
    }
  }

  async function remove(entry: ConversationSummary) {
    setDeleting(true);
    try {
      await removeConversation(token, entry.id).catch((reason: unknown) => {
        // Already gone is what was asked for.
        if (!(reason instanceof ApiError && reason.status === 404)) throw reason;
      });
      opener.current = null;
      drop(entry.id);
      toast.done({ key: "conversations.removed" });
    } catch {
      toast.failed({ retry: () => void remove(entry) });
    } finally {
      setDeleting(false);
      setDoomed(null);
    }
  }

  const now = Date.now();
  const groups: { name: string; entries: ConversationSummary[] }[] = [];
  for (const entry of list.data ?? []) {
    const name = dayGroup(entry.updatedAt, now);
    if (groups.at(-1)?.name === name) groups.at(-1)!.entries.push(entry);
    else groups.push({ name, entries: [entry] });
  }

  return (
    <>
      <LoadState
        load={list}
        compact
        title={t("load.part", { name: t("conversations.title") })}
        onRetry={list.retry}
        placeholder={<FieldsSkeleton />}
        isEmpty={list.data?.length === 0}
        empty={<p>{t("conversations.empty")}</p>}
      >
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name}>
            <h2>{group.name}</h2>
            <ul>
              {group.entries.map((entry) => (
                <li key={entry.id}>
                  <button type="button" className="history-entry" aria-busy={opening === entry.id || undefined} onClick={() => void open(entry.id)}>
                    <strong>{entry.title}</strong>
                    <span>{`${subject(entry)} · ${berlinInputs(entry.updatedAt).time}`}</span>
                  </button>
                  <Popover
                    label={t("conversations.options", { title: entry.title })}
                    open={menu === entry.id}
                    onOpenChange={(next) => setMenu(next ? entry.id : null)}
                    trigger={
                      <button
                        ref={(button) => void (button ? menus.current.set(entry.id, button) : menus.current.delete(entry.id))}
                        type="button"
                        className="history-more"
                        aria-label={t("conversations.options", { title: entry.title })}
                      >
                        ⋯
                      </button>
                    }
                  >
                    <button
                      className="quiet"
                      type="button"
                      onClick={() => {
                        opener.current = menus.current.get(entry.id) ?? null;
                        setMenu(null);
                        // It must not open while, or after, it is being deleted.
                        if (pending.current === entry.id) cancelPending();
                        setDoomed(entry);
                      }}
                    >
                      {t("conversations.delete")}
                    </button>
                  </Popover>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </LoadState>
      <p className="history-note">{t("conversations.openToAll")}</p>
      <Dialog
        open={doomed !== null}
        onOpenChange={(next) => !next && setDoomed(null)}
        closable={false}
        initialFocus={keep}
        returnFocus={opener}
        title={t("conversations.deleteConfirm")}
        description={doomed ? t("conversations.deleteNote", { title: doomed.title }) : undefined}
        actions={
          <>
            <Button ref={keep} variant="quiet" disabled={deleting} onClick={() => setDoomed(null)}>
              {t("conversations.keep")}
            </Button>
            <Button variant="danger" disabled={deleting} aria-busy={deleting || undefined} onClick={() => doomed && void remove(doomed)}>
              {t("conversations.delete")}
            </Button>
          </>
        }
      />
    </>
  );
}
