import { useContext, useId, useRef, useState, type FormEvent } from "react";
import type { Comment, DeskListing } from "../api";
import { dateTime } from "../format";
import { t } from "../i18n";
import { DeskHousehold, type Household } from "../opinions";
import { FieldsSkeleton } from "../Skeleton";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Failed } from "../ui/LoadState";
import "./opinions.css";

const BODY_MAX = 2000;

/** What the household wrote about a listing, oldest first, and the field that adds to it. */
export function Comments({ row }: { row: DeskListing }) {
  const household = useContext(DeskHousehold);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  /** The changed texts of one's own comments being edited. Held here, so one outlives a comment deleted elsewhere. */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const field = useId();
  // For answers that arrive after the thread has changed.
  const thread = useRef(row.comments);
  thread.current = row.comments;
  if (!household) return null;
  const { me, ask, add } = household;
  const comments = row.comments ?? row.posted ?? null;
  const failed = household.threadFailure(row.id);
  // Only the whole thread can say that a comment is gone.
  const orphans = row.comments ? Object.entries(edits).filter(([id]) => !row.comments!.some((comment) => comment.id === id)) : [];
  const unread = !row.comments && (row.commentCount ?? 0) > (row.posted?.length ?? 0);

  function setEdit(id: string, change: (current: string | null) => string | null) {
    setEdits((current) => {
      const next = change(current[id] ?? null);
      const rest = { ...current };
      delete rest[id];
      return next === null ? rest : { ...rest, [id]: next };
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    if (me === null) return ask();
    const sent = draft;
    setBusy(true);
    void add(row.id, sent)
      // What was typed since then stays.
      .then((saved) => saved && setDraft((current) => (current === sent ? "" : current)))
      .finally(() => setBusy(false));
  }

  return (
    <section className="block lp-comments">
      <h3>{t("comments.title")}</h3>
      {unread ? (
        failed ? (
          <Failed compact title={t("load.part", { name: t("comments.title") })} failure={failed} onRetry={() => household.reread(row.id)} />
        ) : (
          <FieldsSkeleton rows={1} />
        )
      ) : null}
      {row.comments?.length === 0 ? <p className="meta">{t("comments.none")}</p> : null}
      {comments?.length ? (
        <ul>
          {comments.map((comment) => (
            <Entry
              key={comment.id}
              listingId={row.id}
              comment={comment}
              household={household}
              deleted={() => thread.current?.some((held) => held.id === comment.id) === false}
              draft={edits[comment.id] ?? null}
              setDraft={(change) => setEdit(comment.id, change)}
            />
          ))}
        </ul>
      ) : null}
      {orphans.map(([id, text]) => (
        <Orphan key={id} listingId={row.id} household={household} draft={text} setDraft={(change) => setEdit(id, change)} />
      ))}
      <form onSubmit={submit}>
        <label className="ui-field-label" htmlFor={field}>
          {t("comments.new")}
        </label>
        <textarea id={field} className="ui-field-input" maxLength={BODY_MAX} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <Button type="submit" disabled={busy || !draft.trim()} aria-busy={busy || undefined}>
          {t("comments.add")}
        </Button>
      </form>
    </section>
  );
}

/** Changes one edit's text; `null` closes it. */
type SetDraft = (change: (current: string | null) => string | null) => void;

/** An edit whose comment was deleted elsewhere: the text stays, to copy or to post again. */
function Orphan({ listingId, household, draft, setDraft }: { listingId: string; household: Household; draft: string; setDraft: SetDraft }) {
  const [busy, setBusy] = useState(false);

  function post(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    if (household.me === null) return household.ask();
    const sent = draft;
    setBusy(true);
    void household
      .add(listingId, sent)
      .then((saved) => saved && setDraft((current) => (current === sent ? null : current)))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={post}>
      <p className="meta" role="status">
        {t("comments.deletedElsewhere")}
      </p>
      <textarea
        className="ui-field-input"
        aria-label={t("comments.unsaved")}
        maxLength={BODY_MAX}
        value={draft}
        onChange={(event) => setDraft(() => event.target.value)}
      />
      <div className="row-actions">
        <Button type="submit" disabled={busy || !draft.trim()} aria-busy={busy || undefined}>
          {t("comments.postAsNew")}
        </Button>
        <Button variant="quiet" disabled={busy} onClick={() => setDraft(() => null)}>
          {t("comments.discard")}
        </Button>
      </div>
    </form>
  );
}

function Entry({
  listingId,
  comment,
  household,
  deleted,
  draft,
  setDraft,
}: {
  listingId: string;
  comment: Comment;
  household: Household;
  /** Whether the whole thread, read by now, no longer has this comment. */
  deleted: () => boolean;
  /** The changed text; `null` while the comment is only read. */
  draft: string | null;
  setDraft: SetDraft;
}) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const author = household.people.find((person) => person.id === comment.personId)?.name ?? t("comments.someone");
  const at = dateTime(comment.createdAt);
  const own = comment.personId === household.me;

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft?.trim()) return;
    const sent = draft;
    setBusy(true);
    void household
      .edit(listingId, comment.id, sent)
      // What was typed since then stays in the open field. A comment deleted meanwhile keeps its text here.
      .then((saved) => saved && !deleted() && setDraft((current) => (current === sent ? null : current)))
      .finally(() => setBusy(false));
  }

  function remove() {
    setBusy(true);
    void household
      .remove(listingId, comment.id)
      .then((removed) => removed && setConfirming(false))
      .finally(() => setBusy(false));
  }

  return (
    <li>
      <p className="meta">
        <strong>{author}</strong> · <time dateTime={comment.createdAt}>{at}</time>
      </p>
      {own && draft !== null ? (
        <form onSubmit={save}>
          <textarea
            className="ui-field-input"
            aria-label={t("comments.editOf", { when: at })}
            maxLength={BODY_MAX}
            autoFocus
            value={draft}
            onChange={(event) => setDraft(() => event.target.value)}
          />
          <div className="row-actions">
            <Button type="submit" disabled={busy || !draft.trim()} aria-busy={busy || undefined}>
              {t("comments.save")}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => setDraft(() => null)}>
              {t("comments.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="lp-comment-body">{comment.body}</p>
      )}
      {own && draft === null ? (
        <div className="row-actions">
          <Button variant="quiet" aria-label={t("comments.editOf", { when: at })} onClick={() => setDraft(() => comment.body)}>
            {t("comments.edit")}
          </Button>
          <Dialog
            open={confirming}
            onOpenChange={setConfirming}
            trigger={
              <Button variant="quiet" aria-label={t("comments.deleteOf", { when: at })}>
                {t("comments.delete")}
              </Button>
            }
            title={t("comments.deleteConfirm")}
            description={t("comments.deleteNote")}
            actions={
              <>
                <Button variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>
                  {t("comments.keep")}
                </Button>
                <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={remove}>
                  {t("comments.delete")}
                </Button>
              </>
            }
          />
        </div>
      ) : null}
    </li>
  );
}
