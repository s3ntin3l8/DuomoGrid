import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChecklistGroup, ChecklistItem, ChecklistState } from "../api";
import * as store from "../checklist";
import type { ChecklistApi, Draft } from "../checklist";
import { plural, t } from "../i18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Disclosure } from "../ui/Disclosure";
import { useSaveToast } from "../ui/Toast";
import { FieldsSkeleton } from "../Skeleton";
import { Failed, LoadState } from "../ui/LoadState";
import "./checklist.css";

const STATES: ChecklistState[] = ["open", "ok", "problem"];

/** "4 of 18 checked, 1 problem", and what is not saved yet. */
function summary(items: ChecklistItem[], drafts: Record<string, Draft>): string {
  const all = items.map((item) => store.shown(item, drafts[store.refOf(item)]));
  const checked = all.filter((item) => item.state !== "open").length;
  const problems = all.filter((item) => item.state === "problem").length;
  const unsaved = Object.values(drafts).filter((draft) => draft.failed).length;
  return [
    t("checklist.checked", { checked, total: all.length }),
    problems ? plural(problems, "checklist.problems.one", "checklist.problems.other") : null,
    unsaved ? t("checklist.unsavedCount", { count: unsaved }) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** The questions for a viewing, loaded when opened. Each answer saves on its own. */
export function Checklist({
  listingId,
  api,
  onFill,
}: {
  listingId: string;
  api: ChecklistApi;
  /** Asks the assistant to take the viewing notes. */
  onFill?: (opener: HTMLElement) => void;
}) {
  const list = store.useChecklist(listingId);
  const latest = useRef(api);
  latest.current = api;
  useEffect(() => {
    if (list.open) void store.load(latest.current, listingId);
  }, [list.open, listingId]);

  /** The own entry asked about. It outlives its row and group, so the dialog can leave after they have gone. */
  const [asked, setAsked] = useState<{ listing: string; item: ChecklistItem } | null>(null);
  const [removing, setRemoving] = useState(false);
  const toast = useSaveToast();

  function remove(target: { listing: string; item: ChecklistItem }) {
    setRemoving(true);
    void store
      .remove(api, target.listing, target.item.id!)
      .then(() => toast.done({ key: "events.deleted" }))
      .catch(() => toast.failed({ retry: () => remove(target) }))
      .finally(() => {
        setRemoving(false);
        setAsked((current) => (current?.item.id === target.item.id ? null : current));
      });
  }

  const items = list.items ?? [];
  const groups = [...new Set(items.map((item) => item.group))];

  return (
    <Disclosure
      className="cl"
      title={t("checklist.title")}
      summary={list.items ? summary(items, list.drafts) : ""}
      open={list.open}
      onOpenChange={(open) => store.setOpen(listingId, open)}
    >
      {list.loadFailed ? <Failed compact title={t("checklist.loadFailed")} onRetry={() => store.load(api, listingId)} /> : null}
      {list.items === null ? (
        <LoadState
          load={{ loaded: false, pending: list.open && !list.loadFailed, failure: null }}
          title={t("checklist.loadFailed")}
          onRetry={() => {}}
          placeholder={<FieldsSkeleton />}
        />
      ) : (
        <>
          <p className="meta">{summary(items, list.drafts)}</p>
          {onFill ? (
            <Button variant="quiet" onClick={(event) => onFill(event.currentTarget)}>
              {t("chat.prompt.notes")}
            </Button>
          ) : null}
          {groups.map((group: ChecklistGroup) => (
            <section key={group}>
              <h4>{t(`checklist.group.${group}`)}</h4>
              <ul className="cl-list">
                {items
                  .filter((item) => item.group === group)
                  .map((item) => (
                    <Item key={store.refOf(item)} listingId={listingId} api={api} item={item} draft={list.drafts[store.refOf(item)]} onDelete={() => setAsked({ listing: listingId, item })} />
                  ))}
              </ul>
            </section>
          ))}
          <AddEntry listingId={listingId} api={api} list={list} />
        </>
      )}
      <Dialog
        open={asked?.listing === listingId}
        onOpenChange={() => setAsked(null)}
        title={t("events.deleteConfirm", { entry: asked?.item.text ?? "" })}
        description={t("events.deleteNote")}
        actions={
          <>
            <Button variant="quiet" disabled={removing} onClick={() => setAsked(null)}>
              {t("events.keep")}
            </Button>
            <Button variant="danger" disabled={removing} aria-busy={removing || undefined} onClick={() => asked && remove(asked)}>
              {t("events.delete")}
            </Button>
          </>
        }
      />
    </Disclosure>
  );
}

function Item({
  listingId,
  api,
  item,
  draft,
  onDelete,
}: {
  listingId: string;
  api: ChecklistApi;
  item: ChecklistItem;
  draft: Draft | undefined;
  onDelete: () => void;
}) {
  const toast = useSaveToast();
  const ref = store.refOf(item);
  const { state, note } = store.shown(item, draft);
  const [noting, setNoting] = useState(false);
  const save = () => void store.commit(api, toast, listingId, ref);
  // A field that is taken off the screen gets no blur, so what was typed is saved on the way out.
  const leave = useRef(() => {});
  leave.current = () => {
    if (draft && !draft.failed) save();
  };
  useEffect(() => () => leave.current(), []);

  return (
    <li className="cl-item" data-state={state}>
      <p className="cl-text">{item.text}</p>
      <div className="cl-states" role="group" aria-label={item.text}>
        {STATES.map((value) => (
          <button
            key={value}
            type="button"
            className="cl-state"
            data-value={value}
            aria-pressed={state === value}
            onClick={() => {
              store.draft(listingId, ref, { state: value });
              save();
            }}
          >
            {t(`checklist.state.${value}`)}
          </button>
        ))}
      </div>
      {note || noting || (draft && draft.note !== item.note) ? (
        <textarea
          className="ui-field-input cl-note"
          aria-label={t("checklist.noteOf", { entry: item.text })}
          placeholder={t("checklist.note")}
          maxLength={500}
          rows={2}
          autoFocus={noting && !note}
          value={note}
          onChange={(event) => store.draft(listingId, ref, { note: event.target.value })}
          onFocus={() => setNoting(true)}
          onBlur={save}
        />
      ) : (
        <Button variant="quiet" className="cl-add-note" aria-label={t("checklist.addNoteTo", { entry: item.text })} onClick={() => setNoting(true)}>
          {t("checklist.addNote")}
        </Button>
      )}
      {draft?.failed ? (
        <div className="cl-failed" role="alert">
          <span className="error">{t("checklist.unsaved")}</span>
          <Button variant="quiet" disabled={draft.sending} aria-busy={draft.sending || undefined} onClick={save}>
            {t("toast.retry")}
          </Button>
        </div>
      ) : null}
      {item.key === null ? (
        <Button
          variant="quiet"
          className="cl-delete"
          aria-label={t("events.deleteOf", { entry: item.text })}
          onClick={(event) => {
            // A click does not focus a button in every browser, and the dialog gives the focus back to what had it.
            event.currentTarget.focus();
            onDelete();
          }}
        >
          {t("events.delete")}
        </Button>
      ) : null}
    </li>
  );
}

function AddEntry({ listingId, api, list }: { listingId: string; api: ChecklistApi; list: store.Checklist }) {
  const toast = useSaveToast();
  function submit(event: FormEvent) {
    event.preventDefault();
    void store.add(api, toast, listingId);
  }
  return (
    <form className="cl-add" onSubmit={submit}>
      <label className="ui-field">
        <span className="ui-field-label">{t("checklist.own")}</span>
        <input
          className="ui-field-input"
          maxLength={200}
          value={list.text}
          onChange={(event) => store.setText(listingId, event.target.value)}
        />
      </label>
      <Button type="submit" disabled={list.adding || !list.text.trim()} aria-busy={list.adding || undefined}>
        {t("checklist.add")}
      </Button>
      {list.addFailed ? (
        <p className="error" role="alert">
          {t("checklist.unsaved")}
        </p>
      ) : null}
    </form>
  );
}
