import { useRef, useState, type FormEvent } from "react";
import { FieldsSkeleton } from "../Skeleton";
import type { DeskListing, EventInput, EventKind, ListingEvent } from "../api";
import { berlinInputs, berlinInstant, isOver } from "../berlin";
import { eventName, eventWhen } from "../format";
import { failure, say, t, type Message } from "../i18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Field } from "../ui/Field";
import { useSaveToast } from "../ui/Toast";
import "./events.css";

export type EventActions = {
  add: (body: EventInput) => Promise<ListingEvent>;
  save: (eventId: string, body: Partial<EventInput>) => Promise<void>;
  remove: (eventId: string) => Promise<void>;
};

type Draft = { kind: EventKind; date: string; time: string; duration: string; note: string };

const EMPTY: Draft = { kind: "viewing", date: "", time: "", duration: "", note: "" };
const KINDS: EventKind[] = ["viewing", "deadline", "other"];

function draftOf(event: ListingEvent): Draft {
  const at = event.allDay ? { date: event.startsAt, time: "" } : berlinInputs(event.startsAt);
  return { ...at, kind: event.kind, duration: event.durationMinutes?.toString() ?? "", note: event.note };
}

/** The request body for what the form holds, or why it cannot be sent. */
function read(draft: Draft, editing: ListingEvent | null): EventInput | Message {
  const { kind, date, time, duration, note } = draft;
  if (!date) return { key: "events.needDate" };
  if (!time) return { kind, startsAt: date, allDay: true, durationMinutes: null, note };
  // An unchanged time is sent as stored, so the second 02:30 of an autumn night stays the second.
  const stored = editing && !editing.allDay ? berlinInputs(editing.startsAt) : null;
  const startsAt = stored?.date === date && stored.time === time ? editing!.startsAt : berlinInstant(date, time);
  if (!startsAt) return { key: "events.noSuchTime", params: { time } };
  return { kind, startsAt, allDay: false, durationMinutes: duration === "" ? null : Number(duration), note };
}

