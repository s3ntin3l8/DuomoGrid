import { useContext, useId, useState, type FormEvent } from "react";
import type { Comment, DeskListing } from "../api";
import { dateTime } from "../format";
import { t } from "../i18n";
import { DeskHousehold, type Household } from "../opinions";
import { FieldsSkeleton } from "../Skeleton";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import "./opinions.css";

const BODY_MAX = 2000;

/** What the household wrote about a listing, oldest first, and the field that adds to it. */
export function Comments({ row }: { row: DeskListing }) {
  const household = useContext(DeskHousehold);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useId();
  if (!household) return null;
  const { me, ask, add } = household;
  const comments = row.comments ?? null;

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
      {comments === null && (row.commentCount ?? 0) > 0 ? <FieldsSkeleton rows={1} /> : null}
      {comments?.length === 0 ? <p className="meta">{t("comments.none")}</p> : null}
      {comments?.length ? (
        <ul>
          {comments.map((comment) => (
            <Entry key={comment.id} listingId={row.id} comment={comment} household={household} />
          ))}
        </ul>
      ) : null}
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

function Entry({ listingId, comment, household }: { listingId: string; comment: Comment; household: Household }) {
  /** The changed text; `null` while the comment is only read. */
  const [draft, setDraft] = useState<string | null>(null);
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
      // What was typed since then stays in the open field.
      .then((saved) => saved && setDraft((current) => (current === sent ? null : current)))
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
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="row-actions">
            <Button type="submit" disabled={busy || !draft.trim()} aria-busy={busy || undefined}>
              {t("comments.save")}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => setDraft(null)}>
              {t("comments.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="lp-comment-body">{comment.body}</p>
      )}
      {own && draft === null ? (
        <div className="row-actions">
          <Button variant="quiet" aria-label={t("comments.editOf", { when: at })} onClick={() => setDraft(comment.body)}>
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
