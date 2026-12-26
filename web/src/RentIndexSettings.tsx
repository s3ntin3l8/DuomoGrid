/** The settings card: load a city's Mietspiegel from a JSON file, check its summary, replace and remove it. */
import { useId, useRef, useState, type ChangeEvent } from "react";
import { putRentIndex, removeRentIndex, type RentIndex } from "./api";
import { eur, upTo, when, withPercent } from "./format";
import { failure, say, t, type Message } from "./i18n";
import { summarizeRentIndex, type RentIndexSummary } from "./rentIndexModel";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { useSaveToast } from "./ui/Toast";

type Pending = { body: unknown; summary: RentIndexSummary };

/** A calendar day, held at noon so that no time zone moves it. */
export const day = (date: string) => when(`${date}T12:00:00Z`);

export const signedPercent = (value: number) => withPercent(`${value > 0 ? "+" : value < 0 ? "−" : "±"}${upTo(Math.abs(value), 2)}`);

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export function RentIndexSettings({ token, indexes, onChanged }: { token: string; indexes: RentIndex[]; onChanged: () => Promise<void> }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const [removing, setRemoving] = useState<RentIndex | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();
  const input = useRef<HTMLInputElement>(null);
  /** The index "Replace" was pressed on. Null loads a file as whatever it is. */
  const replacing = useRef<string | null>(null);
  const inputId = useId();

  async function save(body: unknown, id: string) {
    setBusy(true);
    setError(null);
    try {
      await putRentIndex(token, id, body);
      setPending(null);
      await onChanged();
      toast.saved();
    } catch (reason: unknown) {
      setError(failure(reason, "toast.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function chosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same file can be chosen again after it was corrected.
    event.target.value = "";
    const wanted = replacing.current;
    replacing.current = null;
    if (!file) return;
    setPending(null);
    setError(null);
    let body: unknown;
    try {
      body = JSON.parse(await readText(file));
    } catch {
      setError({ key: "rentIndex.notJson" });
      return;
    }
    const summary = summarizeRentIndex(body);
    // Without a summary the server refuses the file, and says why.
    if (!summary) {
      const id = (body as { id?: unknown } | null)?.id;
      await save(body, typeof id === "string" && id ? id : "unreadable");
      return;
    }
    if (wanted && summary.id !== wanted) {
      setError({ key: "rentIndex.otherId", params: { id: summary.id, wanted } });
      return;
    }
    setPending({ body, summary });
  }

  async function remove(index: RentIndex) {
    setBusy(true);
    try {
      await removeRentIndex(token, index.id);
      await onChanged();
      toast.saved();
    } catch {
      toast.failed();
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <>
      <h2>{t("rentIndex.title")}</h2>
      <p className="meta">{t("rentIndex.intro")}</p>
      {indexes.length === 0 ? <p className="meta">{t("rentIndex.none")}</p> : null}
      {indexes.map((index) => (
        <div className="settings-row rent-index-row" key={index.id}>
          <div>
            <strong>{index.name}</strong>
            <p className="meta">{index.municipalities.join(", ")}</p>
            <p className="meta">{t("rentIndex.valid", { from: day(index.validFrom), until: day(index.validUntil) })}</p>
          </div>
          <div className="row-actions">
            <Button
              variant="quiet"
              disabled={busy}
              aria-label={t("rentIndex.replaceNamed", { name: index.name })}
              onClick={() => {
                replacing.current = index.id;
                input.current?.click();
              }}
            >
              {t("rentIndex.replace")}
            </Button>
            <Button variant="quiet" disabled={busy} aria-label={t("people.removeNamed", { name: index.name })} onClick={() => setRemoving(index)}>
              {t("people.remove")}
            </Button>
          </div>
        </div>
      ))}
      <div className="ui-field">
        <label className="ui-field-label" htmlFor={inputId}>
          {t("rentIndex.load")}
        </label>
        <input
          ref={input}
          id={inputId}
          className="ui-field-input"
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onClick={(event) => {
            // A press on the field itself is a new load, also after a cancelled "Replace".
            if (event.isTrusted) replacing.current = null;
          }}
          onChange={(event) => void chosen(event)}
        />
      </div>
      {error ? (
        <p className="error" role="alert">
          {say(error)}
        </p>
      ) : null}
      {pending ? (
        <Preview
          summary={pending.summary}
          replaces={indexes.find((index) => index.id === pending.summary.id)?.name}
          busy={busy}
          onSave={() => void save(pending.body, pending.summary.id)}
          onCancel={() => {
            setPending(null);
            setError(null);
          }}
        />
      ) : null}
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t("people.removeConfirm", { name: removing?.name ?? "" })}
        description={t("rentIndex.removeNote")}
        actions={
          <>
            <Button variant="quiet" disabled={busy} onClick={() => setRemoving(null)}>
              {t("calendar.cancel")}
            </Button>
            <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={() => removing && void remove(removing)}>
              {t("people.remove")}
            </Button>
          </>
        }
      />
    </>
  );
}

function Preview({
  summary,
  replaces,
  busy,
  onSave,
  onCancel,
}: {
  summary: RentIndexSummary;
  replaces: string | undefined;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="rent-index-preview" aria-label={t("rentIndex.preview")}>
      <h3>{t("rentIndex.preview")}</h3>
      <p>
        <strong>{summary.name}</strong>
      </p>
      <p className="meta">{summary.municipalities.join(", ")}</p>
      <p className="meta">{t("rentIndex.valid", { from: day(summary.validFrom), until: day(summary.validUntil) })}</p>
      <p>{t("rentIndex.base", { count: summary.rows, low: eur(summary.lowest, 2), high: eur(summary.highest, 2) })}</p>
      {summary.groups.map((group, at) => (
        <div key={at}>
          <p>
            <strong>{group.label}</strong> <span className="meta">{t(`rentIndex.choose.${group.choose}`)}</span>
          </p>
          <ul>
            {group.options.map((option, o) => (
              <li key={o}>
                {option.label}: {signedPercent(option.percent)}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {replaces ? <p className="note">{t("rentIndex.replaces", { name: replaces })}</p> : null}
      <div className="row-actions">
        <Button disabled={busy} onClick={onSave} aria-busy={busy || undefined}>
          {t(replaces ? "rentIndex.replace" : "rentIndex.save")}
        </Button>
        <Button variant="quiet" disabled={busy} onClick={onCancel}>
          {t("calendar.cancel")}
        </Button>
      </div>
    </section>
  );
}