/** The viewings and deadlines of one listing, and the form that adds and changes them. */
export function Events({ row, actions, onVisit }: { row: DeskListing; actions: EventActions; onVisit: () => void }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<ListingEvent | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [offerVisit, setOfferVisit] = useState(false);
  /** The entry asked about. It outlives its row, so the dialog can leave after the row has gone. */
  const [asked, setAsked] = useState<{ listing: string; id: string; entry: string } | null>(null);
  const [removing, setRemoving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const toast = useSaveToast();
  const now = Date.now();
  const upcoming = row.events?.filter((event) => !isOver(event, now)) ?? [];
  // The latest first.
  const past = row.events?.filter((event) => isOver(event, now)).reverse() ?? [];

  function fill(event: ListingEvent | null) {
    setEditing(event);
    setDraft(event ? draftOf(event) : EMPTY);
    setError(null);
  }

  function set(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }));
  }

  function submit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    // A half-typed field reads as empty; an empty time would save an all-day event.
    const partial = [...submitted.currentTarget.querySelectorAll("input")].filter((input) => input.validity.badInput);
    const body = partial.some((input) => input.name === "date")
      ? ({ key: "events.needDate" } as const)
      : partial.length
        ? ({ key: "events.badTime" } as const)
        : read(draft, editing);
    if ("key" in body || "text" in body) {
      setError(body);
      return;
    }
    setError(null);
    setBusy(true);
    void (editing ? actions.save(editing.id, body) : actions.add(body))
      .then(() => {
        if (!editing && body.kind === "viewing" && row.status === "open") setOfferVisit(true);
        fill(null);
        toast.saved();
      })
      .catch((reason: unknown) => {
        setError(failure(reason, "toast.failed"));
        toast.failed();
      })
      .finally(() => setBusy(false));
  }

  function remove(target: { listing: string; id: string; entry: string }) {
    setRemoving(true);
    void actions
      .remove(target.id)
      .then(() => {
        setEditing((current) => {
          if (current?.id !== target.id) return current;
          setDraft(EMPTY);
          setError(null);
          return null;
        });
        toast.done({ key: "events.deleted" });
      })
      .catch(() => toast.failed({ retry: () => remove(target) }))
      .finally(() => {
        setRemoving(false);
        setAsked((current) => (current?.id === target.id ? null : current));
      });
  }

  function item(event: ListingEvent) {
    const entry = `${eventName(event)}, ${eventWhen(event)}`;
    const length = event.allDay ? t("events.allDay") : event.durationMinutes ? t("events.minutes", { count: event.durationMinutes }) : null;
    return (
      <li key={event.id} className="ev-item">
        <div className="ev-text">
          <strong>{eventName(event)}</strong>
          <span>{[eventWhen(event), length].filter(Boolean).join(" · ")}</span>
          {event.note ? <span className="ev-note">{event.note}</span> : null}
        </div>
        {/* The listing states this one, so there is nothing to change here. */}
        {event.origin === "portal" ? null : (
          <div className="ev-actions">
            <Button
              variant="quiet"
              aria-label={t("events.editOf", { entry })}
              disabled={busy}
              onClick={() => {
                fill(event);
                form.current?.querySelector("select")?.focus();
              }}
            >
              {t("events.edit")}
            </Button>
            <Button
              variant="quiet"
              aria-label={t("events.deleteOf", { entry })}
              disabled={busy}
              onClick={(clicked) => {
                // A click does not focus a button in every browser, and the dialog gives the focus back to what had it.
                clicked.currentTarget.focus();
                setAsked({ listing: row.id, id: event.id, entry });
              }}
            >
              {t("events.delete")}
            </Button>
          </div>
        )}
      </li>
    );
  }

  return (
    <section className="block ev">
      <h3>{t("events.title")}</h3>
      {row.events === null ? <FieldsSkeleton rows={1} /> : null}
      {row.events?.length === 0 ? <p className="meta">{t("events.none")}</p> : null}
      {upcoming.length > 0 ? (
        <>
          <h4>{t("events.upcoming")}</h4>
          <ul className="ev-list">{upcoming.map(item)}</ul>
        </>
      ) : null}
      {past.length > 0 ? (
        <>
          <h4>{t("events.past")}</h4>
          <ul className="ev-list ev-past">{past.map(item)}</ul>
        </>
      ) : null}
      {offerVisit && row.status === "open" ? (
        <Button
          variant="accent"
          onClick={() => {
            setOfferVisit(false);
            onVisit();
          }}
        >
          {t("events.setVisit")}
        </Button>
      ) : null}
      <form ref={form} className="ev-form" noValidate onSubmit={submit}>
        <h4>{editing ? t("events.editTitle") : t("events.addTitle")}</h4>
        <label className="ui-field">
          <span className="ui-field-label">{t("events.kind")}</span>
          <select className="ui-field-input" value={draft.kind} onChange={(changed) => set({ kind: changed.target.value as EventKind })}>
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`event.${kind}`)}
              </option>
            ))}
          </select>
        </label>
        <Field label={t("events.date")} type="date" name="date" value={draft.date} onChange={(changed) => set({ date: changed.target.value })} />
        <Field label={t("events.time")} type="time" name="time" value={draft.time} onChange={(changed) => set({ time: changed.target.value })} />
        <Field
          label={t("events.duration")}
          type="number"
          name="duration"
          inputMode="numeric"
          min={5}
          max={1440}
          disabled={!draft.time}
          value={draft.time ? draft.duration : ""}
          onChange={(changed) => set({ duration: changed.target.value })}
        />
        <p className="meta ev-wide">{t("events.allDayHint")}</p>
        <label className="ui-field ev-wide">
          <span className="ui-field-label">{t("events.note")}</span>
          <textarea className="ui-field-input" maxLength={1000} value={draft.note} onChange={(changed) => set({ note: changed.target.value })} />
        </label>
        {error ? (
          <p className="error ev-wide" role="alert">
            {say(error)}
          </p>
        ) : null}
        <div className="ev-actions ev-wide">
          <Button type="submit" disabled={busy} aria-busy={busy || undefined}>
            {editing ? t("events.save") : t("events.add")}
          </Button>
          {editing ? (
            <Button variant="quiet" disabled={busy} onClick={() => fill(null)}>
              {t("events.cancel")}
            </Button>
          ) : null}
        </div>
      </form>
      <Dialog
        open={asked?.listing === row.id}
        onOpenChange={() => setAsked(null)}
        title={t("events.deleteConfirm", { entry: asked?.entry ?? "" })}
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
    </section>
  );
}
